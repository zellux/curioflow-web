import { JSDOM } from "jsdom";
import { contentHtmlFromText, summaryFromText, textFromElement, type ArticleExtraction } from "@/server/ingest/extractors/common";

export const FEED_CONTENT_PARSER_VERSION = "feed-content-v1";
// Same floor as Readability extraction: shorter feed bodies are teasers, not articles.
export const FEED_CONTENT_MIN_TEXT_LENGTH = 250;
// Oversized bodies are dropped rather than truncated so a cut-off article is never shown as complete.
export const FEED_CONTENT_MAX_CHARS = 512 * 1024;

/**
 * Body text a feed entry carries in content:encoded, Atom content, description, or summary.
 * The longest candidate wins because feeds often pair a teaser with the full body.
 */
export function pickFeedEntryContent(candidates: (string | null | undefined)[]) {
  let best: string | null = null;
  for (const candidate of candidates) {
    const value = candidate?.trim();
    if (value && value.length <= FEED_CONTENT_MAX_CHARS && (!best || value.length > best.length)) best = value;
  }
  return best;
}

function looksLikeHtml(value: string) {
  return /<\/?[a-z][\w-]*(\s[^>]*)?>/i.test(value);
}

/**
 * Turns a feed entry body into a readable article when the page itself cannot be fetched.
 * Returns null when the body is too short to stand in for the article. The HTML is sanitized
 * at render time like every other extractor's output.
 */
export function extractFeedContent(
  rawContent: string | null | undefined,
  articleUrl: string,
  pageFetchError?: string | null
): ArticleExtraction | null {
  const content = rawContent?.trim();
  if (!content || content.length > FEED_CONTENT_MAX_CHARS) return null;

  const html = looksLikeHtml(content) ? content : contentHtmlFromText(content);
  const dom = new JSDOM(`<!doctype html><body>${html}</body>`, { url: articleUrl, contentType: "text/html" });
  try {
    const body = dom.window.document.body;
    body.querySelectorAll("script, style, noscript, template").forEach((element) => element.remove());
    // Feed bodies may use links relative to the article; resolve them before the HTML leaves its page context.
    body.querySelectorAll<HTMLAnchorElement>("a[href]").forEach((anchor) => {
      if (anchor.href) anchor.setAttribute("href", anchor.href);
    });

    const text = textFromElement(body);
    if (text.length < FEED_CONTENT_MIN_TEXT_LENGTH) return null;

    return {
      title: null,
      author: null,
      publishedAt: null,
      language: null,
      text,
      contentHtml: body.innerHTML,
      parserVersion: FEED_CONTENT_PARSER_VERSION,
      metadata: {
        extractor: "feed-content",
        extractionScope: "feed_content",
        finalUrl: articleUrl,
        ...(pageFetchError ? { pageFetchError } : {}),
        summary: { ...summaryFromText(text), language: null, source: "extractor" },
        fetchedAt: new Date().toISOString()
      }
    };
  } finally {
    dom.window.close();
  }
}

export function hasUsableFeedContent(rawContent: string | null | undefined, articleUrl: string) {
  return extractFeedContent(rawContent, articleUrl) !== null;
}
