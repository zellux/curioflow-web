"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { Route } from "next";
import { pickLocale, type SystemLanguage } from "@/app/i18n";
import { OPEN_SETTINGS_EVENT } from "@/app/settings-overlay-state";
import { appHref } from "@/app/routes";
import {
  readStoredListDensity,
  storeColorMode,
  storeListDensity,
  storeSummaryMode
} from "@/app/theme-controller";

export const OPEN_COMMAND_PALETTE_EVENT = "curioflow:open-command-palette";
export const OPEN_SHORTCUTS_HELP_EVENT = "curioflow:open-shortcuts-help";
const OPEN_ADD_SOURCE_EVENT = "curioflow:open-add-source";

type CommandSource = {
  id: string;
  name: string;
  type: string;
};

type PaletteAction = {
  id: string;
  group: "search" | "navigation" | "actions" | "preferences" | "sources";
  label: string;
  detail?: string;
  keywords?: string;
  shortcut?: string[];
  run: () => void;
};

const KEYBOARD_COPY: Record<SystemLanguage, {
  commandPlaceholder: string;
  commandAria: string;
  noCommands: string;
  footerHint: string;
  groups: Record<PaletteAction["group"], string>;
  searchLibraryFor: (query: string) => string;
  navToday: string;
  navLibrary: string;
  navSubscriptions: string;
  navNewsletters: string;
  navTags: string;
  navStarred: string;
  navHighlights: string;
  navArchive: string;
  actAddUrl: string;
  actAddRss: string;
  actOpenSettings: string;
  actShowShortcuts: string;
  prefCompact: string;
  prefComfortable: string;
  prefSummaryMinimal: string;
  prefSummaryStandard: string;
  prefSummaryHidden: string;
  prefThemePaper: string;
  prefThemeDark: string;
  prefThemeSystem: string;
  sourceFeed: string;
  sourceNewsletter: string;
  helpTitle: string;
  helpClose: string;
  helpGroupList: string;
  helpGroupReader: string;
  helpGroupNav: string;
  helpGroupGlobal: string;
  scNextArticle: string;
  scPrevArticle: string;
  scOpenArticle: string;
  scSaveLibrary: string;
  scArchive: string;
  scStar: string;
  scFocusSearch: string;
  scBackClose: string;
  scCommandMenu: string;
  scHelp: string;
  scGoToday: string;
  scGoLibrary: string;
  scGoSubscriptions: string;
  scGoHighlights: string;
  scGoArchive: string;
  scScroll: string;
}> = {
  en: {
    commandPlaceholder: "Jump to a view, source, action, or search library…",
    commandAria: "Command menu",
    noCommands: "No matching commands.",
    footerHint: "↑↓ Navigate · Enter Select · Esc Close",
    groups: {
      search: "Search",
      navigation: "Navigation",
      actions: "Actions",
      preferences: "Display",
      sources: "Subscriptions"
    },
    searchLibraryFor: (query) => `Search library for “${query}”`,
    navToday: "Go to Today",
    navLibrary: "Go to Library",
    navSubscriptions: "Go to Subscriptions (RSS / Atom)",
    navNewsletters: "Go to Newsletters",
    navTags: "Go to Tags",
    navStarred: "Go to Starred",
    navHighlights: "Go to Highlights",
    navArchive: "Go to Archive",
    actAddUrl: "Save article URL",
    actAddRss: "Subscribe to RSS / Atom feed",
    actOpenSettings: "Open Settings",
    actShowShortcuts: "Keyboard shortcuts",
    prefCompact: "Switch list to Compact density",
    prefComfortable: "Switch list to Comfortable density",
    prefSummaryMinimal: "AI Summary: Minimal (collapsed)",
    prefSummaryStandard: "AI Summary: Standard (expanded)",
    prefSummaryHidden: "AI Summary: Hidden",
    prefThemePaper: "Theme: Paper (Light)",
    prefThemeDark: "Theme: Dark",
    prefThemeSystem: "Theme: System",
    sourceFeed: "RSS / Atom",
    sourceNewsletter: "Newsletter",
    helpTitle: "Keyboard shortcuts",
    helpClose: "Close",
    helpGroupList: "Article list",
    helpGroupReader: "Reader",
    helpGroupNav: "Go to",
    helpGroupGlobal: "Global",
    scNextArticle: "Next article",
    scPrevArticle: "Previous article",
    scOpenArticle: "Open selected article",
    scSaveLibrary: "Save to Library",
    scArchive: "Archive / Restore",
    scStar: "Star / Unstar",
    scFocusSearch: "Focus search",
    scBackClose: "Back / Close",
    scCommandMenu: "Command menu",
    scHelp: "Keyboard shortcuts",
    scGoToday: "Today",
    scGoLibrary: "Library",
    scGoSubscriptions: "Subscriptions",
    scGoHighlights: "Highlights",
    scGoArchive: "Archive",
    scScroll: "Page down / up"
  },
  "zh-Hans": {
    commandPlaceholder: "跳转页面、订阅源、操作，或搜索资料库…",
    commandAria: "全局命令菜单",
    noCommands: "没有匹配的命令。",
    footerHint: "↑↓ 选择 · Enter 执行 · Esc 关闭",
    groups: {
      search: "搜索",
      navigation: "导航",
      actions: "操作",
      preferences: "显示偏好",
      sources: "订阅源"
    },
    searchLibraryFor: (query) => `在资料库中搜索 “${query}”`,
    navToday: "前往 今日",
    navLibrary: "前往 资料库",
    navSubscriptions: "前往 RSS / Atom 订阅",
    navNewsletters: "前往 Newsletter",
    navTags: "前往 标签",
    navStarred: "前往 星标",
    navHighlights: "前往 高亮与笔记",
    navArchive: "前往 归档",
    actAddUrl: "保存文章链接",
    actAddRss: "订阅 RSS / Atom",
    actOpenSettings: "打开设置",
    actShowShortcuts: "查看快捷键",
    prefCompact: "切换为 紧凑列表",
    prefComfortable: "切换为 舒适列表",
    prefSummaryMinimal: "AI 摘要：简洁（默认折叠）",
    prefSummaryStandard: "AI 摘要：标准（展开要点）",
    prefSummaryHidden: "AI 摘要：隐藏",
    prefThemePaper: "主题：纸张（浅色）",
    prefThemeDark: "主题：深色",
    prefThemeSystem: "主题：跟随系统",
    sourceFeed: "RSS / Atom",
    sourceNewsletter: "Newsletter",
    helpTitle: "键盘快捷键",
    helpClose: "关闭",
    helpGroupList: "文章列表",
    helpGroupReader: "阅读器",
    helpGroupNav: "快速跳转",
    helpGroupGlobal: "全局",
    scNextArticle: "下一篇",
    scPrevArticle: "上一篇",
    scOpenArticle: "打开选中文章",
    scSaveLibrary: "保存到资料库",
    scArchive: "归档 / 恢复",
    scStar: "星标 / 取消星标",
    scFocusSearch: "聚焦搜索",
    scBackClose: "返回 / 关闭",
    scCommandMenu: "全局命令菜单",
    scHelp: "快捷键帮助",
    scGoToday: "今日",
    scGoLibrary: "资料库",
    scGoSubscriptions: "订阅",
    scGoHighlights: "高亮",
    scGoArchive: "归档",
    scScroll: "向下 / 向上翻页"
  },
  "zh-Hant": {
    commandPlaceholder: "跳轉頁面、訂閱來源、操作，或搜尋資料庫…",
    commandAria: "全域命令選單",
    noCommands: "沒有符合的命令。",
    footerHint: "↑↓ 選擇 · Enter 執行 · Esc 關閉",
    groups: {
      search: "搜尋",
      navigation: "導覽",
      actions: "操作",
      preferences: "顯示偏好",
      sources: "訂閱來源"
    },
    searchLibraryFor: (query) => `在資料庫中搜尋「${query}」`,
    navToday: "前往 今日",
    navLibrary: "前往 資料庫",
    navSubscriptions: "前往 RSS / Atom 訂閱",
    navNewsletters: "前往 電子報",
    navTags: "前往 標籤",
    navStarred: "前往 星號",
    navHighlights: "前往 重點與筆記",
    navArchive: "前往 封存",
    actAddUrl: "儲存文章連結",
    actAddRss: "訂閱 RSS / Atom",
    actOpenSettings: "開啟設定",
    actShowShortcuts: "查看快捷鍵",
    prefCompact: "切換為 精簡列表",
    prefComfortable: "切換為 舒適列表",
    prefSummaryMinimal: "AI 摘要：簡潔（預設收合）",
    prefSummaryStandard: "AI 摘要：標準（展開要點）",
    prefSummaryHidden: "AI 摘要：隱藏",
    prefThemePaper: "主題：紙張（淺色）",
    prefThemeDark: "主題：深色",
    prefThemeSystem: "主題：跟隨系統",
    sourceFeed: "RSS / Atom",
    sourceNewsletter: "電子報",
    helpTitle: "鍵盤快捷鍵",
    helpClose: "關閉",
    helpGroupList: "文章列表",
    helpGroupReader: "閱讀器",
    helpGroupNav: "快速跳轉",
    helpGroupGlobal: "全域",
    scNextArticle: "下一篇",
    scPrevArticle: "上一篇",
    scOpenArticle: "開啟選中文章",
    scSaveLibrary: "儲存到資料庫",
    scArchive: "封存 / 還原",
    scStar: "加上 / 移除星號",
    scFocusSearch: "聚焦搜尋",
    scBackClose: "返回 / 關閉",
    scCommandMenu: "全域命令選單",
    scHelp: "快捷鍵說明",
    scGoToday: "今日",
    scGoLibrary: "資料庫",
    scGoSubscriptions: "訂閱",
    scGoHighlights: "重點",
    scGoArchive: "封存",
    scScroll: "向下 / 向上翻頁"
  },
  ja: {
    commandPlaceholder: "画面・ソース・操作へ移動、またはライブラリ検索…",
    commandAria: "コマンドメニュー",
    noCommands: "一致するコマンドがありません。",
    footerHint: "↑↓ 移動 · Enter 実行 · Esc 閉じる",
    groups: {
      search: "検索",
      navigation: "ナビゲーション",
      actions: "操作",
      preferences: "表示",
      sources: "購読ソース"
    },
    searchLibraryFor: (query) => `ライブラリから「${query}」を検索`,
    navToday: "今日へ移動",
    navLibrary: "ライブラリへ移動",
    navSubscriptions: "購読 (RSS / Atom) へ移動",
    navNewsletters: "ニュースレターへ移動",
    navTags: "タグへ移動",
    navStarred: "スター付きへ移動",
    navHighlights: "ハイライトへ移動",
    navArchive: "アーカイブへ移動",
    actAddUrl: "記事 URL を保存",
    actAddRss: "RSS / Atom を購読",
    actOpenSettings: "設定を開く",
    actShowShortcuts: "キーボードショートカット",
    prefCompact: "リストをコンパクト表示に切替",
    prefComfortable: "リストを標準表示に切替",
    prefSummaryMinimal: "AI 要約: ミニマル（折りたたみ）",
    prefSummaryStandard: "AI 要約: 標準（展開）",
    prefSummaryHidden: "AI 要約: 非表示",
    prefThemePaper: "テーマ: ペーパー",
    prefThemeDark: "テーマ: ダーク",
    prefThemeSystem: "テーマ: システム",
    sourceFeed: "RSS / Atom",
    sourceNewsletter: "ニュースレター",
    helpTitle: "キーボードショートカット",
    helpClose: "閉じる",
    helpGroupList: "記事リスト",
    helpGroupReader: "リーダー",
    helpGroupNav: "移動",
    helpGroupGlobal: "グローバル",
    scNextArticle: "次の記事",
    scPrevArticle: "前の記事",
    scOpenArticle: "選択した記事を開く",
    scSaveLibrary: "ライブラリに保存",
    scArchive: "アーカイブ / 復元",
    scStar: "スター切替",
    scFocusSearch: "検索にフォーカス",
    scBackClose: "戻る / 閉じる",
    scCommandMenu: "コマンドメニュー",
    scHelp: "ショートカット一覧",
    scGoToday: "今日",
    scGoLibrary: "ライブラリ",
    scGoSubscriptions: "購読",
    scGoHighlights: "ハイライト",
    scGoArchive: "アーカイブ",
    scScroll: "ページ送り / 戻し"
  },
  ko: {
    commandPlaceholder: "화면, 소스, 작업으로 이동하거나 라이브러리 검색…",
    commandAria: "명령 메뉴",
    noCommands: "일치하는 명령이 없습니다.",
    footerHint: "↑↓ 이동 · Enter 실행 · Esc 닫기",
    groups: {
      search: "검색",
      navigation: "탐색",
      actions: "작업",
      preferences: "표시",
      sources: "구독 소스"
    },
    searchLibraryFor: (query) => `라이브러리에서 “${query}” 검색`,
    navToday: "오늘로 이동",
    navLibrary: "라이브러리로 이동",
    navSubscriptions: "구독 (RSS / Atom)으로 이동",
    navNewsletters: "뉴스레터로 이동",
    navTags: "태그로 이동",
    navStarred: "별표로 이동",
    navHighlights: "하이라이트로 이동",
    navArchive: "보관함으로 이동",
    actAddUrl: "글 URL 저장",
    actAddRss: "RSS / Atom 구독",
    actOpenSettings: "설정 열기",
    actShowShortcuts: "키보드 단축키",
    prefCompact: "목록을 촘촘하게 표시",
    prefComfortable: "목록을 여유롭게 표시",
    prefSummaryMinimal: "AI 요약: 간략히 (접기)",
    prefSummaryStandard: "AI 요약: 표준 (펼치기)",
    prefSummaryHidden: "AI 요약: 숨김",
    prefThemePaper: "테마: 종이",
    prefThemeDark: "테마: 어둡게",
    prefThemeSystem: "테마: 시스템",
    sourceFeed: "RSS / Atom",
    sourceNewsletter: "뉴스레터",
    helpTitle: "키보드 단축키",
    helpClose: "닫기",
    helpGroupList: "글 목록",
    helpGroupReader: "리더",
    helpGroupNav: "이동",
    helpGroupGlobal: "전역",
    scNextArticle: "다음 글",
    scPrevArticle: "이전 글",
    scOpenArticle: "선택한 글 열기",
    scSaveLibrary: "라이브러리에 저장",
    scArchive: "보관 / 복원",
    scStar: "별표 전환",
    scFocusSearch: "검색 포커스",
    scBackClose: "뒤로 / 닫기",
    scCommandMenu: "명령 메뉴",
    scHelp: "단축키 도움말",
    scGoToday: "오늘",
    scGoLibrary: "라이브러리",
    scGoSubscriptions: "구독",
    scGoHighlights: "하이라이트",
    scGoArchive: "보관함",
    scScroll: "페이지 아래 / 위"
  }
};

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='textbox']"));
}

function getSelectedListCard(): HTMLElement | null {
  return document.querySelector<HTMLElement>(".feedItem.isKeyboardSelected");
}

function clearListSelection() {
  document.querySelectorAll(".feedItem.isKeyboardSelected").forEach((el) => {
    el.classList.remove("isKeyboardSelected");
  });
}

function moveListSelection(delta: 1 | -1) {
  const cards = Array.from(document.querySelectorAll<HTMLElement>(".feedList > .feedItem"));
  if (cards.length === 0) return false;
  const currentIndex = cards.findIndex((card) => card.classList.contains("isKeyboardSelected"));
  let nextIndex: number;
  if (currentIndex === -1) {
    nextIndex = delta > 0 ? 0 : cards.length - 1;
  } else {
    nextIndex = Math.max(0, Math.min(cards.length - 1, currentIndex + delta));
  }
  clearListSelection();
  const nextCard = cards[nextIndex];
  if (nextCard) {
    nextCard.classList.add("isKeyboardSelected");
    nextCard.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
  return true;
}

export function WorkspaceKeyboard({
  locale,
  sources
}: {
  locale: SystemLanguage;
  sources: CommandSource[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const goPrefixTimerRef = useRef<number | null>(null);
  const goPrefixActiveRef = useRef(false);
  const kCopy = pickLocale(locale, KEYBOARD_COPY);

  // Clear list selection when route/filter changes
  const searchKey = searchParams.toString();
  useEffect(() => {
    clearListSelection();
  }, [pathname, searchKey]);

  const openPalette = useCallback(() => {
    setHelpOpen(false);
    setQuery("");
    setSelectedIndex(0);
    setPaletteOpen(true);
  }, []);

  const openHelp = useCallback(() => {
    setPaletteOpen(false);
    setHelpOpen(true);
  }, []);

  const closeAll = useCallback(() => {
    setPaletteOpen(false);
    setHelpOpen(false);
  }, []);

  useEffect(() => {
    if (paletteOpen) {
      window.requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [paletteOpen]);

  useEffect(() => {
    const onOpenPalette = () => openPalette();
    const onOpenHelp = () => openHelp();
    window.addEventListener(OPEN_COMMAND_PALETTE_EVENT, onOpenPalette);
    window.addEventListener(OPEN_SHORTCUTS_HELP_EVENT, onOpenHelp);
    return () => {
      window.removeEventListener(OPEN_COMMAND_PALETTE_EVENT, onOpenPalette);
      window.removeEventListener(OPEN_SHORTCUTS_HELP_EVENT, onOpenHelp);
    };
  }, [openPalette, openHelp]);

  const actions = useMemo<PaletteAction[]>(() => {
    const trimmed = query.trim();
    const list: PaletteAction[] = [];

    if (trimmed) {
      list.push({
        id: "search-library",
        group: "search",
        label: kCopy.searchLibraryFor(trimmed),
        shortcut: ["↵"],
        run: () => {
          closeAll();
          router.push(`/home?q=${encodeURIComponent(trimmed)}` as Route);
        }
      });
    }

    const nav = (id: string, label: string, href: Route, shortcut: string[], keywords?: string): PaletteAction => ({
      id,
      group: "navigation",
      label,
      shortcut,
      keywords,
      run: () => {
        closeAll();
        router.push(href);
      }
    });

    list.push(
      nav("nav-today", kCopy.navToday, "/today" as Route, ["G", "T"], "today home continue reading"),
      nav("nav-library", kCopy.navLibrary, "/home" as Route, ["G", "L"], "library home saved"),
      nav("nav-subscriptions", kCopy.navSubscriptions, "/subscriptions" as Route, ["G", "S"], "rss feeds subscriptions"),
      nav("nav-newsletters", kCopy.navNewsletters, "/newsletters" as Route, [], "newsletters email"),
      nav("nav-tags", kCopy.navTags, "/tags" as Route, [], "tags labels"),
      nav("nav-starred", kCopy.navStarred, appHref({ filter: "starred" }), [], "starred favorites"),
      nav("nav-highlights", kCopy.navHighlights, "/highlights" as Route, ["G", "H"], "highlights notes annotations"),
      nav("nav-archive", kCopy.navArchive, "/archive" as Route, ["G", "A"], "archive")
    );

    list.push(
      {
        id: "act-add-url",
        group: "actions",
        label: kCopy.actAddUrl,
        keywords: "add save link url",
        run: () => {
          closeAll();
          window.dispatchEvent(new CustomEvent(OPEN_ADD_SOURCE_EVENT, { detail: { tab: "url" } }));
        }
      },
      {
        id: "act-add-rss",
        group: "actions",
        label: kCopy.actAddRss,
        keywords: "add subscribe rss feed atom",
        run: () => {
          closeAll();
          window.dispatchEvent(new CustomEvent(OPEN_ADD_SOURCE_EVENT, { detail: { tab: "rss" } }));
        }
      },
      {
        id: "act-settings",
        group: "actions",
        label: kCopy.actOpenSettings,
        keywords: "settings preferences config",
        run: () => {
          closeAll();
          window.dispatchEvent(new CustomEvent(OPEN_SETTINGS_EVENT, { detail: {} }));
        }
      },
      {
        id: "act-shortcuts",
        group: "actions",
        label: kCopy.actShowShortcuts,
        shortcut: ["?"],
        keywords: "keyboard shortcuts help keys",
        run: () => openHelp()
      }
    );

    const currentDensity = typeof window !== "undefined" ? readStoredListDensity() : "comfortable";
    list.push(
      {
        id: "pref-density-toggle",
        group: "preferences",
        label: currentDensity === "compact" ? kCopy.prefComfortable : kCopy.prefCompact,
        keywords: "density compact comfortable list view",
        run: () => {
          storeListDensity(currentDensity === "compact" ? "comfortable" : "compact");
          closeAll();
        }
      },
      {
        id: "pref-summary-minimal",
        group: "preferences",
        label: kCopy.prefSummaryMinimal,
        keywords: "summary ai minimal collapse",
        run: () => {
          storeSummaryMode("minimal");
          closeAll();
        }
      },
      {
        id: "pref-summary-standard",
        group: "preferences",
        label: kCopy.prefSummaryStandard,
        keywords: "summary ai standard expand",
        run: () => {
          storeSummaryMode("standard");
          closeAll();
        }
      },
      {
        id: "pref-summary-hidden",
        group: "preferences",
        label: kCopy.prefSummaryHidden,
        keywords: "summary ai hide hidden",
        run: () => {
          storeSummaryMode("hidden");
          closeAll();
        }
      },
      {
        id: "pref-theme-paper",
        group: "preferences",
        label: kCopy.prefThemePaper,
        keywords: "theme color paper light bright",
        run: () => {
          storeColorMode("bright");
          closeAll();
        }
      },
      {
        id: "pref-theme-dark",
        group: "preferences",
        label: kCopy.prefThemeDark,
        keywords: "theme color dark night",
        run: () => {
          storeColorMode("dark");
          closeAll();
        }
      },
      {
        id: "pref-theme-system",
        group: "preferences",
        label: kCopy.prefThemeSystem,
        keywords: "theme color system auto",
        run: () => {
          storeColorMode("system");
          closeAll();
        }
      }
    );

    for (const source of sources) {
      if (source.type !== "rss" && source.type !== "newsletter") continue;
      list.push({
        id: `source-${source.id}`,
        group: "sources",
        label: source.name,
        detail: source.type === "rss" ? kCopy.sourceFeed : kCopy.sourceNewsletter,
        keywords: `${source.name} ${source.type}`,
        run: () => {
          closeAll();
          router.push(appHref({ source: source.id, sourceKind: source.type === "rss" ? "feed" : "newsletter" }));
        }
      });
    }

    if (!trimmed) return list;
    const needle = trimmed.toLowerCase();
    return list.filter((action) => {
      if (action.group === "search") return true;
      const haystack = `${action.label} ${action.detail ?? ""} ${action.keywords ?? ""}`.toLowerCase();
      return haystack.includes(needle);
    });
  }, [query, kCopy, sources, closeAll, openHelp, router]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  // Global keyboard handler
  useEffect(() => {
    const clearGoPrefix = () => {
      goPrefixActiveRef.current = false;
      if (goPrefixTimerRef.current !== null) {
        window.clearTimeout(goPrefixTimerRef.current);
        goPrefixTimerRef.current = null;
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing) return;

      // Cmd+K / Ctrl+K toggles command palette from anywhere
      if ((event.metaKey || event.ctrlKey) && !event.altKey && (event.key === "k" || event.key === "K")) {
        event.preventDefault();
        if (paletteOpen) setPaletteOpen(false);
        else openPalette();
        return;
      }

      if (paletteOpen || helpOpen) {
        if (event.key === "Escape") {
          event.preventDefault();
          closeAll();
        }
        return;
      }

      if (
        event.defaultPrevented
        || event.metaKey
        || event.ctrlKey
        || event.altKey
        || isEditableTarget(event.target)
        || document.querySelector("[role='dialog'][aria-modal='true']")
      ) {
        return;
      }

      // ? opens keyboard shortcuts help
      if (event.key === "?" || (event.key === "/" && event.shiftKey)) {
        event.preventDefault();
        openHelp();
        return;
      }

      // Handle second key of `g` chord
      if (goPrefixActiveRef.current) {
        clearGoPrefix();
        const lower = event.key.toLowerCase();
        if (lower === "t") {
          event.preventDefault();
          router.push("/today" as Route);
          return;
        }
        if (lower === "l") {
          event.preventDefault();
          router.push("/home" as Route);
          return;
        }
        if (lower === "s") {
          event.preventDefault();
          router.push("/subscriptions" as Route);
          return;
        }
        if (lower === "h") {
          event.preventDefault();
          router.push("/highlights" as Route);
          return;
        }
        if (lower === "a") {
          event.preventDefault();
          router.push("/archive" as Route);
          return;
        }
      }

      if (event.shiftKey) return;

      if (event.key === "g" || event.key === "G") {
        goPrefixActiveRef.current = true;
        goPrefixTimerRef.current = window.setTimeout(clearGoPrefix, 1000);
        return;
      }

      // `/` focuses library search or opens command palette
      if (event.key === "/") {
        const searchInput = document.querySelector<HTMLInputElement>(".searchShell input[type='search']");
        event.preventDefault();
        if (searchInput) {
          searchInput.focus();
          searchInput.select();
        } else {
          openPalette();
        }
        return;
      }

      // List-specific shortcuts (only when NOT in reader view)
      const inReader = Boolean(document.querySelector(".readerView, .pdfReaderView"));
      if (inReader) return;

      if (event.key === "j" || event.key === "J") {
        if (moveListSelection(1)) event.preventDefault();
        return;
      }

      if (event.key === "k" || event.key === "K") {
        if (moveListSelection(-1)) event.preventDefault();
        return;
      }

      if (event.key === "Escape") {
        if (getSelectedListCard()) {
          event.preventDefault();
          clearListSelection();
        }
        return;
      }

      const selectedCard = getSelectedListCard();
      if (!selectedCard) return;

      if (event.key === "Enter") {
        const href = selectedCard.dataset.itemHref;
        if (href) {
          event.preventDefault();
          router.push(href as Route);
        }
        return;
      }

      if (event.key === "s" || event.key === "S") {
        const saveBtn = selectedCard.querySelector<HTMLButtonElement>("[data-item-save] button:not(:disabled)");
        if (saveBtn) {
          event.preventDefault();
          saveBtn.click();
        }
        return;
      }

      if (event.key === "e" || event.key === "E") {
        const archiveBtn = selectedCard.querySelector<HTMLButtonElement>("[data-item-archive] button:not(:disabled)");
        if (archiveBtn) {
          event.preventDefault();
          archiveBtn.click();
        }
        return;
      }

      if (event.key === "f" || event.key === "F") {
        const starBtn = selectedCard.querySelector<HTMLButtonElement>("[data-item-star] button:not(:disabled)");
        if (starBtn) {
          event.preventDefault();
          starBtn.click();
        }
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      clearGoPrefix();
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [paletteOpen, helpOpen, openPalette, openHelp, closeAll, router]);

  function onPaletteInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setSelectedIndex((prev) => (actions.length === 0 ? 0 : (prev + 1) % actions.length));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setSelectedIndex((prev) => (actions.length === 0 ? 0 : (prev - 1 + actions.length) % actions.length));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = actions[selectedIndex];
      if (target) target.run();
    } else if (event.key === "Escape") {
      event.preventDefault();
      closeAll();
    }
  }

  const groupedActions = useMemo(() => {
    const order: PaletteAction["group"][] = ["search", "navigation", "actions", "preferences", "sources"];
    const groups: Array<{ key: PaletteAction["group"]; items: Array<{ action: PaletteAction; flatIndex: number }> }> = [];
    let flatIndex = 0;
    for (const groupKey of order) {
      const matching = actions.filter((a) => a.group === groupKey);
      if (matching.length === 0) continue;
      groups.push({
        key: groupKey,
        items: matching.map((action) => ({ action, flatIndex: flatIndex++ }))
      });
    }
    return groups;
  }, [actions]);

  if (!paletteOpen && !helpOpen) return null;

  if (paletteOpen) {
    return (
      <div
        className="kbdModalBackdrop"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) closeAll();
        }}
      >
        <div className="commandPaletteDialog" role="dialog" aria-modal="true" aria-label={kCopy.commandAria}>
          <div className="commandPaletteInputRow">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              ref={inputRef}
              type="text"
              className="commandPaletteInput"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={onPaletteInputKeyDown}
              placeholder={kCopy.commandPlaceholder}
              aria-label={kCopy.commandAria}
            />
            <span className="commandPaletteEsc">ESC</span>
          </div>

          <div className="commandPaletteList" role="listbox">
            {groupedActions.length === 0 ? (
              <div className="commandPaletteEmpty">{kCopy.noCommands}</div>
            ) : (
              groupedActions.map((group) => (
                <div key={group.key}>
                  <div className="commandPaletteGroupLabel">{kCopy.groups[group.key]}</div>
                  {group.items.map(({ action, flatIndex }) => (
                    <button
                      key={action.id}
                      type="button"
                      role="option"
                      aria-selected={flatIndex === selectedIndex}
                      className={`commandPaletteItem${flatIndex === selectedIndex ? " isSelected" : ""}`}
                      onMouseEnter={() => setSelectedIndex(flatIndex)}
                      onClick={() => action.run()}
                    >
                      <span className="commandPaletteItemMain">
                        <strong>{action.label}</strong>
                        {action.detail ? <small>{action.detail}</small> : null}
                      </span>
                      {action.shortcut && action.shortcut.length > 0 ? (
                        <span className="commandPaletteItemKeys">
                          {action.shortcut.map((key) => <kbd key={key}>{key}</kbd>)}
                        </span>
                      ) : null}
                    </button>
                  ))}
                </div>
              ))
            )}
          </div>

          <div className="commandPaletteFooter">
            <span>{kCopy.footerHint}</span>
            <span>⌘K</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="kbdModalBackdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeAll();
      }}
    >
      <div className="shortcutsHelpDialog" role="dialog" aria-modal="true" aria-labelledby="shortcuts-help-title">
        <header className="shortcutsHelpHeader">
          <h2 id="shortcuts-help-title">{kCopy.helpTitle}</h2>
          <button type="button" className="shortcutsHelpClose" aria-label={kCopy.helpClose} onClick={closeAll}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </header>

        <div className="shortcutsHelpGrid">
          <section className="shortcutsHelpGroup">
            <h3>{kCopy.helpGroupList}</h3>
            <div className="shortcutsHelpList">
              <div className="shortcutsHelpRow"><span>{kCopy.scNextArticle}</span><span className="shortcutsHelpKeys"><kbd>J</kbd></span></div>
              <div className="shortcutsHelpRow"><span>{kCopy.scPrevArticle}</span><span className="shortcutsHelpKeys"><kbd>K</kbd></span></div>
              <div className="shortcutsHelpRow"><span>{kCopy.scOpenArticle}</span><span className="shortcutsHelpKeys"><kbd>Enter</kbd></span></div>
              <div className="shortcutsHelpRow"><span>{kCopy.scSaveLibrary}</span><span className="shortcutsHelpKeys"><kbd>S</kbd></span></div>
              <div className="shortcutsHelpRow"><span>{kCopy.scArchive}</span><span className="shortcutsHelpKeys"><kbd>E</kbd></span></div>
              <div className="shortcutsHelpRow"><span>{kCopy.scStar}</span><span className="shortcutsHelpKeys"><kbd>F</kbd></span></div>
            </div>
          </section>

          <section className="shortcutsHelpGroup">
            <h3>{kCopy.helpGroupReader}</h3>
            <div className="shortcutsHelpList">
              <div className="shortcutsHelpRow"><span>{kCopy.scScroll}</span><span className="shortcutsHelpKeys"><kbd>Space</kbd><kbd>⇧ Space</kbd></span></div>
              <div className="shortcutsHelpRow"><span>{kCopy.scSaveLibrary}</span><span className="shortcutsHelpKeys"><kbd>S</kbd></span></div>
              <div className="shortcutsHelpRow"><span>{kCopy.scArchive}</span><span className="shortcutsHelpKeys"><kbd>E</kbd></span></div>
              <div className="shortcutsHelpRow"><span>{kCopy.scStar}</span><span className="shortcutsHelpKeys"><kbd>F</kbd></span></div>
              <div className="shortcutsHelpRow"><span>{kCopy.scBackClose}</span><span className="shortcutsHelpKeys"><kbd>Esc</kbd></span></div>
            </div>
          </section>

          <section className="shortcutsHelpGroup">
            <h3>{kCopy.helpGroupNav}</h3>
            <div className="shortcutsHelpList">
              <div className="shortcutsHelpRow"><span>{kCopy.scGoToday}</span><span className="shortcutsHelpKeys"><kbd>G</kbd><kbd>T</kbd></span></div>
              <div className="shortcutsHelpRow"><span>{kCopy.scGoLibrary}</span><span className="shortcutsHelpKeys"><kbd>G</kbd><kbd>L</kbd></span></div>
              <div className="shortcutsHelpRow"><span>{kCopy.scGoSubscriptions}</span><span className="shortcutsHelpKeys"><kbd>G</kbd><kbd>S</kbd></span></div>
              <div className="shortcutsHelpRow"><span>{kCopy.scGoHighlights}</span><span className="shortcutsHelpKeys"><kbd>G</kbd><kbd>H</kbd></span></div>
              <div className="shortcutsHelpRow"><span>{kCopy.scGoArchive}</span><span className="shortcutsHelpKeys"><kbd>G</kbd><kbd>A</kbd></span></div>
            </div>
          </section>

          <section className="shortcutsHelpGroup">
            <h3>{kCopy.helpGroupGlobal}</h3>
            <div className="shortcutsHelpList">
              <div className="shortcutsHelpRow"><span>{kCopy.scCommandMenu}</span><span className="shortcutsHelpKeys"><kbd>⌘</kbd><kbd>K</kbd></span></div>
              <div className="shortcutsHelpRow"><span>{kCopy.scFocusSearch}</span><span className="shortcutsHelpKeys"><kbd>/</kbd></span></div>
              <div className="shortcutsHelpRow"><span>{kCopy.scHelp}</span><span className="shortcutsHelpKeys"><kbd>?</kbd></span></div>
              <div className="shortcutsHelpRow"><span>{kCopy.scBackClose}</span><span className="shortcutsHelpKeys"><kbd>Esc</kbd></span></div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
