import {
  ArticleExtractionError,
  firstArticleTitle,
  firstText,
  getMeta,
  pageArticleTitle,
  parsePublishedTime,
  summaryFromText,
  textFromElement,
  type ArticleExtraction,
  type HtmlFetchResult,
  type SiteExtractor
} from "../common.ts";

const WECHAT_MAX_HTML_BYTES = 16_000_000;

function isWeChatHost(url: URL) {
  return url.hostname === "mp.weixin.qq.com";
}

export function isWeChatArticleUrl(rawUrl: string) {
  try {
    return isWeChatHost(new URL(rawUrl));
  } catch {
    return false;
  }
}

function prepareWeChatContentHtml(content: Element) {
  const clone = content.cloneNode(true) as Element;

  for (const image of Array.from(clone.querySelectorAll("img"))) {
    const src = image.getAttribute("src") || image.getAttribute("data-src");
    if (src) image.setAttribute("src", src);
    if (!image.getAttribute("alt")) image.setAttribute("alt", "");
  }

  return clone.innerHTML.trim() || null;
}

export function extractWeChatArticleFromDocument(document: Document, fetched: HtmlFetchResult): ArticleExtraction | null {
  if (!isWeChatArticleUrl(fetched.finalUrl)) return null;

  const title = firstArticleTitle(document, firstText(document, ["#activity-name"])) ?? pageArticleTitle(document);
  const content = document.querySelector("#js_content");
  if (!content) {
    const captchaHint = fetched.finalUrl.includes("wappoc_appmsgcaptcha") ? " WeChat returned an app-message captcha page." : "";
    throw new ArticleExtractionError(`WeChat article content was not present.${captchaHint}`.trim(), captchaHint ? null : title);
  }

  const text = textFromElement(content);
  if (text.length < 250) {
    throw new ArticleExtractionError("WeChat article text is too short", title);
  }

  const author = firstText(document, ["#js_name"]) || getMeta(document, "meta[name='author']");
  const publishedAt = parsePublishedTime(
    firstText(document, ["#publish_time"]) || getMeta(document, "meta[property='article:published_time']")
  );
  const language = document.documentElement.lang || "zh-CN";

  return {
    title,
    author,
    publishedAt,
    language,
    text,
    contentHtml: prepareWeChatContentHtml(content),
    parserVersion: "wechat-js-content-v1",
    metadata: {
      extractor: "wechat-js-content",
      extractionScope: "full_text",
      finalUrl: fetched.finalUrl,
      contentType: fetched.contentType,
      fetchProfile: fetched.fetchProfile,
      summary: {
        ...summaryFromText(text),
        language,
        source: "extractor"
      },
      siteName: "WeChat",
      length: text.length,
      fetchedAt: new Date().toISOString()
    }
  };
}

export const weChatSiteExtractor: SiteExtractor = {
  id: "wechat",
  matches: isWeChatHost,
  fetchOptions: {
    acceptLanguage: "en-US,en;q=0.9,zh-CN;q=0.8,zh;q=0.7",
    maxHtmlBytes: WECHAT_MAX_HTML_BYTES,
    fetchProfile: "browser-navigation-wechat"
  },
  extractFromDocument: extractWeChatArticleFromDocument
};
