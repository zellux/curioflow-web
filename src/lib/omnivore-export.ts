import type { ImportedArticle } from "@/lib/article-import-csv";

// Omnivore's self-hosted export (packages/api/src/jobs/export.ts) is a ZIP with
// metadata_<start>_to_<end>.json batches at the root, plus content/<slug>.html|pdf
// and highlights/<slug>.md. Only the metadata batches are read here; the content
// files can make the archive hundreds of megabytes, so entries are located through
// the central directory and sliced out of the File rather than loading the whole ZIP.

export const MAX_OMNIVORE_METADATA_BYTES = 50 * 1024 * 1024;
const MAX_ARTICLES = 20000;
const METADATA_NAME = /(^|\/)metadata_[^/]*\.json$/i;

type OmnivoreItem = {
  title?: unknown;
  url?: unknown;
  state?: unknown;
  readingProgress?: unknown;
  savedAt?: unknown;
};

function isoDate(value: unknown) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

// Email newsletters have no web page; Omnivore stores them under a placeholder
// such as https://omnivore.work/no_url?q=… that cannot be fetched again.
function isPlaceholderUrl(url: string) {
  try {
    const parsed = new URL(url);
    return /(^|\.)omnivore\.(app|work)$/i.test(parsed.hostname) && parsed.pathname === "/no_url";
  } catch { return false; }
}

function toArticle(item: OmnivoreItem): ImportedArticle | null {
  const url = typeof item.url === "string" ? item.url.trim() : "";
  if (!url || isPlaceholderUrl(url)) return null;
  const title = typeof item.title === "string" && item.title.trim() ? item.title.trim() : url;
  // readingProgressBottomPercent is a 0–100 percentage.
  const percent = typeof item.readingProgress === "number" && Number.isFinite(item.readingProgress) ? item.readingProgress : 0;
  return {
    title,
    url,
    savedAt: isoDate(item.savedAt),
    archived: typeof item.state === "string" && item.state.toLowerCase() === "archived",
    progress: Math.max(0, Math.min(1, percent / 100))
  };
}

export type OmnivoreExport = { articles: ImportedArticle[]; skipped: number };

export function parseOmnivoreMetadata(json: string): OmnivoreExport {
  let parsed: unknown;
  try { parsed = JSON.parse(json.replace(/^﻿/, "")); }
  catch { throw new Error("Omnivore metadata is not valid JSON."); }
  if (!Array.isArray(parsed)) throw new Error("Omnivore metadata must be a JSON array.");
  const articles: ImportedArticle[] = [];
  for (const entry of parsed) {
    const article = entry && typeof entry === "object" ? toArticle(entry as OmnivoreItem) : null;
    if (article) articles.push(article);
  }
  return { articles, skipped: parsed.length - articles.length };
}

type ZipEntry = { name: string; method: number; compressedSize: number; size: number; localOffset: number };

async function bytes(file: Blob, start: number, end: number) {
  return new Uint8Array(await file.slice(start, end).arrayBuffer());
}

function u64(view: DataView, offset: number) {
  const value = view.getBigUint64(offset, true);
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("ZIP file is too large.");
  return Number(value);
}

async function readCentralDirectory(file: Blob): Promise<ZipEntry[]> {
  // End of central directory: 22 bytes plus an optional comment of up to 64 KB.
  const tailStart = Math.max(0, file.size - (22 + 0xffff));
  const tail = await bytes(file, tailStart, file.size);
  const tailView = new DataView(tail.buffer);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tailView.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("Not a ZIP file. Upload the Omnivore export ZIP or a metadata JSON file.");

  let count = tailView.getUint16(eocd + 10, true);
  let dirSize = tailView.getUint32(eocd + 12, true);
  let dirOffset = tailView.getUint32(eocd + 16, true);
  // ZIP64 locator sits immediately before the classic record when any field overflowed.
  if (eocd >= 20 && tailView.getUint32(eocd - 20, true) === 0x07064b50) {
    const zip64Offset = u64(tailView, eocd - 20 + 8);
    const record = new DataView((await bytes(file, zip64Offset, zip64Offset + 56)).buffer);
    if (record.getUint32(0, true) !== 0x06064b50) throw new Error("Corrupt ZIP64 directory.");
    count = u64(record, 32);
    dirSize = u64(record, 40);
    dirOffset = u64(record, 48);
  }
  if (dirOffset + dirSize > file.size) throw new Error("Corrupt ZIP directory.");

  const dir = await bytes(file, dirOffset, dirOffset + dirSize);
  const view = new DataView(dir.buffer);
  const decoder = new TextDecoder();
  const entries: ZipEntry[] = [];
  for (let p = 0, i = 0; i < count; i++) {
    if (p + 46 > dir.length || view.getUint32(p, true) !== 0x02014b50) throw new Error("Corrupt ZIP directory.");
    const method = view.getUint16(p + 10, true);
    let compressedSize = view.getUint32(p + 20, true);
    let size = view.getUint32(p + 24, true);
    const nameLength = view.getUint16(p + 28, true);
    const extraLength = view.getUint16(p + 30, true);
    const commentLength = view.getUint16(p + 32, true);
    let localOffset = view.getUint32(p + 42, true);
    const name = decoder.decode(dir.subarray(p + 46, p + 46 + nameLength));
    // ZIP64 extended info lists only the fields whose classic value is 0xFFFFFFFF, in this order.
    for (let e = p + 46 + nameLength, end = e + extraLength; e + 4 <= end;) {
      const id = view.getUint16(e, true), length = view.getUint16(e + 2, true);
      if (id === 0x0001) {
        let f = e + 4;
        if (size === 0xffffffff) { size = u64(view, f); f += 8; }
        if (compressedSize === 0xffffffff) { compressedSize = u64(view, f); f += 8; }
        if (localOffset === 0xffffffff) localOffset = u64(view, f);
      }
      e += 4 + length;
    }
    entries.push({ name, method, compressedSize, size, localOffset });
    p += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

async function readEntry(file: Blob, entry: ZipEntry) {
  const header = new DataView((await bytes(file, entry.localOffset, entry.localOffset + 30)).buffer);
  if (header.getUint32(0, true) !== 0x04034b50) throw new Error(`Corrupt ZIP entry: ${entry.name}`);
  const start = entry.localOffset + 30 + header.getUint16(26, true) + header.getUint16(28, true);
  const data = file.slice(start, start + entry.compressedSize);
  if (entry.method === 0) return data.text();
  if (entry.method !== 8) throw new Error(`Unsupported ZIP compression in ${entry.name}.`);
  return new Response(data.stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
}

/** Reads every metadata batch in an Omnivore export ZIP, or a single extracted metadata JSON file. */
export async function readOmnivoreExport(file: Blob & { name?: string }): Promise<OmnivoreExport> {
  const isJson = file.name?.toLowerCase().endsWith(".json") || file.type === "application/json";
  const result: OmnivoreExport = { articles: [], skipped: 0 };
  if (isJson) {
    if (file.size > MAX_OMNIVORE_METADATA_BYTES) throw new Error("Metadata JSON must be 50 MB or smaller.");
    Object.assign(result, parseOmnivoreMetadata(await file.text()));
  } else {
    const entries = (await readCentralDirectory(file)).filter(entry => METADATA_NAME.test(entry.name));
    if (!entries.length) throw new Error("No metadata_*.json files found. Upload the ZIP exported from Omnivore.");
    if (entries.reduce((total, entry) => total + entry.size, 0) > MAX_OMNIVORE_METADATA_BYTES) {
      throw new Error("Omnivore metadata must total 50 MB or smaller.");
    }
    // Batch names encode their cursor; keep the export's original order.
    const cursor = (name: string) => Number(/metadata_(\d+)/i.exec(name)?.[1] ?? 0);
    entries.sort((a, b) => cursor(a.name) - cursor(b.name));
    for (const entry of entries) {
      const batch = parseOmnivoreMetadata(await readEntry(file, entry));
      result.articles.push(...batch.articles);
      result.skipped += batch.skipped;
    }
  }
  if (!result.articles.length || result.articles.length > MAX_ARTICLES) {
    throw new Error("Export must contain between 1 and 20,000 web articles.");
  }
  return result;
}
