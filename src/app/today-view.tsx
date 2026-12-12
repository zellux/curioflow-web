import Link from "next/link";
import type { Route } from "next";
import { readerItemRoute, type ReaderEntryContext } from "@/app/app-navigation";
import { formatReadTime, hostnameFor } from "@/app/item-display";
import { StarIcon } from "@/app/item-icons";
import { snippetReadingLanguage } from "@/app/reader-language";
import { StartPageToggle } from "@/app/start-page-toggle";
import { todayCopy } from "@/app/today-copy";
import type { SystemLanguage } from "@/app/i18n";
import type { StartPage } from "@/app/theme-controller";
import type { TodayArticleSummary, TodayOverview } from "@/server/today";

const INTL_LOCALE_MAP: Record<SystemLanguage, string> = {
  en: "en-US",
  "zh-Hans": "zh-CN",
  "zh-Hant": "zh-TW",
  ja: "ja-JP",
  ko: "ko-KR"
};

function formatTodayHeadingDate(date: Date, locale: SystemLanguage): string {
  return new Intl.DateTimeFormat(INTL_LOCALE_MAP[locale], {
    weekday: "long",
    month: "short",
    day: "numeric"
  }).format(date);
}

function sourceDisplay(article: TodayArticleSummary): string {
  if (article.sourceName) return article.sourceName;
  return hostnameFor({ url: article.url, source: null });
}

function daysSince(isoDate: string, now: Date): number {
  const diff = now.getTime() - new Date(isoDate).getTime();
  return Math.max(0, Math.floor(diff / 86_400_000));
}

export function TodayView({
  overview,
  locale,
  initialStartPage
}: {
  overview: TodayOverview;
  locale: SystemLanguage;
  initialStartPage: StartPage;
}) {
  const tCopy = todayCopy(locale);
  const entryContext: ReaderEntryContext = {
    label: tCopy.label,
    query: { view: "today" }
  };
  const primaryResume = overview.continueReading[0] ?? null;
  const secondaryResume = overview.continueReading.slice(1);
  const rediscover = overview.rediscover;
  const rediscoverDays = rediscover ? daysSince(rediscover.createdAt, overview.date) : 0;

  return (
    <div className="todayView">
      <header className="todayHeader">
        <h1>{tCopy.label}</h1>
        <div className="todayHeaderMeta">
          <span className="todayDateLabel">{formatTodayHeadingDate(overview.date, locale)}</span>
          <StartPageToggle
            initialStartPage={initialStartPage}
            activeLabel={tCopy.defaultStartPage}
            inactiveLabel={tCopy.setAsStartPage}
          />
        </div>
      </header>

      {primaryResume ? (
        <section className="todaySection" aria-labelledby="today-continue-heading">
          <div className="todaySectionHeader">
            <h2 id="today-continue-heading">{tCopy.continueReading}</h2>
          </div>
          <Link className="todayResumeHero" href={readerItemRoute(primaryResume.id, entryContext)}>
            <div className="todayResumeHeroTop">
              <span className="todayResumeSource">{sourceDisplay(primaryResume)}</span>
              <span className="todayResumeAction">{tCopy.resumeButton} →</span>
            </div>
            <h3 lang={snippetReadingLanguage(null, primaryResume.title)}>{primaryResume.title}</h3>
            {primaryResume.summaryText || primaryResume.excerpt ? (
              <p className="todayResumeExcerpt" lang={snippetReadingLanguage(primaryResume.summaryLanguage, primaryResume.summaryText ?? primaryResume.excerpt ?? "")}>
                {primaryResume.summaryText ?? primaryResume.excerpt}
              </p>
            ) : null}
            <div className="todayProgressRow">
              <span className="todayProgressTrack" aria-hidden="true">
                <span className="todayProgressFill" style={{ width: `${Math.round(primaryResume.readingProgress * 100)}%` }} />
              </span>
              <span className="todayProgressStats">
                <strong>{tCopy.percentRead(Math.round(primaryResume.readingProgress * 100))}</strong>
                {primaryResume.remainingMinutes ? (
                  <span>{formatReadTime(primaryResume.remainingMinutes, locale)} {tCopy.leftSuffix}</span>
                ) : null}
              </span>
            </div>
          </Link>

          {secondaryResume.length > 0 ? (
            <div className="todayResumeSecondary" aria-label={tCopy.alsoInProgress}>
              {secondaryResume.map((article) => (
                <Link className="todayResumeSecondaryRow" href={readerItemRoute(article.id, entryContext)} key={article.id}>
                  <span className="todayResumeSecondaryTitle" lang={snippetReadingLanguage(null, article.title)}>
                    {article.title}
                  </span>
                  <span className="todayResumeSecondaryMeta">
                    <span>{tCopy.percentRead(Math.round(article.readingProgress * 100))}</span>
                    {article.remainingMinutes ? <span>{formatReadTime(article.remainingMinutes, locale)} {tCopy.leftSuffix}</span> : null}
                  </span>
                </Link>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="todaySection" aria-labelledby="today-upnext-heading">
        <div className="todaySectionHeader">
          <h2 id="today-upnext-heading">{tCopy.upNext}</h2>
          <Link className="todaySectionLink" href={"/home" as Route}>
            {overview.savedUnreadCount > 0 ? tCopy.savedUnreadBadge(overview.savedUnreadCount) : tCopy.viewLibrary} →
          </Link>
        </div>

        {overview.upNext.length === 0 ? (
          <p className="todayEmptyNote">{tCopy.upNextEmpty}</p>
        ) : (
          <div className="todayUpNextList">
            {overview.upNext.map((article, index) => (
              <Link className="todayUpNextRow" href={readerItemRoute(article.id, entryContext)} key={article.id}>
                <span className="todayUpNextIndex">{String(index + 1).padStart(2, "0")}</span>
                <div className="todayUpNextContent">
                  <div className="todayUpNextTitleLine">
                    <h3 lang={snippetReadingLanguage(null, article.title)}>{article.title}</h3>
                    {article.starred ? (
                      <span className="todayUpNextStar" aria-hidden="true">
                        <StarIcon filled size={12} />
                      </span>
                    ) : null}
                  </div>
                  <p className="todayUpNextSub">
                    {sourceDisplay(article)}
                    {article.summaryText ? ` · ${article.summaryText}` : ""}
                  </p>
                </div>
                <span className="todayUpNextTime">{formatReadTime(article.readingMinutes, locale)}</span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="todaySection" aria-labelledby="today-subs-heading">
        <div className="todaySectionHeader">
          <h2 id="today-subs-heading">{tCopy.fromSubscriptions}</h2>
          <Link className="todaySectionLink" href={"/subscriptions" as Route}>
            {tCopy.openSubscriptions} →
          </Link>
        </div>

        <div className="todaySubsCard">
          <div className="todaySubsBanner">
            <strong>
              {overview.subscriptions.unreadTotal > 0
                ? tCopy.subscriptionsSummary(overview.subscriptions.unreadTotal, overview.subscriptions.activeSourceCount)
                : tCopy.subscriptionsAllCaughtUp}
            </strong>
            <div className="todaySubsPills">
              {overview.subscriptions.rssUnread > 0 ? (
                <Link className="todaySubsPill" href={"/subscriptions" as Route}>
                  {tCopy.rssCount(overview.subscriptions.rssUnread)}
                </Link>
              ) : null}
              {overview.subscriptions.newsletterUnread > 0 ? (
                <Link className="todaySubsPill" href={"/newsletters" as Route}>
                  {tCopy.newsletterCount(overview.subscriptions.newsletterUnread)}
                </Link>
              ) : null}
            </div>
          </div>

          {overview.subscriptions.recent.length > 0 ? (
            <div className="todaySubsRecent">
              {overview.subscriptions.recent.map((article) => (
                <Link className="todaySubsRecentRow" href={readerItemRoute(article.id, entryContext)} key={article.id}>
                  <span className="todaySubsRecentDot" aria-hidden="true" />
                  <span className="todaySubsRecentTitle" lang={snippetReadingLanguage(null, article.title)}>
                    {article.title}
                  </span>
                  <span className="todaySubsRecentSource">{sourceDisplay(article)}</span>
                  <span className="todaySubsRecentTime">{formatReadTime(article.readingMinutes, locale)}</span>
                </Link>
              ))}
            </div>
          ) : null}
        </div>
      </section>

      <section className="todaySection" aria-labelledby="today-rediscover-heading">
        <div className="todaySectionHeader">
          <h2 id="today-rediscover-heading">{tCopy.rediscover}</h2>
          <Link className="todaySectionLink" href={"/highlights" as Route}>
            {tCopy.allHighlights} →
          </Link>
        </div>

        {rediscover ? (
          <Link
            className="todayRediscoverCard"
            href={readerItemRoute(rediscover.itemId, entryContext)}
            style={{ borderLeftColor: rediscover.colorHex }}
          >
            <blockquote className="todayRediscoverQuote" lang={snippetReadingLanguage(null, rediscover.quote)}>
              “{rediscover.quote}”
            </blockquote>
            {rediscover.note ? <p className="todayRediscoverNote">{rediscover.note}</p> : null}
            <div className="todayRediscoverMeta">
              <span>
                <strong>{rediscover.item.title}</strong>
                {rediscover.item.sourceName ? ` · ${rediscover.item.sourceName}` : ""}
              </span>
              <span>{rediscoverDays === 0 ? tCopy.highlightedToday : tCopy.highlightedAgo(rediscoverDays)}</span>
            </div>
          </Link>
        ) : (
          <p className="todayEmptyNote">{tCopy.rediscoverEmpty}</p>
        )}
      </section>
    </div>
  );
}
