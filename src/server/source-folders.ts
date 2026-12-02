import { prisma } from "@/server/db";

// Feed folders are not a table: a folder is the shared `category` string on RSS sources.
// A folder exists while at least one feed uses it, so creating a folder means moving a
// feed into a new name, and deleting one moves its feeds back to the top level.
// Display order lives in Source.sortOrder (feeds) and Library.feedFolderOrder (folders).
export const MAX_FOLDER_NAME_LENGTH = 80;
const MAX_LAYOUT_FEEDS = 2000;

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

export function parseFolderOrder(json: string | null | undefined): string[] {
  if (!json) return [];
  try {
    const value = JSON.parse(json) as unknown;
    return Array.isArray(value) ? value.filter((name): name is string => typeof name === "string") : [];
  } catch {
    return [];
  }
}

export type FeedLayout = { root: string[]; folders: Array<{ name: string; feeds: string[] }> };

export type FeedLayoutResult = { ok: true; layout: FeedLayout } | { ok: false; error: string };

// Validates the shape of a layout sent by a client. Ownership is checked in saveFeedLayout.
export function parseFeedLayout(value: unknown): FeedLayoutResult {
  if (!value || typeof value !== "object") return { ok: false, error: "layout must be an object" };
  const { root, folders } = value as { root?: unknown; folders?: unknown };
  if (!Array.isArray(root) || !Array.isArray(folders)) return { ok: false, error: "layout needs root and folders arrays" };

  const seenFeeds = new Set<string>();
  const seenFolders = new Set<string>();
  const readFeeds = (ids: unknown[]) => {
    for (const id of ids) {
      if (typeof id !== "string" || !id) return "feed ids must be non-empty strings";
      if (seenFeeds.has(id)) return `feed ${id} appears more than once`;
      seenFeeds.add(id);
    }
    return null;
  };

  const rootError = readFeeds(root);
  if (rootError) return { ok: false, error: rootError };

  const parsedFolders: FeedLayout["folders"] = [];
  for (const folder of folders) {
    if (!folder || typeof folder !== "object") return { ok: false, error: "each folder must be an object" };
    const { name, feeds } = folder as { name?: unknown; feeds?: unknown };
    const parsed = parseFolderName(name);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    if (!parsed.name) return { ok: false, error: "folder name is required" };
    if (seenFolders.has(parsed.name)) return { ok: false, error: `folder ${parsed.name} appears more than once` };
    seenFolders.add(parsed.name);
    if (!Array.isArray(feeds)) return { ok: false, error: "folder feeds must be an array" };
    const feedError = readFeeds(feeds);
    if (feedError) return { ok: false, error: feedError };
    parsedFolders.push({ name: parsed.name, feeds: feeds as string[] });
  }

  if (seenFeeds.size > MAX_LAYOUT_FEEDS) return { ok: false, error: "too many feeds" };
  return { ok: true, layout: { root: root as string[], folders: parsedFolders } };
}

// Saves feed folders and order in one step. Feeds not listed keep their folder and order.
export async function saveFeedLayout(libraryId: string, layout: FeedLayout) {
  const ids = [...layout.root, ...layout.folders.flatMap((folder) => folder.feeds)];
  const owned = await prisma.source.findMany({
    where: { id: { in: ids }, libraryId, type: "rss", status: { not: "unsubscribed" } },
    select: { id: true }
  });
  if (owned.length !== new Set(ids).size) return { ok: false as const, error: "Unknown feed in layout" };

  const updates = [
    ...layout.root.map((id, index) => ({ id, category: null as string | null, sortOrder: index })),
    ...layout.folders.flatMap((folder) => folder.feeds.map((id, index) => ({ id, category: folder.name, sortOrder: index })))
  ];
  await prisma.$transaction([
    ...updates.map(({ id, category, sortOrder }) => prisma.source.update({ where: { id }, data: { category, sortOrder } })),
    prisma.library.update({
      where: { id: libraryId },
      data: { feedFolderOrder: JSON.stringify(layout.folders.map((folder) => folder.name)) }
    })
  ]);
  return { ok: true as const, updated: updates.length };
}

// Position after the last feed in a folder (or the top level), for a feed moved into it.
export async function nextSortOrderInFolder(libraryId: string, category: string | null) {
  const result = await prisma.source.aggregate({
    where: { libraryId, type: "rss", category, status: { not: "unsubscribed" } },
    _max: { sortOrder: true },
    _count: true
  });
  return result._count > 0 ? (result._max.sortOrder ?? result._count) + 1 : 0;
}

async function updateFolderOrder(libraryId: string, change: (order: string[]) => string[]) {
  const library = await prisma.library.findUnique({ where: { id: libraryId }, select: { feedFolderOrder: true } });
  const order = parseFolderOrder(library?.feedFolderOrder);
  if (!order.length) return;
  await prisma.library.update({ where: { id: libraryId }, data: { feedFolderOrder: JSON.stringify(change(order)) } });
}

export async function renameFeedFolder(libraryId: string, from: string, to: string) {
  // Renaming onto an existing folder merges the two, which is what users expect.
  // Merged feeds go after the target folder's own feeds.
  const targetMax = await prisma.source.aggregate({
    where: { libraryId, type: "rss", category: to },
    _max: { sortOrder: true },
    _count: true
  });
  const offset = targetMax._count > 0 ? (targetMax._max.sortOrder ?? targetMax._count) + 1 : 0;
  const moving = await prisma.source.findMany({
    where: { libraryId, type: "rss", category: from },
    select: { id: true, sortOrder: true },
    orderBy: [{ sortOrder: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }]
  });
  if (!moving.length) return { updated: 0 };

  await prisma.$transaction(moving.map((source, index) => prisma.source.update({
    where: { id: source.id },
    data: { category: to, sortOrder: offset + index }
  })));
  await updateFolderOrder(libraryId, (order) => {
    const targetExists = order.includes(to);
    return order.flatMap((name) => name === from ? (targetExists ? [] : [to]) : [name]);
  });
  return { updated: moving.length };
}

export async function deleteFeedFolder(libraryId: string, name: string) {
  // Feeds go to the end of the top level, keeping their order within the folder.
  const rootMax = await prisma.source.aggregate({
    where: { libraryId, type: "rss", category: null },
    _max: { sortOrder: true },
    _count: true
  });
  const offset = rootMax._count > 0 ? (rootMax._max.sortOrder ?? rootMax._count) + 1 : 0;
  const moving = await prisma.source.findMany({
    where: { libraryId, type: "rss", category: name },
    select: { id: true },
    orderBy: [{ sortOrder: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }]
  });
  if (!moving.length) return { updated: 0 };

  await prisma.$transaction(moving.map((source, index) => prisma.source.update({
    where: { id: source.id },
    data: { category: null, sortOrder: offset + index }
  })));
  await updateFolderOrder(libraryId, (order) => order.filter((folder) => folder !== name));
  return { updated: moving.length };
}
