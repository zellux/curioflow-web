#!/usr/bin/env node
// Build the optional GitHub Pages reading archive.
//
// The static archive reuses the application's existing visual system instead of
// maintaining a second stylesheet: component CSS is concatenated in the same
// order as src/app/layout.tsx, and the self-hosted reading fonts are copied next
// to it. Only the archive-specific wrapper styles live in docs/assets/archive.css.
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "docs");
const target = path.join(root, "_site");

const stylesheets = [
  "base.css",
  "app-shell.css",
  "sidebar.css",
  "feed-items.css",
  "briefing.css",
  "reader-summary.css",
  "reader-progress.css",
  "reader-notes.css",
  "highlights.css",
  "reader-article.css",
  "reader-toc.css",
  "reader-shell.css",
  "settings.css",
  "source-dialog.css",
  "shared-ui.css",
  "globals.css",
  "public-pages.css"
];

await rm(target, { recursive: true, force: true });
await cp(source, target, { recursive: true });
await mkdir(path.join(target, "assets"), { recursive: true });
await cp(path.join(root, "src/app/_assets/curioflow-logo-c13a-title.png"), path.join(target, "assets/curioflow-logo.png"));

const css = [];
for (const name of stylesheets) {
  css.push(`/* ${name} */\n${await readFile(path.join(root, "src/app", name), "utf8")}`);
}
await writeFile(path.join(target, "assets/curioflow.css"), css.join("\n"));

const fonts = path.join(target, "fonts");
await mkdir(fonts, { recursive: true });
for (const variant of ["base-ui", "reading-serif"]) {
  const cssName = `${variant}.css`;
  const text = await readFile(path.join(root, "public/fonts", cssName), "utf8");
  await writeFile(path.join(fonts, cssName), text.replaceAll("url('/fonts/", "url('./"));
  await cp(path.join(root, "public/fonts", variant), path.join(fonts, variant), { recursive: true });
}

const pages = ["index.html", "article.html", "assets/app.js", "assets/reader.js", "assets/owner.js", "data/library.json", "articles/index.json"];
for (const name of pages) await readFile(path.join(target, name));
console.log(`Static archive built at ${path.relative(root, target)} (${stylesheets.length} stylesheets, reading fonts copied).`);
