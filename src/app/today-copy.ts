import { pickLocale, type SystemLanguage } from "@/app/i18n";

export type TodayCopy = {
  label: string;
  continueReading: string;
  resumeButton: string;
  percentRead: (percent: number) => string;
  leftSuffix: string;
  alsoInProgress: string;
  upNext: string;
  viewLibrary: string;
  upNextEmpty: string;
  fromSubscriptions: string;
  subscriptionsSummary: (unread: number, sources: number) => string;
  subscriptionsAllCaughtUp: string;
  rssCount: (count: number) => string;
  newsletterCount: (count: number) => string;
  openSubscriptions: string;
  openNewsletters: string;
  rediscover: string;
  allHighlights: string;
  highlightedAgo: (days: number) => string;
  highlightedToday: string;
  rediscoverEmpty: string;
  setAsStartPage: string;
  defaultStartPage: string;
  savedUnreadBadge: (count: number) => string;
};

const TODAY_COPY: Record<SystemLanguage, TodayCopy> = {
  en: {
    label: "Today",
    continueReading: "Continue reading",
    resumeButton: "Resume",
    percentRead: (percent) => `${percent}%`,
    leftSuffix: "left",
    alsoInProgress: "Also in progress",
    upNext: "Up next",
    viewLibrary: "Library",
    upNextEmpty: "You’re caught up with your library. Save a new article or browse your subscriptions.",
    fromSubscriptions: "From your subscriptions",
    subscriptionsSummary: (unread, sources) =>
      `${unread} unread ${unread === 1 ? "article" : "articles"} from ${sources} ${sources === 1 ? "source" : "sources"}`,
    subscriptionsAllCaughtUp: "All caught up across your subscriptions.",
    rssCount: (count) => `${count} RSS`,
    newsletterCount: (count) => `${count} Newsletters`,
    openSubscriptions: "Open subscriptions",
    openNewsletters: "Newsletters",
    rediscover: "Rediscover",
    allHighlights: "All highlights",
    highlightedAgo: (days) => (days === 1 ? "Highlighted yesterday" : `Highlighted ${days} days ago`),
    highlightedToday: "Highlighted today",
    rediscoverEmpty: "Highlight passages while reading to resurface them here.",
    setAsStartPage: "Set as start page",
    defaultStartPage: "Start page",
    savedUnreadBadge: (count) => `${count} unread in library`
  },
  "zh-Hans": {
    label: "今日",
    continueReading: "继续阅读",
    resumeButton: "接着读",
    percentRead: (percent) => `${percent}%`,
    leftSuffix: "剩余",
    alsoInProgress: "也在读",
    upNext: "接下来读",
    viewLibrary: "全部资料库",
    upNextEmpty: "资料库里的文章都读完了，去保存新文章或浏览订阅吧。",
    fromSubscriptions: "来自你的订阅",
    subscriptionsSummary: (unread, sources) => `来自 ${sources} 个订阅源的 ${unread} 篇未读文章`,
    subscriptionsAllCaughtUp: "你的订阅内容已全部读完。",
    rssCount: (count) => `${count} 篇 RSS`,
    newsletterCount: (count) => `${count} 封 Newsletter`,
    openSubscriptions: "查看订阅",
    openNewsletters: "Newsletter",
    rediscover: "重温划线",
    allHighlights: "全部高亮",
    highlightedAgo: (days) => (days === 1 ? "昨天划线" : `${days} 天前划线`),
    highlightedToday: "今天划线",
    rediscoverEmpty: "阅读时标记喜欢的句子，之后会在这里定期重温。",
    setAsStartPage: "设为默认首页",
    defaultStartPage: "默认首页",
    savedUnreadBadge: (count) => `资料库 ${count} 篇未读`
  },
  "zh-Hant": {
    label: "今日",
    continueReading: "繼續閱讀",
    resumeButton: "接著讀",
    percentRead: (percent) => `${percent}%`,
    leftSuffix: "剩餘",
    alsoInProgress: "也在讀",
    upNext: "接下來讀",
    viewLibrary: "全部資料庫",
    upNextEmpty: "資料庫裡的文章都讀完了，去儲存新文章或瀏覽訂閱吧。",
    fromSubscriptions: "來自你的訂閱",
    subscriptionsSummary: (unread, sources) => `來自 ${sources} 個訂閱來源的 ${unread} 篇未讀文章`,
    subscriptionsAllCaughtUp: "你的訂閱內容已全部讀完。",
    rssCount: (count) => `${count} 篇 RSS`,
    newsletterCount: (count) => `${count} 封電子報`,
    openSubscriptions: "查看訂閱",
    openNewsletters: "電子報",
    rediscover: "重溫重點",
    allHighlights: "全部重點",
    highlightedAgo: (days) => (days === 1 ? "昨天標記" : `${days} 天前標記`),
    highlightedToday: "今天標記",
    rediscoverEmpty: "閱讀時標記喜歡的段落，之後會在這裡定期重溫。",
    setAsStartPage: "設為預設首頁",
    defaultStartPage: "預設首頁",
    savedUnreadBadge: (count) => `資料庫 ${count} 篇未讀`
  },
  ja: {
    label: "今日",
    continueReading: "続きを読む",
    resumeButton: "再開",
    percentRead: (percent) => `${percent}%`,
    leftSuffix: "残り",
    alsoInProgress: "読みかけの記事",
    upNext: "次に読む",
    viewLibrary: "ライブラリ",
    upNextEmpty: "ライブラリの記事はすべて読み終えました。新しい記事を保存するか購読を見てみましょう。",
    fromSubscriptions: "購読フィードより",
    subscriptionsSummary: (unread, sources) => `${sources} 件のソースに ${unread} 件の未読記事`,
    subscriptionsAllCaughtUp: "購読している記事はすべて読み終えました。",
    rssCount: (count) => `RSS ${count}`,
    newsletterCount: (count) => `ニュースレター ${count}`,
    openSubscriptions: "購読を開く",
    openNewsletters: "ニュースレター",
    rediscover: "ハイライトを振り返る",
    allHighlights: "すべてのハイライト",
    highlightedAgo: (days) => (days === 1 ? "昨日ハイライト" : `${days} 日前にハイライト`),
    highlightedToday: "今日ハイライト",
    rediscoverEmpty: "記事を読みながらハイライトすると、ここに再表示されます。",
    setAsStartPage: "スタートページに設定",
    defaultStartPage: "スタートページ",
    savedUnreadBadge: (count) => `ライブラリ未読 ${count} 件`
  },
  ko: {
    label: "오늘",
    continueReading: "이어서 읽기",
    resumeButton: "이어 읽기",
    percentRead: (percent) => `${percent}%`,
    leftSuffix: "남음",
    alsoInProgress: "읽는 중인 글",
    upNext: "다음에 읽을 글",
    viewLibrary: "라이브러리",
    upNextEmpty: "라이브러리의 글을 모두 읽었습니다. 새 글을 저장하거나 구독을 둘러보세요.",
    fromSubscriptions: "구독에서 온 새 글",
    subscriptionsSummary: (unread, sources) => `${sources}개 소스에서 온 읽지 않은 글 ${unread}개`,
    subscriptionsAllCaughtUp: "구독 중인 글을 모두 읽었습니다.",
    rssCount: (count) => `RSS ${count}`,
    newsletterCount: (count) => `뉴스레터 ${count}`,
    openSubscriptions: "구독 보기",
    openNewsletters: "뉴스레터",
    rediscover: "다시 발견하기",
    allHighlights: "모든 하이라이트",
    highlightedAgo: (days) => (days === 1 ? "어제 하이라이트" : `${days}일 전 하이라이트`),
    highlightedToday: "오늘 하이라이트",
    rediscoverEmpty: "읽으면서 하이라이트한 문장이 이곳에 다시 나타납니다.",
    setAsStartPage: "시작 페이지로 설정",
    defaultStartPage: "시작 페이지",
    savedUnreadBadge: (count) => `라이브러리 미읽음 ${count}개`
  }
};

export function todayCopy(locale: SystemLanguage): TodayCopy {
  return pickLocale(locale, TODAY_COPY);
}
