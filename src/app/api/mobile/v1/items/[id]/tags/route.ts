import { tagMutationResponse } from "@/server/article-tag-routes";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  return tagMutationResponse(request, "items", (await context.params).id, true);
}
