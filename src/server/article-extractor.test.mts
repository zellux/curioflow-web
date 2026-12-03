import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import {
  ArticleExtractionError,
  ARTICLE_FETCH_BUDGET_MS,
  articleCrawlerFetchHeadersForUrl,
  articleFetchAttemptsForUrl,
  articleFetchHeadersForUrl,
  fetchWithCrawlerFallback,
  extractArticleFromHtml,
  twitterArticleHtml,
  extractTwitterSyndicationArticle,
  extractWeChatArticleFromDocument,
  maxHtmlBytesForUrl,
  type HtmlFetchResult
} from "./ingest/extractors/article.ts";
import { OutboundHttpError } from "./outbound-http.ts";

const WECHAT_URL = "https://mp.weixin.qq.com/s/RRHg9UCCInSc_zEcIgjNBQ";

test("article fetches use browser navigation headers for WeChat", () => {
  const headers = articleFetchHeadersForUrl(WECHAT_URL);

  assert.match(headers["user-agent"], /Mozilla\/5\.0/);
  assert.equal(headers["sec-fetch-mode"], "navigate");
  assert.equal(headers["sec-fetch-dest"], "document");
  assert.equal(headers["upgrade-insecure-requests"], "1");
  assert.match(headers["accept-language"], /zh-CN/);
  assert.ok(maxHtmlBytesForUrl(WECHAT_URL) > 12_382_978);
});

test("WeChat extractor reads the real article container", () => {
  const body = `${"This paragraph stands in for long WeChat article text. ".repeat(8)}`;
  const html = `
    <html lang="zh-CN">
      <body>
        <h1 id="activity-name">详细谈谈DSpark投机解码的原理</h1>
        <a id="js_name">zartbot</a>
        <div id="js_content">
          <p>渣b又一夜返贫, 回到没卡没token的状态。</p>
          <h2>TL;DR</h2>
          <p>DSpark 是 DeepSeek 刚开源的一个投机解码框架。${body}</p>
          <p><img data-src="https://mmbiz.qpic.cn/demo.png" /></p>
        </div>
      </body>
    </html>
  `;
  const dom = new JSDOM(html, { url: WECHAT_URL, contentType: "text/html" });
  const fetched: HtmlFetchResult = {
    html,
    finalUrl: WECHAT_URL,
    contentType: "text/html; charset=UTF-8",
    fetchProfile: "browser-navigation-wechat"
  };

  const result = extractWeChatArticleFromDocument(dom.window.document, fetched);

  assert.equal(result?.parserVersion, "wechat-js-content-v1");
  assert.equal(result?.title, "详细谈谈DSpark投机解码的原理");
  assert.equal(result?.author, "zartbot");
  assert.match(result?.text ?? "", /TL;DR\n\nDSpark/);
  assert.match(result?.contentHtml ?? "", /src="https:\/\/mmbiz\.qpic\.cn\/demo\.png"/);
});

test("Twitter extractor expands an article attached through a quoted post", async () => {
  const originalFetch = globalThis.fetch;
  const quotingPostId = "2076481232117067894";
  const quotedPostId = "2076323181154230284";

  globalThis.fetch = async (input) => {
    const url = new URL(String(input));

    if (url.pathname === "/1.1/guest/activate.json") {
      return Response.json({ guest_token: "test-guest-token" });
    }

    if (url.hostname === "api.twitter.com" && url.pathname.includes("TweetResultByRestId")) {
      const variables = JSON.parse(url.searchParams.get("variables") ?? "{}") as { tweetId?: string };
      if (variables.tweetId === quotingPostId) {
        return Response.json({ data: { tweetResult: { result: { rest_id: quotingPostId } } } });
      }

      return Response.json({
        data: {
          tweetResult: {
            result: {
              rest_id: quotedPostId,
              article: {
                article_results: {
                  result: {
                    rest_id: "2076319195718090753",
                    title: "The Reverse Information Paradox",
                    preview_text: "Article preview",
                    plain_text: "Full quoted article paragraph one.\n\nFull quoted article paragraph two."
                  }
                }
              },
              core: {
                user_results: {
                  result: { core: { name: "Satya Nadella", screen_name: "satyanadella" } }
                }
              },
              legacy: { created_at: "2026-07-12T15:09:57.000Z", lang: "en" }
            }
          }
        }
      });
    }

    if (url.hostname === "cdn.syndication.twimg.com") {
      return Response.json({
        __typename: "Tweet",
        id_str: quotingPostId,
        text: "Commentary on the quoted article.",
        user: { name: "Yu Su", screen_name: "ysu_nlp" },
        quoted_tweet: {
          id_str: quotedPostId,
          article: {
            rest_id: "2076319195718090753",
            title: "The Reverse Information Paradox",
            preview_text: "Article preview"
          }
        }
      });
    }

    throw new Error(`Unexpected test request: ${url}`);
  };

  try {
    const result = await extractTwitterSyndicationArticle(`https://x.com/ysu_nlp/status/${quotingPostId}`);

    assert.equal(result?.parserVersion, "twitter-quoted-article-graphql-v1");
    assert.equal(result?.title, "The Reverse Information Paradox");
    assert.match(result?.text ?? "", /Commentary by Yu Su \(@ysu_nlp\)/);
    assert.match(result?.text ?? "", /Full quoted article paragraph two/);
    assert.equal(result?.metadata.extractionScope, "quoted_tweet_article_full_text");
    assert.equal(result?.metadata.quotedPostId, quotedPostId);

    const direct = await extractTwitterSyndicationArticle(`https://x.com/satyanadella/article/${quotedPostId}`);
    assert.equal(direct?.title, "The Reverse Information Paradox");
    assert.equal(direct?.metadata.postId, quotedPostId);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("X article metadata keeps the origin title when the HTML has no readable body", () => {
  const fetched: HtmlFetchResult = {
    html: '<title>Article title | Author on X</title><meta property="og:title" content="Article title">',
    finalUrl: "https://x.com/author/article/12345",
    contentType: "text/html",
    fetchProfile: "browser-navigation"
  };
  assert.throws(() => extractArticleFromHtml(fetched),
    (error) => error instanceof ArticleExtractionError && error.articleTitle === "Article title");
  assert.throws(() => extractArticleFromHtml({ ...fetched, finalUrl: "https://x.com/i/jf/onboarding/web" }),
    (error) => error instanceof ArticleExtractionError && error.articleTitle === null);
});

test("Twitter articles preserve lists, quotes, headings and overlapping inline styles", () => {
  const html = twitterArticleHtml({ content_state: { blocks: [
    { type: "header-three", text: "Heading" },
    { type: "unordered-list-item", text: "First" },
    { type: "unordered-list-item", text: "Second" },
    { type: "ordered-list-item", text: "Step" },
    { type: "blockquote", text: "A <quote>" },
    { type: "unstyled", text: "abcdef", inlineStyleRanges: [
      { offset: 0, length: 4, style: "BOLD" },
      { offset: 2, length: 4, style: "ITALIC" }
    ] },
    { type: "unordered-list-item", text: "Last" }
  ] } }, "fallback");
  const document = new JSDOM(html).window.document;
  assert.equal(document.querySelector("h3")?.textContent, "Heading");
  assert.equal(document.querySelectorAll("ul").length, 2);
  assert.equal(document.querySelector("ul")?.children.length, 2);
  assert.equal(document.querySelector("ol > li")?.textContent, "Step");
  assert.equal(document.querySelector("blockquote")?.textContent, "A <quote>");
  assert.equal(document.querySelector("em strong")?.textContent, "cd");
  assert.equal(document.querySelector("p")?.textContent, "abcdef");
  assert.equal(document.querySelectorAll("quote").length, 0);
  assert.match(twitterArticleHtml({}, "Fallback"), /Fallback/);
});

test("Twitter extractor fetches full text for longform Note Tweets via GraphQL", async () => {
  const originalFetch = globalThis.fetch;
  const postId = "2123289962728833347";
  let syndicationCalls = 0;

  globalThis.fetch = async (input) => {
    const url = new URL(String(input));

    if (url.pathname === "/1.1/guest/activate.json") {
      return Response.json({ guest_token: "test-guest-token" });
    }

    if (url.hostname === "api.twitter.com" && url.pathname.includes("TweetResultByRestId")) {
      return Response.json({
        data: {
          tweetResult: {
            result: {
              __typename: "TweetWithVisibilityResults",
              tweet: {
                rest_id: postId,
                note_tweet: {
                  is_expandable: true,
                  note_tweet_results: {
                    result: {
                      id: "Tm90ZVR3ZWV0OjIxMjMyODk5NjI0MzUyMTUzNjA=",
                      text: "笔记开头：\n\n1. 第一条完整内容，含链接 https://t.co/demo123\n\n2. 第二条完整内容。",
                      entity_set: {
                        urls: [
                          {
                            url: "https://t.co/demo123",
                            expanded_url: "https://example.com/notes",
                            display_url: "example.com/notes",
                            indices: [22, 42]
                          }
                        ]
                      },
                      richtext: {
                        richtext_tags: [
                          { from_index: 7, to_index: 17, richtext_types: ["Bold"] }
                        ]
                      }
                    }
                  }
                },
                core: {
                  user_results: {
                    result: { core: { name: "幻觉工程师", screen_name: "hocyzon" } }
                  }
                },
                legacy: {
                  created_at: "Tue Nov 24 12:00:00 +0000 2026",
                  favorite_count: 8303,
                  lang: "zh"
                }
              }
            }
          }
        }
      });
    }

    if (url.hostname === "cdn.syndication.twimg.com") {
      syndicationCalls++;
      return Response.json({ __typename: "Tweet", id_str: postId, text: "truncated" });
    }

    throw new Error(`Unexpected test request: ${url}`);
  };

  try {
    const result = await extractTwitterSyndicationArticle(`https://x.com/hocyzon/status/${postId}?s=46`);

    assert.equal(syndicationCalls, 0);
    assert.equal(result?.parserVersion, "twitter-note-tweet-graphql-v1");
    assert.equal(result?.title, "幻觉工程师 (@hocyzon) on X");
    assert.equal(result?.author, "幻觉工程师 (@hocyzon)");
    assert.equal(result?.language, "zh");
    assert.equal(result?.metadata.extractionScope, "tweet_note_full_text");
    assert.equal(result?.metadata.noteTweetId, "Tm90ZVR3ZWV0OjIxMjMyODk5NjI0MzUyMTUzNjA=");
    assert.match(result?.text ?? "", /https:\/\/example\.com\/notes/);
    assert.match(result?.text ?? "", /2\. 第二条完整内容。/);
    assert.match(result?.contentHtml ?? "", /<strong>1\. 第一条完整内容<\/strong>/);
    assert.match(result?.contentHtml ?? "", /<a href="https:\/\/example\.com\/notes">example\.com\/notes<\/a>/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Twitter extractor expands a quoted Note Tweet", async () => {
  const originalFetch = globalThis.fetch;
  const quotingPostId = "2123300000000000001";
  const quotedPostId = "2123289962728833347";

  globalThis.fetch = async (input) => {
    const url = new URL(String(input));

    if (url.pathname === "/1.1/guest/activate.json") {
      return Response.json({ guest_token: "test-guest-token" });
    }

    if (url.hostname === "api.twitter.com" && url.pathname.includes("TweetResultByRestId")) {
      const variables = JSON.parse(url.searchParams.get("variables") ?? "{}") as { tweetId?: string };
      if (variables.tweetId === quotingPostId) {
        return Response.json({ data: { tweetResult: { result: { rest_id: quotingPostId } } } });
      }

      return Response.json({
        data: {
          tweetResult: {
            result: {
              rest_id: quotedPostId,
              note_tweet: {
                note_tweet_results: {
                  result: {
                    id: "Tm90ZVR3ZWV0OjE=",
                    text: "Full quoted note tweet paragraph one.\n\nFull quoted note tweet paragraph two."
                  }
                }
              },
              core: {
                user_results: {
                  result: { core: { name: "Note Author", screen_name: "noteauthor" } }
                }
              },
              legacy: { created_at: "2026-11-24T12:00:00.000Z", lang: "en" }
            }
          }
        }
      });
    }

    if (url.hostname === "cdn.syndication.twimg.com") {
      return Response.json({
        __typename: "Tweet",
        id_str: quotingPostId,
        text: "Worth reading in full.",
        user: { name: "Curator", screen_name: "curator" },
        quoted_tweet: {
          id_str: quotedPostId,
          note_tweet: { id: "Tm90ZVR3ZWV0OjE=" }
        }
      });
    }

    throw new Error(`Unexpected test request: ${url}`);
  };

  try {
    const result = await extractTwitterSyndicationArticle(`https://x.com/curator/status/${quotingPostId}`);

    assert.equal(result?.parserVersion, "twitter-quoted-note-tweet-graphql-v1");
    assert.equal(result?.metadata.extractionScope, "quoted_tweet_note_full_text");
    assert.equal(result?.metadata.quotedPostId, quotedPostId);
    assert.match(result?.text ?? "", /Commentary by Curator \(@curator\)/);
    assert.match(result?.text ?? "", /Full quoted note tweet paragraph two/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

const THREADS_POST_URL = "https://www.threads.com/@demo_author/post/ABC123xyz";

function threadsPost(code: string, username: string, overrides: Record<string, unknown> = {}) {
  return {
    code,
    pk: `${code}-pk`,
    id: `${code}-id`,
    taken_at: 1767225600,
    detected_language: "en",
    like_count: 42,
    caption: { text: `Caption for ${code}` },
    user: { username, full_name: username === "demo_author" ? "Demo Author" : "Someone Else" },
    image_versions2: { candidates: [] },
    carousel_media: null,
    video_versions: null,
    text_post_app_info: { id: `TextPostAppInfo:${code}`, text_fragments: { fragments: [] } },
    ...overrides
  };
}

function threadsHtml(payloads: unknown[], head = "") {
  const scripts = payloads
    .map((payload) => `<script type="application/json" data-sjs>${JSON.stringify(payload)}</script>`)
    .join("");
  return `<html><head>${head}<title>Threads</title></head><body><div>Back</div><div>Log in</div>${scripts}</body></html>`;
}

function threadsFetched(html: string, finalUrl = THREADS_POST_URL): HtmlFetchResult {
  return { html, finalUrl, contentType: "text/html", fetchProfile: "browser-navigation" };
}

test("Threads extractor reads the post and the author's own thread from embedded JSON", () => {
  const main = threadsPost("ABC123xyz", "demo_author", {
    caption: { text: "Opening post mentioning @friend with a link" },
    carousel_media: [
      { image_versions2: { candidates: [
        { url: "https://cdn.example.com/small.jpg", width: 320 },
        { url: "https://cdn.example.com/large.jpg", width: 1440 }
      ] }, accessibility_caption: "A rocket on the pad" },
      { image_versions2: { candidates: [{ url: "https://cdn.example.com/clip-poster.jpg", width: 1080 }] }, video_versions: [{ url: "https://cdn.example.com/clip.mp4" }] }
    ],
    text_post_app_info: {
      id: "TextPostAppInfo:ABC123xyz",
      text_fragments: { fragments: [
        { fragment_type: "plaintext", plaintext: "Opening post mentioning " },
        { fragment_type: "mention", plaintext: "@friend", mention_fragment: { mentioned_user: { username: "friend" } } },
        { fragment_type: "plaintext", plaintext: " with a " },
        { fragment_type: "link", plaintext: "link", link_fragment: { uri: "https://l.threads.com/?u=https%3A%2F%2Fexample.com%2Fstory" } }
      ] },
      link_preview_attachment: {
        url: "https://l.threads.com/?u=https%3A%2F%2Fexample.com%2Fstory",
        title: "Example story",
        display_url: "example.com"
      }
    }
  });
  const otherReply = threadsPost("REPLY0001", "someone_else", { caption: { text: "A reply from another account" } });
  const continuation = threadsPost("CONT00001", "demo_author", { caption: { text: "Second post in the author's thread" } });
  const html = threadsHtml([
    { require: [{ result: { data: { media: main, relatedPosts: { threads: [{ thread_items: [{ post: otherReply }] }] } } } }] },
    { require: [{ result: { data: { media: {
      id: "TextPostAppInfo:ABC123xyz",
      direct_replies: { edges: [{ node: { posts: { edges: [{ node: otherReply }] } } }] },
      self_thread: { posts: { edges: [{ node: continuation }] } }
    } } } }] }
  ]);

  const result = extractArticleFromHtml(threadsFetched(html));

  assert.equal(result.parserVersion, "threads-embedded-json-v1");
  assert.equal(result.title, "Demo Author (@demo_author) on Threads");
  assert.equal(result.author, "Demo Author (@demo_author)");
  assert.equal(result.language, "en");
  assert.equal(result.publishedAt?.toISOString(), "2026-01-01T00:00:00.000Z");
  assert.equal(result.metadata.extractionScope, "post_self_thread");
  assert.equal(result.metadata.selfThreadPostCount, 1);
  assert.match(result.text, /^Opening post mentioning @friend with a link/);
  assert.match(result.text, /Second post in the author's thread/);
  assert.doesNotMatch(result.text, /another account|Log in/);
  const contentHtml = result.contentHtml ?? "";
  assert.match(contentHtml, /<a href="https:\/\/www\.threads\.com\/@friend">@friend<\/a>/);
  assert.match(contentHtml, /<a href="https:\/\/example\.com\/story">link<\/a>/);
  assert.match(contentHtml, /<a href="https:\/\/example\.com\/story">Example story<\/a> \(example\.com\)/);
  assert.match(contentHtml, /<img src="https:\/\/cdn\.example\.com\/large\.jpg" alt="A rocket on the pad"/);
  assert.match(contentHtml, /clip-poster\.jpg[\s\S]*Watch on Threads/);
  assert.match(contentHtml, /<hr><p>Second post/);
});

test("Threads extractor renders long-text attachments with headings and styles", () => {
  const main = threadsPost("ABC123xyz", "demo_author", {
    caption: { text: "Short intro" },
    text_post_app_info: {
      id: "TextPostAppInfo:ABC123xyz",
      text_fragments: { fragments: [{ fragment_type: "plaintext", plaintext: "Short intro" }] },
      snippet_attachment_info: {
        title: null,
        text_fragments: { fragments: [
          { plaintext: "Section heading", styling_info: { is_bold: true } },
          { plaintext: "\n\nBody with ", styling_info: null },
          { plaintext: "emphasis", styling_info: { is_italic: true } },
          { plaintext: " and <tags>.", styling_info: null }
        ] }
      }
    }
  });

  const result = extractArticleFromHtml(threadsFetched(threadsHtml([{ data: { media: main } }])));

  assert.equal(result.metadata.extractionScope, "post");
  assert.match(result.text, /Short intro\n\nSection heading\n\nBody with emphasis and <tags>\./);
  assert.match(result.contentHtml ?? "", /<p>Short intro<\/p><h3>Section heading<\/h3><p>Body with <em>emphasis<\/em> and &lt;tags&gt;\.<\/p>/);
});

test("Threads extractor falls back to meta tags and reports unavailable posts", () => {
  const withMeta = threadsHtml([], '<meta property="og:title" content="Demo Author (@demo_author) on Threads"><meta property="og:description" content="Post text from meta">');
  const fallback = extractArticleFromHtml(threadsFetched(withMeta));
  assert.equal(fallback.parserVersion, "threads-meta-v1");
  assert.equal(fallback.text, "Post text from meta");
  assert.equal(fallback.author, "Demo Author (@demo_author)");

  assert.throws(() => extractArticleFromHtml(threadsFetched(threadsHtml([]))),
    (error) => error instanceof ArticleExtractionError && /did not include the post data/.test(error.message));
  assert.throws(() => extractArticleFromHtml(threadsFetched(threadsHtml([]), "https://www.threads.com/?error=invalid_post")),
    (error) => error instanceof ArticleExtractionError && /unavailable/.test(error.message));
});

test("site extractors only apply their fetch options to their own hosts", () => {
  assert.equal(maxHtmlBytesForUrl("https://www.threads.com/@demo_author/post/ABC123xyz"), maxHtmlBytesForUrl("https://example.com/post"));
  assert.equal(articleFetchHeadersForUrl("https://www.threads.net/@demo_author/post/ABC123xyz")["accept-language"], "en-US,en;q=0.9");
  assert.ok(maxHtmlBytesForUrl(WECHAT_URL) > maxHtmlBytesForUrl("https://example.com/post"));
});

test("article fetches escalate to browser impersonation, then an identified crawler, after bot challenges", async () => {
  const url = "https://gizmodo.example/story";
  const seen: string[] = [];
  const result = await fetchWithCrawlerFallback(url, async (attempt) => {
    seen.push(`${attempt.name}:${attempt.client}:${attempt.headers["user-agent"] ?? "-"}`);
    if (attempt.name !== "crawler") throw new OutboundHttpError("Outbound request failed with HTTP 403", { status: 403 });
    return "article";
  });

  assert.equal(result, "article");
  assert.equal(seen.length, 3);
  assert.match(seen[0], /^browser-headers:node:Mozilla\/5\.0 .*Chrome\//);
  // The impersonating client supplies Chrome's own user agent to match its TLS fingerprint.
  assert.equal(seen[1], "browser-impersonation:browser-impersonation:-");
  assert.match(seen[2], /^crawler:node:CurioflowBot\//);
  assert.equal(articleCrawlerFetchHeadersForUrl(url)["sec-fetch-mode"], undefined);
});

test("article fetches stop at the first attempt that succeeds", async () => {
  const seen: string[] = [];
  const result = await fetchWithCrawlerFallback("https://cloudflare.example/", async (attempt) => {
    seen.push(attempt.name);
    if (attempt.name === "browser-headers") throw new OutboundHttpError("Outbound request failed with HTTP 403", { status: 403 });
    return attempt.name;
  });
  assert.equal(result, "browser-impersonation");
  assert.deepEqual(seen, ["browser-headers", "browser-impersonation"]);
});

test("article fetches keep the original error when every retry fails", async () => {
  const original = new OutboundHttpError("Outbound request failed with HTTP 503", { status: 503 });
  let attempts = 0;
  await assert.rejects(
    fetchWithCrawlerFallback("https://blocked.example/", async (attempt) => {
      attempts += 1;
      if (attempt.name === "browser-headers") throw original;
      if (attempt.name === "browser-impersonation") throw new OutboundHttpError("Browser-impersonating HTTP client is unavailable");
      throw new OutboundHttpError("Outbound request failed with HTTP 403", { status: 403 });
    }),
    (error) => error === original
  );
  assert.equal(attempts, 3);
});

test("article fetches do not retry ordinary failures", async () => {
  let attempts = 0;
  await assert.rejects(
    fetchWithCrawlerFallback("https://missing.example/", async () => {
      attempts += 1;
      throw new OutboundHttpError("Outbound request failed with HTTP 404", { status: 404 });
    }),
    /HTTP 404/
  );
  assert.equal(attempts, 1);
});

test("article fetch retries share one time budget", async () => {
  const timeouts: number[] = [];
  const started = Date.now();
  await assert.rejects(
    fetchWithCrawlerFallback("https://slow.example/", async (request) => {
      timeouts.push(request.timeoutMs);
      if (request.name === "browser-headers") {
        throw new OutboundHttpError("Outbound request failed with HTTP 403", { status: 403 });
      }
      // Simulate an attempt that runs until its own timeout.
      await new Promise((resolve) => setTimeout(resolve, request.timeoutMs));
      throw new OutboundHttpError("Outbound request timed out");
    }, articleFetchAttemptsForUrl("https://slow.example/"), 1500),
    /HTTP 403/
  );

  // The second attempt receives what is left of the budget and leaves too little for a third.
  assert.equal(timeouts.length, 2);
  assert.ok(timeouts[0] <= 1500 && timeouts[1] <= 1500 && timeouts[1] >= 1000, String(timeouts));
  assert.ok(Date.now() - started < 2000);
  assert.ok(ARTICLE_FETCH_BUDGET_MS >= 10000);
});
