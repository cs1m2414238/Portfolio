# Adding certificates (owner only)

There is no public upload button or upload API. Only someone with access to your local project folder can import files; website visitors cannot run the importer. Its scripts are excluded from Firebase Hosting.

## Drop files and see cards appear locally

From the portfolio project folder, run:

```powershell
npm run certificates:watch
```

Keep that terminal open. Drop certificate PDFs, PNGs, JPGs, JPEGs, WebP or AVIF images directly into this folder (`assets/certificates/`). New cards appear in the local portfolio within a few seconds; PDF previews may take longer. Stop the watcher with Ctrl+C. Start it again when you next work on certificates.

If you do not want to keep a watcher running, import everything once:

```powershell
npm run certificates:sync
```

New titles come from filenames. The importer does not invent issuers, issue dates, or verification links. It preserves existing entries and any details you edit manually. Newly imported certificates appear first; existing entries keep their relative order.

## Publishing remains manual

```powershell
firebase deploy --only hosting
```

The Firebase predeploy hook runs the importer automatically before publishing. Dropping files or starting the watcher never deploys anything. The live website only changes after a deployment.

Only place certificates you intend to publish in this folder. Supported files here are included when you deploy, even if a metadata field is missing.

## Optional certificate details

You can refine titles, issuers, dates, and verification links in `certificates.json`. These edits are preserved on later imports. For online-only credentials, add an entry manually using the template below.

```json
[
  {
    "title": "Your certificate title",
    "issuer": "Issuing organization",
    "issued": "2026-11",
    "file": "assets/certificates/your-certificate.pdf",
    "thumbnail": "assets/certificates/your-preview.jpg",
    "credentialUrl": "https://issuer.example/your-credential"
  }
]
```

This is a template, not an earned credential. Replace every example value with your real details.

- `title` and at least one of `file` or `credentialUrl` are required.
- `issuer`, `issued`, `thumbnail`, and the second link are optional.
- `issued` accepts `YYYY-MM` or `YYYY-MM-DD`.
- Paths are relative to the portfolio root, not this JSON file.
- A JPG, PNG, WebP, or AVIF certificate image can also be used directly as `file`.
- PDF previews are generated with Poppler's `pdftoppm` when available. The importer checks PATH, `CERTIFICATE_PDFTOPPM`, and the installed Codex runtime. No cloud service or API key is needed. Without a renderer, the certificate still appears with a PDF icon and its original link; rerun the sync after a renderer is available.
- For an optional custom PDF preview, set `thumbnail` to your own image path.
- An online-only credential can use `credentialUrl` without a local file.
- Certificates appear in the order entered. Put the newest or most relevant ones first.
- The importer adds `autoImported: true` to new entries; this is not displayed to visitors.
- Use a new filename when replacing a certificate so its preview is re-imported.
- The importer never deletes your original files or manually maintained entries. To remove a certificate, move its file out of this folder and remove its JSON entry. A file left here will be imported again.
- Local previews check for list changes automatically. The public website does not run this timer.
