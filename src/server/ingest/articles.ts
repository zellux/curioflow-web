import { createHash, type BinaryLike } from "node:crypto";
import { cacheArticleImages, extractCachedArticleImageMap, replaceArticleImageUrls, resolveArticleImageUrls } from "@/server/article-images";
import { tryCleanupDeletedArticleImages } from "@/server/article-image-cleanup";
import { manualPdfSourceId, manualUrlSourceId } from "@/server/auth";
import { isUniqueConstraintError, prisma } from "@/server/db";
import { documentForAccountReuse, documentForArticleItem } from "@/server/document-isolation";
import { startBackgroundExecution, type BackgroundExecutionLane } from "@/server/background-execution";
import { recordSourceEntry } from "@/server/source-entries";
import { isUniqueArticleItemForLibraryContentObjectError } from "@/server/ingest/article-dedupe";
import {
  ArticleExtractionError,
  extractArticleOrPdf,
  type ArticleExtraction,
  type LinkedPdfExtraction
} from "@/server/ingest/extractors/article";
import { ensurePdfDocument, storePdfFileForAccount } from "@/server/ingest/pdf";
import { extractFeedContent, FEED_CONTENT_PARSER_VERSION, hasUsableFeedContent } from "@/server/ingest/feed-content";
import { BACKGROUND_JOB_TYPES } from "@/server/background-job-state";
import { JOB_STATUS } from "@/server/job-state";
import { assertJobLease, assertJobLeaseUpdated, claimQueuedJob, fencedJobWhere, type JobLease } from "@/server/job-claim";
import { serializeJobProgress, updateJobProgress } from "@/server/job-progress";
import { recordBackgroundJobFailure } from "@/server/job-retry";
import { enqueueArticleSummaryGeneration } from "@/server/summaries";
import { translationSourceHash } from "@/server/translation-content";
import { backgroundWorkRunsHere } from "@/server/worker-runtime";
import { notifyBackgroundWorker } from "@/server/worker-wake";

const TRACKING_PARAMS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "utm_id",
  "gclid",
  "fbclid"
];

export type SaveArticleItemInput = {
  libraryId: string;
  sourceId: string;
  sourceEntryKey?: string | null;
  url: string;
  title?: string | null;
  author?: string | null;
  publishedAt?: Date | null;
  generateSummary?: boolean;
  savedToLibrary?: boolean;
  startIngestJob?: boolean;
  interactive?: boolean;
  preserveExisting?: boolean;
  skipFailedSummary?: boolean;
  // Body from the subscribed feed, kept as a fallback for when the article page cannot be fetched.
  feedContentHtml?: string | null;
  initialReadingState?: { createdAt?: Date; archivedAt: Date | null; readingProgress: number };
};

type ArticleDocumentInput = {
  contentObjectId: string;
  extracted: ArticleExtraction;
};

type ArticleJobPayload = {
  feedContentHtml?: string;
  generateSummary?: boolean;
  hasExplicitTitle?: boolean;
  includeUnsaved?: boolean;
  interactive?: boolean;
  itemId?: string;
  sourceId?: string;
  url?: string;
};

export function sha256(value: BinaryLike) {
  return createHash("sha256").update(value).digest("hex");
}

export function normalizeUrl(input: string) {
  const trimmed = input.trim();
  const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  url.hash = "";
  url.hostname = url.hostname.toLowerCase();

  for (const param of TRACKING_PARAMS) {
    url.searchParams.delete(param);
  }

  url.searchParams.sort();

  if (
    (url.protocol === "https:" && url.port === "443") ||
    (url.protocol === "http:" && url.port === "80")
  ) {
    url.port = "";
  }

  if (url.pathname !== "/" && url.pathname.endsWith("/")) {
    url.pathname = url.pathname.replace(/\/+$/, "") || "/";
  }

  return url.toString();
}

export function titleFromUrl(normalizedUrl: string) {
  const url = new URL(normalizedUrl);
  const lastPath = url.pathname.split("/").filter(Boolean).pop();
  if (!lastPath) return url.hostname;

  let pathTitle = lastPath;
  try {
    pathTitle = decodeURIComponent(lastPath);
  } catch {
    // A literal percent escape in a URL need not prevent saving it.
  }
  if (/^\d+$/.test(pathTitle)) return url.hostname;

  return pathTitle
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function mockExtract(normalizedUrl: string, error: ArticleExtractionError): ArticleExtraction {
  const url = new URL(normalizedUrl);
  const title = error.articleTitle ?? titleFromUrl(normalizedUrl);
  const text = [
    `${title}`,
    "",
    `This is a local mock extraction for ${url.hostname}. The MVP keeps the ingestion boundary intact: the item belongs to the library, while the readable document and chunks belong to a reusable content cache.`,
    "",
    "When real fetching is enabled, this parser can be replaced by a network extractor that stores the same document shape, updates the content object, and reuses cached chunks for duplicate saves.",
    "",
    `Original URL: ${normalizedUrl}`
  ].join("\n");

  return {
    title: error.articleTitle,
    author: url.hostname,
    publishedAt: null,
    language: "en",
    text,
    contentHtml: null,
    parserVersion: "mock-url-v1",
    metadata: {
      extractor: "mock",
      hostname: url.hostname,
      fetchedAt: new Date().toISOString(),
      fallbackReason: error.message
    }
  };
}

function allowMockExtractionFallback() {
  return process.env.CURIOFLOW_ALLOW_MOCK_EXTRACTION === "true";
}

type ExtractedArticleWithImages =
  | ({ kind: "article"; finalUrl: string; hasRemoteImages: boolean } & ArticleExtraction)
  | LinkedPdfExtraction;

const activeImageCacheDocuments = new Set<string>();

async function extractArticle(normalizedUrl: string): Promise<ExtractedArticleWithImages> {
  try {
    const extracted = await extractArticleOrPdf(normalizedUrl);
    if (extracted.kind === "pdf") return extracted;
    const finalUrl = typeof extracted.metadata.finalUrl === "string" ? extracted.metadata.finalUrl : normalizedUrl;
    const resolved = resolveArticleImageUrls(extracted.contentHtml, finalUrl);
    extracted.contentHtml = resolved.html;
    return { ...extracted, finalUrl, hasRemoteImages: resolved.hasRemoteImages };
  } catch (error) {
    const extractionError = error instanceof ArticleExtractionError
      ? error
      : new ArticleExtractionError(error instanceof Error ? error.message : "Unknown extraction error");
    if (!allowMockExtractionFallback()) throw extractionError;
    return { kind: "article", ...mockExtract(normalizedUrl, extractionError), finalUrl: normalizedUrl, hasRemoteImages: false };
  }
}

function feedContentExtraction(feedContentHtml: string | undefined, normalizedUrl: string, pageFetchError: string) {
  const fallback = feedContentHtml ? extractFeedContent(feedContentHtml, normalizedUrl, pageFetchError) : null;
  if (!fallback) return null;
  const resolved = resolveArticleImageUrls(fallback.contentHtml, normalizedUrl);
  return {
    kind: "article" as const,
    ...fallback,
    contentHtml: resolved.html,
    finalUrl: normalizedUrl,
    hasRemoteImages: resolved.hasRemoteImages
  };
}

/** Falls back to the feed's own copy of the article when the page cannot be read. */
async function extractArticleWithFeedFallback(normalizedUrl: string, feedContentHtml?: string): Promise<ExtractedArticleWithImages> {
  let extracted: ExtractedArticleWithImages;
  try {
    extracted = await extractArticle(normalizedUrl);
  } catch (error) {
    const fallback = feedContentExtraction(feedContentHtml, normalizedUrl, error instanceof Error ? error.message : String(error));
    if (fallback) return fallback;
    throw error;
  }
  if (extracted.kind === "article" && extracted.parserVersion === "mock-url-v1") {
    const reason = typeof extracted.metadata.fallbackReason === "string" ? extracted.metadata.fallbackReason : "Mock extraction";
    return feedContentExtraction(feedContentHtml, normalizedUrl, reason) ?? extracted;
  }
  return extracted;
}

function rewriteTranslationPlanImages(planJson: string, replacements: ReadonlyMap<string, string>) {
  if (replacements.size === 0 || !/<img\b/i.test(planJson)) return planJson;
  try {
    const parsed = JSON.parse(planJson) as { html?: unknown; chunks?: unknown };
    if (!parsed || typeof parsed !== "object" || typeof parsed.html !== "string") return planJson;
    const rewritten = replaceArticleImageUrls(parsed.html, replacements);
    if (!rewritten || rewritten === parsed.html) return planJson;
    return JSON.stringify({ ...parsed, html: rewritten });
  } catch {
    return planJson;
  }
}

export async function cachePersistedArticleImages(input: {
  articleUrl: string;
  cacheImages?: typeof cacheArticleImages;
  documentId: string;
  initialHtml: string;
  itemId: string;
}) {
  const cacheImages = input.cacheImages ?? cacheArticleImages;
  const cachedHtml = await cacheImages(input.initialHtml, input.articleUrl, input.itemId);
  if (!cachedHtml || cachedHtml === input.initialHtml) return false;
  const cachedImageMap = extractCachedArticleImageMap(cachedHtml);

  let shouldCleanup = false;
  const updated = await prisma.$transaction(async (tx) => {
    const item = await tx.item.findUnique({
      where: { id: input.itemId },
      select: {
        id: true,
        libraryId: true,
        title: true,
        documentId: true,
        deletedAt: true,
        document: {
          select: {
            id: true,
            text: true,
            articleHtml: true
          }
        }
      }
    });
    if (!item || item.deletedAt) {
      shouldCleanup = true;
      return false;
    }
    if (item.documentId !== input.documentId || !item.document || item.document.articleHtml !== input.initialHtml) {
      return false;
    }

    const oldTranslationHash = translationSourceHash({ title: item.title, document: item.document });
    const newTranslationHash = translationSourceHash({
      title: item.title,
      document: { text: item.document.text, articleHtml: cachedHtml }
    });

    const changed = await tx.document.updateMany({
      where: { id: input.documentId, articleHtml: input.initialHtml },
      data: { articleHtml: cachedHtml }
    });
    if (changed.count !== 1) return false;

    if (oldTranslationHash !== newTranslationHash) {
      const translations = await tx.articleTranslation.findMany({
        where: { itemId: item.id, sourceHash: oldTranslationHash },
        select: { id: true, language: true, articleHtml: true, planJson: true }
      });
      for (const translation of translations) {
        const conflict = await tx.articleTranslation.findUnique({
          where: { itemId_language_sourceHash: { itemId: item.id, language: translation.language, sourceHash: newTranslationHash } },
          select: { id: true }
        });
        if (!conflict) {
          const rewrittenHtml = replaceArticleImageUrls(translation.articleHtml, cachedImageMap);
          const rewrittenPlanJson = rewriteTranslationPlanImages(translation.planJson, cachedImageMap);
          await tx.articleTranslation.update({
            where: { id: translation.id },
            data: {
              sourceHash: newTranslationHash,
              ...(rewrittenHtml !== translation.articleHtml ? { articleHtml: rewrittenHtml } : {}),
              ...(rewrittenPlanJson !== translation.planJson ? { planJson: rewrittenPlanJson } : {})
            }
          });
        }
      }
    }

    await tx.libraryChange.create({
      data: {
        libraryId: item.libraryId,
        entityType: "item",
        entityId: item.id,
        operation: "update"
      }
    });
    return true;
  });

  if (shouldCleanup) {
    await tryCleanupDeletedArticleImages(input.itemId);
  }
  return updated;
}

function scheduleBackgroundArticleImageCaching(input: {
  articleUrl: string;
  documentId: string;
  initialHtml: string | null;
  itemId: string;
}) {
  if (!input.initialHtml || !backgroundWorkRunsHere()) return;
  if (activeImageCacheDocuments.has(input.documentId)) return;
  activeImageCacheDocuments.add(input.documentId);
  const initialHtml = input.initialHtml;
  void Promise.resolve()
    .then(() => cachePersistedArticleImages({
      articleUrl: input.articleUrl,
      documentId: input.documentId,
      initialHtml,
      itemId: input.itemId
    }))
    .catch((error) => {
      console.error("Background article image caching failed", input.itemId, error);
    })
    .finally(() => {
      activeImageCacheDocuments.delete(input.documentId);
    });
}

async function persistLinkedPdfForJob(options: {
  claimed: JobLease;
  contentObjectId: string;
  hasExplicitTitle: boolean;
  item: { id: string; libraryId: string; sourceId: string | null; title: string };
  normalizedUrl: string;
  pdf: LinkedPdfExtraction;
  urlHash: string;
}) {
  const { claimed, contentObjectId, hasExplicitTitle, item, normalizedUrl, pdf, urlHash } = options;
  const library = await prisma.library.findUniqueOrThrow({
    where: { id: item.libraryId },
    select: { accountId: true }
  });
  const { cachedFile, originalFilename } = await storePdfFileForAccount(library.accountId, pdf.bytes, pdf.filename);
  const title = hasExplicitTitle && item.title.trim() ? item.title : originalFilename;
  const urlSourceId = manualUrlSourceId(item.libraryId);
  const shouldMoveToPdfSource = !item.sourceId || item.sourceId === urlSourceId;
  const pdfSource = shouldMoveToPdfSource
    ? await prisma.source.upsert({
        where: { id: manualPdfSourceId(item.libraryId) },
        update: {},
        create: {
          id: manualPdfSourceId(item.libraryId),
          libraryId: item.libraryId,
          type: "pdf",
          name: "PDF Uploads"
        }
      })
    : null;

  await updateJobProgress(claimed.jobId, {
    stage: "persisting_document",
    itemId: item.id,
    title
  }, claimed);

  await prisma.$transaction(async (tx) => {
    await assertJobLease(tx, claimed);
    const documentId = await ensurePdfDocument(tx, contentObjectId, cachedFile, library.accountId, originalFilename);
    await tx.item.update({
      where: { id: item.id },
      data: {
        documentId,
        type: "pdf",
        title,
        status: "ready",
        ...(pdfSource ? { sourceId: pdfSource.id } : {})
      }
    });
    if (pdfSource) {
      await tx.sourceEntry.deleteMany({
        where: { sourceId: urlSourceId, itemId: item.id }
      });
      await tx.sourceEntry.upsert({
        where: { sourceId_itemId: { sourceId: pdfSource.id, itemId: item.id } },
        update: { lastSeenAt: new Date(), title, url: normalizedUrl },
        create: {
          libraryId: item.libraryId,
          sourceId: pdfSource.id,
          itemId: item.id,
          entryKey: `url:${urlHash}`,
          title,
          url: normalizedUrl
        }
      });
    }
    const completed = await tx.job.updateMany({
      where: fencedJobWhere(claimed),
      data: {
        status: "succeeded",
        finishedAt: new Date(),
        lockedUntil: null,
        leaseOwner: null,
        nextRunAt: null,
        progressJson: serializeJobProgress({
          stage: "succeeded",
          itemId: item.id,
          documentId,
          summaryQueued: false
        })
      }
    });
    assertJobLeaseUpdated(completed.count, claimed);
  });
}

export function chunkText(text: string, targetChars = 700) {
  const paragraphs = text.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
  const chunks: string[] = [];
  let current = "";

  for (const paragraph of paragraphs) {
    if (current && `${current}\n\n${paragraph}`.length > targetChars) {
      chunks.push(current);
      current = paragraph;
    } else {
      current = current ? `${current}\n\n${paragraph}` : paragraph;
    }
  }

  if (current) chunks.push(current);
  return chunks.length ? chunks : [text];
}

// Feed-content documents come from one subscriber's feed; other saves of the URL still try the page.
function canReuseDocument(document: { parserVersion: string; contentType?: string } | null) {
  return Boolean(
    document
      && document.parserVersion !== "mock-url-v1"
      && document.parserVersion !== FEED_CONTENT_PARSER_VERSION
      && document.contentType !== "pdf"
  );
}

async function findReusableArticleDocument(contentObjectId: string) {
  return prisma.document.findFirst({
    where: {
      contentObjectId,
      parserVersion: {
        not: "mock-url-v1"
      }
    },
    orderBy: {
      createdAt: "desc"
    }
  });
}

async function findExistingArticleItemForContentObject(libraryId: string, contentObjectId: string) {
  return prisma.item.findFirst({
    where: {
      libraryId,
      contentObjectId
    },
    orderBy: [
      { savedToLibrary: "desc" },
      { createdAt: "asc" }
    ]
  });
}

async function returnExistingArticleItem(
  input: SaveArticleItemInput,
  existingItem: NonNullable<Awaited<ReturnType<typeof findExistingArticleItemForContentObject>>>,
  options: { shouldGenerateSummary: boolean; targetSavedToLibrary: boolean }
) {
  const publishedAtUpdate = input.publishedAt && !existingItem.publishedAt ? { publishedAt: input.publishedAt } : {};

  if (options.targetSavedToLibrary && (existingItem.deletedAt || !existingItem.savedToLibrary || existingItem.archivedAt)) {
    const item = await prisma.item.update({
      where: { id: existingItem.id },
      data: { archivedAt: null, deletedAt: null, savedToLibrary: true, ...publishedAtUpdate }
    });
    if (options.shouldGenerateSummary) {
      await enqueueArticleSummaryGeneration({ libraryId: input.libraryId, itemId: item.id, includeUnsaved: true, skipFailed: input.skipFailedSummary });
    }
    return { item, alreadySaved: false };
  }

  const alreadySaved = existingItem.savedToLibrary && !existingItem.archivedAt && !existingItem.deletedAt;
  if (Object.keys(publishedAtUpdate).length > 0) {
    const item = await prisma.item.update({
      where: { id: existingItem.id },
      data: publishedAtUpdate
    });
    if (options.shouldGenerateSummary) {
      await enqueueArticleSummaryGeneration({ libraryId: input.libraryId, itemId: item.id, includeUnsaved: true, skipFailed: input.skipFailedSummary });
    }
    return { item, alreadySaved };
  }

  if (options.shouldGenerateSummary) {
    await enqueueArticleSummaryGeneration({ libraryId: input.libraryId, itemId: existingItem.id, includeUnsaved: true, skipFailed: input.skipFailedSummary });
  }

  return { item: existingItem, alreadySaved };
}

function parseArticleJobPayload(payloadJson: string): ArticleJobPayload {
  try {
    const payload = JSON.parse(payloadJson) as ArticleJobPayload;
    return payload && typeof payload === "object" ? payload : {};
  } catch {
    return {};
  }
}

function startArticleJob(
  jobId: string,
  libraryId: string,
  processor: (jobId: string) => Promise<unknown>,
  lane: BackgroundExecutionLane = "default"
) {
  const started = startBackgroundExecution(jobId, async () => {
    try { await processor(jobId); }
    catch (error) { await recordBackgroundJobFailure(jobId, error); }
  }, lane);
  if (!started) {
    notifyBackgroundWorker({ jobId, libraryId, interactive: lane === "interactive" });
  }
}

async function createArticleDocument({ contentObjectId, extracted }: ArticleDocumentInput) {
  const contentHash = sha256(extracted.text);
  const document = await prisma.document.create({
    data: {
      contentObjectId,
      contentType: "markdown",
      title: extracted.title,
      articleHtml: extracted.contentHtml,
      text: extracted.text,
      contentHash,
      parserVersion: extracted.parserVersion,
      language: extracted.language,
      metadataJson: JSON.stringify(extracted.metadata)
    }
  });

  await prisma.documentChunk.createMany({
    data: chunkText(extracted.text).map((chunk, index) => ({
      documentId: document.id,
      chunkIndex: index,
      text: chunk,
      tokenCount: Math.ceil(chunk.length / 4),
      contentHash: sha256(chunk),
      embeddingModel: null,
      embeddingJson: null,
      metadataJson: JSON.stringify({ source: extracted.parserVersion })
    }))
  });

  return document;
}

function existingTitleFallback(title: string, normalizedUrl: string) {
  const path = new URL(normalizedUrl).pathname;
  if (title && !(/^\d+$/.test(title) && path.endsWith(`/${title}`))) return title;
  return titleFromUrl(normalizedUrl);
}

function recordArticleJobFailure(
  lease: JobLease,
  error: unknown,
  item: { id: string; libraryId: string },
  contentObjectId: string
) {
  const title = error instanceof ArticleExtractionError ? error.articleTitle ?? undefined : undefined;
  return recordBackgroundJobFailure(lease.jobId, error, lease, async (tx, retry) => {
    const status = retry ? "pending" : "failed";
    await tx.contentObject.updateMany({ where: { id: contentObjectId }, data: { status } });
    await tx.item.updateMany({
      where: { id: item.id, libraryId: item.libraryId },
      data: { status, title }
    });
  });
}

export async function processArticleIngestJob(jobId: string) {
  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job?.libraryId || !job.contentObjectId) {
    throw new Error("Article ingest job not found");
  }

  const payload = parseArticleJobPayload(job.payloadJson);
  if (!payload.itemId) {
    throw new Error("Article ingest job payload is missing an item id");
  }

  const claimed = await claimQueuedJob(job);
  if (!claimed) return;
  const contentObjectId = job.contentObjectId;

  try {
    await updateJobProgress(job.id, {
      stage: "locating_item",
      itemId: payload.itemId
    }, claimed);

    const item = await prisma.item.findFirst({
      where: {
        id: payload.itemId,
        libraryId: job.libraryId
      },
      include: {
        contentObject: true
      }
    });

    if (!item) {
      throw new Error("Article ingest item not found");
    }

    const sourceUrl = payload.url ?? item.contentObject?.normalizedUrl ?? item.url;
    if (!sourceUrl) {
      throw new Error("Article ingest item has no URL");
    }

    const normalizedUrl = normalizeUrl(sourceUrl);
    const urlHash = sha256(normalizedUrl);
    const fallbackTitle = existingTitleFallback(item.title, normalizedUrl);

    await updateJobProgress(job.id, {
      stage: "extracting_article",
      itemId: item.id,
      url: normalizedUrl
    }, claimed);

    await prisma.$transaction(async (tx) => {
      await assertJobLease(tx, claimed);
      await tx.contentObject.update({
        where: { id: contentObjectId },
        data: {
          normalizedUrl,
          urlHash,
          status: "pending",
          lastSeenAt: new Date()
        }
      });
      await tx.item.update({
        where: { id: item.id },
        data: {
          status: "pending",
          url: normalizedUrl
        }
      });
    });

    const extracted = await extractArticleWithFeedFallback(normalizedUrl, payload.feedContentHtml);
    if (extracted.kind === "pdf") {
      await persistLinkedPdfForJob({
        claimed,
        contentObjectId,
        hasExplicitTitle: Boolean(payload.hasExplicitTitle),
        item,
        normalizedUrl,
        pdf: extracted,
        urlHash
      });
      return;
    }

    await updateJobProgress(job.id, {
      stage: "persisting_document",
      itemId: item.id,
      title: extracted.title || fallbackTitle
    }, claimed);

    const document = await createArticleDocument({ contentObjectId, extracted });

    await prisma.$transaction(async (tx) => {
      await assertJobLease(tx, claimed);
      await tx.contentObject.update({
        where: { id: contentObjectId },
        data: {
          latestDocumentId: document.id,
          status: "ready"
        }
      });
      await tx.item.update({
        where: { id: item.id },
        data: {
          documentId: document.id,
          title: extracted.title || fallbackTitle,
          author: extracted.author ?? item.author,
          publishedAt: extracted.publishedAt ?? item.publishedAt ?? null,
          status: "ready"
        }
      });
      const completed = await tx.job.updateMany({
        where: fencedJobWhere(claimed),
        data: {
          status: "succeeded",
          finishedAt: new Date(),
          lockedUntil: null,
          leaseOwner: null,
          nextRunAt: null,
          progressJson: serializeJobProgress({
            stage: "succeeded",
            itemId: item.id,
            documentId: document.id,
            summaryQueued: payload.generateSummary !== false
          }),
          // The feed body is only needed until the article is stored.
          ...(payload.feedContentHtml ? { payloadJson: JSON.stringify({ ...payload, feedContentHtml: undefined }) } : {})
        }
      });
      assertJobLeaseUpdated(completed.count, claimed);
    });

    if (extracted.hasRemoteImages && document.articleHtml) {
      scheduleBackgroundArticleImageCaching({
        articleUrl: extracted.finalUrl,
        documentId: document.id,
        initialHtml: document.articleHtml,
        itemId: item.id
      });
    }

    if (payload.generateSummary !== false) {
      await enqueueArticleSummaryGeneration({
        libraryId: job.libraryId,
        itemId: item.id,
        includeUnsaved: payload.includeUnsaved ?? true
      });
    }
  } catch (error) {
    await recordArticleJobFailure(claimed, error, { id: payload.itemId, libraryId: job.libraryId }, contentObjectId);
  }
}

export async function processArticleRefetchJob(jobId: string) {
  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job?.libraryId) {
    throw new Error("Article refetch job not found");
  }

  const payload = parseArticleJobPayload(job.payloadJson);
  if (!payload.itemId) {
    throw new Error("Article refetch job payload is missing an item id");
  }

  const item = await prisma.item.findFirst({
    where: {
      id: payload.itemId,
      libraryId: job.libraryId
    },
    include: {
      contentObject: true
    }
  });

  if (!item) {
    throw new Error("Article refetch item not found");
  }

  if (item.type !== "article") {
    throw new Error("Only article items can be refetched");
  }

  const sourceUrl = payload.url ?? item.contentObject?.normalizedUrl ?? item.url;
  if (!sourceUrl) {
    throw new Error("Article item has no URL to refetch");
  }

  const normalizedUrl = normalizeUrl(sourceUrl);
  const urlHash = sha256(normalizedUrl);
  const contentObjectId = job.contentObjectId ?? item.contentObjectId ?? item.contentObject?.id;
  if (!contentObjectId) {
    throw new Error("Article refetch job has no content object");
  }

  const claimed = await claimQueuedJob(job);
  if (!claimed) return;

  try {
    await updateJobProgress(job.id, {
      stage: "locating_item",
      itemId: payload.itemId
    }, claimed);

    await prisma.$transaction(async (tx) => {
      await assertJobLease(tx, claimed);
      await tx.contentObject.update({
        where: { id: contentObjectId },
        data: {
          normalizedUrl,
          urlHash,
          status: "pending",
          lastSeenAt: new Date()
        }
      });
      await tx.item.update({
        where: { id: item.id },
        data: {
          contentObjectId,
          status: "pending"
        }
      });
    });

    await updateJobProgress(job.id, {
      stage: "extracting_article",
      itemId: item.id,
      url: normalizedUrl
    }, claimed);

    const extracted = await extractArticle(normalizedUrl);
    if (extracted.kind === "pdf") {
      await persistLinkedPdfForJob({
        claimed,
        contentObjectId,
        hasExplicitTitle: Boolean(payload.hasExplicitTitle),
        item,
        normalizedUrl,
        pdf: extracted,
        urlHash
      });
      return;
    }
    const fallbackTitle = existingTitleFallback(item.title, normalizedUrl);

    if (extracted.parserVersion === "mock-url-v1") {
      const candidate = await findReusableArticleDocument(contentObjectId);
      if (candidate) {
        const library = await prisma.library.findUniqueOrThrow({ where: { id: item.libraryId }, select: { accountId: true } });
        const reusableDocument = await documentForArticleItem(candidate, library.accountId, item.id);
        await prisma.$transaction(async (tx) => {
          await assertJobLease(tx, claimed);
          await tx.contentObject.update({
            where: { id: contentObjectId },
            data: {
              latestDocumentId: reusableDocument.id,
              status: "ready"
            }
          });
          await tx.item.update({
            where: { id: item.id },
            data: {
              documentId: reusableDocument.id,
              title: reusableDocument.title ?? fallbackTitle,
              author: item.author ?? new URL(normalizedUrl).hostname,
              publishedAt: item.publishedAt,
              status: "ready"
            }
          });
          const completed = await tx.job.updateMany({
            where: fencedJobWhere(claimed),
            data: {
              status: "succeeded",
              finishedAt: new Date(),
              lockedUntil: null,
              leaseOwner: null,
              nextRunAt: null,
              progressJson: serializeJobProgress({
                stage: "succeeded",
                itemId: item.id,
                documentId: reusableDocument.id,
                reusedDocument: true
              }),
              error:
                typeof extracted.metadata.fallbackReason === "string"
                  ? `Refetch fell back to existing article: ${extracted.metadata.fallbackReason}`
                  : "Refetch fell back to existing article"
            }
          });
          assertJobLeaseUpdated(completed.count, claimed);
        });

        const savedItem = await prisma.item.findUniqueOrThrow({
          where: { id: item.id },
          include: { document: true }
        });
        if (savedItem.savedToLibrary) {
          await enqueueArticleSummaryGeneration({ libraryId: job.libraryId, itemId: savedItem.id });
        }
        return;
      }
    }

    await updateJobProgress(job.id, {
      stage: "persisting_document",
      itemId: item.id,
      title: extracted.title || fallbackTitle
    }, claimed);

    const document = await createArticleDocument({ contentObjectId, extracted });

    await prisma.$transaction(async (tx) => {
      await assertJobLease(tx, claimed);
      await tx.contentObject.update({
        where: { id: contentObjectId },
        data: {
          latestDocumentId: document.id,
          status: "ready"
        }
      });
      await tx.item.update({
        where: { id: item.id },
        data: {
          documentId: document.id,
          title: document.title ?? fallbackTitle,
          author: extracted.author ?? item.author,
          publishedAt: extracted.publishedAt ?? item.publishedAt,
          status: "ready"
        }
      });
      const completed = await tx.job.updateMany({
        where: fencedJobWhere(claimed),
        data: {
          status: "succeeded",
          finishedAt: new Date(),
          lockedUntil: null,
          leaseOwner: null,
          nextRunAt: null,
          progressJson: serializeJobProgress({
            stage: "succeeded",
            itemId: item.id,
            documentId: document.id
          })
        }
      });
      assertJobLeaseUpdated(completed.count, claimed);
    });

    if (extracted.hasRemoteImages && document.articleHtml) {
      scheduleBackgroundArticleImageCaching({
        articleUrl: extracted.finalUrl,
        documentId: document.id,
        initialHtml: document.articleHtml,
        itemId: item.id
      });
    }

    const savedItem = await prisma.item.findUniqueOrThrow({
      where: { id: item.id },
      include: { document: true }
    });
    if (savedItem.savedToLibrary) {
      await enqueueArticleSummaryGeneration({ libraryId: job.libraryId, itemId: savedItem.id });
    }
  } catch (error) {
    await recordArticleJobFailure(claimed, error, item, contentObjectId);
  }
}

export async function saveArticleItemToLibrary(input: SaveArticleItemInput) {
  const { item } = await saveArticleItemWithStatus(input);
  return item;
}

export async function saveArticleItemWithStatus(input: SaveArticleItemInput) {
  const normalizedUrl = normalizeUrl(input.url);
  const urlHash = sha256(normalizedUrl);
  const canonicalKey = `url:${urlHash}`;
  const shouldGenerateSummary = input.generateSummary ?? true;
  const targetSavedToLibrary = input.savedToLibrary ?? true;

  const upsertContentObject = () => prisma.contentObject.upsert({
    where: { canonicalKey },
    update: { lastSeenAt: new Date() },
    create: {
      canonicalKey,
      type: "article",
      cacheScope: "public_web",
      normalizedUrl,
      urlHash,
      status: "pending"
    }
  });
  // A concurrent first save can hit the secondary url_hash constraint in Postgres.
  const contentObject = await upsertContentObject().catch(error => {
    if (!isUniqueConstraintError(error, "url_hash")) throw error;
    return upsertContentObject();
  });

  const existingItem = await findExistingArticleItemForContentObject(input.libraryId, contentObject.id);

  if (existingItem) {
    if (input.preserveExisting) return { item: { ...existingItem, existingImport: true }, alreadySaved: false };
    await recordSourceEntry({
      libraryId: input.libraryId,
      sourceId: input.sourceId,
      itemId: existingItem.id,
      entryKey: input.sourceEntryKey,
      url: normalizedUrl,
      title: input.title,
      author: input.author,
      publishedAt: input.publishedAt
    });
    await retryFailedArticleWithFeedContent(input, existingItem, contentObject.id, normalizedUrl, shouldGenerateSummary);
    return returnExistingArticleItem(input, existingItem, { shouldGenerateSummary, targetSavedToLibrary });
  }

  const existingDocument =
    (contentObject.latestDocumentId
      ? await prisma.document.findUnique({ where: { id: contentObject.latestDocumentId } })
      : null) ??
    (await prisma.document.findFirst({
      where: { contentObjectId: contentObject.id },
      orderBy: { createdAt: "desc" }
    }));

  const reusableCandidate = canReuseDocument(existingDocument) ? existingDocument : null;
  const targetLibrary = reusableCandidate
    ? await prisma.library.findUniqueOrThrow({ where: { id: input.libraryId }, select: { accountId: true } })
    : null;
  const reusableDocument = reusableCandidate && targetLibrary
    ? await documentForAccountReuse(reusableCandidate, targetLibrary.accountId)
    : null;
  const fallbackTitle = input.title?.trim() || titleFromUrl(normalizedUrl);

  let item;
  try {
    item = await prisma.item.create({
      data: {
        libraryId: input.libraryId,
        sourceId: input.sourceId,
        contentObjectId: contentObject.id,
        documentId: reusableDocument?.id,
        type: "article",
        title: reusableDocument?.title ?? fallbackTitle,
        url: normalizedUrl,
        author: input.author ?? (reusableDocument ? new URL(normalizedUrl).hostname : null),
        publishedAt: input.publishedAt ?? null,
        status: reusableDocument ? "ready" : "pending",
        savedToLibrary: targetSavedToLibrary,
        ...(input.initialReadingState ? {
          ...input.initialReadingState,
          readStatus: input.initialReadingState.readingProgress >= 0.98 ? "done" : input.initialReadingState.readingProgress > 0 ? "reading" : "unread"
        } : {})
      }
    });
  } catch (error) {
    if (!isUniqueArticleItemForLibraryContentObjectError(error)) {
      throw error;
    }

    const duplicateItem = await findExistingArticleItemForContentObject(input.libraryId, contentObject.id);
    if (!duplicateItem) {
      throw error;
    }

    if (input.preserveExisting) return { item: { ...duplicateItem, existingImport: true }, alreadySaved: false };
    await recordSourceEntry({
      libraryId: input.libraryId,
      sourceId: input.sourceId,
      itemId: duplicateItem.id,
      entryKey: input.sourceEntryKey,
      url: normalizedUrl,
      title: input.title,
      author: input.author,
      publishedAt: input.publishedAt
    });
    await retryFailedArticleWithFeedContent(input, duplicateItem, contentObject.id, normalizedUrl, shouldGenerateSummary);
    return returnExistingArticleItem(input, duplicateItem, { shouldGenerateSummary, targetSavedToLibrary });
  }

  await recordSourceEntry({
    libraryId: input.libraryId,
    sourceId: input.sourceId,
    itemId: item.id,
    entryKey: input.sourceEntryKey,
    url: normalizedUrl,
    title: input.title,
    author: input.author,
    publishedAt: input.publishedAt
  });

  if (reusableDocument && targetLibrary) {
    const ownDocument = await documentForArticleItem(reusableDocument, targetLibrary.accountId, item.id);
    if (ownDocument.id !== item.documentId) {
      item = await prisma.item.update({ where: { id: item.id }, data: { documentId: ownDocument.id } });
    }
    if (shouldGenerateSummary) {
      await enqueueArticleSummaryGeneration({ libraryId: input.libraryId, itemId: item.id, includeUnsaved: true });
    }
    return { item, alreadySaved: false };
  }

  await enqueueArticleIngestJob(input, { itemId: item.id, contentObjectId: contentObject.id, normalizedUrl, shouldGenerateSummary });
  return { item, alreadySaved: false };
}

async function enqueueArticleIngestJob(
  input: SaveArticleItemInput,
  target: { itemId: string; contentObjectId: string; normalizedUrl: string; shouldGenerateSummary: boolean }
) {
  const job = await prisma.job.create({
    data: {
      libraryId: input.libraryId,
      contentObjectId: target.contentObjectId,
      type: BACKGROUND_JOB_TYPES.INGEST_URL,
      status: "queued",
      progressJson: serializeJobProgress({
        stage: "queued",
        itemId: target.itemId,
        sourceId: input.sourceId,
        url: target.normalizedUrl
      }),
      payloadJson: JSON.stringify({
        generateSummary: target.shouldGenerateSummary,
        hasExplicitTitle: Boolean(input.title?.trim()),
        includeUnsaved: true,
        interactive: Boolean(input.interactive),
        url: target.normalizedUrl,
        itemId: target.itemId,
        sourceId: input.sourceId,
        ...(input.feedContentHtml ? { feedContentHtml: input.feedContentHtml } : {})
      })
    }
  });

  if (input.startIngestJob ?? true) {
    startArticleJob(
      job.id,
      input.libraryId,
      processArticleIngestJob,
      input.interactive ? "interactive" : "default"
    );
  }
}

/**
 * A feed entry whose page fetch already failed gets another ingest attempt once its feed
 * supplies a usable body, so existing failures recover on the next refresh.
 */
async function retryFailedArticleWithFeedContent(
  input: SaveArticleItemInput,
  item: { id: string; type: string; status: string; documentId: string | null },
  contentObjectId: string,
  normalizedUrl: string,
  shouldGenerateSummary: boolean
) {
  if (item.type !== "article" || item.status !== "failed" || item.documentId) return;
  if (!hasUsableFeedContent(input.feedContentHtml, normalizedUrl)) return;
  const activeJob = await prisma.job.findFirst({
    where: {
      libraryId: input.libraryId,
      contentObjectId,
      type: { in: [BACKGROUND_JOB_TYPES.INGEST_URL, BACKGROUND_JOB_TYPES.REFETCH_ARTICLE] },
      status: { in: [JOB_STATUS.QUEUED, JOB_STATUS.RUNNING] }
    },
    select: { id: true }
  });
  if (activeJob) return;
  await enqueueArticleIngestJob(input, { itemId: item.id, contentObjectId, normalizedUrl, shouldGenerateSummary });
}

export async function refetchArticleItemContent(input: { libraryId: string; itemId: string; lane?: BackgroundExecutionLane }) {
  const lane = input.lane ?? "interactive";
  const item = await prisma.item.findFirst({
    where: {
      id: input.itemId,
      libraryId: input.libraryId
    },
    include: {
      contentObject: true
    }
  });

  if (!item) {
    throw new Error("Item not found");
  }

  if (item.type !== "article") {
    throw new Error("Only article items can be refetched");
  }

  const sourceUrl = item.contentObject?.normalizedUrl ?? item.url;
  if (!sourceUrl) {
    throw new Error("Article item has no URL to refetch");
  }

  const normalizedUrl = normalizeUrl(sourceUrl);
  const urlHash = sha256(normalizedUrl);
  const canonicalKey = `url:${urlHash}`;
  const contentObject =
    item.contentObject ??
    (await prisma.contentObject.upsert({
      where: { canonicalKey },
      update: { lastSeenAt: new Date() },
      create: {
        canonicalKey,
        type: "article",
        cacheScope: "public_web",
        normalizedUrl,
        urlHash,
        status: "pending"
      }
    }));

  const job = await prisma.job.create({
    data: {
      libraryId: input.libraryId,
      contentObjectId: contentObject.id,
      type: BACKGROUND_JOB_TYPES.REFETCH_ARTICLE,
      status: "queued",
      progressJson: serializeJobProgress({
        stage: "queued",
        itemId: item.id,
        url: normalizedUrl
      }),
      payloadJson: JSON.stringify({ interactive: lane === "interactive", url: normalizedUrl, itemId: item.id })
    }
  });

  await prisma.$transaction([
    prisma.contentObject.update({
      where: { id: contentObject.id },
      data: {
        normalizedUrl,
        urlHash,
        status: "pending",
        lastSeenAt: new Date()
      }
    }),
    prisma.item.update({
      where: { id: item.id },
      data: {
        contentObjectId: contentObject.id,
        status: "pending"
      }
    })
  ]);

  startArticleJob(job.id, input.libraryId, processArticleRefetchJob, lane);

  return prisma.item.findUniqueOrThrow({
    where: { id: item.id },
    include: { document: true }
  });
}

export const FAILED_SOURCE_RETRY_LIMIT = 100;

/**
 * Re-queue every article in one feed whose full text could not be retrieved (the same
 * condition as isArticleFetchError). Runs on the default lane so a large batch waits behind
 * interactive saves; outbound-http still limits concurrent requests per host.
 */
export async function refetchFailedSourceArticles(input: { libraryId: string; sourceId: string }) {
  const items = await prisma.item.findMany({
    where: {
      libraryId: input.libraryId,
      deletedAt: null,
      type: "article",
      status: { not: "pending" },
      sourceEntries: { some: { sourceId: input.sourceId } },
      OR: [
        { status: "failed", documentId: null },
        { document: { parserVersion: "mock-url-v1" } }
      ]
    },
    select: { id: true },
    orderBy: { feedAt: "desc" },
    take: FAILED_SOURCE_RETRY_LIMIT
  });

  let queued = 0;
  for (const item of items) {
    try {
      await refetchArticleItemContent({ libraryId: input.libraryId, itemId: item.id, lane: "default" });
      queued++;
    } catch (error) {
      console.warn("Curioflow could not queue article retry", item.id, error);
    }
  }
  return queued;
}
