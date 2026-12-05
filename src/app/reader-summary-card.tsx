import { SuggestedArticleTags, type SuggestedArticleTagsData } from "@/app/suggested-article-tags";
import { SummaryDisclosure } from "@/app/summary-disclosure";
import { regenerateArticleSummaryAction } from "@/app/actions";
import { RegenerateSummaryForm } from "@/app/regenerate-summary-form";
import { pickLocale, type SystemLanguage, type UiCopy } from "@/app/i18n";
import { snippetReadingLanguage } from "@/app/reader-language";

export function ReaderSummaryCard({
  copy,
  itemId,
  language,
  locale,
  returnTo,
  overview,
  points,
  suggestions
}: {
  copy: UiCopy;
  itemId: string;
  language?: string | null;
  locale: SystemLanguage;
  returnTo: string;
  overview: string;
  points: string[];
  suggestions?: SuggestedArticleTagsData;
}) {
  const summaryCardId = `reader-summary-${itemId}`;
  const overviewLang = snippetReadingLanguage(language, overview);

  return (
    <section className="readerSummaryCard" id={summaryCardId} aria-label={copy.item.summary}>
      <header>
        <strong>{copy.item.summary}</strong>
        <a className="summarySkip" href={`#reader-body-${itemId}`}>{pickLocale(locale, { en: "Skip to article ↓", "zh-Hans": "跳到正文 ↓", "zh-Hant": "跳至內文 ↓", ja: "本文へスキップ ↓", ko: "본문으로 건너뛰기 ↓" })}</a>
      </header>
      <p lang={overviewLang}>{overview}</p>
      {points.length > 0 ? (
        <SummaryDisclosure label={pickLocale(locale, { en: "Key points", "zh-Hans": "关键要点", "zh-Hant": "關鍵要點", ja: "主なポイント", ko: "핵심 요약" })}>
          <ul>
            {points.map((point) => (
              <li key={point} lang={snippetReadingLanguage(language, point)}>{point}</li>
            ))}
          </ul>
          <RegenerateSummaryForm action={regenerateArticleSummaryAction} itemId={itemId} locale={locale} returnTo={returnTo} />
        </SummaryDisclosure>
      ) : (
        <RegenerateSummaryForm action={regenerateArticleSummaryAction} itemId={itemId} locale={locale} returnTo={returnTo} />
      )}
      {suggestions && (suggestions.names.length > 0 || suggestions.assigned.length > 0) ? <SuggestedArticleTags key={itemId} itemId={itemId} suggestions={suggestions} locale={locale} /> : null}
    </section>
  );
}
