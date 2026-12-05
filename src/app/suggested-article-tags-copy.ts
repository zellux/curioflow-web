import { pickLocale, type SystemLanguage } from "@/app/i18n";

export function suggestedTagCopy(locale: SystemLanguage) {
  return pickLocale(locale, {
    en: { title: "Suggested tags", add: "Add tag", remove: "Remove tag", saveAndAdd: "Save to library and add tag", saveHint: "Adding a tag saves this article to your library.", failure: "Could not update the tag. Try again.", full: "This article already has 5 tags. Remove one to add another." },
    "zh-Hans": { title: "建议标签", add: "添加标签", remove: "移除标签", saveAndAdd: "保存到资料库并添加标签", saveHint: "添加标签时会将文章保存到资料库。", failure: "无法更新标签，请重试。", full: "这篇文章已有 5 个标签，移除一个后才能再添加。" },
    "zh-Hant": { title: "建議標籤", add: "加入標籤", remove: "移除標籤", saveAndAdd: "儲存到資料庫並加入標籤", saveHint: "加入標籤時會將文章儲存到資料庫。", failure: "無法更新標籤，請重試。", full: "這篇文章已有 5 個標籤，移除一個後才能再加入。" },
    ja: { title: "おすすめのタグ", add: "タグを追加", remove: "タグを外す", saveAndAdd: "ライブラリに保存してタグを追加", saveHint: "タグを付けると記事がライブラリに保存されます。", failure: "タグを更新できませんでした。もう一度お試しください。", full: "この記事にはすでに 5 個のタグがあります。追加するには 1 つ外してください。" },
    ko: { title: "추천 태그", add: "태그 추가", remove: "태그 제거", saveAndAdd: "보관함에 저장하고 태그 추가", saveHint: "태그를 추가하면 글이 보관함에 저장됩니다.", failure: "태그를 업데이트하지 못했습니다. 다시 시도하세요.", full: "이 글에는 이미 태그가 5개 있습니다. 하나를 제거해야 추가할 수 있습니다." }
  });
}
