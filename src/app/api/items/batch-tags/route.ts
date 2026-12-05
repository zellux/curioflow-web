import { tagMutationResponse } from "@/server/article-tag-routes";

export function PATCH(request: Request) {
  return tagMutationResponse(request, "items");
}
