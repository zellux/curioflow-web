import { tagMutationResponse } from "@/server/article-tag-routes";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  return tagMutationResponse(request, "rename", (await context.params).id, true);
}

export async function DELETE(request: Request, context: Context) {
  return tagMutationResponse(request, "delete", (await context.params).id, true);
}
