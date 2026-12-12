import { prisma } from "@/server/db";
import { getWorkspaceData, getWorkspaceSources } from "@/server/workspace-data";
import { READING_COMPLETION_THRESHOLD } from "@/server/item-state";
import { readingMinutes } from "@/server/reading-time";
import { readLlmSummaryFromMetadata } from "@/server/summary-metadata";
import { getLibraryAnnotations, type LibraryAnnotationEntry } from "@/server/annotations";

export type TodayArticleSummary = {
  id: string;
  title: string;
  url: string | null;
  type: string;
  sourceName: string | null;
  sourceType: string | null;
  publishedAt: Date | null;
  createdAt: Date;
  lastReadAt: Date | null;
  readingProgress: number;
  readingMinutes: number | null;
  remainingMinutes: number | null;
  starred: boolean;
  savedToLibrary: boolean;
  archivedAt: Date | null;
  summaryText: string | null;
  summaryLanguage: string | null;
  excerpt: string | null;
};

export type TodaySubscriptionsSummary = {
  unreadTotal: number;
  activeSourceCount: number;
  rssUnread: number;
  newsletterUnread: number;
  recent: TodayArticleSummary[];
};

export type TodayOverview = {
  date: Date;
  savedUnreadCount: number;
  continueReading: TodayArticleSummary[];
  upNext: TodayArticleSummary[];
  subscriptions: TodaySubscriptionsSummary;
  rediscover: LibraryAnnotationEntry | null;
  totalHighlightsCount: number;
};

export function remainingReadingMinutes(totalMinutes: number | null, progress: number): number | null {
  if (!totalMinutes || totalMinutes <= 0) return null;
  const clamped = Math.max(0, Math.min(1, progress));
  return Math.max(1, Math.ceil(totalMinutes * (1 - clamped)));
}

export function pickDailyHighlight(
  annotations: LibraryAnnotationEntry[],
  now: Date = new Date()
): LibraryAnnotationEntry | null {
  if (annotations.length === 0) return null;
  const sevenDaysAgo = now.getTime() - 7 * 86_400_000;
  const older = annotations.filter((entry) => new Date(entry.createdAt).getTime() <= sevenDaysAgo);
  const pool = older.length > 0 ? older : annotations;
  const dayKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}-${String(now.getUTCDate()).padStart(2, "0")}`;
  let hash = 2166136261;
  for (let i = 0; i < dayKey.length; i += 1) {
    hash ^= dayKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const index = (hash >>> 0) % pool.length;
  return pool[index] ?? pool[0] ?? null;
}

function toExcerpt(text: string | null | undefined, maxLength = 180): string | null {
  if (!text) return null;
  const compact = text.replace(/\s+/g, " ").trim();
  if (!compact) return null;
  if (compact.length <= maxLength) return compact;
  return `${compact.slice(0, maxLength - 1).trim()}…`;
}

type RawTodayItem = {
  id: string;
  title: string;
  url: string | null;
  type: string;
  publishedAt: Date | null;
  createdAt: Date;
  lastReadAt: Date | null;
  readingProgress: number;
  starred: boolean;
  savedToLibrary: boolean;
  archivedAt: Date | null;
  source: { name: string; type: string } | null;
  document: { text: string; metadataJson: string } | null;
};

function mapTodayArticle(item: RawTodayItem): TodayArticleSummary {
  const minutes = readingMinutes(item.document?.text);
  const llmSummary = readLlmSummaryFromMetadata(item.document?.metadataJson);
  return {
    id: item.id,
    title: item.title,
    url: item.url,
    type: item.type,
    sourceName: item.source?.name ?? null,
    sourceType: item.source?.type ?? null,
    publishedAt: item.publishedAt,
    createdAt: item.createdAt,
    lastReadAt: item.lastReadAt,
    readingProgress: item.readingProgress,
    readingMinutes: minutes,
    remainingMinutes: remainingReadingMinutes(minutes, item.readingProgress),
    starred: item.starred,
    savedToLibrary: item.savedToLibrary,
    archivedAt: item.archivedAt,
    summaryText: llmSummary?.overview ?? null,
    summaryLanguage: llmSummary?.language ?? null,
    excerpt: toExcerpt(item.document?.text)
  };
}

export async function getTodayOverview(): Promise<TodayOverview> {
  const { library } = await getWorkspaceData();
  const itemSelect = {
    id: true,
    title: true,
    url: true,
    type: true,
    publishedAt: true,
    createdAt: true,
    lastReadAt: true,
    readingProgress: true,
    starred: true,
    savedToLibrary: true,
    archivedAt: true,
    source: { select: { name: true, type: true } },
    document: { select: { text: true, metadataJson: true } }
  } as const;

  const libraryScope = {
    libraryId: library.id,
    savedToLibrary: true,
    archivedAt: null,
    deletedAt: null,
    status: "ready"
  } as const;

  const [continueRaw, upNextRaw, savedUnreadCount, sources, recentSubscriptionRaw, annotations] = await Promise.all([
    prisma.item.findMany({
      where: {
        ...libraryScope,
        readingProgress: { gt: 0.02, lt: READING_COMPLETION_THRESHOLD }
      },
      select: itemSelect,
      orderBy: [{ lastReadAt: "desc" }, { updatedAt: "desc" }],
      take: 3
    }),
    prisma.item.findMany({
      where: {
        ...libraryScope,
        readingProgress: { lt: READING_COMPLETION_THRESHOLD }
      },
      select: itemSelect,
      orderBy: [{ starred: "desc" }, { activityAt: "desc" }, { createdAt: "desc" }],
      take: 10
    }),
    prisma.item.count({
      where: {
        ...libraryScope,
        readingProgress: { lt: READING_COMPLETION_THRESHOLD }
      }
    }),
    getWorkspaceSources(),
    prisma.item.findMany({
      where: {
        libraryId: library.id,
        deletedAt: null,
        status: "ready",
        readingProgress: { lt: READING_COMPLETION_THRESHOLD },
        source: { is: { type: { in: ["rss", "newsletter"] }, status: { not: "unsubscribed" } } }
      },
      select: itemSelect,
      orderBy: [{ feedAt: "desc" }, { createdAt: "desc" }],
      take: 4
    }),
    getLibraryAnnotations()
  ]);

  const continueIds = new Set(continueRaw.map((item) => item.id));
  const continueReading = continueRaw.map(mapTodayArticle);
  const upNext = upNextRaw
    .filter((item) => !continueIds.has(item.id))
    .slice(0, 5)
    .map(mapTodayArticle);

  const rssSources = sources.filter((source) => source.type === "rss");
  const newsletterSources = sources.filter((source) => source.type === "newsletter");
  const rssUnread = rssSources[0]?.streamUnreadCount ?? 0;
  const newsletterUnread = newsletterSources[0]?.streamUnreadCount ?? 0;
  const activeSourceCount = [...rssSources, ...newsletterSources].filter((source) => source.unreadCount > 0).length;

  const now = new Date();
  return {
    date: now,
    savedUnreadCount,
    continueReading,
    upNext,
    subscriptions: {
      unreadTotal: rssUnread + newsletterUnread,
      activeSourceCount,
      rssUnread,
      newsletterUnread,
      recent: recentSubscriptionRaw.map(mapTodayArticle)
    },
    rediscover: pickDailyHighlight(annotations, now),
    totalHighlightsCount: annotations.length
  };
}
