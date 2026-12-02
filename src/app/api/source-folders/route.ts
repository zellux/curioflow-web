import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/server/api-errors";
import { requireCurrentLibrary } from "@/server/auth";
import { deleteFeedFolder, parseFeedLayout, parseFolderName, renameFeedFolder, saveFeedLayout } from "@/server/source-folders";

// Folders are the `category` on RSS sources (see src/server/source-folders.ts).
// Moving a single feed between folders goes through PATCH /api/sources/[id] instead.

function requiredFolderName(value: unknown, field: string) {
  if (value === undefined || value === null) return { error: `${field} is required` };
  const parsed = parseFolderName(value);
  if (!parsed.ok) return { error: `${field}: ${parsed.error}` };
  if (!parsed.name) return { error: `${field} is required` };
  return { name: parsed.name };
}

// Save folder membership and order for feeds and folders in one request (drag and drop).
// Body: { root: feedId[], folders: [{ name, feeds: feedId[] }] }; unlisted feeds are unchanged.
export async function PUT(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = parseFeedLayout(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  try {
    const library = await requireCurrentLibrary();
    const result = await saveFeedLayout(library.id, parsed.layout);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ updated: result.updated });
  } catch (error) {
    return apiErrorResponse(error, { fallbackMessage: "Unable to save feed order" });
  }
}

// Rename a folder. Renaming onto an existing folder merges the two.
export async function PATCH(request: Request) {
  const body = (await request.json().catch(() => null)) as { name?: unknown; newName?: unknown } | null;
  const from = requiredFolderName(body?.name, "name");
  if ("error" in from) return NextResponse.json({ error: from.error }, { status: 400 });
  const to = requiredFolderName(body?.newName, "newName");
  if ("error" in to) return NextResponse.json({ error: to.error }, { status: 400 });

  try {
    const library = await requireCurrentLibrary();
    const result = await renameFeedFolder(library.id, from.name, to.name);
    if (result.updated === 0) return NextResponse.json({ error: "Folder not found" }, { status: 404 });
    return NextResponse.json({ folder: to.name, ...result });
  } catch (error) {
    return apiErrorResponse(error, { fallbackMessage: "Unable to rename folder" });
  }
}

// Delete a folder. Its feeds move to the top level; nothing is unsubscribed.
export async function DELETE(request: Request) {
  const body = (await request.json().catch(() => null)) as { name?: unknown } | null;
  const folder = requiredFolderName(body?.name, "name");
  if ("error" in folder) return NextResponse.json({ error: folder.error }, { status: 400 });

  try {
    const library = await requireCurrentLibrary();
    const result = await deleteFeedFolder(library.id, folder.name);
    if (result.updated === 0) return NextResponse.json({ error: "Folder not found" }, { status: 404 });
    return NextResponse.json(result);
  } catch (error) {
    return apiErrorResponse(error, { fallbackMessage: "Unable to delete folder" });
  }
}
