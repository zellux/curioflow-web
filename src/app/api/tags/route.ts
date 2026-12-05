import { getArticleTags, tagMutationResponse } from "@/server/article-tag-routes";

export const GET = getArticleTags;

export function POST(request: Request) {
  return tagMutationResponse(request, "create", undefined);
}
