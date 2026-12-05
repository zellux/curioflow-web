import { pickLocale, type SystemLanguage } from "@/app/i18n";

const english = {
  tags: "Tags", allTags: "All tags", search: "Search tags", create: "New tag", rename: "Rename tag",
  merge: "Merge into another tag", merging: "Merge tags", delete: "Delete tag", manage: "Manage tag",
  name: "Tag name", target: "Choose a target tag", cancel: "Cancel", save: "Save", add: "Create",
  edit: "Edit tags", saveAndEdit: "Save to library and add tags", empty: "Create a tag or add one from an article.",
  noMatches: "No matching tags.", clearSearch: "Clear search", showAll: "Show all",
  listPrompt: "Choose a tag to view its articles.", emptyArticles: "No articles in this view.",
  missing: "This tag is no longer available.", all: "All", library: "In library", archive: "Archived",
  multi: "Select articles", exitMulti: "Cancel selection", next: "Next page", first: "First page",
  pick: "Search or create a tag", error: "Could not load or save tags.", retry: "Retry",
  partial: "Some selected articles use this tag", deletion: "The tag will be removed. Its articles will remain in your library.",
  mergingHint: "The articles will be added to the target tag, and this tag will be removed.",
  articles: (count: number) => `${count} ${count === 1 ? "article" : "articles"}`,
  tagsUsed: (count: number, max: number) => `${count} of ${max} tags`,
  limitReached: (max: number) => `An article can have up to ${max} tags.`,
  batchLimit: (count: number, max: number) => `${count} selected ${count === 1 ? "article" : "articles"} would have more than ${max} tags.`
};

const zhHans: typeof english = {
  tags: "标签", allTags: "所有标签", search: "搜索标签", create: "新建标签", rename: "重命名标签",
  merge: "合并到其他标签", merging: "合并标签", delete: "删除标签", manage: "管理标签",
  name: "标签名称", target: "选择目标标签", cancel: "取消", save: "保存", add: "新建",
  edit: "编辑标签", saveAndEdit: "保存到资料库并添加标签", empty: "新建一个标签，或从文章添加。",
  noMatches: "没有匹配的标签。", clearSearch: "清空关键词", showAll: "查看全部",
  listPrompt: "选择标签查看文章。", emptyArticles: "此视图下没有文章。",
  missing: "这个标签已不可用。", all: "全部", library: "在库", archive: "已归档",
  multi: "多选", exitMulti: "退出多选", next: "下一页", first: "首页",
  pick: "搜索或新建标签", error: "无法加载或保存标签。", retry: "重试",
  partial: "部分所选文章使用此标签", deletion: "该标签将被移除，文章会保留在资料库中。",
  mergingHint: "文章会添加到目标标签，当前标签将被移除。", articles: count => `${count} 篇文章`,
  tagsUsed: (count, max) => `${count}/${max} 个标签`,
  limitReached: max => `每篇文章最多 ${max} 个标签。`,
  batchLimit: (count, max) => `${count} 篇所选文章会超过 ${max} 个标签。`
};

const zhHant: typeof english = {
  tags: "標籤", allTags: "所有標籤", search: "搜尋標籤", create: "新增標籤", rename: "重新命名標籤",
  merge: "合併到其他標籤", merging: "合併標籤", delete: "刪除標籤", manage: "管理標籤",
  name: "標籤名稱", target: "選擇目標標籤", cancel: "取消", save: "儲存", add: "新增",
  edit: "編輯標籤", saveAndEdit: "儲存到資料庫並加入標籤", empty: "新增一個標籤，或從文章加入。",
  noMatches: "沒有符合的標籤。", clearSearch: "清除關鍵字", showAll: "顯示全部",
  listPrompt: "選擇標籤以查看文章。", emptyArticles: "此檢視中沒有文章。",
  missing: "此標籤已無法使用。", all: "全部", library: "在資料庫中", archive: "已封存",
  multi: "多選", exitMulti: "取消選取", next: "下一頁", first: "第一頁",
  pick: "搜尋或新增標籤", error: "無法載入或儲存標籤。", retry: "重試",
  partial: "部分已選文章使用此標籤", deletion: "此標籤將被移除，文章會保留在資料庫中。",
  mergingHint: "文章會加入目標標籤，目前標籤將被移除。", articles: count => `${count} 篇文章`,
  tagsUsed: (count, max) => `${count}/${max} 個標籤`,
  limitReached: max => `每篇文章最多 ${max} 個標籤。`,
  batchLimit: (count, max) => `${count} 篇已選文章會超過 ${max} 個標籤。`
};

const japanese: typeof english = {
  tags: "タグ", allTags: "すべてのタグ", search: "タグを検索", create: "新しいタグ", rename: "タグ名を変更",
  merge: "別のタグに統合", merging: "タグを統合", delete: "タグを削除", manage: "タグを管理",
  name: "タグ名", target: "統合先のタグを選択", cancel: "キャンセル", save: "保存", add: "作成",
  edit: "タグを編集", saveAndEdit: "ライブラリに保存してタグを追加", empty: "タグを作成するか、記事から追加してください。",
  noMatches: "一致するタグがありません。", clearSearch: "検索をクリア", showAll: "すべて表示",
  listPrompt: "タグを選択して記事を表示します。", emptyArticles: "この表示には記事がありません。",
  missing: "このタグは利用できません。", all: "すべて", library: "ライブラリ", archive: "アーカイブ済み",
  multi: "記事を選択", exitMulti: "選択を解除", next: "次のページ", first: "最初のページ",
  pick: "タグを検索または作成", error: "タグを読み込めないか保存できませんでした。", retry: "再試行",
  partial: "選択した記事の一部がこのタグを使用しています", deletion: "タグは削除されます。記事はライブラリに残ります。",
  mergingHint: "記事は統合先のタグに追加され、このタグは削除されます。", articles: count => `${count} 件の記事`,
  tagsUsed: (count, max) => `${count}/${max} 個のタグ`,
  limitReached: max => `1 つの記事に付けられるタグは最大 ${max} 個です。`,
  batchLimit: (count, max) => `選択した ${count} 件の記事でタグが ${max} 個を超えます。`
};

const korean: typeof english = {
  tags: "태그", allTags: "모든 태그", search: "태그 검색", create: "새 태그", rename: "태그 이름 변경",
  merge: "다른 태그로 병합", merging: "태그 병합", delete: "태그 삭제", manage: "태그 관리",
  name: "태그 이름", target: "대상 태그 선택", cancel: "취소", save: "저장", add: "만들기",
  edit: "태그 편집", saveAndEdit: "보관함에 저장하고 태그 추가", empty: "태그를 만들거나 글에서 추가하세요.",
  noMatches: "일치하는 태그가 없습니다.", clearSearch: "검색어 지우기", showAll: "전체 보기",
  listPrompt: "태그를 선택하여 글을 확인하세요.", emptyArticles: "이 보기에 글이 없습니다.",
  missing: "이 태그는 더 이상 사용할 수 없습니다.", all: "전체", library: "보관함", archive: "보관됨",
  multi: "글 선택", exitMulti: "선택 취소", next: "다음 페이지", first: "첫 페이지",
  pick: "태그 검색 또는 만들기", error: "태그를 불러오거나 저장할 수 없습니다.", retry: "다시 시도",
  partial: "선택한 글 중 일부가 이 태그를 사용합니다", deletion: "태그는 삭제되며 글은 보관함에 남습니다.",
  mergingHint: "글이 대상 태그에 추가되고 이 태그는 삭제됩니다.", articles: count => `글 ${count}개`,
  tagsUsed: (count, max) => `태그 ${count}/${max}개`,
  limitReached: max => `글당 태그는 최대 ${max}개까지 추가할 수 있습니다.`,
  batchLimit: (count, max) => `선택한 글 ${count}개가 최대 ${max}개 태그 제한을 초과합니다.`
};

export function articleTagsCopy(locale: SystemLanguage) {
  return pickLocale(locale, { en: english, "zh-Hans": zhHans, "zh-Hant": zhHant, ja: japanese, ko: korean });
}
