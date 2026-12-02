"use client";

import { useEffect, useRef, type ReactNode } from "react";

export type SettingsTab = "style" | "language" | "model" | "import" | "newsletter" | "account" | "clients";
type SettingsTabLabels = {
  account: string;
  importFeeds: string;
  language: string;
  languageModel: string;
  newsletter: string;
  otherClients: string;
  readingStyle: string;
  title: string;
};

function GlobeIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9M12 3c-2.5 2.6-3.8 5.6-3.8 9s1.3 6.4 3.8 9" />
    </svg>
  );
}

function ChipIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <rect x="7" y="7" width="10" height="10" rx="1.5" />
      <path d="M10 7V4M14 7V4M10 20v-3M14 20v-3M7 10H4M7 14H4M20 10h-3M20 14h-3" />
    </svg>
  );
}

function AccountIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 21a7.5 7.5 0 0 1 15 0" />
    </svg>
  );
}

function ImportIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M4 6h10M4 12h16M4 18h12M18 7l2-2 2 2" />
    </svg>
  );
}

function NewsletterIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M3 6h18v12H3zM3 7l9 7 9-7" />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4" />
    </svg>
  );
}

export function SettingsTabs({
  activeTab,
  children,
  labels,
  onTabChange
}: {
  activeTab: SettingsTab;
  children: ReactNode;
  labels: SettingsTabLabels;
  onTabChange: (tab: SettingsTab) => void;
}) {
  const rail = useRef<HTMLElement>(null);
  useEffect(() => {
    rail.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeTab]);

  const tabs: Array<{ icon: React.ReactNode; key: SettingsTab; label: string }> = [
    { icon: <span className="settingsTabAa" aria-hidden="true">Aa</span>, key: "style", label: labels.readingStyle },
    { icon: <GlobeIcon />, key: "language", label: labels.language },
    { icon: <ChipIcon />, key: "model", label: labels.languageModel },
    { icon: <ImportIcon />, key: "import", label: labels.importFeeds },
    { icon: <NewsletterIcon />, key: "newsletter", label: labels.newsletter },
    { icon: <AccountIcon />, key: "account", label: labels.account },
    { icon: <DownloadIcon />, key: "clients", label: labels.otherClients }
  ];

  return (
    <div className="settingsTabsShell" data-active-tab={activeTab}>
      <div className="settingsTabsMain">
        <nav ref={rail} className="settingsTabRail" aria-label={labels.title}>
          {tabs.map((tab) => (
            <button
              aria-pressed={activeTab === tab.key}
              className="settingsTabButton"
              key={tab.key}
              onClick={() => onTabChange(tab.key)}
              type="button"
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </nav>
        <div className="settingsTabContent">
          {children}
        </div>
      </div>
    </div>
  );
}
