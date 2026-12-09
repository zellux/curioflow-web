"use client";

import { pickLocale, type SystemLanguage } from "@/app/i18n";

const LABEL: Record<SystemLanguage, string> = {
  en: "Print or save as PDF",
  "zh-Hans": "打印或存为 PDF",
  "zh-Hant": "列印或存為 PDF",
  ja: "印刷または PDF に保存",
  ko: "인쇄 또는 PDF로 저장"
};

/** Opens the browser print dialog; reader-print.css lays the article out for paper. */
export function ReaderPrintButton({ locale }: { locale: SystemLanguage }) {
  const label = pickLocale(locale, LABEL);
  return (
    <button className="readerMoreItem" data-close-menu="" data-reader-print="" onClick={() => window.print()} role="menuitem" type="button">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 9V3h12v6M6 18H4a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1h-2" />
        <path d="M6 14h12v7H6z" />
      </svg>
      <span>{label}</span>
    </button>
  );
}
