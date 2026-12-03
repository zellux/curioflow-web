import { Readability } from "@mozilla/readability";
import { JSDOM } from "jsdom";
import { maxPdfUploadBytes } from "../../entitlement-limits.ts";
import { fetchBytesWithPolicy, fetchTextWithPolicy, OutboundHttpError, type OutboundHttpClient } from "../../outbound-http.ts";
import {
  ArticleExtractionError,
  BROWSER_USER_AGENT,
  CRAWLER_USER_AGENT,
  FETCH_TIMEOUT_MS,
  firstArticleTitle,
  getFirstMeta,
  getMeta,
  normalizeWhitespace,
  pageArticleTitle,
  parsePublishedTime,
  summaryFromText,
  type ArticleExtraction,
  type ArticleOrPdfExtraction,
  type HtmlFetchResult,
  type LinkedPdfExtraction,
  type SiteExtractor
} from "./common.ts";
import { siteExtractorForUrl } from "./sites/index.ts";

export {
  ArticleExtractionError,
  type ArticleExtraction,
  type ArticleOrPdfExtraction,
  type HtmlFetchResult,
  type LinkedPdfExtraction
} from "./common.ts";
export { extractThreadsPostFromDocument } from "./sites/threads.ts";
export { extractTwitterSyndicationArticle, twitterArticleHtml, twitterNoteTweetHtml } from "./sites/twitter.ts";
export { extractWeChatArticleFromDocument, isWeChatArticleUrl } from "./sites/wechat.ts";

const PDF_SIGNATURE = "%PDF-";
const PDF_SIGNATURE_BYTES = new TextEncoder().encode(PDF_SIGNATURE);

type ArticleMathInfo = {
  hasMath: boolean;
  sources: string[];
};

const MAX_HTML_BYTES = 4_000_000;

function mathPlaceholder(document: Document, tex: string, displayMode: boolean) {
  const span = document.createElement("span");
  span.className = displayMode ? "curioflow-math-source curioflow-math-source--display" : "curioflow-math-source";
  span.textContent = displayMode ? `\\[${tex.trim()}\\]` : `\\(${tex.trim()}\\)`;
  return span;
}

export function normalizeArticleMath(document: Document): ArticleMathInfo {
  const sources = new Set<string>();
  const rawText = document.body?.textContent ?? "";

  if (/\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\]|\$\$[\s\S]+?\$\$/.test(rawText)) {
    sources.add("tex-delimiters");
  }
  if (document.querySelector(".katex, .katex-display")) sources.add("katex");
  if (document.querySelector("mjx-container, .MathJax, .MathJax_Display")) sources.add("mathjax");
  if (document.querySelector("math")) sources.add("mathml");

  for (const script of Array.from(document.querySelectorAll<HTMLScriptElement>("script[type^='math/tex']"))) {
    const tex = script.textContent?.trim();
    if (!tex) continue;

    sources.add("mathjax-tex-script");
    const displayMode = /mode\s*=\s*display/i.test(script.type);
    script.replaceWith(mathPlaceholder(document, tex, displayMode));
  }

  for (const annotation of Array.from(document.querySelectorAll("annotation[encoding='application/x-tex']"))) {
    const tex = annotation.textContent?.trim();
    const math = annotation.closest("math");
    const renderedContainer = annotation.closest(".katex-display, .katex, mjx-container, .MathJax, .MathJax_Display");
    const target = renderedContainer ?? math;
    if (!tex || !target || !target.isConnected) continue;

    const displayMode = Boolean(annotation.closest(".katex-display")) || math?.getAttribute("display") === "block";
    target.replaceWith(mathPlaceholder(document, tex, displayMode));
  }

  return {
    hasMath: sources.size > 0,
    sources: Array.from(sources).sort()
  };
}

function metadataWithMath(metadata: Record<string, unknown>, math: ArticleMathInfo) {
  if (!math.hasMath) return metadata;
  return {
    ...metadata,
    hasMath: true,
    mathSources: math.sources
  };
}


function findJsonLdDate(value: unknown, keys: string[]): Date | null {
  if (!value) return null;

  if (Array.isArray(value)) {
    for (const item of value) {
      const date = findJsonLdDate(item, keys);
      if (date) return date;
    }
    return null;
  }

  if (typeof value !== "object") return null;
  const record = value as Record<string, unknown>;

  for (const key of keys) {
    const date = parsePublishedTime(record[key]);
    if (date) return date;
  }

  return findJsonLdDate(record["@graph"], keys);
}

function getJsonLdPublishedTime(document: Document) {
  const scripts = Array.from(document.querySelectorAll<HTMLScriptElement>("script[type='application/ld+json']"));
  const publishedKeys = ["datePublished", "dateCreated", "uploadDate"];
  const modifiedKeys = ["dateModified"];

  for (const script of scripts) {
    try {
      const parsed = JSON.parse(script.textContent ?? "") as unknown;
      const date = findJsonLdDate(parsed, publishedKeys);
      if (date) return date;
    } catch {
      continue;
    }
  }

  for (const script of scripts) {
    try {
      const parsed = JSON.parse(script.textContent ?? "") as unknown;
      const date = findJsonLdDate(parsed, modifiedKeys);
      if (date) return date;
    } catch {
      continue;
    }
  }

  return null;
}

function getTimeElementPublishedTime(document: Document) {
  const selectors = [
    "time[itemprop='datePublished'][datetime]",
    "[itemprop='datePublished'][content]",
    "article time[datetime]",
    "time[datetime]"
  ];

  for (const selector of selectors) {
    const element = document.querySelector<HTMLElement>(selector);
    const value = element?.getAttribute("datetime") ?? element?.getAttribute("content") ?? element?.textContent;
    const date = parsePublishedTime(value);
    if (date) return date;
  }

  return null;
}

function getPublishedTime(document: Document, readabilityDate: unknown) {
  return (
    parsePublishedTime(readabilityDate) ??
    parsePublishedTime(
      getFirstMeta(document, [
        "meta[property='article:published_time']",
        "meta[property='og:published_time']",
        "meta[property='datePublished']",
        "meta[name='date']",
        "meta[name='pubdate']",
        "meta[name='publishdate']",
        "meta[name='publish_date']",
        "meta[name='published-date']",
        "meta[name='parsely-pub-date']",
        "meta[name='sailthru.date']",
        "meta[name='citation_publication_date']",
        "meta[name='DC.date.issued']",
        "meta[name='dc.date']",
        "meta[itemprop='datePublished']"
      ])
    ) ??
    getJsonLdPublishedTime(document) ??
    getTimeElementPublishedTime(document) ??
    parsePublishedTime(
      getFirstMeta(document, [
        "meta[property='article:modified_time']",
        "meta[name='lastmod']",
        "meta[name='last-modified']",
        "meta[itemprop='dateModified']"
      ])
    )
  );
}

export function articleFetchHeadersForUrl(rawUrl: string): Record<string, string> {
  const acceptLanguage = siteExtractorForUrl(rawUrl)?.fetchOptions?.acceptLanguage ?? "en-US,en;q=0.9";

  return {
    "accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
    "accept-language": acceptLanguage,
    "cache-control": "no-cache",
    "pragma": "no-cache",
    "sec-fetch-dest": "document",
    "sec-fetch-mode": "navigate",
    "sec-fetch-site": "none",
    "sec-fetch-user": "?1",
    "upgrade-insecure-requests": "1",
    "user-agent": BROWSER_USER_AGENT
  };
}

/** Content headers for the browser-impersonating client, which supplies Chrome's own UA and fetch metadata. */
export function articleImpersonationFetchHeadersForUrl(rawUrl: string): Record<string, string> {
  const browserHeaders = articleFetchHeadersForUrl(rawUrl);
  return {
    "accept": browserHeaders.accept,
    "accept-language": browserHeaders["accept-language"]
  };
}

/** Headers for the last retry as an openly identified crawler; see CRAWLER_USER_AGENT. */
export function articleCrawlerFetchHeadersForUrl(rawUrl: string): Record<string, string> {
  return { ...articleImpersonationFetchHeadersForUrl(rawUrl), "user-agent": CRAWLER_USER_AGENT };
}

export type ArticleFetchAttempt = {
  name: "browser-headers" | "browser-impersonation" | "crawler";
  client: OutboundHttpClient;
  headers: Record<string, string>;
};

/** Time one attempt may take: FETCH_TIMEOUT_MS, or less when the shared budget is nearly spent. */
export type ArticleFetchRequest = ArticleFetchAttempt & { timeoutMs: number };

/** Shared deadline for all attempts of one article fetch, so retries cannot multiply the wait. */
export const ARTICLE_FETCH_BUDGET_MS = 15000;

export function articleFetchAttemptsForUrl(rawUrl: string): ArticleFetchAttempt[] {
  return [
    { name: "browser-headers", client: "node", headers: articleFetchHeadersForUrl(rawUrl) },
    // Real Chrome TLS/HTTP2 fingerprint for bot protection that rejects Node's (Cloudflare and similar).
    { name: "browser-impersonation", client: "browser-impersonation", headers: articleImpersonationFetchHeadersForUrl(rawUrl) },
    // Some sites block anything that looks like an unknown browser but allow identified crawlers.
    { name: "crawler", client: "node", headers: articleCrawlerFetchHeadersForUrl(rawUrl) }
  ];
}

/** A retry with less time than this left would likely only time out. */
const MIN_RETRY_TIME_MS = 1000;

/** Statuses Cloudflare-style bot protection uses for challenge pages. */
const BOT_CHALLENGE_STATUSES = new Set([403, 503]);

function isBotChallenge(error: unknown) {
  return error instanceof OutboundHttpError && BOT_CHALLENGE_STATUSES.has(error.status ?? 0);
}

/**
 * Tries each article fetch attempt in order, moving on only when the site answers with a
 * bot-protection status (or the impersonating client fails to run). Each attempt gets at most
 * FETCH_TIMEOUT_MS and all of them share ARTICLE_FETCH_BUDGET_MS. Other failures, a spent budget,
 * and a final failure of every attempt surface the first attempt's error.
 */
export async function fetchWithCrawlerFallback<T>(
  url: string,
  fetchWith: (request: ArticleFetchRequest) => Promise<T>,
  attempts: ArticleFetchAttempt[] = articleFetchAttemptsForUrl(url),
  budgetMs = ARTICLE_FETCH_BUDGET_MS
): Promise<T> {
  const deadline = Date.now() + budgetMs;
  let firstError: unknown = null;
  for (const attempt of attempts) {
    const remainingMs = deadline - Date.now();
    if (firstError !== null && remainingMs < MIN_RETRY_TIME_MS) break;
    try {
      return await fetchWith({ ...attempt, timeoutMs: Math.min(FETCH_TIMEOUT_MS, remainingMs) });
    } catch (error) {
      if (firstError === null) {
        firstError = error;
        if (!isBotChallenge(error)) throw error;
      }
    }
  }
  throw firstError;
}

export function maxHtmlBytesForUrl(rawUrl: string) {
  return siteExtractorForUrl(rawUrl)?.fetchOptions?.maxHtmlBytes ?? MAX_HTML_BYTES;
}

function fetchProfileForUrl(rawUrl: string) {
  return siteExtractorForUrl(rawUrl)?.fetchOptions?.fetchProfile ?? "browser-navigation";
}

function hasPdfSignature(bytes: Uint8Array) {
  if (bytes.byteLength < PDF_SIGNATURE_BYTES.length) return false;
  for (let index = 0; index < PDF_SIGNATURE_BYTES.length; index += 1) {
    if (bytes[index] !== PDF_SIGNATURE_BYTES[index]) return false;
  }
  return true;
}

function pdfFilenameFromUrl(finalUrl: string) {
  const path = new URL(finalUrl).pathname;
  const filename = path.split("/").pop() || "Untitled.pdf";
  let decodedName = filename;
  try {
    decodedName = decodeURIComponent(filename);
  } catch {
    // Use the URL segment as written if it cannot be decoded.
  }
  return decodedName.toLowerCase().endsWith(".pdf") ? decodedName : `${decodedName}.pdf`;
}

async function fetchHtml(url: string): Promise<HtmlFetchResult> {
  const response = await fetchWithCrawlerFallback(url, ({ client, headers, timeoutMs }) => fetchTextWithPolicy(url, {
    acceptedContentTypes: ["text/html", "application/xhtml"],
    client,
    headers,
    maxBytes: maxHtmlBytesForUrl(url),
    timeoutMs
  }));
  return {
    html: response.text,
    finalUrl: response.finalUrl,
    contentType: response.contentType,
    fetchProfile: fetchProfileForUrl(url)
  };
}

async function fetchHtmlOrPdf(url: string): Promise<{ kind: "html"; fetched: HtmlFetchResult } | LinkedPdfExtraction> {
  const response = await fetchWithCrawlerFallback(url, ({ client, headers, timeoutMs }) => fetchBytesWithPolicy(url, {
    acceptedBodyPrefixes: [{ prefix: PDF_SIGNATURE, maxBytes: maxPdfUploadBytes() }],
    acceptedContentTypes: ["text/html", "application/xhtml"],
    client,
    headers,
    maxBytes: maxHtmlBytesForUrl(url),
    timeoutMs
  }));
  if (hasPdfSignature(response.bytes)) {
    return {
      kind: "pdf",
      bytes: response.bytes,
      finalUrl: response.finalUrl,
      filename: pdfFilenameFromUrl(response.finalUrl)
    };
  }
  return {
    kind: "html",
    fetched: {
      html: new TextDecoder().decode(response.bytes),
      finalUrl: response.finalUrl,
      contentType: response.contentType,
      fetchProfile: fetchProfileForUrl(url)
    }
  };
}

/**
 * Runs the site's API extractor, if any. Returns the extraction, or the error to surface if the
 * generic page fetch also fails without a more specific reason.
 */
async function extractWithoutPage(site: SiteExtractor | null, url: string) {
  if (!site?.extractWithoutPage) return { extraction: null, error: null };
  try {
    return { extraction: await site.extractWithoutPage(url), error: null };
  } catch (error) {
    return { extraction: null, error };
  }
}

function preferSpecificError(error: unknown, siteError: unknown): never {
  if (error instanceof ArticleExtractionError && error.articleTitle) throw error;
  if (siteError instanceof ArticleExtractionError && siteError.articleTitle) throw siteError;
  throw error;
}

export async function extractArticleOrPdf(url: string): Promise<ArticleOrPdfExtraction> {
  const { extraction, error: siteError } = await extractWithoutPage(siteExtractorForUrl(url), url);
  if (extraction) return { kind: "article", ...extraction };

  try {
    const fetched = await fetchHtmlOrPdf(url);
    if (fetched.kind === "pdf") return fetched;
    return { kind: "article", ...extractArticleFromHtml(fetched.fetched) };
  } catch (error) {
    preferSpecificError(error, siteError);
  }
}

export async function extractArticleWithReadability(url: string): Promise<ArticleExtraction> {
  const { extraction, error: siteError } = await extractWithoutPage(siteExtractorForUrl(url), url);
  if (extraction) return extraction;

  try {
    return extractArticleFromHtml(await fetchHtml(url));
  } catch (error) {
    preferSpecificError(error, siteError);
  }
}

export function extractArticleFromHtml(fetched: HtmlFetchResult): ArticleExtraction {
  const dom = new JSDOM(fetched.html, {
    url: fetched.finalUrl,
    contentType: "text/html"
  });

  const document = dom.window.document;
  const math = normalizeArticleMath(document);
  const siteExtraction = siteExtractorForUrl(fetched.finalUrl)?.extractFromDocument?.(document, fetched);
  if (siteExtraction) {
    return {
      ...siteExtraction,
      metadata: metadataWithMath(siteExtraction.metadata, math)
    };
  }

  const reader = new Readability(document.cloneNode(true) as Document, {
    charThreshold: 250
  });
  const article = reader.parse();
  const metadataTitle = pageArticleTitle(document);
  const readerTitle = firstArticleTitle(document, article?.title);

  if (!article?.textContent?.trim()) {
    throw new ArticleExtractionError("Readability could not find article text", metadataTitle);
  }

  const text = normalizeWhitespace(article.textContent);
  if (text.length < 250) {
    throw new ArticleExtractionError("Extracted article text is too short", metadataTitle ?? readerTitle);
  }

  const publishedTime = getPublishedTime(document, article.publishedTime);
  const language = article.lang || document.documentElement.lang || null;
  const title = readerTitle ?? metadataTitle;

  return {
    title,
    author: article.byline?.trim() || getMeta(document, "meta[name='author']"),
    publishedAt: publishedTime,
    language,
    text,
    contentHtml: article.content || null,
    parserVersion: "readability-jsdom-v1",
    metadata: metadataWithMath({
      extractor: "readability",
      extractionScope: "full_text",
      finalUrl: fetched.finalUrl,
      contentType: fetched.contentType,
      fetchProfile: fetched.fetchProfile,
      excerpt: article.excerpt,
      summary: {
        ...summaryFromText(text, article.excerpt),
        language,
        source: "extractor"
      },
      siteName: article.siteName,
      length: article.length,
      fetchedAt: new Date().toISOString()
    }, math)
  };
}
