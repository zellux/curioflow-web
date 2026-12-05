import { getMobileArticleTags, tagMutationResponse } from "@/server/article-tag-routes";

export const GET = getMobileArticleTags;

export function POST(request: Request) {
  return tagMutationResponse(request, "create", undefined, true);
}
