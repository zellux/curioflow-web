import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { requireCurrentLibrary } from "@/server/auth";
import { apiErrorResponse } from "@/server/api-errors";
import { ArticleTagError, articleTagSnapshot, listArticleTags, mutateArticleTags, tagId } from "@/server/article-tags";
import { mobileV1AccessGuard } from "@/server/mobile-access-guard";

function errorResponse(error: unknown) {
  if (error instanceof ArticleTagError) {
    return NextResponse.json({ code: error.code, error: error.message, message: error.message, retryable: false }, { status: error.status });
  }
  return apiErrorResponse(error, { fallbackMessage: "Unable to update or load article tags", fallbackStatus: 500 });
}

export async function getArticleTags(request: Request) {
  try {
    const library = await requireCurrentLibrary();
    const query = new URL(request.url).searchParams.get("q")?.slice(0, 200);
    return NextResponse.json({ tags: await listArticleTags(library, query) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function getMobileArticleTags(request: Request) {
  const denied = await mobileV1AccessGuard();
  if (denied) return denied;
  try {
    const library = await requireCurrentLibrary();
    const snapshot = await articleTagSnapshot(library);
    const body = JSON.stringify(snapshot);
    const etag = `"${createHash("sha256").update(body).digest("base64url")}"`;
    const headers = { ETag: etag, "Cache-Control": "private, no-cache", Vary: "Cookie" };
    if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
    return new Response(body, { headers: { ...headers, "Content-Type": "application/json" } });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function tagMutationResponse(
  request: Request,
  action: "create" | "rename" | "delete" | "merge" | "items",
  id?: string,
  mobile = false
) {
  const denied = mobile ? await mobileV1AccessGuard() : null;
  if (denied) return denied;
  try {
    const library = await requireCurrentLibrary();
    const mutationId = request.headers.get("idempotency-key");
    const requestId = mutationId ? tagId(mutationId) : undefined;
    const body = action === "delete" ? {} : await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new ArticleTagError("invalid_tag_request", "Expected a JSON object.");
    }
    const mutation =
      action === "items" ? {
        action,
        itemIds: id ? [tagId(id)] : body.itemIds,
        addTagIds: body.addTagIds,
        removeTagIds: body.removeTagIds,
        createTagNames: body.createTagNames,
        saveToLibrary: body.saveToLibrary
      } : action === "create" ? { action, name: body.name } :
        action === "rename" ? { action, id: tagId(id), name: body.name } :
          action === "merge" ? { action, id: tagId(id), targetTagId: body.targetTagId } :
            { action, id: tagId(id) };
    return NextResponse.json(await mutateArticleTags(library, mutation, requestId), { status: action === "create" ? 201 : 200 });
  } catch (error) {
    return errorResponse(error);
  }
}
