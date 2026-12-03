export type ArticleExtraction = {
  title: string | null;
  author: string | null;
  publishedAt: Date | null;
  language: string | null;
  text: string;
  contentHtml: string | null;
  metadata: Record<string, unknown>;
  parserVersion: string;
};

export type LinkedPdfExtraction = {
  kind: "pdf";
  bytes: Uint8Array;
  finalUrl: string;
  filename: string;
};

export type ArticleOrPdfExtraction =
  | ({ kind: "article" } & ArticleExtraction)
  | LinkedPdfExtraction;

export const FETCH_TIMEOUT_MS = 10000;
export const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
/**
 * Honest crawler identity. Bot-protection layers such as Cloudflare compare the claimed browser
 * against the client's TLS fingerprint, so Node's fetch posing as Chrome can get a challenge page
 * (HTTP 403) where an openly identified crawler is allowed through (seen on gizmodo.com).
 */
export const CRAWLER_USER_AGENT = "CurioflowBot/0.1 (+https://curioflow.net)";

export class ArticleExtractionError extends Error {
  readonly articleTitle: string | null;

  constructor(message: string, articleTitle: string | null = null) {
    super(message);
    this.name = "ArticleExtractionError";
    this.articleTitle = articleTitle;
  }
}

export function parsePublishedTime(value: unknown) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const raw = String(value).trim();
  if (!raw) return null;

  if (/^\d{10,13}$/.test(raw)) {
    const numeric = Number(raw);
    const date = new Date(raw.length === 10 ? numeric * 1000 : numeric);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function normalizeWhitespace(text: string) {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const BLOCK_TEXT_TAGS = new Set([
  "ARTICLE",
  "ASIDE",
  "BLOCKQUOTE",
  "DD",
  "DIV",
  "DL",
  "DT",
  "FIGCAPTION",
  "FIGURE",
  "FOOTER",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "HEADER",
  "LI",
  "MAIN",
  "OL",
  "P",
  "PRE",
  "SECTION",
  "TABLE",
  "TBODY",
  "TD",
  "TH",
  "THEAD",
  "TR",
  "UL"
]);

export function textFromNode(node: Node): string {
  if (node.nodeType === node.TEXT_NODE) return node.textContent ?? "";

  if (node.nodeType !== node.ELEMENT_NODE) {
    return Array.from(node.childNodes).map(textFromNode).join("");
  }

  const element = node as Element;
  if (element.tagName === "BR") return "\n";

  const childText = Array.from(element.childNodes).map(textFromNode).join("");
  return BLOCK_TEXT_TAGS.has(element.tagName) ? `${childText}\n\n` : childText;
}

export function textFromElement(element: Element) {
  return normalizeWhitespace(textFromNode(element));
}

export function summaryFromText(text: string, excerpt?: string | null) {
  const paragraphs = text.split(/\n{2,}/).map((paragraph) => paragraph.replace(/\s+/g, " ").trim()).filter(Boolean);
  const overview = (excerpt?.trim() || paragraphs[0] || text).replace(/\s+/g, " ").slice(0, 240);
  const points = paragraphs.slice(1, 4).map((paragraph) => paragraph.slice(0, 180));

  return { overview, points };
}

export function escapeHtml(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function contentHtmlFromText(text: string) {
  return text
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, "<br>")}</p>`)
    .join("");
}


export function getMeta(document: Document, selector: string) {
  return document.querySelector<HTMLMetaElement>(selector)?.content?.trim() || null;
}

export function getFirstMeta(document: Document, selectors: string[]) {
  for (const selector of selectors) {
    const value = getMeta(document, selector);
    if (value) return value;
  }

  return null;
}

export function firstArticleTitle(document: Document, ...titles: (string | null | undefined)[]) {
  const pathId = new URL(document.URL).pathname.match(/\/(\d+)\/?$/)?.[1];
  return titles.map(title => title?.trim()).find(title => title && title !== pathId) ?? null;
}

export function pageArticleTitle(document: Document) {
  return firstArticleTitle(
    document,
    getMeta(document, "meta[property='og:title']"),
    getMeta(document, "meta[name='twitter:title']"),
    firstText(document, ["article h1"]),
    document.title
  );
}


export type HtmlFetchResult = {
  html: string;
  finalUrl: string;
  contentType: string;
  fetchProfile: string;
};

export type SiteFetchOptions = {
  acceptLanguage?: string;
  maxHtmlBytes?: number;
  fetchProfile?: string;
};

/**
 * Site-specific extraction hooks. `article.ts` picks the first registered extractor whose
 * `matches` accepts the requested URL (for `fetchOptions` and `extractWithoutPage`) or the
 * final fetched URL (for `extractFromDocument`). Hooks return null to fall through to the
 * generic Readability path, or throw ArticleExtractionError to fail with a site-specific reason.
 */
export type SiteExtractor = {
  id: string;
  matches(url: URL): boolean;
  fetchOptions?: SiteFetchOptions;
  /** Extract through a site API instead of fetching the page HTML. */
  extractWithoutPage?(url: string): Promise<ArticleExtraction | null>;
  /** Extract from the fetched page after math normalization. */
  extractFromDocument?(document: Document, fetched: HtmlFetchResult): ArticleExtraction | null;
};

export function firstText(document: Document, selectors: string[]) {
  for (const selector of selectors) {
    const text = document.querySelector(selector)?.textContent?.replace(/\s+/g, " ").trim();
    if (text) return text;
  }

  return null;
}

export function stringValue(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
