"use client";

import { useEffect, useState } from "react";
import { pickLocale, type SystemLanguage } from "@/app/i18n";
import {
  COLOR_MODES,
  READING_FONTS,
  READING_WIDTHS,
  START_PAGES,
  readStoredColorMode,
  readStoredFont,
  readStoredReadingWidth,
  readStoredStartPage,
  storeColorMode,
  storeReadingFont,
  storeReadingWidth,
  storeStartPage,
  type ColorMode,
  type ReadingFont,
  type ReadingWidth,
  type StartPage
} from "@/app/theme-controller";

const FONT_DETAILS: Record<ReadingFont, { cjkFont: string; latinFont: string }> = {
  serif: { cjkFont: "思源宋体", latinFont: "Source Serif 4" },
  sans: { cjkFont: "苹方", latinFont: "Nunito Sans" },
  brush: { cjkFont: "霞鹜文楷", latinFont: "Alegreya" }
};

const FONT_COPY: Record<SystemLanguage, Record<ReadingFont, { label: string; description: string }>> = {
  en: {
    serif: { label: "Classic", description: "Warm serif reading style" },
    sans: { label: "Modern", description: "Clean sans reading style" },
    brush: { label: "Editorial", description: "Soft literary reading style" }
  },
  "zh-Hans": {
    serif: { label: "经典", description: "温暖的衬线阅读样式" },
    sans: { label: "现代", description: "清爽的无衬线阅读样式" },
    brush: { label: "编辑风", description: "柔和的文学阅读样式" }
  },
  "zh-Hant": {
    serif: { label: "經典", description: "溫暖的襯線閱讀樣式" },
    sans: { label: "現代", description: "清爽的無襯線閱讀樣式" },
    brush: { label: "編輯風", description: "柔和的文學閱讀樣式" }
  },
  ja: {
    serif: { label: "クラシック", description: "温かみのある明朝スタイル" },
    sans: { label: "モダン", description: "すっきりしたゴシック体" },
    brush: { label: "エディトリアル", description: "柔らかな文芸スタイル" }
  },
  ko: {
    serif: { label: "클래식", description: "따뜻한 세리프 읽기 스타일" },
    sans: { label: "모던", description: "깔끔한 산세리프 스타일" },
    brush: { label: "에디토리얼", description: "부드러운 문학 읽기 스타일" }
  }
};

const COLOR_COPY: Record<SystemLanguage, Record<ColorMode, { label: string; description: string }>> = {
  en: {
    bright: { label: "Paper", description: "Warm, light paper" },
    white: { label: "White", description: "Clean, neutral white" },
    dark: { label: "Dark", description: "Low-glare, night reading" },
    black: { label: "Black", description: "True black, for OLED screens" },
    system: { label: "System", description: "Paper by day, Dark by night" }
  },
  "zh-Hans": {
    bright: { label: "纸张", description: "温暖的浅色纸张" },
    white: { label: "白色", description: "干净的中性白" },
    dark: { label: "深色", description: "低眩光夜间阅读" },
    black: { label: "纯黑", description: "纯黑背景，适合 OLED 屏幕" },
    system: { label: "跟随系统", description: "白天纸张，夜间深色" }
  },
  "zh-Hant": {
    bright: { label: "紙張", description: "溫暖的淺色紙張" },
    white: { label: "白色", description: "乾淨的中性白" },
    dark: { label: "深色", description: "低眩光夜間閱讀" },
    black: { label: "純黑", description: "純黑背景，適合 OLED 螢幕" },
    system: { label: "跟隨系統", description: "白天紙張，夜間深色" }
  },
  ja: {
    bright: { label: "ペーパー", description: "温かみのある明るい紙面" },
    white: { label: "ホワイト", description: "すっきりとしたニュートラルな白" },
    dark: { label: "ダーク", description: "目に優しい夜間向け配色" },
    black: { label: "ブラック", description: "OLED 向けの完全な黒" },
    system: { label: "システム", description: "昼はペーパー、夜はダーク" }
  },
  ko: {
    bright: { label: "종이", description: "따뜻하고 밝은 종이 톤" },
    white: { label: "흰색", description: "깔끔한 중립 흰색" },
    dark: { label: "어둡게", description: "눈부심이 적은 야간 읽기" },
    black: { label: "검정", description: "OLED 화면용 완전한 검정" },
    system: { label: "시스템", description: "낮에는 종이, 밤에는 어둡게" }
  }
};

const WIDTH_COPY: Record<SystemLanguage, Record<ReadingWidth, { label: string; description: string }>> = {
  en: {
    narrow: { label: "Narrow", description: "Short lines" },
    medium: { label: "Medium", description: "Balanced" },
    wide: { label: "Wide", description: "Fewer line breaks" }
  },
  "zh-Hans": {
    narrow: { label: "窄", description: "较短行宽" },
    medium: { label: "中", description: "均衡行宽" },
    wide: { label: "宽", description: "减少换行" }
  },
  "zh-Hant": {
    narrow: { label: "窄", description: "較短行寬" },
    medium: { label: "中", description: "均衡行寬" },
    wide: { label: "寬", description: "減少換行" }
  },
  ja: {
    narrow: { label: "狭い", description: "短めの行幅" },
    medium: { label: "標準", description: "バランスの良い幅" },
    wide: { label: "広い", description: "改行を少なめに" }
  },
  ko: {
    narrow: { label: "좁게", description: "짧은 줄 길이" },
    medium: { label: "보통", description: "균형 잡힌 폭" },
    wide: { label: "넓게", description: "줄바꿈 최소화" }
  }
};

const START_PAGE_COPY: Record<SystemLanguage, Record<StartPage, { label: string; description: string }>> = {
  en: {
    today: { label: "Today", description: "Continue reading, up next, and highlights" },
    library: { label: "Library", description: "All saved articles in chronological order" }
  },
  "zh-Hans": {
    today: { label: "今日", description: "继续阅读、接下来读与每日重温" },
    library: { label: "资料库", description: "按时间排列的全部已保存文章" }
  },
  "zh-Hant": {
    today: { label: "今日", description: "繼續閱讀、接下來讀與每日重溫" },
    library: { label: "資料庫", description: "依時間排列的全部已儲存文章" }
  },
  ja: {
    today: { label: "今日", description: "続きを読む・次に読む・ハイライト" },
    library: { label: "ライブラリ", description: "保存したすべての記事を時系列で表示" }
  },
  ko: {
    today: { label: "오늘", description: "이어서 읽기, 다음에 읽을 글, 하이라이트" },
    library: { label: "라이브러리", description: "저장한 모든 글을 시간순으로 표시" }
  }
};

const SECTION_COPY: Record<SystemLanguage, {
  colorIntro: string;
  colorLabel: string;
  fontIntro: string;
  fontLabel: string;
  startPageIntro: string;
  startPageLabel: string;
  widthIntro: string;
  widthLabel: string;
}> = {
  en: {
    colorIntro: "Two light and two dark backgrounds, or follow your device.",
    colorLabel: "Color",
    fontIntro: "Sets the typography used across Library and Reader.",
    fontLabel: "Font",
    startPageIntro: "Choose which view opens when you visit Curioflow.",
    startPageLabel: "Start page",
    widthIntro: "Controls how wide the article column is in the Reader.",
    widthLabel: "Reading width"
  },
  "zh-Hans": {
    colorIntro: "两种浅色、两种深色背景，也可跟随系统。",
    colorLabel: "颜色",
    fontIntro: "设置资料库和阅读器使用的字体。",
    fontLabel: "字体",
    startPageIntro: "选择打开 Curioflow 时默认进入的页面。",
    startPageLabel: "默认首页",
    widthIntro: "控制阅读器中文章栏的宽度。",
    widthLabel: "阅读宽度"
  },
  "zh-Hant": {
    colorIntro: "兩種淺色、兩種深色背景，也可跟隨系統。",
    colorLabel: "顏色",
    fontIntro: "設定資料庫與閱讀器使用的字型。",
    fontLabel: "字型",
    startPageIntro: "選擇開啟 Curioflow 時預設進入的頁面。",
    startPageLabel: "預設首頁",
    widthIntro: "控制閱讀器中文章欄位的寬度。",
    widthLabel: "閱讀寬度"
  },
  ja: {
    colorIntro: "明るい背景 2 種と暗い背景 2 種から選ぶか、デバイスの設定に合わせられます。",
    colorLabel: "カラー",
    fontIntro: "ライブラリとリーダーで使用する書体を設定します。",
    fontLabel: "フォント",
    startPageIntro: "Curioflow を開いたときに最初に表示する画面を選びます。",
    startPageLabel: "スタートページ",
    widthIntro: "リーダーでの記事カラム幅を調整します。",
    widthLabel: "本文の幅"
  },
  ko: {
    colorIntro: "밝은 배경 두 가지와 어두운 배경 두 가지 중에서 고르거나 기기 설정을 따를 수 있습니다.",
    colorLabel: "색상",
    fontIntro: "라이브러리와 리더에서 사용할 글꼴을 설정합니다.",
    fontLabel: "글꼴",
    startPageIntro: "Curioflow를 열 때 기본으로 표시할 화면을 선택합니다.",
    startPageLabel: "시작 페이지",
    widthIntro: "리더의 본문 열 너비를 조절합니다.",
    widthLabel: "읽기 너비"
  }
};

export type ReadingStyleInitialState = {
  colorMode: ColorMode;
  font: ReadingFont;
  width: ReadingWidth;
  startPage?: StartPage;
};

export function ReadingStyleSettings({
  initialStyle = { colorMode: "bright", font: "serif", width: "medium", startPage: "library" },
  locale = "en",
  onChange
}: {
  initialStyle?: ReadingStyleInitialState;
  locale?: SystemLanguage;
  onChange?: () => void;
}) {
  const [font, setFont] = useState<ReadingFont>(initialStyle.font);
  const [colorMode, setColorModeState] = useState<ColorMode>(initialStyle.colorMode);
  const [width, setWidth] = useState<ReadingWidth>(initialStyle.width);
  const [startPage, setStartPageState] = useState<StartPage>(initialStyle.startPage ?? "library");

  useEffect(() => {
    setFont(readStoredFont());
    setColorModeState(readStoredColorMode());
    setWidth(readStoredReadingWidth());
    setStartPageState(readStoredStartPage());
  }, []);

  function selectFont(nextFont: ReadingFont) {
    setFont(nextFont);
    storeReadingFont(nextFont);
    onChange?.();
  }

  function selectColorMode(nextMode: ColorMode) {
    setColorModeState(nextMode);
    storeColorMode(nextMode);
    onChange?.();
  }

  function selectWidth(nextWidth: ReadingWidth) {
    setWidth(nextWidth);
    storeReadingWidth(nextWidth);
    onChange?.();
  }

  function selectStartPage(nextStartPage: StartPage) {
    setStartPageState(nextStartPage);
    storeStartPage(nextStartPage);
    onChange?.();
  }

  const { fontLabel, colorLabel, widthLabel, startPageLabel, fontIntro, colorIntro, widthIntro, startPageIntro } = pickLocale(locale, SECTION_COPY);

  return (
    <div className="readingStyleStack">
      <section className="readingStyleGroup" aria-labelledby="reading-font-title">
        <h3 id="reading-font-title">{fontLabel}</h3>
        <p>{fontIntro}</p>
        <div className="readingStyleGrid" role="radiogroup" aria-label={fontLabel}>
          {READING_FONTS.map((option) => (
            <button
              aria-checked={font === option.key}
              className={`readingStyleCard ${font === option.key ? "isActive" : ""} ${option.previewClass}`}
              key={option.key}
              onClick={() => selectFont(option.key)}
              role="radio"
              type="button"
            >
              <span className="readingStylePreview">
                <strong>Ag</strong>
                <em>阅读</em>
                {font === option.key ? (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                ) : null}
              </span>
              <span className="readingStyleBody">
                <strong>{FONT_COPY[locale][option.key].label}</strong>
                <small>{FONT_COPY[locale][option.key].description}</small>
                <small className="readingStyleFontSample">{`${FONT_DETAILS[option.key].cjkFont} · ${FONT_DETAILS[option.key].latinFont}`}</small>
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="readingStyleGroup" aria-labelledby="reading-width-title">
        <h3 id="reading-width-title">{widthLabel}</h3>
        <p>{widthIntro}</p>
        <div className="readingWidthGrid" role="radiogroup" aria-label={widthLabel}>
          {READING_WIDTHS.map((option) => (
            <button
              aria-checked={width === option.key}
              className={`readingWidthCard ${width === option.key ? "isActive" : ""}`}
              key={option.key}
              onClick={() => selectWidth(option.key)}
              role="radio"
              type="button"
            >
              <span className={`readingWidthPreview readingWidthPreview--${option.key}`}>
                <i /><i /><i />
                {width === option.key ? (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                ) : null}
              </span>
              <span className="readingWidthBody">
                <strong>{WIDTH_COPY[locale][option.key].label}</strong>
                <small>{WIDTH_COPY[locale][option.key].description}</small>
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="readingStyleGroup" aria-labelledby="reading-color-title">
        <h3 id="reading-color-title">{colorLabel}</h3>
        <p>{colorIntro}</p>
        <div className="colorModeGrid" role="radiogroup" aria-label={colorLabel}>
          {COLOR_MODES.map((option) => (
            <button
              aria-checked={colorMode === option.key}
              className={`colorModeCard colorModeCard--${option.key} ${colorMode === option.key ? "isActive" : ""}`}
              key={option.key}
              onClick={() => selectColorMode(option.key)}
              role="radio"
              type="button"
            >
              <span className="colorModePreview">
                <i />
                <i />
                {colorMode === option.key ? (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                ) : null}
              </span>
              <span className="colorModeBody">
                <strong>{COLOR_COPY[locale][option.key].label}</strong>
                <small>{COLOR_COPY[locale][option.key].description}</small>
              </span>
            </button>
          ))}
        </div>
      </section>
      <section className="readingStyleGroup" aria-labelledby="reading-start-page-title">
        <h3 id="reading-start-page-title">{startPageLabel}</h3>
        <p>{startPageIntro}</p>
        <div className="readingWidthGrid" role="radiogroup" aria-label={startPageLabel}>
          {START_PAGES.map((option) => (
            <button
              aria-checked={startPage === option.key}
              className={`readingWidthCard ${startPage === option.key ? "isActive" : ""}`}
              key={option.key}
              onClick={() => selectStartPage(option.key)}
              role="radio"
              type="button"
            >
              <span className="readingWidthBody">
                <strong>{START_PAGE_COPY[locale][option.key].label}</strong>
                <small>{START_PAGE_COPY[locale][option.key].description}</small>
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
