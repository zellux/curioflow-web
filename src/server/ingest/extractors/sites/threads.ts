import {
  ArticleExtractionError,
  escapeHtml,
  getMeta,
  normalizeWhitespace,
  pageArticleTitle,
  parsePublishedTime,
  stringValue,
  summaryFromText,
  type ArticleExtraction,
  type HtmlFetchResult,
  type SiteExtractor
} from "../common.ts";

// Threads server-renders post data into Relay JSON payloads (`<script type="application/json">`).
// The page DOM itself is mostly an app shell, so Readability only sees UI chrome. This extractor
// reads the post, the author's own thread continuation, long-text attachments and media from
// that JSON, and skips replies from other people and recommended posts.

type JsonRecord = Record<string, unknown>;

type ThreadsFragment = {
  fragment_type?: unknown;
  plaintext?: unknown;
  styling_info?: {
    is_bold?: unknown;
    is_italic?: unknown;
    is_underline?: unknown;
    is_strikethrough?: unknown;
  } | null;
  mention_fragment?: { mentioned_user?: { username?: unknown } | null } | null;
  link_fragment?: { uri?: unknown } | null;
};

type ThreadsRenderedText = {
  html: string;
  text: string;
};

const THREADS_HOSTS = new Set(["threads.com", "threads.net"]);
const THREADS_ORIGIN = "https://www.threads.com";

function isThreadsHost(url: URL) {
  return THREADS_HOSTS.has(url.hostname.replace(/^www\./, "").toLowerCase());
}

export function threadsPostCodeFromUrl(url: URL) {
  if (!isThreadsHost(url)) return null;
  return url.pathname.match(/^\/(?:@[^/]+\/post|t)\/([A-Za-z0-9_-]+)\/?/)?.[1] ?? null;
}

function record(value: unknown): JsonRecord | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : null;
}

function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function walkJson(value: unknown, visit: (node: JsonRecord) => boolean | void): boolean {
  if (Array.isArray(value)) return value.some((item) => walkJson(item, visit));
  const node = record(value);
  if (!node) return false;
  if (visit(node)) return true;
  return Object.values(node).some((child) => walkJson(child, visit));
}

function embeddedJsonPayloads(document: Document, needles: string[]) {
  const payloads: unknown[] = [];
  for (const script of Array.from(document.querySelectorAll("script[type='application/json']"))) {
    const source = script.textContent ?? "";
    if (!needles.some((needle) => source.includes(needle))) continue;
    try {
      payloads.push(JSON.parse(source));
    } catch {
      continue;
    }
  }
  return payloads;
}

function isPost(node: JsonRecord) {
  return typeof node.code === "string" && "caption" in node && Boolean(record(node.user));
}

function findMainPost(payloads: unknown[], code: string) {
  let found: JsonRecord | null = null;
  for (const payload of payloads) {
    if (walkJson(payload, (node) => {
      if (node.code === code && isPost(node)) {
        found = node;
        return true;
      }
    })) break;
  }
  return found as JsonRecord | null;
}

function postAppInfo(post: JsonRecord) {
  return record(post.text_post_app_info) ?? {};
}

function postUsername(post: JsonRecord) {
  return stringValue(record(post.user)?.username);
}

function findSelfThreadPosts(payloads: unknown[], mainPost: JsonRecord) {
  const appInfoId = stringValue(postAppInfo(mainPost).id);
  const username = postUsername(mainPost);
  if (!appInfoId || !username) return [];

  let container: JsonRecord | null = null;
  for (const payload of payloads) {
    if (walkJson(payload, (node) => {
      if (node.id === appInfoId && record(node.self_thread)) {
        container = node;
        return true;
      }
    })) break;
  }

  const edges = array(record(record((container as JsonRecord | null)?.self_thread)?.posts)?.edges);
  return edges
    .map((edge) => record(record(edge)?.node))
    .filter((node): node is JsonRecord => Boolean(node && isPost(node) && postUsername(node) === username && node.code !== mainPost.code));
}

function threadsProfileUrl(username: string) {
  return `${THREADS_ORIGIN}/@${encodeURIComponent(username)}`;
}

function unwrapThreadsRedirect(rawUrl: string | null) {
  if (!rawUrl) return null;
  try {
    const url = new URL(rawUrl);
    if (url.hostname === "l.threads.com" || url.hostname === "l.threads.net") {
      return url.searchParams.get("u") || rawUrl;
    }
    return rawUrl;
  } catch {
    return null;
  }
}

function safeHttpUrl(rawUrl: string | null) {
  if (!rawUrl) return null;
  try {
    const url = new URL(rawUrl);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function styledInlineHtml(text: string, fragment: ThreadsFragment) {
  const styling = fragment.styling_info;
  let html = escapeHtml(text);
  if (!html.trim() || !styling) return html;
  if (styling.is_strikethrough === true) html = `<s>${html}</s>`;
  if (styling.is_underline === true) html = `<u>${html}</u>`;
  if (styling.is_italic === true) html = `<em>${html}</em>`;
  if (styling.is_bold === true) html = `<strong>${html}</strong>`;
  return html;
}

function fragmentInlineHtml(fragment: ThreadsFragment, text: string) {
  const mentioned = stringValue(fragment.mention_fragment?.mentioned_user?.username);
  if (fragment.fragment_type === "mention" && mentioned) {
    return `<a href="${escapeHtml(threadsProfileUrl(mentioned))}">${escapeHtml(text)}</a>`;
  }

  const uri = safeHttpUrl(unwrapThreadsRedirect(stringValue(fragment.link_fragment?.uri)));
  if (fragment.fragment_type === "link" && uri) {
    return `<a href="${escapeHtml(uri)}">${escapeHtml(text)}</a>`;
  }

  // Styled spans can cross paragraph breaks; wrap each line separately so the paragraph split
  // below never cuts through an open tag.
  return text.split("\n").map((line) => styledInlineHtml(line, fragment)).join("\n");
}

function paragraphsHtml(inlineHtml: string) {
  return inlineHtml
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => {
      // Long-text attachments express section headings as a bold-only paragraph.
      const heading = paragraph.match(/^<strong>([^<]+)<\/strong>$/)?.[1];
      if (heading && heading.length <= 120) return `<h3>${heading}</h3>`;
      return `<p>${paragraph.replace(/\n/g, "<br>")}</p>`;
    })
    .join("");
}

function renderFragments(value: unknown): ThreadsRenderedText | null {
  const fragments = array(record(value)?.fragments)
    .map((fragment) => record(fragment) as ThreadsFragment | null)
    .filter((fragment): fragment is ThreadsFragment => Boolean(fragment && typeof fragment.plaintext === "string"));
  if (!fragments.length) return null;

  const text = normalizeWhitespace(fragments.map((fragment) => fragment.plaintext as string).join(""));
  if (!text) return null;
  const inlineHtml = fragments.map((fragment) => fragmentInlineHtml(fragment, fragment.plaintext as string)).join("");
  return { html: paragraphsHtml(inlineHtml), text };
}

function renderPlainText(value: string | null): ThreadsRenderedText | null {
  const text = value ? normalizeWhitespace(value) : "";
  if (!text) return null;
  return { html: paragraphsHtml(escapeHtml(text)), text };
}

function postBody(post: JsonRecord) {
  return renderFragments(postAppInfo(post).text_fragments) ?? renderPlainText(stringValue(record(post.caption)?.text));
}

function longTextAttachment(post: JsonRecord): ThreadsRenderedText | null {
  const snippet = record(postAppInfo(post).snippet_attachment_info);
  if (!snippet) return null;
  const body = renderFragments(snippet.text_fragments);
  const title = stringValue(snippet.title);
  if (!body && !title) return null;
  return {
    html: `${title ? `<h2>${escapeHtml(title)}</h2>` : ""}${body?.html ?? ""}`,
    text: normalizeWhitespace([title, body?.text].filter(Boolean).join("\n\n"))
  };
}

function largestImageUrl(media: JsonRecord) {
  const candidates = array(record(media.image_versions2)?.candidates)
    .map(record)
    .filter((candidate): candidate is JsonRecord => Boolean(candidate && typeof candidate.url === "string"));
  const best = candidates.reduce<JsonRecord | null>(
    (largest, candidate) => (!largest || Number(candidate.width ?? 0) > Number(largest.width ?? 0) ? candidate : largest),
    null
  );
  return safeHttpUrl(stringValue(best?.url));
}

function mediaFigureHtml(media: JsonRecord, postUrl: string) {
  const src = largestImageUrl(media);
  if (!src) return null;
  const alt = stringValue(media.accessibility_caption) ?? "";
  const image = `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="lazy">`;
  if (array(media.video_versions).length) {
    return `<figure><a href="${escapeHtml(postUrl)}">${image}</a><figcaption>Video · <a href="${escapeHtml(postUrl)}">Watch on Threads</a></figcaption></figure>`;
  }
  return `<figure>${image}</figure>`;
}

function postMediaHtml(post: JsonRecord, postUrl: string) {
  const carousel = array(post.carousel_media).map(record).filter((item): item is JsonRecord => Boolean(item));
  const items = carousel.length ? carousel : [post];
  return items.map((item) => mediaFigureHtml(item, postUrl)).filter(Boolean).join("");
}

function linkPreviewHtml(post: JsonRecord) {
  const preview = record(postAppInfo(post).link_preview_attachment);
  const url = safeHttpUrl(unwrapThreadsRedirect(stringValue(preview?.url)));
  if (!preview || !url) return { html: "", text: "" };
  const title = stringValue(preview.title) ?? url;
  const displayUrl = stringValue(preview.display_url);
  return {
    html: `<p><a href="${escapeHtml(url)}">${escapeHtml(title)}</a>${displayUrl ? ` (${escapeHtml(displayUrl)})` : ""}</p>`,
    text: `${title}: ${url}`
  };
}

function postUrlFor(post: JsonRecord, fallback: string) {
  const username = postUsername(post);
  const code = stringValue(post.code);
  return username && code ? `${THREADS_ORIGIN}/@${encodeURIComponent(username)}/post/${encodeURIComponent(code)}` : fallback;
}

function quotedPostHtml(post: JsonRecord) {
  const quoted = record(record(postAppInfo(post).share_info)?.quoted_post);
  if (!quoted || !isPost(quoted)) return { html: "", text: "" };
  const username = postUsername(quoted);
  const body = postBody(quoted);
  const quotedUrl = postUrlFor(quoted, THREADS_ORIGIN);
  const attribution = username ? `<p><a href="${escapeHtml(quotedUrl)}">@${escapeHtml(username)}</a></p>` : "";
  return {
    html: `<blockquote>${attribution}${body?.html ?? ""}${postMediaHtml(quoted, quotedUrl)}</blockquote>`,
    text: normalizeWhitespace([username ? `Quoting @${username}` : "Quoted post", body?.text].filter(Boolean).join("\n\n"))
  };
}

function renderPost(post: JsonRecord, fallbackUrl: string): ThreadsRenderedText {
  const postUrl = postUrlFor(post, fallbackUrl);
  const body = postBody(post);
  const attachment = longTextAttachment(post);
  const link = linkPreviewHtml(post);
  const quoted = quotedPostHtml(post);
  return {
    html: [body?.html, attachment?.html, postMediaHtml(post, postUrl), link.html, quoted.html].filter(Boolean).join(""),
    text: normalizeWhitespace([body?.text, attachment?.text, link.text, quoted.text].filter(Boolean).join("\n\n"))
  };
}

function threadsAuthor(post: JsonRecord) {
  const user = record(post.user);
  const username = stringValue(user?.username);
  const fullName = stringValue(user?.full_name);
  return fullName && username ? `${fullName} (@${username})` : fullName ?? (username ? `@${username}` : null);
}

function metaDescriptionExtraction(document: Document, fetched: HtmlFetchResult, code: string): ArticleExtraction | null {
  const description = getMeta(document, "meta[property='og:description']") ?? getMeta(document, "meta[name='description']");
  const text = description ? normalizeWhitespace(description) : "";
  if (!text) return null;
  const title = pageArticleTitle(document);
  return {
    title,
    author: title?.replace(/\s+on Threads$/, "") ?? null,
    publishedAt: null,
    language: null,
    text,
    contentHtml: paragraphsHtml(escapeHtml(text)),
    parserVersion: "threads-meta-v1",
    metadata: {
      extractor: "threads-meta",
      extractionScope: "post_meta_description",
      finalUrl: fetched.finalUrl,
      contentType: fetched.contentType,
      fetchProfile: fetched.fetchProfile,
      postCode: code,
      siteName: "Threads",
      summary: { ...summaryFromText(text), language: null, source: "extractor" },
      fetchedAt: new Date().toISOString()
    }
  };
}

export function extractThreadsPostFromDocument(document: Document, fetched: HtmlFetchResult): ArticleExtraction | null {
  const finalUrl = new URL(fetched.finalUrl);
  if (isThreadsHost(finalUrl) && finalUrl.searchParams.get("error") === "invalid_post") {
    throw new ArticleExtractionError("Threads post is unavailable. It may have been deleted, or the author restricted who can see it.");
  }
  const code = threadsPostCodeFromUrl(finalUrl);
  if (!code) return null;

  const payloads = embeddedJsonPayloads(document, [`"code":"${code}"`, "\"self_thread\""]);
  const mainPost = findMainPost(payloads, code);
  if (!mainPost) {
    const fallback = metaDescriptionExtraction(document, fetched, code);
    if (fallback) return fallback;
    throw new ArticleExtractionError("Threads did not include the post data. The post may be private, deleted, or behind a sign-in page.");
  }

  const postUrl = postUrlFor(mainPost, fetched.finalUrl);
  const selfThread = findSelfThreadPosts(payloads, mainPost);
  const rendered = [mainPost, ...selfThread].map((post) => renderPost(post, postUrl));
  const text = normalizeWhitespace(rendered.map((post) => post.text).filter(Boolean).join("\n\n"));
  const contentHtml = rendered.map((post) => post.html).filter(Boolean).join("<hr>");
  if (!text && !contentHtml) {
    throw new ArticleExtractionError("Threads post had no readable text or media");
  }

  const author = threadsAuthor(mainPost);
  const attachmentTitle = stringValue(record(postAppInfo(mainPost).snippet_attachment_info)?.title);
  const language = stringValue(mainPost.detected_language);
  const replyToUsername = stringValue(record(postAppInfo(mainPost).reply_to_author)?.username);

  return {
    title: attachmentTitle ?? (author ? `${author} on Threads` : pageArticleTitle(document)),
    author,
    publishedAt: parsePublishedTime(mainPost.taken_at),
    language,
    text: text || `Post by ${author ?? "a Threads user"}: ${postUrl}`,
    contentHtml: contentHtml || null,
    parserVersion: "threads-embedded-json-v1",
    metadata: {
      extractor: "threads-embedded-json",
      extractionScope: selfThread.length ? "post_self_thread" : "post",
      finalUrl: fetched.finalUrl,
      contentType: fetched.contentType,
      fetchProfile: fetched.fetchProfile,
      postCode: code,
      postUrl,
      selfThreadPostCount: selfThread.length,
      replyToUsername,
      likeCount: typeof mainPost.like_count === "number" ? mainPost.like_count : null,
      siteName: "Threads",
      summary: {
        ...summaryFromText(text),
        language,
        source: "extractor"
      },
      fetchedAt: new Date().toISOString()
    }
  };
}

export const threadsSiteExtractor: SiteExtractor = {
  id: "threads",
  matches: isThreadsHost,
  extractFromDocument: extractThreadsPostFromDocument
};
