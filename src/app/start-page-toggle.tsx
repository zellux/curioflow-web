"use client";

import { useEffect, useState } from "react";
import { readStoredStartPage, storeStartPage, type StartPage } from "@/app/theme-controller";

export function StartPageToggle({
  initialStartPage,
  activeLabel,
  inactiveLabel
}: {
  initialStartPage: StartPage;
  activeLabel: string;
  inactiveLabel: string;
}) {
  const [startPage, setStartPage] = useState<StartPage>(initialStartPage);

  useEffect(() => {
    setStartPage(readStoredStartPage());
    const handleChange = () => setStartPage(readStoredStartPage());
    window.addEventListener("curioflow-start-page-change", handleChange);
    return () => window.removeEventListener("curioflow-start-page-change", handleChange);
  }, []);

  const isTodayDefault = startPage === "today";

  function toggle() {
    const next: StartPage = isTodayDefault ? "library" : "today";
    setStartPage(next);
    storeStartPage(next);
  }

  return (
    <button
      type="button"
      className={`todayStartPageToggle${isTodayDefault ? " isActive" : ""}`}
      aria-pressed={isTodayDefault}
      onClick={toggle}
    >
      {isTodayDefault ? (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
          <path d="M20 6 9 17l-5-5" />
        </svg>
      ) : null}
      <span>{isTodayDefault ? activeLabel : inactiveLabel}</span>
    </button>
  );
}
