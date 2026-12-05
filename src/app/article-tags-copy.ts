import { pickLocale, type SystemLanguage } from "@/app/i18n";

const english = {
  tags: "Tags", allTags: "All tags", search: "Search tags", create: "New tag", rename: "Rename tag",
  merge: "Merge into another tag", merging: "Merge tags", delete: "Delete tag", manage: "Manage tag",
  name: "Tag name", target: "Choose a target tag", cancel: "Cancel", save: "Save", add: "Create",
  edit: "Edit tags", saveAndEdit: "Save to library and add tags", empty: "Create a tag or add one from an article.",
  noMatches: "No matching tags.", listPrompt: "Choose a tag to view its articles.", emptyArticles: "No articles in this view.",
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

const chinese: typeof english = {
  tags: "标签", allTags: "所有标签", search: "搜索标签", create: "新建标签", rename: "重命名标签",
  merge: "合并到其他标签", merging: "合并标签", delete: "删除标签", manage: "管理标签",
  name: "标签名称", target: "选择目标标签", cancel: "取消", save: "保存", add: "新建",
  edit: "编辑标签", saveAndEdit: "保存到资料库并添加标签", empty: "新建一个标签，或从文章添加。",
  noMatches: "没有匹配的标签。", listPrompt: "选择标签查看文章。", emptyArticles: "此视图下没有文章。",
  missing: "这个标签已不可用。", all: "全部", library: "在库", archive: "已归档",
  multi: "多选", exitMulti: "退出多选", next: "下一页", first: "首页",
  pick: "搜索或新建标签", error: "无法加载或保存标签。", retry: "重试",
  partial: "部分所选文章使用此标签", deletion: "该标签将被移除，文章会保留在资料库中。",
  mergingHint: "文章会添加到目标标签，当前标签将被移除。", articles: count => `${count} 篇文章`,
  tagsUsed: (count, max) => `${count}/${max} 个标签`,
  limitReached: max => `每篇文章最多 ${max} 个标签。`,
  batchLimit: (count, max) => `${count} 篇所选文章会超过 ${max} 个标签。`
};

export function articleTagsCopy(locale: SystemLanguage) {
  return pickLocale(locale, { en: english, "zh-Hans": chinese, "zh-Hant": chinese, ja: english, ko: english });
}
