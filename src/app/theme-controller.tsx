"use client";

import { useEffect } from "react";
import { ensureReadingFontStylesheets } from "@/app/reading-fonts";

export type ReadingFont = "serif" | "sans" | "brush";
// "bright" is shown as "Paper" (kept as the stored key so existing cookies keep working).
export type ColorMode = "bright" | "white" | "dark" | "black" | "system";
export type ReadingWidth = "narrow" | "medium" | "wide";
export type StartPage = "today" | "library";
export type ListDensity = "comfortable" | "compact";
export type SummaryDisplayMode = "minimal" | "standard" | "hidden";

const FONT_STORAGE_KEY = "curioflow-reading-font";
const COLOR_MODE_STORAGE_KEY = "curioflow-color-mode";
const READING_WIDTH_STORAGE_KEY = "curioflow-reading-width";
const START_PAGE_STORAGE_KEY = "curioflow-start-page";
const LIST_DENSITY_STORAGE_KEY = "curioflow-list-density";
const SUMMARY_MODE_STORAGE_KEY = "curioflow-summary-mode";
const LEGACY_THEME_STORAGE_KEY = "curioflow-reading-theme";
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;
const FONT_CLASSES = ["font-sans", "font-brush"];
const COLOR_MODE_CLASSES = ["color-dark", "color-system", "color-white", "color-black"];
const DARK_SCHEME_QUERY = "(prefers-color-scheme: dark)";
const READING_WIDTH_CLASSES = ["reading-width-narrow", "reading-width-wide"];

export const READING_FONTS: Array<{
  key: ReadingFont;
  label: string;
  description: string;
  previewClass: string;
}> = [
  {
    key: "serif",
    label: "Classic",
    description: "Warm serif reading style",
    previewClass: "fontPreviewSerif"
  },
  {
    key: "sans",
    label: "Modern",
    description: "Clean sans reading style",
    previewClass: "fontPreviewSans"
  },
  {
    key: "brush",
    label: "Editorial",
    description: "Soft literary reading style",
    previewClass: "fontPreviewBrush"
  }
];

export const COLOR_MODES: Array<{
  key: ColorMode;
  label: string;
  description: string;
}> = [
  { key: "bright", label: "Paper", description: "Warm, light paper" },
  { key: "white", label: "White", description: "Clean, neutral white" },
  { key: "dark", label: "Dark", description: "Low-glare, night reading" },
  { key: "black", label: "Black", description: "True black, for OLED screens" },
  { key: "system", label: "System", description: "Paper by day, Dark by night" }
];

export const READING_WIDTHS: Array<{ key: ReadingWidth }> = [
  { key: "narrow" },
  { key: "medium" },
  { key: "wide" }
];

export const START_PAGES: Array<{ key: StartPage }> = [
  { key: "today" },
  { key: "library" }
];

export const LIST_DENSITIES: Array<{ key: ListDensity }> = [
  { key: "comfortable" },
  { key: "compact" }
];

export const SUMMARY_DISPLAY_MODES: Array<{ key: SummaryDisplayMode }> = [
  { key: "minimal" },
  { key: "standard" },
  { key: "hidden" }
];

export function normalizeStartPage(value: string | null | undefined): StartPage {
  return value === "today" ? "today" : "library";
}

export function normalizeListDensity(value: string | null | undefined): ListDensity {
  return value === "compact" ? "compact" : "comfortable";
}

export function normalizeSummaryMode(value: string | null | undefined): SummaryDisplayMode {
  if (value === "standard" || value === "hidden") return value;
  return "minimal";
}

function normalizeReadingFont(value: string | null | undefined): ReadingFont {
  if (value === "sans" || value === "journal") return "sans";
  if (value === "brush" || value === "quiet") return "brush";
  return "serif";
}

export function normalizeColorMode(value: string | null | undefined): ColorMode {
  return value === "white" || value === "dark" || value === "black" || value === "system" ? value : "bright";
}

function normalizeReadingWidth(value: string | null | undefined): ReadingWidth {
  if (value === "narrow" || value === "wide") return value;
  return "medium";
}

export function applyReadingFont(font: ReadingFont) {
  ensureReadingFontStylesheets(font);
  document.documentElement.classList.remove(...FONT_CLASSES);
  document.body.classList.remove(...FONT_CLASSES);
  if (font === "sans") {
    document.documentElement.classList.add("font-sans");
    document.body.classList.add("font-sans");
  }
  if (font === "brush") {
    document.documentElement.classList.add("font-brush");
    document.body.classList.add("font-brush");
  }
  document.documentElement.dataset.readingFont = font;
}

export function applyColorMode(mode: ColorMode) {
  // Black keeps .color-dark so every dark-mode rule applies; .color-black only swaps tokens.
  const isDark = mode === "dark" || mode === "black" || (mode === "system" && window.matchMedia(DARK_SCHEME_QUERY).matches);
  document.documentElement.classList.remove(...COLOR_MODE_CLASSES);
  document.body.classList.remove(...COLOR_MODE_CLASSES);
  if (mode === "system") {
    document.documentElement.classList.add("color-system");
  }
  if (isDark) {
    document.documentElement.classList.add("color-dark");
    document.body.classList.add("color-dark");
  }
  if (mode === "white" || mode === "black") {
    document.documentElement.classList.add(`color-${mode}`);
    document.body.classList.add(`color-${mode}`);
  }
  document.documentElement.dataset.colorMode = mode;
}

export function applyReadingWidth(width: ReadingWidth) {
  document.documentElement.classList.remove(...READING_WIDTH_CLASSES);
  if (width !== "medium") {
    document.documentElement.classList.add(`reading-width-${width}`);
  }
  document.documentElement.dataset.readingWidth = width;
}

export function applyListDensity(density: ListDensity) {
  document.documentElement.classList.toggle("list-density-compact", density === "compact");
  document.documentElement.dataset.listDensity = density;
}

export function readStoredFont(): ReadingFont {
  return normalizeReadingFont(
    window.localStorage.getItem(FONT_STORAGE_KEY) ??
      window.localStorage.getItem(LEGACY_THEME_STORAGE_KEY) ??
      document.documentElement.dataset.readingFont
  );
}

export function readStoredColorMode(): ColorMode {
  return normalizeColorMode(
    window.localStorage.getItem(COLOR_MODE_STORAGE_KEY) ??
      document.documentElement.dataset.colorMode
  );
}

export function readStoredReadingWidth(): ReadingWidth {
  return normalizeReadingWidth(
    window.localStorage.getItem(READING_WIDTH_STORAGE_KEY) ??
      document.documentElement.dataset.readingWidth
  );
}

export function readStoredStartPage(): StartPage {
  return normalizeStartPage(
    window.localStorage.getItem(START_PAGE_STORAGE_KEY) ??
      document.documentElement.dataset.startPage
  );
}

export function readStoredListDensity(): ListDensity {
  return normalizeListDensity(
    window.localStorage.getItem(LIST_DENSITY_STORAGE_KEY) ??
      document.documentElement.dataset.listDensity
  );
}

export function readStoredSummaryMode(): SummaryDisplayMode {
  return normalizeSummaryMode(
    window.localStorage.getItem(SUMMARY_MODE_STORAGE_KEY) ??
      document.documentElement.dataset.summaryMode
  );
}

function storePreferenceCookie(name: string, value: string) {
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${COOKIE_MAX_AGE_SECONDS}; SameSite=Lax`;
}

export function storeStartPage(startPage: StartPage) {
  window.localStorage.setItem(START_PAGE_STORAGE_KEY, startPage);
  storePreferenceCookie(START_PAGE_STORAGE_KEY, startPage);
  document.documentElement.dataset.startPage = startPage;
  window.dispatchEvent(new CustomEvent("curioflow-start-page-change", { detail: startPage }));
}

export function storeListDensity(density: ListDensity) {
  window.localStorage.setItem(LIST_DENSITY_STORAGE_KEY, density);
  storePreferenceCookie(LIST_DENSITY_STORAGE_KEY, density);
  applyListDensity(density);
  window.dispatchEvent(new CustomEvent("curioflow-list-density-change", { detail: density }));
}

export function storeSummaryMode(mode: SummaryDisplayMode) {
  window.localStorage.setItem(SUMMARY_MODE_STORAGE_KEY, mode);
  storePreferenceCookie(SUMMARY_MODE_STORAGE_KEY, mode);
  document.documentElement.dataset.summaryMode = mode;
  window.dispatchEvent(new CustomEvent("curioflow-summary-mode-change", { detail: mode }));
}

export function storeReadingFont(font: ReadingFont) {
  window.localStorage.setItem(FONT_STORAGE_KEY, font);
  storePreferenceCookie(FONT_STORAGE_KEY, font);
  applyReadingFont(font);
  window.dispatchEvent(new CustomEvent("curioflow-reading-font-change", { detail: font }));
}

export function storeColorMode(mode: ColorMode) {
  window.localStorage.setItem(COLOR_MODE_STORAGE_KEY, mode);
  storePreferenceCookie(COLOR_MODE_STORAGE_KEY, mode);
  applyColorMode(mode);
  window.dispatchEvent(new CustomEvent("curioflow-color-mode-change", { detail: mode }));
}

export function storeReadingWidth(width: ReadingWidth) {
  window.localStorage.setItem(READING_WIDTH_STORAGE_KEY, width);
  storePreferenceCookie(READING_WIDTH_STORAGE_KEY, width);
  applyReadingWidth(width);
  window.dispatchEvent(new CustomEvent("curioflow-reading-width-change", { detail: width }));
}

export function ThemeController() {
  useEffect(() => {
    const font = readStoredFont();
    const colorMode = readStoredColorMode();
    const readingWidth = readStoredReadingWidth();
    const startPage = readStoredStartPage();
    const listDensity = readStoredListDensity();
    const summaryMode = readStoredSummaryMode();
    applyReadingFont(font);
    applyColorMode(colorMode);
    applyReadingWidth(readingWidth);
    applyListDensity(listDensity);
    document.documentElement.dataset.startPage = startPage;
    document.documentElement.dataset.summaryMode = summaryMode;
    storePreferenceCookie(FONT_STORAGE_KEY, font);
    storePreferenceCookie(COLOR_MODE_STORAGE_KEY, colorMode);
    storePreferenceCookie(READING_WIDTH_STORAGE_KEY, readingWidth);
    storePreferenceCookie(START_PAGE_STORAGE_KEY, startPage);
    storePreferenceCookie(LIST_DENSITY_STORAGE_KEY, listDensity);
    storePreferenceCookie(SUMMARY_MODE_STORAGE_KEY, summaryMode);

    function handleFontChange(event: Event) {
      const font = event instanceof CustomEvent ? normalizeReadingFont(event.detail) : readStoredFont();
      applyReadingFont(font);
    }

    function handleColorModeChange(event: Event) {
      const mode = event instanceof CustomEvent ? normalizeColorMode(event.detail) : readStoredColorMode();
      applyColorMode(mode);
    }

    function handleReadingWidthChange(event: Event) {
      const width = event instanceof CustomEvent ? normalizeReadingWidth(event.detail) : readStoredReadingWidth();
      applyReadingWidth(width);
    }

    function handleListDensityChange(event: Event) {
      const density = event instanceof CustomEvent ? normalizeListDensity(event.detail) : readStoredListDensity();
      applyListDensity(density);
    }

    function handleStorage(event: StorageEvent) {
      if (event.key === FONT_STORAGE_KEY || event.key === LEGACY_THEME_STORAGE_KEY) {
        applyReadingFont(readStoredFont());
      }
      if (event.key === COLOR_MODE_STORAGE_KEY) {
        applyColorMode(readStoredColorMode());
      }
      if (event.key === READING_WIDTH_STORAGE_KEY) {
        applyReadingWidth(readStoredReadingWidth());
      }
      if (event.key === LIST_DENSITY_STORAGE_KEY) {
        applyListDensity(readStoredListDensity());
      }
    }

    const darkScheme = window.matchMedia(DARK_SCHEME_QUERY);
    function handleSystemSchemeChange() {
      if (readStoredColorMode() === "system") applyColorMode("system");
    }

    darkScheme.addEventListener("change", handleSystemSchemeChange);
    window.addEventListener("curioflow-reading-font-change", handleFontChange);
    window.addEventListener("curioflow-color-mode-change", handleColorModeChange);
    window.addEventListener("curioflow-reading-width-change", handleReadingWidthChange);
    window.addEventListener("curioflow-list-density-change", handleListDensityChange);
    window.addEventListener("storage", handleStorage);
    return () => {
      darkScheme.removeEventListener("change", handleSystemSchemeChange);
      window.removeEventListener("curioflow-reading-font-change", handleFontChange);
      window.removeEventListener("curioflow-color-mode-change", handleColorModeChange);
      window.removeEventListener("curioflow-reading-width-change", handleReadingWidthChange);
      window.removeEventListener("curioflow-list-density-change", handleListDensityChange);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  return null;
}
