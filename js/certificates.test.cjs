const assert = require("node:assert/strict");
const { existsSync, readdirSync, readFileSync } = require("node:fs");
const { extname, join, resolve, sep } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");

const source = readFileSync(join(__dirname, "certificates.js"), "utf8");
const certificateEntries = JSON.parse(readFileSync(join(__dirname, "../assets/certificates/certificates.json"), "utf8"));

function node(tag = "div") {
  return {
    tag, children: [], attributes: {}, listeners: {}, hidden: false,
    append(...children) {
      children.forEach(child => { child.parent = this; this.children.push(child); });
    },
    replaceChildren(...children) { this.children = []; this.append(...children); },
    setAttribute(name, value) { this.attributes[name] = value; },
    addEventListener(name, callback) { this.listeners[name] = callback; },
    remove() { this.parent.children = this.parent.children.filter(child => child !== this); }
  };
}

function descendants(root, tag) {
  return root.children.flatMap(child => [
    ...(child.tag === tag ? [child] : []), ...descendants(child, tag)
  ]);
}

async function gallery(entries, options = {}) {
  const grid = node();
  grid.hidden = true;
  const empty = node();
  const title = node("h3");
  title.textContent = "Certificates coming soon";
  const description = node("p");
  const requests = [];
  const warnings = [];
  const timers = [];
  runInNewContext(source, {
    URL,
    document: {
      baseURI: options.baseURI || "https://portfolio.example/",
      hidden: false,
      createElement: node,
      querySelector(selector) {
        return {
          "#certificates-grid": grid,
          "#certificates-empty": empty,
          "#certificates-empty-title": title,
          "#certificates-empty-description": description
        }[selector] || null;
      }
    },
    fetch: async (...args) => {
      requests.push(args);
      if (options.offline) throw new Error("Offline");
      return { ok: options.ok !== false, status: 404, json: async () => typeof entries === "function" ? entries() : entries };
    },
    setInterval(callback, milliseconds) { timers.push({ callback, milliseconds }); },
    console: { warn: (...args) => warnings.push(args) }
  });
  await new Promise(setImmediate);
  return { grid, empty, title, description, requests, warnings, timers };
}

test("empty certificate data keeps the coming-soon state without fabricated cards", async () => {
  const result = await gallery([]);
  assert.equal(result.grid.children.length, 0);
  assert.equal(result.grid.hidden, true);
  assert.equal(result.empty.hidden, false);
  assert.equal(result.title.textContent, "Certificates coming soon");
  assert.equal(result.requests[0][0], "./assets/certificates/certificates.json");
  assert.equal(result.requests[0][1].cache, "no-cache");
});

test("the real gallery includes every supplied certificate and valid preview paths", async () => {
  const root = resolve(__dirname, "..");
  const folder = join(root, "assets", "certificates");
  const files = readdirSync(folder).filter(file => [".pdf", ".png", ".jpg", ".jpeg", ".webp", ".avif"].includes(extname(file).toLowerCase()));
  assert.ok(Array.isArray(certificateEntries));
  assert.equal(certificateEntries.length, files.length);
  const listedFiles = new Set();
  for (const entry of certificateEntries) {
    assert.ok(entry.title.trim());
    if (entry.issuer) assert.ok(entry.issuer.trim());
    const original = resolve(root, entry.file);
    assert.ok(original.startsWith(folder + sep));
    assert.ok(existsSync(original), entry.file);
    if (entry.thumbnail) {
      const preview = resolve(root, entry.thumbnail);
      assert.ok(preview.startsWith(folder + sep));
      assert.ok(existsSync(preview), entry.thumbnail);
    }
    assert.ok(!listedFiles.has(original), "Each original appears once");
    listedFiles.add(original);
  }
  for (const file of files) assert.ok(listedFiles.has(join(folder, file)), file);
  const result = await gallery(certificateEntries);
  assert.equal(result.grid.children.length, files.length);
  const expectedPreviews = certificateEntries.filter(entry => entry.thumbnail || /\.(png|jpe?g|webp|avif)$/i.test(entry.file));
  assert.equal(descendants(result.grid, "img").length, expectedPreviews.length);
  assert.equal(result.grid.hidden, false);
  assert.equal(result.empty.hidden, true);
  assert.equal(result.warnings.length, 0);
});

test("certificate cards show metadata and safe PDF and verification links", async () => {
  const result = await gallery([{
    title: "Test certificate", issuer: "Test issuer", issued: "2026-11",
    file: "assets/certificates/test-only.pdf", credentialUrl: "https://issuer.example/test-only"
  }]);
  assert.equal(result.grid.hidden, false);
  assert.equal(result.empty.hidden, true);
  const card = result.grid.children[0];
  assert.equal(descendants(card, "h3")[0].textContent, "Test certificate");
  assert.equal(descendants(card, "p")[0].textContent, "Test issuer");
  assert.equal(descendants(card, "time")[0].textContent, "Issued Nov 2026");
  const links = descendants(card, "a");
  assert.equal(links[0].href, "https://portfolio.example/assets/certificates/test-only.pdf");
  assert.equal(links[1].href, "https://issuer.example/test-only");
  assert.equal(links[0].attributes["aria-label"], "View certificate: Test certificate (opens in a new tab)");
  links.forEach(anchor => {
    assert.equal(anchor.target, "_blank");
    assert.equal(anchor.rel, "noopener noreferrer");
  });
});

test("certificate images provide lazy previews and recover from missing image files", async () => {
  const result = await gallery([{ title: "Image fixture", file: "assets/certificates/test-only.png" }]);
  const card = result.grid.children[0];
  const image = descendants(card, "img")[0];
  assert.equal(image.src, "https://portfolio.example/assets/certificates/test-only.png");
  assert.equal(image.loading, "lazy");
  assert.equal(image.alt, "Preview of Image fixture");
  image.listeners.error();
  assert.equal(descendants(card, "img").length, 0);
  assert.equal(descendants(card, "i")[0].className, "fa-solid fa-file-lines");
});

test("online credentials need no local file and duplicate destinations produce one link", async () => {
  const result = await gallery([
    { title: "Online fixture", credentialUrl: "https://issuer.example/test-only" },
    { title: "Duplicate fixture", file: "assets/certificates/test-only.pdf", credentialUrl: "assets/certificates/test-only.pdf" }
  ]);
  assert.equal(descendants(result.grid.children[0], "a")[0].textContent, "View credential");
  assert.equal(descendants(result.grid.children[1], "a").length, 1);
});

test("unsafe links and incomplete entries are skipped and titles remain plain text", async () => {
  const title = '<img src=x onerror="alert(1)">';
  const result = await gallery([
    null, {}, { title: "Unsafe fixture", file: "javascript:alert(1)" },
    { title: "Data fixture", credentialUrl: "data:text/html,test" },
    { title, file: "assets/certificates/test-only.pdf", thumbnail: "javascript:alert(1)" }
  ]);
  assert.equal(result.grid.children.length, 1);
  assert.equal(descendants(result.grid.children[0], "h3")[0].textContent, title);
  assert.equal(descendants(result.grid, "img").length, 0);
});

test("invalid dates are omitted without preventing certificates from rendering", async () => {
  const result = await gallery([
    { title: "Invalid date fixture", file: "assets/certificates/test-only.pdf", issued: "2026-02-31" },
    { title: "Full date fixture", file: "assets/certificates/test-only.pdf", issued: "2026-10-31" }
  ]);
  assert.equal(descendants(result.grid.children[0], "time").length, 0);
  assert.equal(descendants(result.grid.children[1], "time")[0].dateTime, "2026-10-31");
});

test("failed requests and malformed lists show a clear unavailable state", async () => {
  for (const [entries, options] of [[[], { offline: true }], [[], { ok: false }], [{}, {}]]) {
    const result = await gallery(entries, options);
    assert.equal(result.grid.hidden, true);
    assert.equal(result.empty.hidden, false);
    assert.equal(result.title.textContent, "Certificates temporarily unavailable");
    assert.equal(result.warnings.length, 1);
  }
});

test("the owner's local preview picks up new entries without rebuilding unchanged cards", async () => {
  let entries = [{ title: "First fixture", file: "assets/certificates/first.pdf" }];
  const result = await gallery(() => entries, { baseURI: "http://127.0.0.1:5502/" });
  assert.equal(result.timers.length, 1);
  assert.equal(result.timers[0].milliseconds, 4000);
  const firstCard = result.grid.children[0];
  await result.timers[0].callback();
  await new Promise(setImmediate);
  assert.equal(result.grid.children[0], firstCard);
  entries = [...entries, { title: "Second fixture", file: "assets/certificates/second.pdf" }];
  await result.timers[0].callback();
  await new Promise(setImmediate);
  assert.equal(result.grid.children.length, 2);
});

test("the public website does not run the local auto-refresh timer", async () => {
  const result = await gallery([]);
  assert.equal(result.timers.length, 0);
});

test("a local preview recovers after an initial malformed manifest", async () => {
  let entries = {};
  const result = await gallery(() => entries, { baseURI: "http://localhost:5502/" });
  assert.equal(result.title.textContent, "Certificates temporarily unavailable");
  entries = [];
  await result.timers[0].callback();
  await new Promise(setImmediate);
  assert.equal(result.title.textContent, "Certificates coming soon");
});
