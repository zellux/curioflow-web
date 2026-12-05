import { ArticleTagsPage, type TagSearchParams } from "@/app/article-tags-page";

export default async function TaggedArticlesPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: TagSearchParams;
}) {
  return <ArticleTagsPage id={(await params).id} searchParams={searchParams} />;
}
