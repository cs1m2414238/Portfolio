(() => {
  const grid = document.querySelector("#certificates-grid");
  const empty = document.querySelector("#certificates-empty");
  if (!grid || !empty) return;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function safeUrl(value) {
    if (typeof value !== "string" || !value.trim()) return null;
    try {
      const url = new URL(value.trim(), document.baseURI);
      return ["https:", "http:"].includes(url.protocol) ? url.href : null;
    } catch {
      return null;
    }
  }

  function issuedDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}(?:-\d{2})?$/.test(value)) return null;
    const date = new Date(`${value.length === 7 ? `${value}-01` : value}T00:00:00Z`);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, value.length) !== value) return null;
    return new Intl.DateTimeFormat("en", { month: "short", year: "numeric", timeZone: "UTC" }).format(date);
  }

  function link(url, label, title) {
    const anchor = element("a", "certificate-link", label);
    anchor.href = url;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    anchor.setAttribute("aria-label", `${label}: ${title} (opens in a new tab)`);
    const arrow = element("i", "fa-solid fa-arrow-up-right-from-square");
    arrow.setAttribute("aria-hidden", "true");
    anchor.append(arrow);
    return anchor;
  }

  function card(entry) {
    if (!entry || typeof entry.title !== "string" || !entry.title.trim()) return null;
    const file = safeUrl(entry.file);
    const credential = safeUrl(entry.credentialUrl);
    if (!file && !credential) return null;

    const article = element("article", "glass-card certificate-card");
    const preview = element("div", "certificate-preview");
    const icon = element("i", "fa-solid fa-file-lines");
    icon.setAttribute("aria-hidden", "true");
    preview.append(icon, element("span", "", file && /\.pdf$/i.test(new URL(file).pathname) ? "PDF certificate" : "Certificate"));

    const thumbnail = safeUrl(entry.thumbnail) || (file && /\.(png|jpe?g|webp|avif)$/i.test(new URL(file).pathname) ? file : null);
    if (thumbnail) {
      const image = element("img", "");
      image.src = thumbnail;
      image.alt = `Preview of ${entry.title.trim()}`;
      image.loading = "lazy";
      image.decoding = "async";
      image.addEventListener("error", () => image.remove(), { once: true });
      preview.append(image);
    }

    const copy = element("div", "certificate-copy");
    copy.append(element("h3", "certificate-title", entry.title.trim()));
    if (typeof entry.issuer === "string" && entry.issuer.trim()) {
      copy.append(element("p", "certificate-issuer", entry.issuer.trim()));
    }
    const issued = issuedDate(entry.issued);
    if (issued) {
      const time = element("time", "certificate-issued", `Issued ${issued}`);
      time.dateTime = entry.issued;
      copy.append(time);
    }
    const actions = element("div", "certificate-actions");
    actions.append(link(file || credential, file ? "View certificate" : "View credential", entry.title.trim()));
    if (file && credential && credential !== file) actions.append(link(credential, "Verify credential", entry.title.trim()));
    copy.append(actions);
    article.append(preview, copy);
    return article;
  }

  let previousManifest = null;
  let loading = false;

  async function loadCertificates() {
    if (loading) return;
    loading = true;
    try {
      const response = await fetch("./assets/certificates/certificates.json", { cache: "no-cache" });
      if (!response.ok) throw new Error(`Certificate list returned ${response.status}`);
      const entries = await response.json();
      if (!Array.isArray(entries)) throw new Error("Certificate list must be an array");
      const manifest = JSON.stringify(entries);
      if (manifest === previousManifest) return;
      const cards = entries.map(card).filter(Boolean);
      grid.replaceChildren(...cards);
      grid.hidden = cards.length === 0;
      empty.hidden = cards.length > 0;
      if (!cards.length) {
        const title = document.querySelector("#certificates-empty-title");
        const description = document.querySelector("#certificates-empty-description");
        if (title) title.textContent = "Certificates coming soon";
        if (description) description.textContent = "My certificates will be available here soon.";
      }
      previousManifest = manifest;
    } catch (error) {
      const title = document.querySelector("#certificates-empty-title");
      const description = document.querySelector("#certificates-empty-description");
      if (previousManifest === null && title) title.textContent = "Certificates temporarily unavailable";
      if (previousManifest === null && description) description.textContent = "Please check back soon.";
      console.warn("Could not load the certificate gallery.", error);
    } finally {
      loading = false;
    }
  }

  loadCertificates();
  // Owner's local preview only: no polling or upload controls on the live site.
  if (["localhost", "127.0.0.1", "[::1]"].includes(new URL(document.baseURI).hostname)) {
    setInterval(() => { if (!document.hidden) loadCertificates(); }, 4000);
  }
})();
