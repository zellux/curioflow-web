import { prisma } from "@/server/db";

// Feed folders are not a table: a folder is the shared `category` string on RSS sources.
// A folder exists while at least one feed uses it, so creating a folder means moving a
// feed into a new name, and deleting one moves its feeds back to the top level.
export const MAX_FOLDER_NAME_LENGTH = 80;

export type FolderNameResult =
  | { ok: true; name: string | null }
  | { ok: false; error: string };

// Accepts a string (folder name) or null/empty string (top level).
export function parseFolderName(value: unknown): FolderNameResult {
  if (value === null) return { ok: true, name: null };
  if (typeof value !== "string") return { ok: false, error: "folder must be a string or null" };
  const name = value.replace(/\s+/g, " ").trim();
  if (!name) return { ok: true, name: null };
  if (name.length > MAX_FOLDER_NAME_LENGTH) {
    return { ok: false, error: `folder name must be at most ${MAX_FOLDER_NAME_LENGTH} characters` };
  }
  return { ok: true, name };
}

export async function renameFeedFolder(libraryId: string, from: string, to: string) {
  // Renaming onto an existing folder merges the two, which is what users expect.
  const result = await prisma.source.updateMany({
    where: { libraryId, type: "rss", category: from },
    data: { category: to }
  });
  return { updated: result.count };
}

export async function deleteFeedFolder(libraryId: string, name: string) {
  const result = await prisma.source.updateMany({
    where: { libraryId, type: "rss", category: name },
    data: { category: null }
  });
  return { updated: result.count };
}
