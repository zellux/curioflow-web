# Static reading archive (GitHub Pages)

This directory contains an optional, read-only public reading archive that can be
published with GitHub Pages. It is additive: the Docker/Next.js application keeps
working unchanged, and this mode does not require a database or server process.

```sh
node scripts/build-static-archive.mjs   # writes _site/
```

The build copies these pages and their JSON, reuses the application stylesheets in
`src/app/*.css`, the self-hosted fonts in `public/fonts/`, and the Curioflow logo.
`docs/assets/archive.css` only contains wrapper rules specific to this mode.

## Data

- `data/library.json` — manual reading list, same schema as the application export.
- `articles/index.json` — metadata for saved web pages.
- `articles/<12-hex-id>.json` — Markdown text for each saved web page.

The archive never writes from the browser. Saving a page goes through
`capture-service/`, which commits JSON to the configured repository. Read state and
deletion go through `archive-admin/`, which is protected by Cloudflare Access and
writes the same JSON files. See those directories for setup.

## Pages workflow

`.github/workflows/deploy-pages.yml` builds `_site/` and publishes it when `docs/**`,
the reused stylesheets/fonts, or the build script changes. Configure **Settings →
Pages → Build and deployment → GitHub Actions** for the repository.

## Scope

Public visitors get the library, search, filters, and article pages. The signed-in
owner gets “mark read/unread” and “delete” on an opened article. Feed fetching,
summaries, translation, PDFs, and background ingestion remain features of the
Docker application; this static mode intentionally only presents JSON that has
already been saved.
