"use client";

import { useEffect, useState } from "react";
import { SuggestedArticleTags, type SuggestedArticleTagsData } from "@/app/suggested-article-tags";
import { regenerateArticleSummaryAction } from "@/app/actions";
import { RegenerateSummaryForm } from "@/app/regenerate-summary-form";
import { pickLocale, type SystemLanguage } from "@/app/i18n";
import { snippetReadingLanguage } from "@/app/reader-language";
import {
  readStoredSummaryMode,
  storeSummaryMode,
  SUMMARY_DISPLAY_MODES,
  type SummaryDisplayMode
} from "@/app/theme-controller";

const SUMMARY_CARD_COPY: Record<SystemLanguage, {
  summaryLabel: string;
  skipToArticle: string;
  keyPointsCount: (count: number) => string;
  hideKeyPoints: string;
  keyPointsLabel: string;
  hiddenLabel: string;
  showSummary: string;
  modeAria: string;
  modes: Record<SummaryDisplayMode, string>;
}> = {
  en: {
    summaryLabel: "Summary",
    skipToArticle: "Skip to article ↓",
    keyPointsCount: (count) => `${count} ${count === 1 ? "key point" : "key points"}`,
    hideKeyPoints: "Hide details",
    keyPointsLabel: "Key points",
    hiddenLabel: "AI summary hidden",
    showSummary: "Show",
    modeAria: "Summary display mode",
    modes: { minimal: "Minimal", standard: "Standard", hidden: "Hidden" }
  },
  "zh-Hans": {
    summaryLabel: "摘要",
    skipToArticle: "跳到正文 ↓",
    keyPointsCount: (count) => `${count} 个要点`,
    hideKeyPoints: "收起要点",
    keyPointsLabel: "关键要点",
    hiddenLabel: "AI 摘要已隐藏",
    showSummary: "展开",
    modeAria: "摘要显示模式",
    modes: { minimal: "简洁", standard: "标准", hidden: "隐藏" }
  },
  "zh-Hant": {
    summaryLabel: "摘要",
    skipToArticle: "跳至內文 ↓",
    keyPointsCount: (count) => `${count} 個要點`,
    hideKeyPoints: "收合要點",
    keyPointsLabel: "關鍵要點",
    hiddenLabel: "AI 摘要已隱藏",
    showSummary: "展開",
    modeAria: "摘要顯示模式",
    modes: { minimal: "簡潔", standard: "標準", hidden: "隱藏" }
  },
  ja: {
    summaryLabel: "要約",
    skipToArticle: "本文へスキップ ↓",
    keyPointsCount: (count) => `要点 ${count} 件`,
    hideKeyPoints: "折りたたむ",
    keyPointsLabel: "主なポイント",
    hiddenLabel: "AI 要約を非表示中",
    showSummary: "表示",
    modeAria: "要約の表示モード",
    modes: { minimal: "ミニマル", standard: "標準", hidden: "非表示" }
  },
  ko: {
    summaryLabel: "요약",
    skipToArticle: "본문으로 건너뛰기 ↓",
    keyPointsCount: (count) => `핵심 포인트 ${count}개`,
    hideKeyPoints: "접기",
    keyPointsLabel: "핵심 요약",
    hiddenLabel: "AI 요약 숨겨짐",
    showSummary: "보기",
    modeAria: "요약 표시 모드",
    modes: { minimal: "간략히", standard: "표준", hidden: "숨김" }
  }
};

export function ReaderSummaryCard({
  itemId,
  language,
  locale,
  returnTo,
  overview,
  points,
  suggestions,
  initialMode = "minimal"
}: {
  itemId: string;
  language?: string | null;
  locale: SystemLanguage;
  returnTo: string;
  overview: string;
  points: string[];
  suggestions?: SuggestedArticleTagsData;
  initialMode?: SummaryDisplayMode;
}) {
  const [mode, setMode] = useState<SummaryDisplayMode>(initialMode);
  const [minimalExpanded, setMinimalExpanded] = useState(false);

  useEffect(() => {
    setMode(readStoredSummaryMode());
    const onChange = () => setMode(readStoredSummaryMode());
    window.addEventListener("curioflow-summary-mode-change", onChange);
    return () => window.removeEventListener("curioflow-summary-mode-change", onChange);
  }, []);

  function selectMode(next: SummaryDisplayMode) {
    setMode(next);
    if (next !== "minimal") setMinimalExpanded(false);
    storeSummaryMode(next);
  }

  const sCopy = pickLocale(locale, SUMMARY_CARD_COPY);
  const summaryCardId = `reader-summary-${itemId}`;
  const overviewLang = snippetReadingLanguage(language, overview);
  const hasSuggestions = Boolean(suggestions && (suggestions.names.length > 0 || suggestions.assigned.length > 0));

  const modeSwitcher = (
    <div className="summaryModeSwitcher" role="group" aria-label={sCopy.modeAria}>
      {SUMMARY_DISPLAY_MODES.map((option) => (
        <button
          key={option.key}
          type="button"
          data-summary-mode-option={option.key}
          className={`summaryModeButton${mode === option.key ? " isActive" : ""}`}
          aria-pressed={mode === option.key}
          onClick={() => selectMode(option.key)}
        >
          {sCopy.modes[option.key]}
        </button>
      ))}
    </div>
  );

  if (mode === "hidden") {
    return (
      <section className="readerSummaryCard readerSummaryCard--hidden" id={summaryCardId} aria-label={sCopy.summaryLabel}>
        <div className="summaryHiddenBar">
          <span className="summarySpark" aria-hidden="true">✦</span>
          <span className="summaryHiddenLabel">{sCopy.hiddenLabel}</span>
          <button
            type="button"
            className="summaryRevealButton"
            data-summary-mode-option="minimal"
            onClick={() => selectMode("minimal")}
          >
            {sCopy.showSummary}
          </button>
          {modeSwitcher}
        </div>
      </section>
    );
  }

  if (mode === "minimal") {
    return (
      <section className={`readerSummaryCard readerSummaryCard--minimal${minimalExpanded ? " isExpanded" : ""}`} id={summaryCardId} aria-label={sCopy.summaryLabel}>
        <div className="summaryMinimalRow">
          <span className="summarySpark" aria-hidden="true">✦</span>
          <p className="summaryMinimalOverview" lang={overviewLang}>{overview}</p>
        </div>
        <div className="summaryMinimalBar">
          {points.length > 0 || hasSuggestions ? (
            <button
              type="button"
              className="summaryMinimalToggle"
              aria-expanded={minimalExpanded}
              onClick={() => setMinimalExpanded((open) => !open)}
            >
              <span>{minimalExpanded ? sCopy.hideKeyPoints : (points.length > 0 ? sCopy.keyPointsCount(points.length) : sCopy.keyPointsLabel)}</span>
              <span className="summaryMinimalChevron" aria-hidden="true">{minimalExpanded ? "▴" : "▾"}</span>
            </button>
          ) : <span />}
          {modeSwitcher}
        </div>
        {minimalExpanded ? (
          <div className="summaryMinimalBody">
            {points.length > 0 ? (
              <ul>
                {points.map((point) => (
                  <li key={point} lang={snippetReadingLanguage(language, point)}>{point}</li>
                ))}
              </ul>
            ) : null}
            <RegenerateSummaryForm action={regenerateArticleSummaryAction} itemId={itemId} locale={locale} returnTo={returnTo} />
            {hasSuggestions && suggestions ? <SuggestedArticleTags key={itemId} itemId={itemId} suggestions={suggestions} locale={locale} /> : null}
          </div>
        ) : null}
      </section>
    );
  }

  return (
    <section className="readerSummaryCard readerSummaryCard--standard" id={summaryCardId} aria-label={sCopy.summaryLabel}>
      <header>
        <strong>{sCopy.summaryLabel}</strong>
        <div className="summaryHeaderActions">
          {modeSwitcher}
          <a className="summarySkip" href={`#reader-body-${itemId}`}>{sCopy.skipToArticle}</a>
        </div>
      </header>
      <p lang={overviewLang}>{overview}</p>
      {points.length > 0 ? (
        <details className="summaryDisclosure" open>
          <summary>{sCopy.keyPointsLabel}</summary>
          <ul>
            {points.map((point) => (
              <li key={point} lang={snippetReadingLanguage(language, point)}>{point}</li>
            ))}
          </ul>
          <RegenerateSummaryForm action={regenerateArticleSummaryAction} itemId={itemId} locale={locale} returnTo={returnTo} />
        </details>
      ) : (
        <RegenerateSummaryForm action={regenerateArticleSummaryAction} itemId={itemId} locale={locale} returnTo={returnTo} />
      )}
      {hasSuggestions && suggestions ? <SuggestedArticleTags key={itemId} itemId={itemId} suggestions={suggestions} locale={locale} /> : null}
    </section>
  );
}
