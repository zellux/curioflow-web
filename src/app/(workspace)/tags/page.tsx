import { ArticleTagsPage, type TagSearchParams } from "@/app/article-tags-page";

export default function TagsPage({ searchParams }: { searchParams: TagSearchParams }) {
  return <ArticleTagsPage searchParams={searchParams} />;
}
