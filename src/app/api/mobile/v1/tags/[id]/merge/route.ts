import { tagMutationResponse } from "@/server/article-tag-routes";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return tagMutationResponse(request, "merge", (await context.params).id, true);
}
