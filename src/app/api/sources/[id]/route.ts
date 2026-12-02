import { NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { apiErrorResponse } from "@/server/api-errors";
import { requireCurrentLibrary } from "@/server/auth";
import { nextSortOrderInFolder, parseFolderName } from "@/server/source-folders";
import { unsubscribeSourceFromLibrary } from "@/server/sources";

const SOURCE_STATUSES = new Set(["active", "paused", "error", "unsubscribed", "blocked", "provisional"]);

type Params = {
  params: Promise<{ id: string }>;
};

export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as { autoSaveToLibrary?: unknown; category?: unknown; name?: string; status?: string } | null;
  const name = body?.name?.trim();
  const hasAutoSavePreference = body?.autoSaveToLibrary !== undefined;
  // `category` is the feed's folder; null or "" moves the feed to the top level.
  const hasCategory = body?.category !== undefined;
  const category = hasCategory ? parseFolderName(body?.category) : null;

  if (!body || (!body.status && !name && !hasAutoSavePreference && !hasCategory)) {
    return NextResponse.json({ error: "name, status, autoSaveToLibrary, or category is required" }, { status: 400 });
  }
  if (category && !category.ok) return NextResponse.json({ error: category.error }, { status: 400 });
  if (body.status && !SOURCE_STATUSES.has(body.status)) return NextResponse.json({ error: "invalid source status" }, { status: 400 });
  if (body.name !== undefined && (!name || name.length > 120)) return NextResponse.json({ error: "name must be between 1 and 120 characters" }, { status: 400 });
  if (hasAutoSavePreference && typeof body.autoSaveToLibrary !== "boolean") return NextResponse.json({ error: "autoSaveToLibrary must be a boolean" }, { status: 400 });

  try {
    const library = await requireCurrentLibrary();
    const existing = await prisma.source.findFirst({ where: { id, libraryId: library.id } });
    if (!existing) return NextResponse.json({ error: "Source not found" }, { status: 404 });
    if ((body.status === "blocked" || body.status === "provisional") && existing.type !== "newsletter") {
      return NextResponse.json({ error: "status is only valid for newsletter sources" }, { status: 400 });
    }
    if (hasAutoSavePreference && existing.type !== "rss") {
      return NextResponse.json({ error: "autoSaveToLibrary is only valid for RSS sources" }, { status: 400 });
    }
    if (hasCategory && existing.type !== "rss") {
      return NextResponse.json({ error: "category is only valid for RSS sources" }, { status: 400 });
    }

    const categoryChanged = Boolean(category?.ok && category.name !== existing.category);
    const sortOrder = categoryChanged && category?.ok ? await nextSortOrderInFolder(library.id, category.name) : undefined;

    await prisma.$transaction([
      prisma.source.update({
        where: { id },
        data: {
          ...(name ? { name } : {}),
          ...(body.status ? { status: body.status } : {}),
          ...(typeof body.autoSaveToLibrary === "boolean" ? { autoSaveToLibrary: body.autoSaveToLibrary } : {}),
          ...(category?.ok ? { category: category.name } : {}),
          ...(sortOrder !== undefined ? { sortOrder } : {})
        }
      }),
      ...(existing.type === "newsletter" && body.status === "blocked"
        ? [prisma.newsletterIdentity.updateMany({ where: { sourceId: id }, data: { blockedAt: new Date() } })]
        : []),
      ...(existing.type === "newsletter" && body.status === "active"
        ? [prisma.newsletterIdentity.updateMany({ where: { sourceId: id }, data: { blockedAt: null } })]
        : [])
    ]);

    const updated = await prisma.source.findFirst({
      where: { id, libraryId: library.id },
      include: {
        _count: {
          select: { entries: true }
        }
      }
    });

    return NextResponse.json({
      source: updated ? { ...updated, _count: { items: updated._count.entries } } : null
    });
  } catch (error) {
    return apiErrorResponse(error, { fallbackMessage: "Unable to update source" });
  }
}

export async function DELETE(request: Request, { params }: Params) {
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as { keepItems?: boolean } | null;
  try {
    const library = await requireCurrentLibrary();
    const result = await unsubscribeSourceFromLibrary(library.id, id, { keepItems: body?.keepItems !== false });

    if (!result) {
      return NextResponse.json({ error: "Source not found" }, { status: 404 });
    }

    return NextResponse.json(result);
  } catch (error) {
    return apiErrorResponse(error, { fallbackMessage: "Unable to delete source" });
  }
}
