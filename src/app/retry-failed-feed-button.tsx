"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { retryFailedSourceArticlesAction } from "@/app/actions";
import { pickLocale, type SystemLanguage } from "@/app/i18n";
import { ITEM_NOTICE_EVENT, type ItemNotice } from "@/app/item-action-form";

const COPY: Record<SystemLanguage, { label: string; queued: (count: number) => string; none: string; failed: string }> = {
  en: {
    label: "Retry failed articles",
    queued: count => `Retrying ${count} article${count === 1 ? "" : "s"}`,
    none: "No failed articles in this feed",
    failed: "Could not retry. Try again"
  },
  "zh-Hans": { label: "重试抓取失败的文章", queued: count => `正在重试 ${count} 篇文章`, none: "这个订阅源没有抓取失败的文章", failed: "重试失败，请再试一次" },
  "zh-Hant": { label: "重試擷取失敗的文章", queued: count => `正在重試 ${count} 篇文章`, none: "這個訂閱來源沒有擷取失敗的文章", failed: "重試失敗，請再試一次" },
  ja: { label: "取得に失敗した記事を再試行", queued: count => `${count} 件の記事を再試行しています`, none: "このフィードに取得失敗の記事はありません", failed: "再試行できませんでした。もう一度お試しください" },
  ko: { label: "가져오지 못한 글 다시 시도", queued: count => `글 ${count}개를 다시 가져오는 중`, none: "이 피드에는 가져오지 못한 글이 없습니다", failed: "다시 시도하지 못했습니다. 다시 시도하세요" }
};

/** Feed "…" menu item: re-queues every article in this feed whose full text could not be retrieved. */
export function RetryFailedFeedButton({ sourceId, locale }: { sourceId: string; locale: SystemLanguage }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const copy = pickLocale(locale, COPY);
  const notify = (message: string) =>
    window.dispatchEvent(new CustomEvent<ItemNotice>(ITEM_NOTICE_EVENT, { detail: { message, locale } }));

  return (
    <button className="readerMoreItem" data-close-menu="" disabled={busy} role="menuitem" type="button" onClick={async () => {
      setBusy(true);
      try {
        const queued = await retryFailedSourceArticlesAction(sourceId);
        notify(queued ? copy.queued(queued) : copy.none);
        if (queued) router.refresh();
      } catch {
        notify(copy.failed);
      } finally {
        setBusy(false);
      }
    }}>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 12a9 9 0 1 1-2.64-6.36M21 4v5h-5" />
      </svg>
      <span>{copy.label}</span>
    </button>
  );
}
