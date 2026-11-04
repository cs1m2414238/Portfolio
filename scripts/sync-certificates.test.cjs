const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { setTimeout: delay } = require("node:timers/promises");
const { syncCertificates, watchCertificates, titleFromFilename, previewFilename } = require("./sync-certificates.cjs");

async function fixture(t, entries = []) {
  const root = await fs.mkdtemp(path.join(tmpdir(), "portfolio-certificates-test-"));
  const folder = path.join(root, "assets", "certificates");
  await fs.mkdir(folder, { recursive: true });
  const manifest = path.join(folder, "certificates.json");
  await fs.writeFile(manifest, JSON.stringify(entries));
  t.after(async () => {
    const absolute = await fs.realpath(root);
    const temporary = await fs.realpath(tmpdir());
    assert.equal(path.dirname(absolute), temporary);
    assert.ok(path.basename(absolute).startsWith("portfolio-certificates-test-"));
    await fs.rm(absolute, { recursive: true, force: true });
  });
  return { root, folder, manifest, options: { root, renderer: null, stableDelayMs: 0 } };
}

async function entriesAt(filename) { return JSON.parse(await fs.readFile(filename, "utf8")); }

test("filenames become readable titles without guessing an issuer or date", () => {
  assert.equal(titleFromFilename("javascript_intermediate certificate.pdf"), "JavaScript (Intermediate)");
  assert.equal(titleFromFilename("sql_basic certificate.pdf"), "SQL (Basic)");
  assert.equal(titleFromFilename("AWS-Introduction-to-AI.png"), "AWS Introduction To AI");
});

test("a dropped image is imported and uses the original as its preview", async t => {
  const f = await fixture(t);
  await fs.writeFile(path.join(f.folder, "new-course.png"), "image fixture");
  const result = await syncCertificates(f.options);
  const [entry] = await entriesAt(f.manifest);
  assert.equal(result.added.length, 1);
  assert.equal(entry.file, "assets/certificates/new-course.png");
  assert.equal(entry.thumbnail, entry.file);
  assert.equal(entry.autoImported, true);
  assert.equal(entry.issuer, undefined);
  assert.equal(entry.issued, undefined);
});

test("repeated scans are idempotent and preserve manually edited metadata", async t => {
  const original = { title: "Owner's chosen title", issuer: "Owner's issuer", issued: "2025-12", credentialUrl: "https://issuer.example/credential", file: "assets/certificates/original.pdf", thumbnail: "assets/certificates/previews/custom.jpg" };
  const f = await fixture(t, [original]);
  await fs.writeFile(path.join(f.folder, "original.pdf"), "original fixture");
  await fs.writeFile(path.join(f.folder, "new.png"), "new fixture");
  await syncCertificates(f.options);
  const before = await fs.readFile(f.manifest, "utf8");
  const result = await syncCertificates(f.options);
  assert.equal(result.changed, false);
  assert.equal(await fs.readFile(f.manifest, "utf8"), before);
  assert.deepEqual((await entriesAt(f.manifest))[1], original);
});

test("PDF rendering generates a preview without changing the original", async t => {
  const f = await fixture(t);
  const original = "%PDF-1.4 fixture";
  const source = path.join(f.folder, "new.pdf");
  await fs.writeFile(source, original);
  const result = await syncCertificates({ ...f.options, renderer: "test-renderer", render: async (renderer, input, output) => {
    assert.equal(input, source);
    assert.equal(renderer, "test-renderer");
    assert.equal(path.dirname(output), path.join(f.folder, "previews"));
    await fs.writeFile(output, "jpeg fixture");
  } });
  const [entry] = await entriesAt(f.manifest);
  assert.ok(entry.thumbnail.endsWith(".jpg"));
  assert.equal(result.previewed.length, 1);
  assert.equal(await fs.readFile(source, "utf8"), original);
});

test("owner edits made while a PDF preview renders are preserved", async t => {
  const original = { title: "Before", file: "assets/certificates/existing.png" };
  const f = await fixture(t, [original]);
  await fs.writeFile(path.join(f.folder, "existing.png"), "image fixture");
  await fs.writeFile(path.join(f.folder, "new.pdf"), "%PDF fixture");
  await syncCertificates({ ...f.options, renderer: "test-renderer", render: async (renderer, input, output) => {
    await fs.writeFile(f.manifest, JSON.stringify([{ ...original, title: "Edited while importing", issuer: "Manual issuer" }]));
    await fs.writeFile(output, "jpeg fixture");
  } });
  const entries = await entriesAt(f.manifest);
  assert.equal(entries[1].title, "Edited while importing");
  assert.equal(entries[1].issuer, "Manual issuer");
});

test("missing or failing PDF renderers still add a working original link", async t => {
  const f = await fixture(t);
  await fs.writeFile(path.join(f.folder, "first.pdf"), "%PDF fixture");
  const result = await syncCertificates(f.options);
  assert.equal(result.warnings.length, 1);
  assert.equal((await entriesAt(f.manifest))[0].thumbnail, undefined);
  await fs.writeFile(path.join(f.folder, "second.pdf"), "%PDF fixture");
  const failed = await syncCertificates({ ...f.options, renderer: "test-renderer", render: async () => { throw new Error("Renderer failed"); } });
  assert.ok(failed.warnings.length >= 1);
  assert.equal(failed.total, 2);
});

test("malformed metadata is reported and never overwritten", async t => {
  const f = await fixture(t);
  await fs.writeFile(f.manifest, "{broken");
  await fs.writeFile(path.join(f.folder, "new.png"), "image fixture");
  await assert.rejects(syncCertificates(f.options));
  assert.equal(await fs.readFile(f.manifest, "utf8"), "{broken");
});

test("hidden files, unsupported files and subfolders are not published as cards", async t => {
  const f = await fixture(t);
  await fs.writeFile(path.join(f.folder, ".private.pdf"), "%PDF fixture");
  await fs.writeFile(path.join(f.folder, "notes.txt"), "fixture");
  await fs.mkdir(path.join(f.folder, "nested"));
  await fs.writeFile(path.join(f.folder, "nested", "hidden.pdf"), "%PDF fixture");
  const result = await syncCertificates(f.options);
  assert.equal(result.added.length, 0);
});

test("zero-byte copies are skipped until they contain data", async t => {
  const f = await fixture(t);
  const file = path.join(f.folder, "copying.png");
  await fs.writeFile(file, "");
  assert.equal((await syncCertificates(f.options)).added.length, 0);
  await fs.writeFile(file, "image fixture");
  assert.equal((await syncCertificates(f.options)).added.length, 1);
});

test("similar source names generate different preview filenames", () => {
  assert.notEqual(previewFilename("my-file.pdf"), previewFilename("my_file.pdf"));
  assert.ok(!previewFilename("../../odd-name.pdf").includes("/"));
});

test("the watcher detects a new drop without any website upload endpoint", async t => {
  const f = await fixture(t);
  const errors = [];
  const watcher = watchCertificates({ ...f.options, intervalMs: 30, onError: error => errors.push(error) });
  try {
    await watcher.ready;
    await fs.writeFile(path.join(f.folder, "dropped.png"), "image fixture");
    const deadline = Date.now() + 2500;
    while (!(await entriesAt(f.manifest)).length && Date.now() < deadline) await delay(25);
    assert.equal((await entriesAt(f.manifest))[0].file, "assets/certificates/dropped.png");
    assert.equal(errors.length, 0);
  } finally { await watcher.close(); }
});

test("the importer never removes existing manually maintained entries", async t => {
  const existing = { title: "Online credential", credentialUrl: "https://issuer.example/credential" };
  const f = await fixture(t, [existing]);
  await syncCertificates(f.options);
  assert.deepEqual(await entriesAt(f.manifest), [existing]);
});
