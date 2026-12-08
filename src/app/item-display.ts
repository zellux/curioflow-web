import { readingMinutes } from "@/server/reading-time";
import { pickLocale, type SystemLanguage, type UiCopy } from "@/app/i18n";

export type FetchStateItem = {
  status: string;
  type: string;
  url: string | null;
  document: {
    parserVersion: string;
    metadataJson: string;
    text: string;
  } | null;
};

export type ReaderErrorCopy = {
  title: string;
  message: string;
  short: string;
};

export function isArticleFetchError(item: FetchStateItem) {
  return item.type === "article" && item.status !== "pending"
    && (item.document?.parserVersion === "mock-url-v1" || (item.status === "failed" && !item.document));
}

export function isArticleFetching(item: FetchStateItem) {
  return item.type === "article" && item.status === "pending";
}

export function fallbackReason(metadataJson: string | undefined) {
  if (!metadataJson) return null;

  try {
    const metadata = JSON.parse(metadataJson) as { fallbackReason?: unknown };
    return typeof metadata.fallbackReason === "string" ? metadata.fallbackReason : null;
  } catch {
    return null;
  }
}

/** True when the article body came from the subscribed feed because the page could not be fetched. */
export function isFeedContentExtraction(metadataJson: string | null | undefined) {
  if (!metadataJson) return false;

  try {
    return (JSON.parse(metadataJson) as { extractor?: unknown }).extractor === "feed-content";
  } catch {
    return false;
  }
}

export function isSummaryGenerationPending(metadataJson: string | null | undefined) {
  if (!metadataJson) return false;

  try {
    const metadata = JSON.parse(metadataJson) as { summaryStatus?: unknown };
    return metadata.summaryStatus === "pending";
  } catch {
    return false;
  }
}

export function fetchErrorCopy(item: FetchStateItem, copy: UiCopy): ReaderErrorCopy {
  const reason = fallbackReason(item.document?.metadataJson);
  const statusCode = reason?.match(/HTTP\s+(\d+)/i)?.[1];

  if (statusCode) {
    return {
      title: copy.item.fetchFailedTitle,
      message: copy.item.httpFetchMessage(statusCode),
      short: copy.item.httpFetchShort(statusCode)
    };
  }

  if (reason?.toLowerCase().includes("timed out")) {
    return {
      title: copy.item.fetchTimedOutTitle,
      message: copy.item.fetchTimedOutMessage,
      short: copy.item.fetchTimedOutShort
    };
  }

  return {
    title: copy.item.fetchFailedTitle,
    message: copy.item.fetchFailedMessage,
    short: copy.item.fetchFailedShort
  };
}

export function formatDate(date: Date | string | null, locale: SystemLanguage = "en", noDate = "No date") {
  if (!date) return noDate;
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric"
  }).format(new Date(date));
}

export function hostnameFor(item: {
  url: string | null;
  contentObject?: { normalizedUrl: string | null } | null;
  source?: { name: string } | null;
}) {
  const url = item.contentObject?.normalizedUrl ?? item.url;
  if (!url) return item.source?.name ?? "Library";

  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return item.source?.name ?? "Library";
  }
}

export function statusLabel(status: string, copy: UiCopy) {
  if (status === "ready") return copy.common.indexed;
  if (status === "pending") return copy.common.queued;
  if (status === "failed") return copy.item.needsRetry;
  return status;
}

export function itemKindLabel(item: { type: string; source?: { type: string } | null }, copy: UiCopy) {
  if (item.type === "pdf") return copy.item.kind.pdf;
  if (item.source?.type === "rss") return copy.item.kind.feed;
  if (item.source?.type === "newsletter") return copy.item.kind.newsletter;
  return copy.item.kind.url;
}

export function estimateRead(text?: string | null, locale: SystemLanguage = "en") {
  return formatReadTime(readingMinutes(text), locale);
}

export function formatReadTime(minutes: number | null, locale: SystemLanguage = "en") {
  if (minutes === null) return "";
  return pickLocale(locale, {
    en: `${minutes} min`,
    "zh-Hans": `${minutes} 分钟`,
    "zh-Hant": `${minutes} 分鐘`,
    ja: `${minutes} 分`,
    ko: `${minutes}분`
  });
}

export function summarize(text: string | null | undefined, copy: UiCopy) {
  if (!text) return copy.item.queuedSummary;
  const lines = text.split(/\n+/).map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean);
  // Extracted text keeps section headings on their own lines; leave them out of the preview.
  // A heading starts a block (first line, or after a finished sentence or another heading)
  // and has no sentence break of its own, which keeps hard-wrapped PDF lines intact.
  const prose: string[] = [];
  let atBlockStart = true;
  for (const line of lines) {
    const isHeading: boolean = atBlockStart
      && line.length <= 80
      && !SENTENCE_END.test(line)
      && !/[.!?。！？]\s*\S/.test(line);
    if (!isHeading) prose.push(line);
    atBlockStart = isHeading || SENTENCE_END.test(line);
  }
  return (prose.length ? prose : lines).join(" ").slice(0, 220);
}

const SENTENCE_END = /[.!?。！？…:：;；"'”’)）\]】]$/;
