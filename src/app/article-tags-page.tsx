import { getWorkspaceData } from "@/server/workspace-data";
import { getTaggedArticles, listArticleTags, type TagScope } from "@/server/article-tags";
import { normalizeSystemLanguage } from "@/app/i18n";
import { ArticleTagsWorkspace } from "@/app/article-tags-workspace";

export type TagSearchParams = Promise<{ q?: string; scope?: string; cursor?: string }>;

export async function ArticleTagsPage({ id, searchParams }: { id?: string; searchParams: TagSearchParams }) {
  const [{ library, llmSettings }, search] = await Promise.all([getWorkspaceData(), searchParams]);
  const locale = normalizeSystemLanguage(llmSettings.systemLanguage);
  const scope: TagScope = search.scope === "library" || search.scope === "archive" ? search.scope : "all";
  const [tags, page] = await Promise.all([
    listArticleTags(library),
    id ? getTaggedArticles(library, id, scope, typeof search.cursor === "string" ? search.cursor : undefined) : null
  ]);
  return <div className="scrollArea"><ArticleTagsWorkspace key={`${id ?? ""}:${scope}:${search.cursor ?? ""}`} tags={tags} tagId={id}
    page={page} scope={scope} cursor={search.cursor} initialQuery={typeof search.q === "string" ? search.q : ""} locale={locale} /></div>;
}
