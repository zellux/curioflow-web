import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/server/api-errors";
import { requireCurrentLibrary } from "@/server/auth";
import { getInboxItems } from "@/server/items";

import { getTaggedArticles, tagId, ArticleTagError } from "@/server/article-tags";

export async function GET(request: Request) {
  try {
    const library = await requireCurrentLibrary();
    const params = new URL(request.url).searchParams;
    const tag = params.get("tagId");
    if (tag) {
      const scope = params.get("scope");
      const cursor = params.get("cursor");
      const result = await getTaggedArticles(library, tagId(tag), scope === "library" || scope === "archive" ? scope : "all", cursor ? tagId(cursor) : undefined);
      return result ? NextResponse.json(result) : NextResponse.json({ error: "Tag not found" }, { status: 404 });
    }
    const inboxPage = await getInboxItems();
    return NextResponse.json(inboxPage);
  } catch (error) {
    if (error instanceof ArticleTagError) return NextResponse.json({ error: error.message }, { status: error.status });
    return apiErrorResponse(error, { fallbackMessage: "Unable to load items" });
  }
}
