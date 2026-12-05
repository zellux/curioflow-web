import { Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import { maxTagsPerArticle } from "@/server/article-tag-limit";
import { enqueueArticleSummaryGeneration } from "@/server/summaries";
import { foldTagName, normalizeArticleTagName } from "@/server/tag-name-fold";

export const articleTagLinks = {
  select: { tag: { select: { id: true, name: true } } },
  orderBy: [{ tag: { nameKey: "asc" } }, { tagId: "asc" }]
} satisfies Prisma.Item$itemTagsArgs;
export type ArticleTag = { id: string; name: string; itemCount: number };

export class ArticleTagError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export function tagName(raw: unknown) {
  const name = normalizeArticleTagName(raw);
  if (!name) throw new ArticleTagError("invalid_tag_name", "Enter a tag name of 1–40 characters.");
  return { name, nameKey: foldTagName(name) };
}

export function tagId(value: unknown): string {
  if (typeof value !== "string" || !/^[a-zA-Z0-9_-]{1,200}$/.test(value)) {
    throw new ArticleTagError("invalid_tag_request", "Invalid tag or article ID.");
  }
  return value;
}

function tagIds(value: unknown) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 100) {
    throw new ArticleTagError("invalid_tag_request", "Choose up to 100 tags or articles.");
  }
  return [...new Set(value.map(tagId))];
}

export function tagVisibility(accountId: string): Prisma.ItemWhereInput {
  return { deletedAt: null, AND: [
    { OR: [{ savedToLibrary: true }, { archivedAt: { not: null } }] },
    { OR: [{ documentId: null }, { document: { is: { OR: [{ ownerAccountId: null }, { ownerAccountId: accountId }] } } }] }
  ] };
}

export type TagLibrary = { id: string; accountId: string };

export async function listArticleTags(library: TagLibrary, query = ""): Promise<ArticleTag[]> {
  const nameKey = foldTagName(query.normalize("NFKC").trim().replace(/\s+/gu, " "));
  const tags = await prisma.tag.findMany({
    where: { libraryId: library.id },
    orderBy: [{ nameKey: "asc" }, { id: "asc" }],
    select: {
      id: true, name: true, nameKey: true,
      _count: { select: { itemTags: { where: { item: tagVisibility(library.accountId) } } } }
    }
  });
  return tags.filter(tag => tag.nameKey.includes(nameKey))
    .map(tag => ({ id: tag.id, name: tag.name, itemCount: tag._count.itemTags }));
}

export async function articleTagSnapshot(library: TagLibrary) {
  const tags = await prisma.$transaction(tx => tx.tag.findMany({
    where: { libraryId: library.id },
    orderBy: { id: "asc" },
    select: {
      id: true, name: true,
      itemTags: {
        where: { item: tagVisibility(library.accountId) },
        orderBy: { itemId: "asc" },
        select: { item: { select: {
          id: true, title: true, archivedAt: true, activityAt: true, createdAt: true,
          source: { select: { name: true } }
        } } }
      }
    }
  }), { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  const items = new Map(tags.flatMap(tag => tag.itemTags.map(({ item }) => [item.id, item] as const)));
  return {
    libraryId: library.id,
    tags: tags.map(({ id, name, itemTags }) => ({ id, name, itemCount: itemTags.length, itemIds: itemTags.map(link => link.item.id) })),
    items: [...items.values()].sort((a, b) => b.activityAt.getTime() - a.activityAt.getTime() ||
      b.createdAt.getTime() - a.createdAt.getTime() || a.id.localeCompare(b.id)).map(item => ({
      id: item.id, title: item.title, archived: Boolean(item.archivedAt), source: item.source?.name ?? null
    }))
  };
}

type Mutation =
  | { action: "create"; name: unknown }
  | { action: "rename"; id: string; name: unknown }
  | { action: "delete"; id: string }
  | { action: "merge"; id: string; targetTagId: unknown }
  | { action: "items"; itemIds: unknown; addTagIds?: unknown; removeTagIds?: unknown; createTagNames?: unknown; saveToLibrary?: unknown };

function missing(label: "Tag" | "Article"): never {
  throw new ArticleTagError("tag_resource_not_found", `${label} not found.`, 404);
}

async function existingTag(tx: Prisma.TransactionClient, libraryId: string, id: string) {
  const tag = await tx.tag.findUnique({ where: { libraryId_id: { libraryId, id } } });
  if (!tag) missing("Tag");
  return tag;
}

function conflict(): never {
  throw new ArticleTagError("tag_name_conflict", "A tag with this name already exists.", 409);
}

async function applyTags(
  tx: Prisma.TransactionClient,
  library: TagLibrary,
  mutation: Extract<Mutation, { action: "items" }>,
  savedItemIds: string[]
) {
  const itemIds = tagIds(mutation.itemIds);
  const addIds = new Set(tagIds(mutation.addTagIds));
  const removeIds = tagIds(mutation.removeTagIds);
  const names = mutation.createTagNames ?? [];
  if (!itemIds.length || !Array.isArray(names) || names.length > 100 ||
      (mutation.saveToLibrary !== undefined && typeof mutation.saveToLibrary !== "boolean") ||
      removeIds.some(id => addIds.has(id))) {
    throw new ArticleTagError("invalid_tag_request", "Invalid changes to article tags.");
  }
  const newNames = names.map(tagName);
  const libraryId = library.id;
  const visible = await tx.item.findMany({
    where: {
      libraryId, id: { in: itemIds }, deletedAt: null,
      OR: [{ documentId: null }, { document: { is: { OR: [{ ownerAccountId: null }, { ownerAccountId: library.accountId }] } } }]
    },
    select: { id: true, savedToLibrary: true, archivedAt: true }
  });
  if (visible.length !== itemIds.length) missing("Article");
  const pendingSave = visible.filter(item => !item.savedToLibrary && !item.archivedAt).map(item => item.id);
  if (pendingSave.length && (!mutation.saveToLibrary || itemIds.length !== 1)) missing("Article");
  const suppliedIds = [...new Set([...addIds, ...removeIds])];
  if (suppliedIds.length !== await tx.tag.count({ where: { libraryId, id: { in: suppliedIds } } })) missing("Tag");
  for (const name of newNames) {
    const existing = await tx.tag.findUnique({ where: { libraryId_nameKey: { libraryId, nameKey: name.nameKey } } });
    addIds.add(existing?.id ?? (await tx.tag.create({ data: { libraryId, ...name } })).id);
  }
  // An explicit removal wins when a concurrently created name resolves to that same tag.
  for (const id of removeIds) addIds.delete(id);
  if (pendingSave.length && addIds.size) {
    await tx.item.updateMany({ where: { libraryId, id: { in: pendingSave }, deletedAt: null }, data: { savedToLibrary: true } });
    savedItemIds.push(...pendingSave);
  }
  const before = await tx.itemTag.groupBy({ by: ["itemId"], where: { libraryId, itemId: { in: itemIds } }, _count: { _all: true } });
  const countBefore = new Map(before.map(row => [row.itemId, row._count._all]));
  if (removeIds.length) await tx.itemTag.deleteMany({ where: { libraryId, itemId: { in: itemIds }, tagId: { in: removeIds } } });
  const existing = await tx.itemTag.findMany({ where: { libraryId, itemId: { in: itemIds }, tagId: { in: [...addIds] } } });
  const links = new Set(existing.map(link => `${link.itemId}:${link.tagId}`));
  const additions = itemIds.flatMap(itemId => [...addIds].filter(tagId => !links.has(`${itemId}:${tagId}`))
    .map(tagId => ({ libraryId, itemId, tagId })));
  if (additions.length) {
    // Removals always succeed; additions may not push an article past the limit.
    // Articles already over it (from before the limit) can only shrink.
    const remaining = await tx.itemTag.groupBy({ by: ["itemId"], where: { libraryId, itemId: { in: itemIds } }, _count: { _all: true } });
    const countAfterRemoval = new Map(remaining.map(row => [row.itemId, row._count._all]));
    const added = new Map<string, number>();
    for (const { itemId } of additions) added.set(itemId, (added.get(itemId) ?? 0) + 1);
    const full = [...added].filter(([itemId, count]) => {
      const final = (countAfterRemoval.get(itemId) ?? 0) + count;
      return final > maxTagsPerArticle && final > (countBefore.get(itemId) ?? 0);
    });
    if (full.length) {
      throw new ArticleTagError("tag_limit_reached", itemIds.length === 1
        ? `An article can have up to ${maxTagsPerArticle} tags.`
        : `${full.length} of the selected articles would have more than ${maxTagsPerArticle} tags.`, 409);
    }
    await tx.itemTag.createMany({ data: additions });
  }
  const result = await tx.item.findMany({
    where: { libraryId, id: { in: itemIds } },
    select: { id: true, savedToLibrary: true, itemTags: articleTagLinks }
  });
  return { items: result.map(({ itemTags, ...item }) => ({ ...item, tags: itemTags.map(link => link.tag) })) };
}

async function mutate(tx: Prisma.TransactionClient, library: TagLibrary, mutation: Mutation, savedItemIds: string[]) {
  const libraryId = library.id;
  if (mutation.action === "items") return applyTags(tx, library, mutation, savedItemIds);
  if (mutation.action === "create" || mutation.action === "rename") {
    const name = tagName(mutation.name);
    const existing = await tx.tag.findUnique({ where: { libraryId_nameKey: { libraryId, nameKey: name.nameKey } } });
    if (mutation.action === "create") {
      if (existing) conflict();
      return { tag: await tx.tag.create({ data: { ...name, libraryId }, select: { id: true, name: true } }) };
    }
    const tag = await existingTag(tx, libraryId, mutation.id);
    if (existing && existing.id !== tag.id) conflict();
    return { tag: await tx.tag.update({ where: { id: tag.id }, data: name, select: { id: true, name: true } }) };
  }
  const source = await existingTag(tx, libraryId, mutation.id);
  if (mutation.action === "delete") {
    await tx.tag.delete({ where: { id: source.id } });
    return { deletedTagId: source.id };
  }
  const target = await existingTag(tx, libraryId, tagId(mutation.targetTagId));
  if (source.id === target.id) throw new ArticleTagError("invalid_tag_merge", "Choose a different target tag.");
  await tx.$executeRaw`INSERT INTO item_tags (library_id, item_id, tag_id)
    SELECT library_id, item_id, ${target.id} FROM item_tags WHERE library_id = ${libraryId} AND tag_id = ${source.id}
    ON CONFLICT (library_id, item_id, tag_id) DO NOTHING`;
  await tx.tag.delete({ where: { id: source.id } });
  return { deletedTagId: source.id, tag: { id: target.id, name: target.name } };
}

export async function mutateArticleTags(library: TagLibrary, mutation: Mutation, requestId?: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      const savedItemIds: string[] = [];
      const output = await prisma.$transaction(async tx => {
        // Acquire the library write lock before reading tags on PostgreSQL and SQLite.
        await tx.$executeRaw`UPDATE libraries SET name = name WHERE id = ${library.id}`;
        const receipt = requestId
          ? { libraryId: library.id, deviceId: "article-tags", clientMutationId: requestId }
          : null;
        if (receipt) {
          const stored = await tx.mobileMutationReceipt.findUnique({
            where: { libraryId_deviceId_clientMutationId: receipt }
          });
          if (stored) {
            const response = JSON.parse(stored.responseJson);
            if (response.mutation !== JSON.stringify(mutation)) {
              throw new ArticleTagError("tag_request_conflict", "This request ID already belongs to another change.", 409);
            }
            return response.result as Awaited<ReturnType<typeof mutate>>;
          }
        }
        const result = await mutate(tx, library, mutation, savedItemIds);
        if (receipt) {
          await tx.mobileMutationReceipt.create({ data: { ...receipt, responseJson: JSON.stringify({ mutation: JSON.stringify(mutation), result }) } });
        }
        return result;
      }, { timeout: 15000 });
      for (const itemId of savedItemIds) {
        await enqueueArticleSummaryGeneration({ libraryId: library.id, itemId }).catch(() => {});
      }
      return output;
    } catch (error) {
      if (attempt >= 2 || !(error instanceof Prisma.PrismaClientKnownRequestError) ||
          !["P2034", "P1008"].includes(error.code)) throw error;
    }
  }
}

const tagPageSize = 25;
export type TagScope = "all" | "library" | "archive";

export async function getTaggedArticles(library: TagLibrary, id: string, scope: TagScope, after?: string) {
  const libraryId = library.id;
  const tag = await prisma.tag.findUnique({ where: { libraryId_id: { libraryId, id } }, select: { id: true, name: true } });
  if (!tag) return null;
  const anchor = after && await prisma.item.findFirst({
    where: { libraryId, id: after },
    select: { id: true, activityAt: true, createdAt: true }
  });
  const items = await prisma.item.findMany({
    where: {
      libraryId, ...tagVisibility(library.accountId),
      itemTags: { some: { libraryId, tagId: id } },
      ...(scope === "archive" ? { archivedAt: { not: null } } : scope === "library" ? { archivedAt: null } : {}),
      ...(anchor ? { OR: [
        { activityAt: { lt: anchor.activityAt } },
        { activityAt: anchor.activityAt, createdAt: { lt: anchor.createdAt } },
        { activityAt: anchor.activityAt, createdAt: anchor.createdAt, id: { gt: anchor.id } }
      ] } : {})
    },
    take: tagPageSize + 1,
    orderBy: [{ activityAt: "desc" }, { createdAt: "desc" }, { id: "asc" }],
    select: {
      id: true, title: true, url: true, archivedAt: true, createdAt: true, publishedAt: true,
      source: { select: { name: true } }, itemTags: articleTagLinks
    }
  });
  const page = items.slice(0, tagPageSize);
  return { tag, items: page.map(({ itemTags, ...item }) => ({ ...item, tags: itemTags.map(link => link.tag) })),
    nextCursor: items.length > tagPageSize ? page.at(-1)!.id : null };
}
