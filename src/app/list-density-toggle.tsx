"use client";

import { useEffect, useState } from "react";
import { pickLocale, type SystemLanguage } from "@/app/i18n";
import {
  readStoredListDensity,
  storeListDensity,
  type ListDensity
} from "@/app/theme-controller";

const DENSITY_COPY: Record<SystemLanguage, {
  label: string;
  comfortable: string;
  compact: string;
}> = {
  en: { label: "List density", comfortable: "Comfortable", compact: "Compact" },
  "zh-Hans": { label: "列表密度", comfortable: "舒适", compact: "紧凑" },
  "zh-Hant": { label: "列表密度", comfortable: "舒適", compact: "精簡" },
  ja: { label: "リスト表示密度", comfortable: "標準", compact: "コンパクト" },
  ko: { label: "목록 밀도", comfortable: "여유롭게", compact: "촘촘하게" }
};

export function ListDensityToggle({
  initialDensity = "comfortable",
  locale
}: {
  initialDensity?: ListDensity;
  locale: SystemLanguage;
}) {
  const [density, setDensity] = useState<ListDensity>(initialDensity);
  const copy = pickLocale(locale, DENSITY_COPY);

  useEffect(() => {
    setDensity(readStoredListDensity());
    const onChange = () => setDensity(readStoredListDensity());
    window.addEventListener("curioflow-list-density-change", onChange);
    return () => window.removeEventListener("curioflow-list-density-change", onChange);
  }, []);

  function select(next: ListDensity) {
    setDensity(next);
    storeListDensity(next);
  }

  return (
    <div className="listDensityToggle" role="group" aria-label={copy.label}>
      <button
        type="button"
        data-density-option="comfortable"
        className={`listDensityButton${density === "comfortable" ? " isActive" : ""}`}
        aria-pressed={density === "comfortable"}
        title={copy.comfortable}
        aria-label={copy.comfortable}
        onClick={() => select("comfortable")}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="6" rx="1.5" />
          <rect x="3" y="14" width="18" height="6" rx="1.5" />
        </svg>
        <span className="listDensityLabel">{copy.comfortable}</span>
      </button>
      <button
        type="button"
        data-density-option="compact"
        className={`listDensityButton${density === "compact" ? " isActive" : ""}`}
        aria-pressed={density === "compact"}
        title={copy.compact}
        aria-label={copy.compact}
        onClick={() => select("compact")}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
          <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
        <span className="listDensityLabel">{copy.compact}</span>
      </button>
    </div>
  );
}
