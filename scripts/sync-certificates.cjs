// Owner-only filesystem tool. This is not loaded by the website or an upload API.
const { existsSync } = require("node:fs");
const fs = require("node:fs/promises");
const { execFile } = require("node:child_process");
const { createHash, randomUUID } = require("node:crypto");
const { homedir } = require("node:os");
const path = require("node:path");
const { promisify } = require("node:util");
const { setTimeout: delay } = require("node:timers/promises");

const execute = promisify(execFile);
const projectRoot = path.resolve(__dirname, "..");
const supported = new Set([".pdf", ".png", ".jpg", ".jpeg", ".webp", ".avif"]);

function titleFromFilename(filename) {
  const names = { aws: "AWS", sql: "SQL", css: "CSS", html: "HTML", html5: "HTML5", javascript: "JavaScript", typescript: "TypeScript", python: "Python", java: "Java", ai: "AI", ml: "ML", devops: "DevOps", api: "API" };
  const stem = path.parse(filename).name.replace(/[_-]+/g, " ").replace(/\s+certificate$/i, "").trim();
  const title = stem.split(/\s+/).map(word => names[word.toLowerCase()] || word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
  return title.replace(/^(JavaScript|TypeScript|Python|Java|SQL|CSS) (Basic|Intermediate|Advanced)$/i, "$1 ($2)") || "Certificate";
}

function previewFilename(filename) {
  const slug = path.parse(filename).name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "certificate";
  const hash = createHash("sha256").update(filename).digest("hex").slice(0, 8);
  return `${slug}-${hash}.jpg`;
}

function findPdfRenderer() {
  const binary = process.platform === "win32" ? "pdftoppm.exe" : "pdftoppm";
  const candidates = [
    process.env.CERTIFICATE_PDFTOPPM,
    ...(process.env.PATH || "").split(path.delimiter).filter(Boolean).map(folder => path.join(folder.replace(/^"|"$/g, ""), binary)),
    // Optional local fallback: use the installed Codex-bundled renderer, if present.
    path.join(homedir(), ".cache/codex-runtimes/codex-primary-runtime/dependencies/native/poppler/Library/bin", binary)
  ];
  return candidates.find(candidate => candidate && existsSync(candidate)) || null;
}

async function renderPdf(renderer, source, output) {
  await execute(renderer, ["-f", "1", "-singlefile", "-scale-to", "1200", "-jpeg", "-jpegopt", "quality=82", source, output.slice(0, -4)], {
    windowsHide: true, timeout: 30000, maxBuffer: 1024 * 1024
  });
}

async function readManifest(filename) {
  let text;
  try { text = await fs.readFile(filename, "utf8"); }
  catch (error) { if (error.code === "ENOENT") return []; throw error; }
  const entries = JSON.parse(text);
  if (!Array.isArray(entries) || entries.some(entry => !entry || typeof entry !== "object" || Array.isArray(entry))) {
    throw new Error("certificates.json must contain an array of certificate objects. It was not changed.");
  }
  return entries;
}

function fileKey(value) {
  if (typeof value !== "string") return "";
  const normalized = value.replace(/\\/g, "/").replace(/^\.\//, "");
  return process.platform === "win32" ? normalized.toLowerCase() : normalized;
}

async function syncCertificates(options = {}) {
  const root = path.resolve(options.root || projectRoot);
  const folder = path.join(root, "assets", "certificates");
  const manifest = path.join(folder, "certificates.json");
  const renderer = options.renderer === undefined ? findPdfRenderer() : options.renderer;
  const render = options.render || renderPdf;
  const logger = options.log || (() => {});
  const warnings = [];
  await fs.mkdir(folder, { recursive: true });
  const before = await readManifest(manifest);
  const known = new Map(before.map(entry => [fileKey(entry.file), entry]));
  const candidates = [];
  const files = (await fs.readdir(folder, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name));
  for (const file of files) {
    // Ignore subfolders, symlinks, hidden files, and incomplete-copy extensions.
    if (!file.isFile() || file.name.startsWith(".") || !supported.has(path.extname(file.name).toLowerCase())) continue;
    const relative = `assets/certificates/${file.name}`;
    const previous = known.get(fileKey(relative));
    const pdf = path.extname(file.name).toLowerCase() === ".pdf";
    if (previous && !(options.retryPreviews !== false && previous.autoImported && !previous.thumbnail && pdf && renderer)) continue;
    const source = path.join(folder, file.name);
    const initial = await fs.stat(source);
    candidates.push({ name: file.name, relative, source, previous, pdf, initial });
  }
  if (candidates.length && options.stableDelayMs !== 0) await delay(options.stableDelayMs ?? 500);

  const imported = [];
  const previewed = [];
  const skipped = [];
  for (const candidate of candidates) {
    let current;
    try { current = await fs.stat(candidate.source); }
    catch (error) { if (error.code === "ENOENT") { skipped.push(candidate.name); continue; } throw error; }
    if (!current.size || current.size !== candidate.initial.size || current.mtimeMs !== candidate.initial.mtimeMs) {
      skipped.push(candidate.name);
      continue;
    }
    const entry = { title: titleFromFilename(candidate.name), file: candidate.relative, autoImported: true };
    if (!candidate.pdf) {
      entry.thumbnail = candidate.relative;
    } else if (renderer) {
      const previewFolder = path.join(folder, "previews");
      const filename = previewFilename(candidate.name);
      await fs.mkdir(previewFolder, { recursive: true });
      try {
        await render(renderer, candidate.source, path.join(previewFolder, filename));
        const output = await fs.stat(path.join(previewFolder, filename));
        if (!output.size) throw new Error("Empty preview");
        entry.thumbnail = `assets/certificates/previews/${filename}`;
        previewed.push(candidate.name);
      } catch {
        warnings.push(`No image preview for ${candidate.name}; the original PDF link still works.`);
      }
    } else {
      warnings.push(`Poppler is unavailable. ${candidate.name} will use a PDF icon until a preview is added.`);
    }
    imported.push({ entry, previous: candidate.previous });
  }

  // Re-read after rendering, so edits made by the owner during import survive.
  const latest = await readManifest(manifest);
  const keys = new Map(latest.map(entry => [fileKey(entry.file), entry]));
  const additions = [];
  for (const { entry, previous } of imported) {
    const existing = keys.get(fileKey(entry.file));
    if (!existing && !previous) {
      additions.push(entry);
      keys.set(fileKey(entry.file), entry);
    } else if (existing?.autoImported && !existing.thumbnail && entry.thumbnail) {
      existing.thumbnail = entry.thumbnail;
    }
  }
  const updated = [...additions, ...latest];
  const serialized = `${JSON.stringify(updated, null, 2)}\n`;
  const changed = JSON.stringify(updated) !== JSON.stringify(await readManifest(manifest)) || !existsSync(manifest);
  if (changed) {
    const temporary = path.join(folder, `.certificates-${process.pid}-${randomUUID()}.tmp`);
    try {
      await fs.writeFile(temporary, serialized, { flag: "wx" });
      await fs.rename(temporary, manifest);
    } finally {
      await fs.unlink(temporary).catch(error => { if (error.code !== "ENOENT") throw error; });
    }
  }
  for (const entry of additions) logger(`Added: ${entry.title}`);
  for (const warning of warnings) logger(warning);
  return { added: additions.map(entry => entry.file), previewed, skipped, warnings, changed, total: updated.length };
}

function watchCertificates(options = {}) {
  let closed = false;
  let running;
  let first = true;
  const tick = () => {
    if (closed || running) return running;
    running = syncCertificates({ ...options, retryPreviews: first })
      .then(result => { first = false; options.onSync?.(result); return result; })
      .catch(error => { options.onError?.(error); })
      .finally(() => { running = undefined; });
    return running;
  };
  const timer = setInterval(tick, options.intervalMs || 2000);
  const ready = tick();
  return {
    ready,
    async close() { closed = true; clearInterval(timer); await running; }
  };
}

module.exports = { syncCertificates, watchCertificates, titleFromFilename, previewFilename, findPdfRenderer };

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.some(arg => !["--watch", "--help"].includes(arg))) {
    console.error("Usage: node scripts/sync-certificates.cjs [--watch]");
    process.exitCode = 1;
  } else if (args.includes("--help")) {
    console.log("Drop PDFs, PNGs, JPGs, WebP or AVIF files into assets/certificates/.\nRun with --watch to keep importing locally. This never deploys or starts an upload server.");
  } else {
    const log = message => console.log(`[certificates] ${message}`);
    if (args.includes("--watch")) {
      log("Watching assets/certificates/. Keep this terminal open; Ctrl+C stops the watcher.");
      const watcher = watchCertificates({ log, onError: error => console.error(`[certificates] ${error.message}`) });
      process.once("SIGINT", () => watcher.close());
      process.once("SIGTERM", () => watcher.close());
    } else {
      syncCertificates({ log }).then(result => log(`Ready: ${result.total} certificates (${result.added.length} new).`))
        .catch(error => { console.error(`[certificates] ${error.message}`); process.exitCode = 1; });
    }
  }
}
