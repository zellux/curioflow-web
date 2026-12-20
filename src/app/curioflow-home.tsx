import { highlightsCopy } from "@/app/highlights-copy";
import { HighlightsView } from "@/app/highlights-view";
import { starredCopy } from "@/app/starred-copy";
import { todayCopy } from "@/app/today-copy";
import { TodayView } from "@/app/today-view";
import { getLibraryAnnotations } from "@/server/annotations";
import { getTodayOverview } from "@/server/today";
import { SHOW_DRAFT_READING_TOOLS } from "@/app/workspace-features";
import { LibraryScrollRestorer } from "@/app/library-scroll-restorer";
import { Suspense } from "react";
import { ContentSkeleton, FeedListSkeleton } from "@/app/content-skeleton";
import { DebugLoading } from "@/app/debug-loading";
import WorkspaceLoading from "@/app/workspace-loading";
import { workspaceContentKey } from "@/app/workspace-location";
import { notFound } from "next/navigation";
import Link from "next/link";
import { cookies } from "next/headers";
import {
  importOpmlSourcesAction,
  addRssSourceAction,
  saveUrlAction
} from "@/app/actions";
import { buildHref, readerItemRoute, type ReaderEntryContext } from "@/app/app-navigation";
import { getWorkspaceData, getWorkspaceSources } from "@/server/workspace-data";
import { getInboxItems, getItemForReader } from "@/server/items";
import { PDF_COLLECTION_SOURCE_ID } from "@/server/item-state";
import { getLibrarySources } from "@/server/sources";
import { getOrCreateTodayBrief } from "@/server/briefs";
import { getChatThread, getChatThreads } from "@/server/chat";
import { parseChatMessageEvidence } from "@/server/chat-protocol";
import { getConnectionSettings } from "@/server/connections";
import { readingMinutes } from "@/server/reading-time";
import { getRecentDigestItems, getTodayReadableSaveCount } from "@/server/digest";
import { readLlmSummaryFromMetadata } from "@/server/summary-metadata";
import { DeleteChatThreadButton, MarkStreamReadButton, UnsubscribeSourceButton, type MarkStreamReadProps } from "@/app/confirm-dialog-buttons";
import { FeedAutoSaveToggle } from "@/app/feed-auto-save-toggle";
import { ManageFoldersButton, MoveFeedToFolderButton } from "@/app/feed-folder-controls";
import { sortedFolderNames } from "@/app/feed-folders";
import { FeedItemCard, PaginationControls } from "@/app/feed-item-card";
import { ListDensityToggle } from "@/app/list-density-toggle";
import { RetryFailedFeedButton } from "@/app/retry-failed-feed-button";
import { readerRevision } from "@/server/reader-revision";
import { ReaderStatusRefresh } from "@/app/reader-status-refresh";
import { snippetReadingLanguage } from "@/app/reader-language";
import { ReaderView } from "@/app/reader-view";
import { ReaderMoreMenu } from "@/app/reader-more-menu";
import {
  estimateRead,
  formatReadTime,
  formatDate,
  hostnameFor,
  isSummaryGenerationPending,
  itemKindLabel,
  summarize
} from "@/app/item-display";
import { DebugView } from "@/app/debug-view";
import { SettingsDialog } from "@/app/settings-dialog";
import { AddSourceDialog } from "@/app/add-source-dialog";
import { SubscriptionControls } from "@/app/subscription-controls";
import { SourceRenameHeading } from "@/app/newsletter-source-actions";
import { AskScrollAnchor } from "@/app/ask-scroll-anchor";
import { AskComposer } from "@/app/ask-composer";
import { AskMessageActions } from "@/app/ask-message-actions";
import { getUiCopy, normalizeSystemLanguage, pickLocale, type SystemLanguage, type UiCopy } from "@/app/i18n";
import type { ReadingStyleInitialState } from "@/app/reading-style-settings";
import type { ListDensity, StartPage, SummaryDisplayMode } from "@/app/theme-controller";

export type PageSearchParams = {
  add?: string;
  filter?: string;
  item?: string;
  scopeItem?: string;
  tag?: string;
  llmError?: string;
  page?: string;
  q?: string;
  pdfError?: string;
  password?: string;
  opmlError?: string;
  opmlFailed?: string;
  opmlImported?: string;
  rssError?: string;
  read?: string;
  rssPreview?: string;
  refetched?: string;
  settings?: string;
  settingsTab?: string;
  tab?: string;
  debugTab?: string;
  taskStatus?: string;
  source?: string;
  sourceKind?: string;
  status?: string;
  summary?: string;
  saved?: string;
  thread?: string;
  view?: string;
};

export type HomeProps = {
  searchParams?: Promise<PageSearchParams>;
};

type CurioflowHomeProps = HomeProps & {
  routeParams?: PageSearchParams;
};

type InboxPage = Awaited<ReturnType<typeof getInboxItems>>;
type Brief = Awaited<ReturnType<typeof getOrCreateTodayBrief>>;
type ChatThread = Awaited<ReturnType<typeof getChatThread>>;
type ChatThreads = Awaited<ReturnType<typeof getChatThreads>>;
type DigestItem = Awaited<ReturnType<typeof getRecentDigestItems>>[number];

function feedWebsite(siteUrl: string | null, feedUrl: string | null) {
  for (const candidate of [siteUrl, feedUrl]) {
    if (!candidate || !URL.canParse(candidate, feedUrl ?? undefined)) continue;
    const url = new URL(candidate, feedUrl ?? undefined);
    if (url.protocol !== "https:" && url.protocol !== "http:") continue;
    if (url.username || url.password) continue;
    return candidate === feedUrl ? url.origin : url.href;
  }
  return null;
}

function normalizeReadingFont(value: string | undefined): ReadingStyleInitialState["font"] {
  if (value === "sans" || value === "journal") return "sans";
  if (value === "brush" || value === "quiet") return "brush";
  return "serif";
}

function normalizeColorMode(value: string | undefined): ReadingStyleInitialState["colorMode"] {
  return value === "white" || value === "dark" || value === "black" || value === "system" ? value : "bright";
}

function normalizeReadingWidth(value: string | undefined): ReadingStyleInitialState["width"] {
  if (value === "narrow" || value === "wide") return value;
  return "medium";
}

function normalizeStartPageCookie(value: string | undefined): StartPage {
  return value === "today" ? "today" : "library";
}

function normalizeListDensityCookie(value: string | undefined): ListDensity {
  return value === "compact" ? "compact" : "comfortable";
}

function normalizeSummaryModeCookie(value: string | undefined): SummaryDisplayMode {
  if (value === "standard" || value === "hidden") return value;
  return "minimal";
}

type LibraryFilter = {
  query?: string;
  read?: "unread" | "read";
  sourceId?: string;
  sourceType?: string;
  status?: string;
  archived?: boolean;
  starred?: boolean;
  recentPosts?: boolean;
  page?: number;
};
type AppView = "today" | "library" | "highlights" | "brief" | "ask" | "settings" | "debug";
type AddSourceTab = "url" | "pdf" | "rss";
function digestSummary(document: DigestItem["document"] | null | undefined, copy: UiCopy) {
  const summary = readLlmSummaryFromMetadata(document?.metadataJson);
  return summary ?? { language: null, overview: summarize(document?.text, copy), points: [] };
}

function itemStatusFilter(value?: string) {
  return value && ["pending", "ready", "failed"].includes(value) ? value : undefined;
}

function readStatusFilter(value?: string): "unread" | "read" | undefined {
  if (value === "unread") return "unread";
  if (value === "read" || value === "done") return "read";
  return undefined;
}

function searchFilter(value?: string) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function pageFilter(value?: string) {
  const page = Number.parseInt(value ?? "1", 10);
  return Number.isFinite(page) && page > 1 ? page : 1;
}

function addSourceTab(value?: string, hasRssPreview = false): AddSourceTab {
  if (hasRssPreview) return "rss";
  return value === "url" || value === "pdf" || value === "rss" ? value : "url";
}


function libraryEntryContext(
  filter: LibraryFilter,
  sources: Awaited<ReturnType<typeof getLibrarySources>>,
  copy: UiCopy
): ReaderEntryContext {
  const activeSource = sources.find((source) => source.id === filter.sourceId);
  const activeSourceKind = activeSource?.type === "rss"
    ? "feed"
    : activeSource?.type === "newsletter"
      ? activeSource.type
      : undefined;
  const label = filter.query
    ? copy.common.searchResults
    : filter.starred
      ? starredCopy(copy.locale).label
      : filter.archived
      ? copy.nav.archive
      : (filter.recentPosts || filter.sourceType === "newsletter") && !filter.sourceId
        ? copy.nav.subscriptions
      : filter.status === "ready"
        ? copy.common.indexed
        : filter.sourceId === PDF_COLLECTION_SOURCE_ID || activeSource?.type === "pdf"
          ? copy.sidebar.pdf
          : activeSource?.name ?? copy.nav.library;

  return {
    label,
    query: {
      q: filter.query,
      read: filter.read,
      filter: filter.starred
        ? "starred"
        : filter.archived
        ? "archive"
        : filter.recentPosts
          ? "recent-posts"
          : filter.sourceType === "newsletter" && !filter.sourceId
            ? "newsletters"
              : undefined,
      page: filter.page && filter.page > 1 ? String(filter.page) : undefined,
      source: filter.sourceId,
      sourceKind: activeSourceKind,
      status: filter.status
    }
  };
}

function readerEntryContext(
  params: PageSearchParams | undefined,
  filter: LibraryFilter,
  sources: Awaited<ReturnType<typeof getLibrarySources>>,
  copy: UiCopy
): ReaderEntryContext {
  if (params?.view === "today") {
    return { label: todayCopy(copy.locale).label, query: { view: "today" } };
  }

  if (params?.view === "highlights") {
    return { label: highlightsCopy(copy.locale).label, query: { view: "highlights" } };
  }

  if (params?.view === "brief") {
    return { label: copy.nav.briefing, query: { view: "brief" } };
  }

  if (params?.view === "ask") {
    return { label: copy.nav.ask, query: { view: "ask", thread: params.thread } };
  }

  return libraryEntryContext(filter, sources, copy);
}

function AssistantAnswer({
  copy,
  entryContext,
  thread
}: {
  copy: UiCopy;
  entryContext: ReaderEntryContext;
  thread: ChatThread;
}) {
  if (!thread) return null;
  const assistant = [...thread.messages].reverse().find((message) => message.role === "assistant");
  if (!assistant) return null;

  const { citations } = parseChatMessageEvidence(assistant.citationsJson);

  return (
    <div className="answerCard">
      <p>{assistant.content}</p>
      {citations.length > 0 ? (
        <div>
          <strong>{copy.ask.sources}</strong>
          {citations.map((citation) => (
            <Link href={readerItemRoute(citation.itemId, entryContext)} key={`${citation.itemId}-${citation.title}`}>
              <span>{citation.source}</span>
              {citation.title}
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function LibraryView({
  copy,
  inboxPage,
  listDensity,
  locale,
  sources,
  filter,
  opmlImported,
  opmlFailed
}: {
  copy: UiCopy;
  inboxPage: Promise<InboxPage>;
  listDensity: ListDensity;
  locale: SystemLanguage;
  sources: Awaited<ReturnType<typeof getLibrarySources>>;
  filter: LibraryFilter;
  opmlImported?: string;
  opmlFailed?: string;
}) {
  const activeSource = sources.find((source) => source.id === filter.sourceId);
  const isFeedPage = activeSource?.type === "rss";
  const website = isFeedPage ? feedWebsite(activeSource.siteUrl, activeSource.url) : null;
  const isNewsletterStream = activeSource?.type === "newsletter" || filter.sourceType === "newsletter";
  const isSourceStream = filter.recentPosts || isFeedPage || isNewsletterStream;
  const showLibraryTotal = Boolean(filter.query) && !isSourceStream;
  const isArchive = Boolean(filter.archived);
  const isStarred = Boolean(filter.starred);
  const subscriptionKind = !isArchive && !isStarred && isSourceStream ? (isNewsletterStream ? "newsletter" : "feed") : null;
  const streamType = isNewsletterStream ? "newsletter" : "rss";
  const markRead: MarkStreamReadProps | null = subscriptionKind ? {
    locale,
    scopeName: activeSource?.name ?? (streamType === "newsletter" ? copy.sidebar.newsletters : copy.sidebar.feeds),
    sourceId: activeSource?.id,
    sourceType: activeSource ? undefined : streamType,
    unreadCount: activeSource ? activeSource.unreadCount : sources.find((source) => source.type === streamType)?.streamUnreadCount ?? 0
  } : null;
  const importingFeedCount = sources.filter((source) => source.type === "rss" && source.status === "importing").length;
  const filterRoute = {
    filter: isStarred
      ? "starred"
      : filter.archived
      ? "archive"
      : filter.recentPosts
        ? "recent-posts"
        : filter.sourceType === "newsletter" && !filter.sourceId
          ? "newsletters"
            : undefined,
    read: filter.read,
    source: filter.sourceId,
    status: filter.status
  };
  const searchAction = buildHref(filterRoute);
  const heading = filter.query
    ? copy.library.search(filter.query)
    : isStarred
      ? starredCopy(locale).label
      : isArchive
      ? copy.nav.archive
      : subscriptionKind && !activeSource
        ? copy.nav.subscriptions
      : filter.status === "ready"
        ? copy.common.indexed
        : filter.status === "failed"
          ? copy.common.failed
        : filter.sourceId === PDF_COLLECTION_SOURCE_ID || activeSource?.type === "pdf"
          ? copy.sidebar.pdf
          : activeSource?.name ?? copy.nav.library;
  const headingCopy = isArchive ? copy.library.archiveCopy : null;
  const canRenameSource = Boolean(
    !filter.query
    && !isArchive
    && !filter.status
    && activeSource
    && (activeSource.type === "newsletter" || activeSource.type === "rss")
  );
  const emptyStateCopy = filter.query || filter.status || filter.read
    ? pickLocale(locale, {
      en: "No articles match these filters.",
      "zh-Hans": "没有符合当前筛选的文章。",
      "zh-Hant": "沒有符合目前篩選條件的文章。",
      ja: "条件に一致する記事がありません。",
      ko: "이 필터에 일치하는 글이 없습니다."
    })
    : isStarred
    ? starredCopy(locale).empty
    : isArchive
    ? copy.library.emptyArchive
    : filter.recentPosts || isFeedPage
      ? copy.library.emptyFeeds
      : isNewsletterStream
        ? copy.library.emptyNewsletters
          : copy.library.emptyLibrary;

  return (
    <div className="libraryView">
      <div className="libraryHeading">
        <div className="libraryHeadingTitle">
          {canRenameSource && activeSource ? (
            <SourceRenameHeading key={activeSource.id} locale={locale} name={activeSource.name} sourceId={activeSource.id} website={website} />
          ) : (
            <h1>{heading}</h1>
          )}
          {headingCopy ? <p>{headingCopy}</p> : null}
        </div>
        <div className={`libraryHeadingActions${!showLibraryTotal && subscriptionKind ? " isMenuOnly" : ""}`}>
          {showLibraryTotal ? (
            <Suspense fallback={<span className="skeletonLine skeletonCount" aria-hidden="true" />}>
              <LibraryTotal inboxPage={inboxPage} copy={copy} />
            </Suspense>
          ) : null}
          <ListDensityToggle initialDensity={listDensity} locale={locale} />
          {subscriptionKind === "feed" && !activeSource ? (
            <ManageFoldersButton
              feeds={sources
                .filter((source) => source.type === "rss")
                .map((source) => ({ id: source.id, name: source.name, category: source.category, folderPosition: source.folderPosition }))}
              locale={locale}
            />
          ) : null}
          {subscriptionKind ? (
            <ReaderMoreMenu
              className="libraryHeadingMore"
              label={pickLocale(locale, { en: "Source options", "zh-Hans": "订阅源选项", "zh-Hant": "訂閱來源選項", ja: "ソースのオプション", ko: "소스 옵션" })}
            >
              {markRead ? <MarkStreamReadButton className="readerMoreItem" {...markRead} /> : null}
              {isFeedPage ? <RetryFailedFeedButton locale={locale} sourceId={activeSource.id} /> : null}
              {isFeedPage ? (
                <FeedAutoSaveToggle
                  enabled={activeSource.autoSaveToLibrary}
                  label={copy.library.autoSaveFeed}
                  locale={locale}
                  sourceId={activeSource.id}
                  variant="menu"
                />
              ) : null}
              {isFeedPage ? (
                <MoveFeedToFolderButton
                  currentFolder={activeSource.category}
                  folders={sortedFolderNames(sources.filter((source) => source.type === "rss"))}
                  locale={locale}
                  sourceId={activeSource.id}
                  sourceName={activeSource.name}
                />
              ) : null}
              {isFeedPage || activeSource?.type === "newsletter" ? (
                <>
                  <div className="readerMoreDivider" role="separator" />
                  <UnsubscribeSourceButton
                    className="readerMoreItem isDanger"
                    locale={locale}
                    returnFilter={isFeedPage ? undefined : "newsletters"}
                    sourceId={activeSource.id}
                    sourceName={activeSource.name}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                      <circle cx="5" cy="19" r="1.6" />
                      <path d="M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16M19 5 5 19" />
                    </svg>
                    <span>{copy.library.unsubscribe}</span>
                  </UnsubscribeSourceButton>
                </>
              ) : null}
            </ReaderMoreMenu>
          ) : null}
        </div>
      </div>

      {subscriptionKind ? <SubscriptionControls copy={copy} sources={sources} sourceId={activeSource?.id} sourceKind={subscriptionKind} /> : null}

      {opmlImported || importingFeedCount > 0 ? (
        <div className="importNotice">
          <strong>{opmlImported ? copy.library.importQueued(opmlImported) : copy.library.importQueued(String(importingFeedCount))}</strong>
          <span>
            {copy.library.importing}
            {opmlFailed ? ` · ${copy.library.importFailed(opmlFailed)}` : ""}.
          </span>
        </div>
      ) : null}

      {isFeedPage && activeSource.status === "error" ? (
        <div className="sourceHealthNotice">
          <strong>{copy.sidebar.feedError}</strong>
          <span>{copy.library.feedSourceError}</span>
        </div>
      ) : null}

      {!isSourceStream ? (
        <>
          <form action={searchAction} className={`searchShell${filter.query ? " hasQuery" : ""}`} role="search">
            {isStarred ? <input type="hidden" name="filter" value="starred" /> : null}
            {filter.status ? <input type="hidden" name="status" value={filter.status} /> : null}
            {filter.read ? <input type="hidden" name="read" value={filter.read} /> : null}
            <span className="searchIcon" aria-hidden="true">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
            </span>
            <input
              aria-label={copy.library.searchPlaceholder}
              defaultValue={filter.query ?? ""}
              key={filter.query ?? ""}
              name="q"
              placeholder={copy.library.searchPlaceholder}
              type="search"
            />
            {filter.query ? (
              <Link aria-label={copy.common.clearSearch} className="searchClear" href={searchAction} title={copy.common.clearSearch}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </Link>
            ) : null}
          </form>

          <Suspense fallback={null}>
            <LibraryFilters inboxPage={inboxPage} filter={filter} filterRoute={filterRoute} searchAction={searchAction} copy={copy} />
          </Suspense>
        </>
      ) : null}

      <Suspense key={JSON.stringify(filter)} fallback={<FeedListSkeleton locale={locale} />}>
        <LibraryItems inboxPage={inboxPage} copy={copy} sources={sources} filter={filter} emptyStateCopy={emptyStateCopy} markRead={markRead} />
      </Suspense>
    </div>
  );
}

async function LibraryTotal({ inboxPage, copy }: { inboxPage: Promise<InboxPage>; copy: UiCopy }) {
  return <span>{copy.library.totalCount((await inboxPage).total)}</span>;
}

async function LibraryFilters({ inboxPage, filter, filterRoute, searchAction, copy }: {
  inboxPage: Promise<InboxPage>;
  filter: LibraryFilter;
  filterRoute: Record<string, string | undefined>;
  searchAction: ReturnType<typeof buildHref>;
  copy: UiCopy;
}) {
  const pagination = await inboxPage;
  const showReadFilters = !filter.archived;
  if (!showReadFilters && !pagination.failedCount && !filter.status && !filter.query && !filter.read) return null;
  const allActive = !filter.status && !filter.read;
  return <div className="chips">
    <Link className={allActive ? "active" : ""} href={buildHref({ ...filterRoute, read: undefined, status: undefined, q: filter.query ?? undefined })}>{copy.common.all}</Link>
    {showReadFilters ? (
      <>
        <Link className={filter.read === "unread" && !filter.status ? "active" : ""} href={buildHref({ ...filterRoute, read: "unread", status: undefined, q: filter.query ?? undefined })}>{copy.common.unread}</Link>
        <Link className={filter.read === "read" && !filter.status ? "active" : ""} href={buildHref({ ...filterRoute, read: "read", status: undefined, q: filter.query ?? undefined })}>{copy.common.read}</Link>
      </>
    ) : null}
    {pagination.failedCount > 0 || filter.status === "failed" ? <Link className={filter.status === "failed" ? "active" : ""} href={buildHref({ ...filterRoute, read: undefined, status: "failed", q: filter.query ?? undefined })}>{copy.common.failed} · {pagination.failedCount}</Link> : null}
    {filter.query ? <Link href={searchAction}>{copy.common.clearSearch}</Link> : null}
  </div>;
}

async function LibraryItems({ inboxPage, copy, sources, filter, emptyStateCopy, markRead }: {
  inboxPage: Promise<InboxPage>;
  copy: UiCopy;
  sources: Awaited<ReturnType<typeof getLibrarySources>>;
  filter: LibraryFilter;
  emptyStateCopy: string;
  /** Subscription streams repeat "Mark all as read" below the list for readers who reach the end. */
  markRead?: MarkStreamReadProps | null;
}) {
  const pagination = await inboxPage;
  const entryContext = libraryEntryContext({ ...filter, page: pagination.page }, sources, copy);
  return <>
    {/* Restore after the rows arrive; restoring against placeholders clamps the position. */}
    <LibraryScrollRestorer key={JSON.stringify({ ...filter, page: pagination.page })} />
    <div className="feedList">
      {pagination.items.length === 0 ? <div className="emptyState"><h2>{emptyStateCopy}</h2></div> : pagination.items.map(item => (
        <FeedItemCard copy={copy} entryContext={entryContext} item={item} key={item.id} locale={copy.locale} />
      ))}
    </div>
    <PaginationControls copy={copy} entryContext={entryContext} pagination={pagination} />
    {markRead && markRead.unreadCount > 0 && pagination.items.length > 0 ? (
      <div className="streamFooterActions">
        <MarkStreamReadButton className="streamFooterButton" variant="inline" {...markRead} />
      </div>
    ) : null}
  </>;
}

const BRIEFING_VIEW_COPY: Record<SystemLanguage, {
  caughtUp: string;
  fromLibrary: string;
  leftSuffix: string;
  moreToRead: (count: number) => string;
  percentRead: (percent: number) => string;
  pickUp: string;
  revisit: string;
  startRecent: string;
  whatToRead: string;
  worthOpening: string;
}> = {
  en: {
    caughtUp: "You’re caught up with these articles. Choose another from your library.",
    fromLibrary: "From your library",
    leftSuffix: "left",
    moreToRead: (count) => `${count} more to read`,
    percentRead: (percent) => `${percent}% read`,
    pickUp: "Pick up where you left off",
    revisit: "Revisit something from your reading list.",
    startRecent: "Start with your recent saves.",
    whatToRead: "What will you read today?",
    worthOpening: "Worth opening"
  },
  "zh-Hans": {
    caughtUp: "这里的文章都读完了，去资料库挑选下一篇吧。",
    fromLibrary: "来自你的资料库",
    leftSuffix: "剩余",
    moreToRead: (count) => `还有 ${count} 篇待读`,
    percentRead: (percent) => `已读 ${percent}%`,
    pickUp: "接着上次读",
    revisit: "从之前保存的文章中挑一篇。",
    startRecent: "从最近保存的内容开始。",
    whatToRead: "今天读点什么？",
    worthOpening: "值得打开"
  },
  "zh-Hant": {
    caughtUp: "這裡的文章都讀完了，去資料庫挑選下一篇吧。",
    fromLibrary: "來自你的資料庫",
    leftSuffix: "剩餘",
    moreToRead: (count) => `還有 ${count} 篇待讀`,
    percentRead: (percent) => `已讀 ${percent}%`,
    pickUp: "接著上次讀",
    revisit: "從先前儲存的文章中挑一篇。",
    startRecent: "從最近儲存的內容開始。",
    whatToRead: "今天讀點什麼？",
    worthOpening: "值得開啟"
  },
  ja: {
    caughtUp: "これらの記事はすべて読み終えました。ライブラリから次の記事を選びましょう。",
    fromLibrary: "ライブラリより",
    leftSuffix: "残り",
    moreToRead: (count) => `あと ${count} 件の未読`,
    percentRead: (percent) => `${percent}% 既読`,
    pickUp: "前回の続きから",
    revisit: "保存リストから気になる記事を選びましょう。",
    startRecent: "最近保存した記事から始めましょう。",
    whatToRead: "今日は何を読もう？",
    worthOpening: "おすすめの記事"
  },
  ko: {
    caughtUp: "이 글들을 모두 읽었습니다. 라이브러리에서 다음 글을 골라보세요.",
    fromLibrary: "내 라이브러리에서",
    leftSuffix: "남음",
    moreToRead: (count) => `읽을 글 ${count}개 더 보기`,
    percentRead: (percent) => `${percent}% 읽음`,
    pickUp: "이어서 읽기",
    revisit: "읽기 목록에서 글을 하나 골라보세요.",
    startRecent: "최근 저장한 글부터 시작해 보세요.",
    whatToRead: "오늘은 무엇을 읽을까요?",
    worthOpening: "열어볼 만한 글"
  }
};

function BriefingView({ brief, copy, digestItems, thread, newToday }: { newToday: number; brief: Brief; copy: UiCopy; digestItems: DigestItem[]; thread: ChatThread }) {
  const bCopy = pickLocale(copy.locale, BRIEFING_VIEW_COPY);
  const entryContext: ReaderEntryContext = { label: copy.nav.briefing, query: { view: "brief" } };
  const unfinished = digestItems.filter(item => item.readingProgress > 0.02 && item.readingProgress < 0.98)
    .sort((a, b) => (b.lastReadAt?.getTime() ?? 0) - (a.lastReadAt?.getTime() ?? 0))[0];
  const candidates = digestItems.filter(item => item.id !== unfinished?.id && item.readingProgress < 0.98);
  const picks = candidates.slice(0, 3);
  const remaining = candidates.slice(3);
  return <article className="briefingView">
    <div className="briefingMeta"><span>{formatDate(brief.date, copy.locale, copy.common.noDate)}</span><strong>{bCopy.fromLibrary}</strong></div>
    <h1>{bCopy.whatToRead}</h1>
    <p className="briefingLead">{newToday ? bCopy.startRecent : bCopy.revisit}</p>
    {unfinished ? <section className="briefingResume">
      <span className="tag">{bCopy.pickUp}</span>
      <Link href={readerItemRoute(unfinished.id, entryContext)}><h2 lang={snippetReadingLanguage(null, unfinished.title)}>{unfinished.title}</h2></Link>
      <p>{bCopy.percentRead(Math.round(unfinished.readingProgress * 100))} · {formatReadTime(Math.max(1, Math.ceil((readingMinutes(unfinished.document?.text) ?? 1) * (1 - unfinished.readingProgress))), copy.locale)} {bCopy.leftSuffix}</p>
    </section> : null}
    <section className="briefingDigest">
      <div className="sectionHeading"><h2>{bCopy.worthOpening}</h2></div>
      <div className="digestList">
        {picks.length === 0 ? <p>{bCopy.caughtUp} <Link href="/home">{copy.nav.library} →</Link></p> : picks.map(item => {
          const summary = digestSummary(item.document, copy);
          return (
            <Link href={readerItemRoute(item.id, entryContext)} className="digestItem" key={item.id}>
              <div><span className="tag">{itemKindLabel(item, copy)}</span><strong>{hostnameFor(item)}</strong><em>{estimateRead(item.document?.text, copy.locale)}</em></div>
              <h2 lang={snippetReadingLanguage(null, item.title)}>{item.title}</h2>
              <p lang={snippetReadingLanguage(summary.language, summary.overview)}>{summary.overview}</p>
            </Link>
          );
        })}
      </div>
    </section>
    {remaining.length ? <details className="briefingMore"><summary>{bCopy.moreToRead(remaining.length)}</summary>{remaining.map(item => <p key={item.id}><Link href={readerItemRoute(item.id, entryContext)}>{item.title}</Link> · {estimateRead(item.document?.text, copy.locale)}</p>)}</details> : null}
    <section className="askStrip" id="ask">
      <div className="sectionHeading"><h2>{copy.ask.continueFromBriefing}</h2></div>
      <AskComposer locale={copy.locale} latestMessageId={thread?.messages.at(-1)?.id ?? null} pendingLabel={copy.ask.thinking} placeholder={copy.ask.followUpPlaceholder} sendLabel={copy.ask.ask} threadId={thread?.id} returnView="brief" />
      <AssistantAnswer copy={copy} entryContext={entryContext} thread={thread} />
    </section>
  </article>;
}

const INTL_LOCALE_MAP: Record<SystemLanguage, string> = {
  en: "en",
  "zh-Hans": "zh-CN",
  "zh-Hant": "zh-TW",
  ja: "ja",
  ko: "ko"
};

function formatChatTime(value: Date, locale: SystemLanguage) {
  const elapsedMs = value.getTime() - Date.now();
  const elapsedHours = Math.round(elapsedMs / 3_600_000);
  const language = INTL_LOCALE_MAP[locale];
  const relative = new Intl.RelativeTimeFormat(language, { numeric: "auto", style: "short" });

  if (Math.abs(elapsedHours) < 24) return relative.format(elapsedHours, "hour");
  const elapsedDays = Math.round(elapsedMs / 86_400_000);
  if (Math.abs(elapsedDays) < 7) return relative.format(elapsedDays, "day");
  return new Intl.DateTimeFormat(language, { month: "short", day: "numeric" }).format(value);
}

const ASK_VIEW_COPY: Record<SystemLanguage, {
  askAboutArticle: string;
  emptyLibrary: string;
  emptyScoped: string;
  scopeLibrary: string;
  scopeOnly: (title: string) => string;
  scopedSuggestions: [string, string];
}> = {
  en: {
    askAboutArticle: "Ask about this article",
    emptyLibrary: "Ask your saved library. Answers link back to the sources.",
    emptyScoped: "Ask about this article. Answers include passages you can inspect in the original.",
    scopeLibrary: "Saved items · includes archive",
    scopeOnly: (title) => `This article only: ${title}`,
    scopedSuggestions: ["What is the main argument of this article?", "What evidence supports the conclusion?"]
  },
  "zh-Hans": {
    askAboutArticle: "询问这篇文章",
    emptyLibrary: "向已保存的内容提问，回答附有原文依据。",
    emptyScoped: "围绕这篇文章提问，回答会附上可查看的原文依据。",
    scopeLibrary: "已保存内容 · 含归档",
    scopeOnly: (title) => `仅询问：${title}`,
    scopedSuggestions: ["这篇文章的核心观点是什么？", "哪些论据支持作者的结论？"]
  },
  "zh-Hant": {
    askAboutArticle: "詢問這篇文章",
    emptyLibrary: "向已儲存的內容提問，回答皆附原文依據。",
    emptyScoped: "針對這篇文章提問，回答會附上可檢視的原文依據。",
    scopeLibrary: "已儲存內容 · 含封存",
    scopeOnly: (title) => `僅詢問：${title}`,
    scopedSuggestions: ["這篇文章的核心論點是什麼？", "哪些論據支持作者的結論？"]
  },
  ja: {
    askAboutArticle: "この記事について質問",
    emptyLibrary: "保存済みライブラリに質問できます。回答には参照元リンクが付きます。",
    emptyScoped: "この記事について質問できます。回答には原文で確認できる箇所が付きます。",
    scopeLibrary: "保存済み記事 · アーカイブ含む",
    scopeOnly: (title) => `この記事のみ: ${title}`,
    scopedSuggestions: ["この記事の主な主張は何ですか？", "結論を支える根拠は何ですか？"]
  },
  ko: {
    askAboutArticle: "이 글에 대해 질문",
    emptyLibrary: "저장된 라이브러리에 질문하세요. 답변에 출처 링크가 포함됩니다.",
    emptyScoped: "이 글에 대해 질문하세요. 원문에서 확인할 수 있는 근거가 함께 제공됩니다.",
    scopeLibrary: "저장된 항목 · 보관함 포함",
    scopeOnly: (title) => `이 글만 대상: ${title}`,
    scopedSuggestions: ["이 글의 핵심 주장은 무엇인가요?", "결론을 뒷받침하는 근거는 무엇인가요?"]
  }
};

function AskView({ copy, locale, thread, threads, scopedItem }: { copy: UiCopy; locale: SystemLanguage; thread: ChatThread; threads: ChatThreads; scopedItem: Awaited<ReturnType<typeof getItemForReader>> }) {
  const aCopy = pickLocale(locale, ASK_VIEW_COPY);
  const entryContext: ReaderEntryContext = {
    label: copy.nav.ask,
    query: { view: "ask", thread: thread?.id }
  };
  const suggestions = scopedItem ? aCopy.scopedSuggestions : copy.ask.suggestions;
  const latestMessageId = thread?.messages[thread.messages.length - 1]?.id ?? null;

  return (
    <div className="askWorkspace">
      <input className="askHistoryToggle" id="ask-history-toggle" type="checkbox" />
      <aside className="askHistory" aria-label={copy.ask.history}>
        <header>
          <h2>{copy.ask.history}</h2>
          <label aria-label={copy.ask.closeHistory} className="askHistoryClose" htmlFor="ask-history-toggle">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </label>
        </header>
        <Link className="askNewChat" href="/ask">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
          {copy.ask.newChat}
        </Link>
        <nav>
          {threads.length === 0 ? <p>{copy.ask.noHistory}</p> : threads.map((historyThread) => (
            <div className={historyThread.id === thread?.id ? "active" : ""} key={historyThread.id}>
              <Link href={buildHref({ view: "ask", thread: historyThread.id })} title={historyThread.title}>
                <strong>{historyThread.title}</strong>
                <small>{formatChatTime(historyThread.messages[0]?.createdAt ?? historyThread.createdAt, locale)} · {copy.ask.messageCount(historyThread._count.messages)}</small>
              </Link>
              <DeleteChatThreadButton
                className="askHistoryDelete"
                locale={locale}
                threadId={historyThread.id}
                threadTitle={historyThread.title}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </DeleteChatThreadButton>
            </div>
          ))}
        </nav>
      </aside>

      <label aria-hidden="true" className="askHistoryScrim" htmlFor="ask-history-toggle" />

      <article className="askView">
        <div className={`askConversation ${!thread ? "isEmpty" : ""}`}>
          <header>
            <label aria-label={copy.ask.history} className="askHistoryOpen" htmlFor="ask-history-toggle">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M4 6h16M4 12h16M4 18h10" />
              </svg>
            </label>
            <div>
              <h1>{scopedItem ? aCopy.askAboutArticle : copy.ask.title}</h1>
              {scopedItem ? <p>{scopedItem.title}</p> : null}
            </div>
          </header>

          <div className="askMessages">
        {thread ? (
          thread.messages.map((message) => {
            const evidence = parseChatMessageEvidence(message.citationsJson);
            return (
              <div className={`askMessage ${message.role === "user" ? "isUser" : "isAssistant"}`} key={message.id}>
                {message.role === "assistant" ? <span className="askAvatar"><i /></span> : null}
                <div>
                  {evidence.activity.length > 0 || evidence.agent ? (
                    <details className="askActivity">
                      <summary>
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
                          <path d="m9 6 6 6-6 6" />
                        </svg>
                        {copy.ask.activity(evidence.activity.length + (evidence.agent ? 1 : 0))}
                      </summary>
                      <ol>
                        {evidence.activity.map((entry, index) => (
                          <li key={`${message.id}-${entry.tool}-${index}`}>
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden="true">
                              <path d="M20 6 9 17l-5-5" />
                            </svg>
                            <span><strong>{entry.label}</strong><small>{entry.detail} · {copy.ask.results(entry.resultCount)}</small></span>
                          </li>
                        ))}
                        {evidence.agent ? (
                          <li>
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden="true">
                              <path d="M20 6 9 17l-5-5" />
                            </svg>
                            <span>
                              <strong>{copy.ask.synthesis}</strong>
                              <small>{evidence.agent.mode === "model" ? evidence.agent.model ?? copy.ask.unknownModel : copy.ask.fallbackUsed}</small>
                            </span>
                          </li>
                        ) : null}
                      </ol>
                    </details>
                  ) : null}
                  <p>{message.content}</p>
                  {evidence.agent?.mode === "fallback" ? (
                    <div className="askAgentStatus isFallback">
                      <i />
                      <span>{copy.ask.fallbackUsed}</span>
                      {evidence.agent.reason ? (
                        <small>{copy.ask.fallbackReason[evidence.agent.reason]}</small>
                      ) : null}
                    </div>
                  ) : null}
                  {evidence.citations.length > 0 ? (
                    <div className="askCitations">
                      <strong>{copy.ask.sources}</strong>
                      {evidence.citations.map((citation, index) => (
                        <Link href={readerItemRoute(citation.itemId, entryContext)} key={`${message.id}-${citation.itemId}-${index}`}>
                          <span>{citation.source}</span>
                          {citation.title}
                        </Link>
                      ))}
                    </div>
                  ) : null}
                  <AskMessageActions copiedLabel={copy.ask.copied} copyLabel={copy.ask.copyMessage} text={message.content} />
                </div>
              </div>
            );
          })
        ) : (
          <div className="askEmpty">
            <span className="askAvatar"><i /></span>
            <p>{scopedItem ? aCopy.emptyScoped : aCopy.emptyLibrary}</p>
          </div>
        )}
          <AskScrollAnchor messageId={latestMessageId} />
          </div>

          <div className="askComposer">
          <AskComposer
            suggestions={!thread ? suggestions : []}
            scopeLabel={scopedItem ? aCopy.scopeOnly(scopedItem.title) : aCopy.scopeLibrary}
            itemId={scopedItem?.id}
            pendingLabel={copy.ask.thinking}
            placeholder={copy.ask.placeholder}
            locale={locale}
            latestMessageId={latestMessageId}
            sendLabel={copy.ask.ask}
            threadId={thread?.id}
          />
          </div>
        </div>
      </article>
    </div>
  );
}

export async function CurioflowHome({ searchParams, routeParams = {} }: CurioflowHomeProps) {
  const queryParams = (await searchParams) ?? {};
  const params = { ...routeParams, ...queryParams };
  // This boundary must precede workspace/settings reads. A shared route loading
  // boundary alone does not reset when only the query string changes.
  return <Suspense key={workspaceContentKey(params)} fallback={<WorkspaceLoading debug={params.view === "debug"} />}>
    <WorkspacePage params={params} />
  </Suspense>;
}

async function WorkspacePage({ params }: { params: PageSearchParams }) {
  const requestedView: AppView =
    params?.view === "debug" ? "debug" :
    params?.view === "today" ? "today" :
    params?.view === "highlights" ? "highlights" :
    params?.view === "brief" || params?.view === "digest"
      ? "brief"
      : params?.view === "ask"
          ? "ask"
          : "library";
  const activeAddTab = addSourceTab(params?.add, Boolean(params?.rssPreview));
  const starredFilter = params?.filter === "starred";
  const archivedFilter = params?.filter === "archive" || params?.view === "archive";
  const recentPostsFilter = params?.filter === "recent-posts";
  const newslettersFilter = params?.filter === "newsletters";
  const libraryFilterParam = starredFilter ? "starred" : archivedFilter ? "archive" : recentPostsFilter ? "recent-posts" : newslettersFilter ? "newsletters" : undefined;
  const currentPage = pageFilter(params?.page);
  const filter = {
    query: searchFilter(params?.q),
    read: readStatusFilter(params?.read),
    sourceId: params?.source,
    sourceType: recentPostsFilter ? "rss" : newslettersFilter ? "newsletter" : undefined,
    status: itemStatusFilter(params?.status),
    archived: archivedFilter,
    starred: starredFilter,
    recentPosts: recentPostsFilter,
    page: currentPage
  };
  const { user, llmSettings } = await getWorkspaceData();
  const rssPreviewError: string | null = searchFilter(params?.rssError) ?? null;
  const rssPreviewUrl = searchFilter(params?.rssPreview);
  const pdfError: string | null = searchFilter(params?.pdfError) ?? null;
  const opmlError: string | null = searchFilter(params?.opmlError) ?? null;

  const locale = normalizeSystemLanguage(llmSettings.systemLanguage);
  const copy = getUiCopy(locale);
  const draftReadingToolsEnabled = SHOW_DRAFT_READING_TOOLS && llmSettings.enabled;
  const view: AppView = requestedView === "debug" || requestedView === "today" || requestedView === "highlights" || draftReadingToolsEnabled ? requestedView : "library";
  const effectiveParams = requestedView === "debug" || requestedView === "today" || requestedView === "highlights" || draftReadingToolsEnabled ? params : { ...params, view: undefined, thread: undefined, scopeItem: undefined };
  const baseQuery = {
    item: params?.item,
    q: params?.q,
    read: filter.read,
    filter: libraryFilterParam,
    refetched: params?.refetched,
    source: params?.source,
    sourceKind: params?.sourceKind,
    status: params?.status,
    summary: params?.summary,
    thread: effectiveParams.thread,
    view: effectiveParams.view && effectiveParams.view !== "settings" && effectiveParams.view !== "archive" ? effectiveParams.view : undefined
  };
  const settingsCloseHref = buildHref(baseQuery);
  const settingsOpen = Boolean(params?.settings) || params?.view === "settings";
  const cookieStore = await cookies();
  const startPage: StartPage = normalizeStartPageCookie(cookieStore.get("curioflow-start-page")?.value);
  const listDensity: ListDensity = normalizeListDensityCookie(cookieStore.get("curioflow-list-density")?.value);
  const summaryMode: SummaryDisplayMode = normalizeSummaryModeCookie(cookieStore.get("curioflow-summary-mode")?.value);
  const readingStyle: ReadingStyleInitialState = {
    font: normalizeReadingFont(cookieStore.get("curioflow-reading-font")?.value),
    colorMode: normalizeColorMode(cookieStore.get("curioflow-color-mode")?.value),
    width: normalizeReadingWidth(cookieStore.get("curioflow-reading-width")?.value),
    startPage,
    listDensity,
    summaryMode
  };
  // The key changes only with the requested content, so a refresh preserves
  // visible content while navigation to a different list/article gets a fallback.
  const contentKey = JSON.stringify({ view, item: params.item, filter, thread: effectiveParams.thread, scopeItem: effectiveParams.scopeItem });
  const contentLoading = view === "debug"
    ? <DebugLoading locale={locale} />
    : <ContentSkeleton locale={locale} reader={Boolean(params.item)} />;

  return (
    <>
      <div className={`scrollArea ${view === "ask" && !params.item ? "askScrollArea" : ""}`}>
        <Suspense key={contentKey} fallback={contentLoading}>
          <WorkspacePageContent params={effectiveParams} filter={filter} view={view} copy={copy} llmEnabled={llmSettings.enabled} startPage={startPage} listDensity={listDensity} summaryMode={summaryMode} />
        </Suspense>
      </div>
      <AddSourceDialog
        initialOpen={Boolean(params?.rssPreview || params?.add === "rss" || params?.add === "url" || params?.add === "pdf")}
        initialTab={activeAddTab}
        locale={locale}
        pdfError={pdfError}
        rssPreviewError={rssPreviewError}
        rssPreviewUrl={rssPreviewUrl}
        saveUrlAction={saveUrlAction}
        subscribeRssAction={addRssSourceAction}
      />
      <SettingsDialog
        closeHref={settingsCloseHref}
        initialOpen={settingsOpen}
        initialTab={params?.settings === "newsletter" || params?.settingsTab === "newsletter"
          ? "newsletter"
          : params?.settings === "import"
            ? "import"
            : params?.settingsTab === "language" || params?.settingsTab === "model"
              ? params.settingsTab
              : "style"}
        importOpmlAction={importOpmlSourcesAction}
        locale={locale}
        llmSettings={llmSettings}
        llmError={params?.llmError}
        opmlError={opmlError}
        passwordStatus={params?.password}
        readingStyle={readingStyle}
        returnTo={settingsCloseHref}
        saved={params?.saved}
        userName={user.displayName}
      />
    </>
  );
}


async function WorkspacePageContent({ params, filter, view, copy, llmEnabled, startPage, listDensity, summaryMode }: {
  params: PageSearchParams;
  filter: LibraryFilter;
  view: AppView;
  copy: UiCopy;
  llmEnabled: boolean;
  startPage: StartPage;
  listDensity: ListDensity;
  summaryMode: SummaryDisplayMode;
}) {
  const locale = copy.locale;
  if (view === "debug") {
    return <DebugView connections={await getConnectionSettings()} llmEnabled={llmEnabled} locale={locale} />;
  }
  if (params.item) {
    const [item, sources] = await Promise.all([
      getItemForReader(params.item),
      params.source ? getWorkspaceSources() : Promise.resolve([])
    ]);
    if (!item) notFound();
    const backContext = readerEntryContext(params, filter, sources, copy);
    return <>
      <ReaderStatusRefresh itemId={item.id} revision={readerRevision(item)} active={item.type !== "pdf" && (item.status === "pending" || (llmEnabled && isSummaryGenerationPending(item.document?.metadataJson)))} />
      <ReaderView backContext={backContext} copy={copy} item={item}
        loadRelatedItems={() => getInboxItems(filter, { page: filter.page, pageSize: 20 })}
        llmEnabled={llmEnabled} locale={locale} refetched={params.refetched} summaryStatus={params.summary} summaryMode={summaryMode} returnTag={typeof params.tag === "string" ? params.tag : undefined} />
    </>;
  }
  if (view === "today") {
    return <TodayView overview={await getTodayOverview()} locale={locale} initialStartPage={startPage} />;
  }
  if (view === "highlights") {
    return <HighlightsView initialAnnotations={await getLibraryAnnotations()} locale={locale} />;
  }
  if (view === "brief") {
    const [brief, thread, digestItems, todayReadableCount] = await Promise.all([
      getOrCreateTodayBrief(), getChatThread(params.thread), getRecentDigestItems(), getTodayReadableSaveCount()
    ]);
    return <BriefingView newToday={todayReadableCount} brief={brief} copy={copy} digestItems={digestItems} thread={thread} />;
  }
  if (view === "ask") {
    const [thread, threads] = await Promise.all([getChatThread(params.thread), getChatThreads()]);
    const scopedItemId = thread?.itemId ?? params.scopeItem;
    const scopedItem = scopedItemId ? await getItemForReader(scopedItemId) : null;
    if (scopedItemId && !scopedItem) notFound();
    return <AskView scopedItem={scopedItem} copy={copy} locale={locale} thread={thread} threads={threads} />;
  }
  const sources = await getWorkspaceSources();
  // Source metadata is enough for the heading and controls. Stream the list,
  // total and pagination independently instead of awaiting them to render it.
  return <LibraryView copy={copy} inboxPage={getInboxItems(filter, { page: filter.page, pageSize: 20 })} listDensity={listDensity} locale={locale} sources={sources}
    filter={filter} opmlImported={params.opmlImported} opmlFailed={params.opmlFailed} />;
}
