import {
  extractTwitterNoteTweetText,
  renderTwitterArticleContent,
  renderTwitterNoteTweetContent,
  type TwitterArticleContent,
  type TwitterNoteTweetContent
} from "../twitter-content.ts";
import { getTwitterBearerToken } from "../../../twitter-api.ts";
import {
  ArticleExtractionError,
  FETCH_TIMEOUT_MS,
  contentHtmlFromText,
  escapeHtml,
  normalizeWhitespace,
  parsePublishedTime,
  stringValue,
  summaryFromText,
  type ArticleExtraction,
  type HtmlFetchResult,
  type SiteExtractor
} from "../common.ts";

const TWITTER_SYNDICATION_URL = "https://cdn.syndication.twimg.com/tweet-result";
const TWITTER_GUEST_ACTIVATE_URL = "https://api.twitter.com/1.1/guest/activate.json";
const TWITTER_TWEET_RESULT_URL = "https://api.twitter.com/graphql/-4_LMahNlI4MuLJ-EAFEog/TweetResultByRestId";
const TWITTER_GRAPHQL_FEATURES = {
  creator_subscriptions_tweet_preview_api_enabled: true,
  premium_content_api_read_enabled: false,
  communities_web_enable_tweet_community_results_fetch: true,
  c9s_tweet_anatomy_moderator_badge_enabled: true,
  responsive_web_grok_analyze_button_fetch_trends_enabled: false,
  responsive_web_grok_analyze_post_followups_enabled: false,
  rweb_cashtags_composer_attachment_enabled: false,
  responsive_web_jetfuel_frame: false,
  responsive_web_grok_share_attachment_enabled: false,
  responsive_web_grok_annotations_enabled: false,
  articles_preview_enabled: true,
  responsive_web_edit_tweet_api_enabled: true,
  rweb_conversational_replies_downvote_enabled: false,
  graphql_is_translatable_rweb_tweet_is_translatable_enabled: true,
  view_counts_everywhere_api_enabled: true,
  longform_notetweets_consumption_enabled: true,
  responsive_web_twitter_article_tweet_consumption_enabled: true,
  content_disclosure_indicator_enabled: true,
  content_disclosure_ai_generated_indicator_enabled: true,
  responsive_web_grok_show_grok_translated_post: false,
  responsive_web_grok_analysis_button_from_backend: false,
  post_ctas_fetch_enabled: true,
  rweb_cashtags_enabled: false,
  freedom_of_speech_not_reach_fetch_enabled: true,
  standardized_nudges_misinfo: true,
  tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled: true,
  longform_notetweets_rich_text_read_enabled: true,
  longform_notetweets_inline_media_enabled: true,
  profile_label_improvements_pcf_label_in_post_enabled: true,
  responsive_web_profile_redirect_enabled: false,
  rweb_tipjar_consumption_enabled: true,
  verified_phone_label_enabled: false,
  responsive_web_grok_image_annotation_enabled: false,
  responsive_web_grok_imagine_annotation_enabled: false,
  responsive_web_grok_community_note_auto_translation_is_enabled: false,
  responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
  responsive_web_graphql_timeline_navigation_enabled: true
};
const TWITTER_GRAPHQL_FIELD_TOGGLES = {
  withArticleRichContentState: true,
  withArticlePlainText: true,
  withArticleSummaryText: true,
  withArticleVoiceOver: false,
  withGrokAnalyze: false,
  withDisallowedReplyControls: false,
  withPayments: false,
  withAuxiliaryUserLabels: false
};

type TwitterSyndicationUser = {
  name?: unknown;
  screen_name?: unknown;
};

type TwitterSyndicationArticle = {
  cover_media?: unknown;
  id?: unknown;
  preview_text?: unknown;
  rest_id?: unknown;
  title?: unknown;
};

type TwitterSyndicationTweet = {
  __typename?: unknown;
  article?: TwitterSyndicationArticle;
  created_at?: unknown;
  entities?: unknown;
  favorite_count?: unknown;
  id_str?: unknown;
  lang?: unknown;
  note_tweet?: {
    id?: unknown;
  } | null;
  quoted_tweet?: TwitterSyndicationTweet;
  text?: unknown;
  user?: TwitterSyndicationUser;
};

type TwitterGraphqlUser = {
  core?: {
    name?: unknown;
    screen_name?: unknown;
  };
};

type TwitterArticleBlock = {
  text?: unknown;
  type?: unknown;
};

type TwitterGraphqlArticle = TwitterArticleContent & {
  cover_media?: unknown;
  metadata?: {
    first_published_at_secs?: unknown;
  };
  plain_text?: unknown;
  preview_text?: unknown;
  rest_id?: unknown;
  summary_text?: unknown;
  title?: unknown;
};

type TwitterGraphqlTweet = {
  __typename?: unknown;
  tweet?: TwitterGraphqlTweet;
  article?: {
    article_results?: {
      result?: TwitterGraphqlArticle;
    };
  };
  note_tweet?: {
    is_expandable?: unknown;
    note_tweet_results?: {
      result?: TwitterNoteTweetContent;
    };
  };
  core?: {
    user_results?: {
      result?: TwitterGraphqlUser;
    };
  };
  legacy?: {
    created_at?: unknown;
    extended_entities?: {
      media?: unknown;
    };
    favorite_count?: unknown;
    lang?: unknown;
  };
  rest_id?: unknown;
};

type TwitterGraphqlTweetResult = {
  data?: {
    tweetResult?: {
      result?: TwitterGraphqlTweet;
    };
  };
};


function isTwitterHost(url: URL) {
  const hostname = url.hostname.replace(/^www\./, "").toLowerCase();
  return hostname === "x.com" || hostname === "twitter.com" || hostname === "mobile.twitter.com";
}

function twitterArticlePostId(url: URL) {
  return /^\/(?!i\/)[^/]+\/article\/(\d{1,40})(?:\/|$)/.exec(url.pathname)?.[1] ?? null;
}

function twitterPostIdFromUrl(rawUrl: string) {
  const url = new URL(rawUrl);
  if (!isTwitterHost(url)) return null;

  const parts = url.pathname.split("/").filter(Boolean);
  const statusIndex = parts.findIndex((part) => part === "status" || part === "statuses");
  const id = statusIndex >= 0 ? parts[statusIndex + 1] : twitterArticlePostId(url);
  return id && /^[0-9]{1,40}$/.test(id) ? id : null;
}

function twitterSyndicationToken(id: string) {
  return ((Number(id) / 1e15) * Math.PI)
    .toString(36)
    .replace(/(0+|\.)/g, "");
}

function twitterSyndicationUrl(id: string) {
  const url = new URL(TWITTER_SYNDICATION_URL);
  url.searchParams.set("id", id);
  url.searchParams.set("lang", "en");
  url.searchParams.set(
    "features",
    [
      "tfw_timeline_list:",
      "tfw_follower_count_sunset:true",
      "tfw_tweet_edit_backend:on",
      "tfw_refsrc_session:on",
      "tfw_fosnr_soft_interventions_enabled:on",
      "tfw_show_birdwatch_pivots_enabled:on",
      "tfw_show_business_verified_badge:on",
      "tfw_duplicate_scribes_to_settings:on",
      "tfw_use_profile_image_shape_enabled:on",
      "tfw_show_blue_verified_badge:on",
      "tfw_legacy_timeline_sunset:true",
      "tfw_show_gov_verified_badge:on",
      "tfw_show_business_affiliate_badge:on",
      "tfw_tweet_edit_frontend:on"
    ].join(";")
  );
  url.searchParams.set("token", twitterSyndicationToken(id));
  return url;
}

function expandedArticleUrl(tweet: TwitterSyndicationTweet) {
  const urls = (tweet.entities as { urls?: unknown } | null)?.urls;
  if (!Array.isArray(urls)) return null;

  for (const entry of urls) {
    if (!entry || typeof entry !== "object") continue;
    const expandedUrl = stringValue((entry as { expanded_url?: unknown }).expanded_url);
    if (expandedUrl?.includes("/i/article/")) return expandedUrl;
  }

  return null;
}

async function fetchTwitterSyndicationTweet(id: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(twitterSyndicationUrl(id), {
      signal: controller.signal,
      headers: {
        "accept": "application/json",
        "accept-language": "en-US,en;q=0.9",
        "user-agent": "CurioflowBot/0.1 (+https://localhost; personal reader MVP)"
      }
    });

    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.includes("application/json")) {
      throw new ArticleExtractionError(`Twitter syndication returned unsupported content type: ${contentType || "unknown"}`);
    }

    const data = await response.json() as TwitterSyndicationTweet;
    if (!response.ok) {
      throw new ArticleExtractionError(`Twitter syndication fetch failed with HTTP ${response.status}`);
    }

    if (!data || typeof data !== "object" || data.__typename === "TweetTombstone" || !stringValue(data.id_str)) {
      throw new ArticleExtractionError("Twitter syndication could not find the post");
    }

    return data;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchTwitterGuestToken() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(TWITTER_GUEST_ACTIVATE_URL, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "authorization": getTwitterBearerToken(),
        "user-agent": "Mozilla/5.0"
      }
    });

    const data = await response.json() as { guest_token?: unknown };
    if (!response.ok) {
      throw new ArticleExtractionError(`Twitter guest token fetch failed with HTTP ${response.status}`);
    }

    const token = stringValue(data.guest_token);
    if (!token) {
      throw new ArticleExtractionError("Twitter guest token response did not include a token");
    }

    return token;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchTwitterGraphqlTweet(id: string) {
  const guestToken = await fetchTwitterGuestToken();
  const graphqlUrl = new URL(TWITTER_TWEET_RESULT_URL);
  graphqlUrl.searchParams.set(
    "variables",
    JSON.stringify({
      tweetId: id,
      withCommunity: true,
      includePromotedContent: false,
      withVoice: true
    })
  );
  graphqlUrl.searchParams.set("features", JSON.stringify(TWITTER_GRAPHQL_FEATURES));
  graphqlUrl.searchParams.set("fieldToggles", JSON.stringify(TWITTER_GRAPHQL_FIELD_TOGGLES));

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(graphqlUrl, {
      signal: controller.signal,
      headers: {
        "accept": "application/json",
        "authorization": getTwitterBearerToken(),
        "user-agent": "Mozilla/5.0",
        "x-guest-token": guestToken,
        "x-twitter-active-user": "yes",
        "x-twitter-client-language": "en"
      }
    });

    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.includes("application/json")) {
      throw new ArticleExtractionError(`Twitter GraphQL returned unsupported content type: ${contentType || "unknown"}`);
    }

    const data = await response.json() as TwitterGraphqlTweetResult;
    if (!response.ok) {
      throw new ArticleExtractionError(`Twitter GraphQL fetch failed with HTTP ${response.status}`);
    }

    const rawResult = data.data?.tweetResult?.result;
    const tweet = rawResult?.tweet ?? rawResult;
    if (!tweet || !stringValue(tweet.rest_id)) {
      throw new ArticleExtractionError("Twitter GraphQL could not find the post");
    }

    return tweet;
  } finally {
    clearTimeout(timeout);
  }
}

function twitterArticleText(article: TwitterGraphqlArticle) {
  const blocks = article.content_state?.blocks;
  if (Array.isArray(blocks)) {
    const blockTexts = blocks
      .map((block) => stringValue((block as TwitterArticleBlock | null)?.text))
      .filter((text): text is string => Boolean(text));
    if (blockTexts.length > 0) return normalizeWhitespace(blockTexts.join("\n\n"));
  }

  return normalizeWhitespace(stringValue(article.plain_text) ?? "");
}

export function twitterArticleHtml(article: TwitterGraphqlArticle, text: string) {
  return renderTwitterArticleContent(article) || contentHtmlFromText(text);
}

export function twitterNoteTweetHtml(noteTweet: TwitterNoteTweetContent, text: string, mediaEntities?: unknown) {
  return renderTwitterNoteTweetContent(noteTweet, mediaEntities) || contentHtmlFromText(text);
}

function twitterGraphqlAuthor(tweet: TwitterGraphqlTweet) {
  const userName = stringValue(tweet.core?.user_results?.result?.core?.name);
  const userScreenName = stringValue(tweet.core?.user_results?.result?.core?.screen_name);
  return userName && userScreenName ? `${userName} (@${userScreenName})` : userName ?? userScreenName;
}

function extractTwitterGraphqlNoteTweet(url: string, postId: string, tweet: TwitterGraphqlTweet): ArticleExtraction | null {
  const noteTweet = tweet.note_tweet?.note_tweet_results?.result;
  if (!noteTweet) return null;

  const text = normalizeWhitespace(extractTwitterNoteTweetText(noteTweet));
  if (!text) return null;

  const author = twitterGraphqlAuthor(tweet);
  const title = author ? `${author} on X` : null;
  const noteTweetId = stringValue(noteTweet.id);
  const publishedAt = parsePublishedTime(tweet.legacy?.created_at);
  const language = stringValue(tweet.legacy?.lang);
  const normalizedLanguage = language && language !== "zxx" ? language : null;
  const mediaEntities = tweet.legacy?.extended_entities?.media;

  return {
    title,
    author,
    publishedAt,
    language: normalizedLanguage,
    text,
    contentHtml: twitterNoteTweetHtml(noteTweet, text, mediaEntities),
    parserVersion: "twitter-note-tweet-graphql-v1",
    metadata: {
      extractor: "twitter-graphql",
      extractionScope: "tweet_note_full_text",
      finalUrl: url,
      postId,
      articleId: null,
      articleUrl: null,
      noteTweetId,
      coverMedia: null,
      favoriteCount: typeof tweet.legacy?.favorite_count === "number" ? tweet.legacy.favorite_count : null,
      summary: {
        ...summaryFromText(text),
        language: normalizedLanguage,
        source: "extractor"
      },
      fetchedAt: new Date().toISOString()
    }
  };
}

async function extractTwitterGraphqlArticle(url: string, postId: string): Promise<ArticleExtraction> {
  const tweet = await fetchTwitterGraphqlTweet(postId);
  const article = tweet.article?.article_results?.result;
  if (!article) {
    if (!twitterArticlePostId(new URL(url))) {
      const noteTweetExtraction = extractTwitterGraphqlNoteTweet(url, postId, tweet);
      if (noteTweetExtraction) return noteTweetExtraction;
    }
    throw new ArticleExtractionError("Twitter GraphQL returned no article");
  }

  const text = twitterArticleText(article);
  if (!text) {
    throw new ArticleExtractionError("Twitter GraphQL article returned no readable text", stringValue(article.title));
  }

  const author = twitterGraphqlAuthor(tweet);
  const title = stringValue(article.title);
  const articleId = stringValue(article.rest_id);
  const articleUrl = articleId ? `https://x.com/i/article/${articleId}` : null;
  const publishedAt = parsePublishedTime(article.metadata?.first_published_at_secs) ?? parsePublishedTime(tweet.legacy?.created_at);
  const language = stringValue(tweet.legacy?.lang);
  const normalizedLanguage = language && language !== "zxx" ? language : null;
  const previewText = stringValue(article.preview_text);

  return {
    title,
    author,
    publishedAt,
    language: normalizedLanguage,
    text,
    contentHtml: twitterArticleHtml(article, text),
    parserVersion: "twitter-graphql-v1",
    metadata: {
      extractor: "twitter-graphql",
      extractionScope: "tweet_article_full_text",
      finalUrl: url,
      postId,
      articleId,
      articleUrl,
      coverMedia: article.cover_media ?? null,
      favoriteCount: typeof tweet.legacy?.favorite_count === "number" ? tweet.legacy.favorite_count : null,
      summary: {
        ...summaryFromText(text, previewText),
        language: normalizedLanguage,
        source: "extractor"
      },
      twitterSummaryText: stringValue(article.summary_text),
      fetchedAt: new Date().toISOString()
    }
  };
}

async function extractQuotedTwitterArticle(url: string, tweet: TwitterSyndicationTweet) {
  const quotedTweet = tweet.quoted_tweet;
  const quotedPostId = stringValue(quotedTweet?.id_str);
  if (!quotedPostId || (!quotedTweet?.article && !quotedTweet?.note_tweet)) return null;

  try {
    const extraction = await extractTwitterGraphqlArticle(url, quotedPostId);
    const isQuotedArticle = extraction.metadata.extractionScope === "tweet_article_full_text";
    const commentary = stringValue(tweet.text);
    if (!commentary) return extraction;

    const quotingUserName = stringValue(tweet.user?.name);
    const quotingScreenName = stringValue(tweet.user?.screen_name);
    const quotingAuthor = quotingUserName && quotingScreenName
      ? `${quotingUserName} (@${quotingScreenName})`
      : quotingUserName ?? quotingScreenName;
    const commentaryTitle = quotingAuthor ? `Commentary by ${quotingAuthor}` : "Commentary";
    const quotedLabel = isQuotedArticle ? "Quoted article" : "Quoted post";
    const text = normalizeWhitespace([
      commentaryTitle,
      commentary,
      quotedLabel,
      extraction.text
    ].join("\n\n"));
    const contentHtml = [
      `<h2>${escapeHtml(commentaryTitle)}</h2>`,
      contentHtmlFromText(commentary),
      "<hr>",
      extraction.contentHtml ?? contentHtmlFromText(extraction.text)
    ].join("");

    return {
      ...extraction,
      text,
      contentHtml,
      parserVersion: isQuotedArticle ? "twitter-quoted-article-graphql-v1" : "twitter-quoted-note-tweet-graphql-v1",
      metadata: {
        ...extraction.metadata,
        extractionScope: isQuotedArticle ? "quoted_tweet_article_full_text" : "quoted_tweet_note_full_text",
        quotedPostId,
        quotingPostId: stringValue(tweet.id_str),
        quotingAuthor,
        quotingPostUrl: url,
        summary: {
          ...summaryFromText(text),
          language: extraction.language,
          source: "extractor"
        }
      }
    } satisfies ArticleExtraction;
  } catch {
    return null;
  }
}

export async function extractTwitterSyndicationArticle(url: string): Promise<ArticleExtraction | null> {
  const postId = twitterPostIdFromUrl(url);
  if (!postId) return null;

  let tweet: TwitterSyndicationTweet;
  try {
    return await extractTwitterGraphqlArticle(url, postId);
  } catch (error) {
    try {
      tweet = await fetchTwitterSyndicationTweet(postId);
    } catch (syndicationError) {
      throw error instanceof ArticleExtractionError && error.articleTitle ? error : syndicationError;
    }
  }

  if (!tweet.article) {
    const quotedArticleExtraction = await extractQuotedTwitterArticle(url, tweet);
    if (quotedArticleExtraction) return quotedArticleExtraction;
  }

  const article = tweet.article ?? tweet.quoted_tweet?.article;
  if (!article && twitterArticlePostId(new URL(url))) return null;
  const tweetText = stringValue(tweet.text);
  const articleTitle = stringValue(article?.title);
  const previewText = stringValue(article?.preview_text);
  const userName = stringValue(tweet.user?.name);
  const userScreenName = stringValue(tweet.user?.screen_name);
  const author = userName && userScreenName ? `${userName} (@${userScreenName})` : userName ?? userScreenName;
  const postHeading = articleTitle ?? (author ? `${author} on X` : null);
  const publishedAt = parsePublishedTime(tweet.created_at);
  const articleId = stringValue(article?.rest_id);
  const articleUrl = expandedArticleUrl(tweet) ?? (articleId ? `https://x.com/i/article/${articleId}` : null);
  const text = normalizeWhitespace([
    postHeading,
    previewText,
    tweetText && tweetText !== previewText ? `Post: ${tweetText}` : null,
    author ? `By ${author}` : null,
    articleUrl ? `X Article: ${articleUrl}` : null,
    `Original post: ${url}`
  ].filter((part): part is string => Boolean(part)).join("\n\n"));

  if (!text) {
    throw new ArticleExtractionError("Twitter syndication returned no readable text");
  }

  const language = stringValue(tweet.lang);
  const normalizedLanguage = language && language !== "zxx" ? language : null;

  return {
    title: articleTitle,
    author,
    publishedAt,
    language: normalizedLanguage,
    text,
    contentHtml: contentHtmlFromText(text),
    parserVersion: "twitter-syndication-v1",
    metadata: {
      extractor: "twitter-syndication",
      extractionScope: previewText ? "tweet_article_preview" : "tweet_text",
      finalUrl: url,
      postId,
      articleId,
      articleUrl,
      coverMedia: article?.cover_media ?? null,
      favoriteCount: typeof tweet.favorite_count === "number" ? tweet.favorite_count : null,
      summary: {
        ...summaryFromText(text, previewText),
        language: normalizedLanguage,
        source: "extractor"
      },
      fetchedAt: new Date().toISOString()
    }
  };
}

function rejectTwitterSignInRedirect(_document: Document, fetched: HtmlFetchResult): null {
  const finalUrl = new URL(fetched.finalUrl);
  if (/^\/(?:i\/(?:jf\/onboarding|flow)|login)(?:\/|$)/.test(finalUrl.pathname)) {
    throw new ArticleExtractionError("X redirected the article to a sign-in page");
  }
  return null;
}

export const twitterSiteExtractor: SiteExtractor = {
  id: "twitter",
  matches: isTwitterHost,
  extractWithoutPage: extractTwitterSyndicationArticle,
  extractFromDocument: rejectTwitterSignInRedirect
};
