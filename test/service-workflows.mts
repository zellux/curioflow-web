import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { prisma } from "../src/server/db.ts";
import { getMobileItemPayload, getMobileSyncPayload } from "../src/server/mobile.ts";
import { startQueuedBackgroundJobs } from "../src/server/background-jobs.ts";
import { claimQueuedJob } from "../src/server/job-claim.ts";
import { askLibrary } from "../src/server/chat.ts";
import { savePdfToLibrary } from "../src/server/ingest/pdf.ts";
import { processArticleIngestJob, processArticleRefetchJob, refetchArticleItemContent } from "../src/server/ingest/articles.ts";
import { saveUrlToLibrary, saveUrlWithStatus } from "../src/server/ingest/url.ts";
import { getInboxItems } from "../src/server/items.ts";
import { processRssSourceJob } from "../src/server/ingest/rss.ts";

before(async () => {
  await prisma.account.create({ data: { id: "service-account", name: "Service tests" } });
  await prisma.user.create({ data: { id: "service-user", accountId: "service-account", displayName: "Test" } });
  await prisma.library.create({ data: { id: "service-library", accountId: "service-account", name: "Test" } });
  await prisma.llmSetting.create({ data: { accountId: "service-account", enabled: false, model: "test" } });
});
after(async () => { await prisma.$disconnect(); });

test("an account has only one authentication principal", async () => {
  await assert.rejects(
    prisma.user.create({ data: { id: "second-service-user", accountId: "service-account", displayName: "Second user" } }),
    { code: "P2002" }
  );
});

test("initial mobile sync delivers every item and catches changes during pagination", async () => {
  await prisma.item.createMany({ data: Array.from({ length: 300 }, (_, i) => ({
    id: `snapshot-${String(i).padStart(3, "0")}`, libraryId: "service-library", type: "article", title: `Article ${i}`
  })) });
  let page = await getMobileSyncPayload("http://localhost/api/mobile/v1/sync?scope=all&limit=150");
  const watermark = page.watermark;
  const delivered = new Set(page.items.map(item => item.id));
  assert.equal(page.hasMore, true);
  // Sorting by reading activity or applying an offset would skip rows here.
  await prisma.item.update({ where: { id: "snapshot-200" }, data: { lastReadAt: new Date() } });
  await prisma.item.create({ data: { id: "before-snapshot", libraryId: "service-library", type: "article", title: "Concurrent save" } });
  for (let count = 0; page.hasMore; count++) {
    assert.ok(count < 10, "snapshot pagination must terminate");
    assert.ok(page.nextPageCursor);
    page = await getMobileSyncPayload(`http://localhost/api/mobile/v1/sync?scope=all&limit=150&watermark=${watermark}&pageCursor=${encodeURIComponent(page.nextPageCursor)}`);
    assert.equal(page.watermark, watermark);
    for (const item of page.items) delivered.add(item.id);
  }
  assert.equal([...delivered].filter(id => id.startsWith("snapshot-")).length, 300);
  const delta = await getMobileSyncPayload(`http://localhost/api/mobile/v1/sync?scope=all&limit=150&cursor=${watermark}`);
  assert.ok(delta.items.some(item => item.id === "before-snapshot"));
  assert.ok(delta.items.some(item => item.id === "snapshot-200"));
  const defaultPage = await getMobileSyncPayload("http://localhost/api/mobile/v1/sync?scope=all");
  assert.equal(defaultPage.items.length, 100);
});

test("a web process cannot dispatch or claim queued work", async () => {
  const accountExport = await prisma.accountExport.create({ data: { accountId: "service-account" } });
  const job = await prisma.job.create({ data: {
    libraryId: "service-library", type: "export_account",
    payloadJson: JSON.stringify({ accountId: "service-account", exportId: accountExport.id })
  } });
  assert.deepEqual(await startQueuedBackgroundJobs({ libraryId: "service-library" }), { queued: 0, started: 0 });
  assert.equal(await claimQueuedJob(job), false);
  const unchanged = await prisma.job.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(unchanged.status, "queued");
  assert.equal(unchanged.attempts, 0);
  await prisma.job.delete({ where: { id: job.id } });
  await prisma.accountExport.delete({ where: { id: accountExport.id } });
});

test("URL intake uses browser titles until the origin provides a title", async (t) => {
  const libraryId = "service-library";
  const origin = "https://93.184.216.34";
  const text = "This is a complete article paragraph about how titles are imported. ".repeat(10);
  const pages = new Map([
    [`${origin}/101`, `<title>101</title><meta property="og:title" content="Origin article title"><article><p>${text}</p></article>`],
    [`${origin}/102`, '<meta property="og:title" content="Title from page metadata">'],
    [`${origin}/103`, `<article><p>${text}</p></article>`]
  ]);
  t.mock.method(globalThis, "fetch", async (input: URL) => {
    const html = pages.get(input.href);
    assert.ok(html, input.href);
    return new Response(html, { headers: { "content-type": "text/html" } });
  });
  const originalWorkerSetting = process.env.CURIOFLOW_RUN_BACKGROUND_WORKER;
  t.after(() => {
    if (originalWorkerSetting === undefined) delete process.env.CURIOFLOW_RUN_BACKGROUND_WORKER;
    else process.env.CURIOFLOW_RUN_BACKGROUND_WORKER = originalWorkerSetting;
  });

  const withTitle = await saveUrlToLibrary(libraryId, `${origin}/101`, " Browser title ");
  const withMetadata = await saveUrlToLibrary(libraryId, `${origin}/102`);
  const withoutOriginTitle = await saveUrlToLibrary(libraryId, `${origin}/103`, "Browser-only title");
  const readMobileItem = (id: string) => getMobileItemPayload(id, `http://localhost/api/mobile/v1/items/${id}`);
  assert.equal(withTitle.title, "Browser title");
  assert.equal(withTitle.status, "pending");
  assert.equal((await readMobileItem(withTitle.id)).item?.status, "pending");
  assert.equal(withMetadata.title, new URL(origin).hostname);
  const jobs = await Promise.all([withTitle, withMetadata, withoutOriginTitle].map(item =>
    prisma.job.findFirstOrThrow({ where: { contentObjectId: item.contentObjectId, type: "ingest_url" } })
  ));
  await prisma.job.update({ where: { id: jobs[1].id }, data: { maxAttempts: 1 } });
  process.env.CURIOFLOW_RUN_BACKGROUND_WORKER = "true";
  for (const job of jobs) await processArticleIngestJob(job.id);

  const readItem = (id: string) => prisma.item.findUniqueOrThrow({ where: { id }, include: { document: true } });
  const parsed = await readItem(withTitle.id);
  assert.equal(parsed.title, "Origin article title");
  assert.equal(parsed.document?.title, "Origin article title");
  const mobileParsed = await readMobileItem(withTitle.id);
  assert.equal(mobileParsed.userId, "service-user");
  assert.equal(mobileParsed.libraryId, libraryId);
  assert.equal(mobileParsed.item?.status, "ready");
  assert.match(mobileParsed.item?.document?.html ?? "", /complete article paragraph/);
  const metadataOnly = await readItem(withMetadata.id);
  assert.equal(metadataOnly.title, "Title from page metadata");
  assert.equal(metadataOnly.status, "failed");
  assert.equal(metadataOnly.document, null);
  assert.equal((await readMobileItem(withMetadata.id)).item?.status, "failed");
  const parsedWithoutTitle = await readItem(withoutOriginTitle.id);
  assert.equal(parsedWithoutTitle.title, "Browser-only title");
  assert.equal(parsedWithoutTitle.status, "ready");
  assert.equal(parsedWithoutTitle.document?.title, null);

  // Re-fetch a previously failed item after its source starts serving the body.
  process.env.CURIOFLOW_RUN_BACKGROUND_WORKER = "false";
  pages.set(`${origin}/102`, `<title>Updated origin title</title><article><p>${text}</p></article>`);
  await refetchArticleItemContent({ libraryId, itemId: withMetadata.id });
  const refetch = await prisma.job.findFirstOrThrow({ where: { contentObjectId: withMetadata.contentObjectId, type: "refetch_article" } });
  process.env.CURIOFLOW_RUN_BACKGROUND_WORKER = "true";
  await processArticleRefetchJob(refetch.id);
  const recovered = await readItem(withMetadata.id);
  assert.equal(recovered.title, "Updated origin title");
  assert.equal(recovered.status, "ready");
});

test("single-item mobile reads only return live items from the authenticated library", async () => {
  const account = await prisma.account.create({ data: { name: "Private mobile library" } });
  const library = await prisma.library.create({ data: { accountId: account.id, name: "Private" } });
  const foreign = await prisma.item.create({ data: { libraryId: library.id, type: "article", title: "Private item" } });
  const deleted = await prisma.item.create({
    data: { libraryId: "service-library", type: "article", title: "Deleted item", deletedAt: new Date() }
  });
  for (const id of [foreign.id, deleted.id]) {
    const payload = await getMobileItemPayload(id, `http://localhost/api/mobile/v1/items/${id}`);
    assert.equal(payload.item, null);
  }
});

test("URL intake distinguishes already-saved articles from new and restored saves", async () => {
  const libraryId = "service-library";
  const url = "https://example.com/duplicate-check";
  const [first, second] = await Promise.all([
    saveUrlWithStatus(libraryId, url),
    saveUrlWithStatus(libraryId, `${url}?utm_source=extension#section`)
  ]);
  assert.equal(first.item.id, second.item.id);
  assert.deepEqual([first.alreadySaved, second.alreadySaved].sort(), [false, true]);

  await prisma.item.update({ where: { id: first.item.id }, data: { archivedAt: new Date() } });
  const restored = await saveUrlWithStatus(libraryId, url);
  assert.equal(restored.item.id, first.item.id);
  assert.equal(restored.item.archivedAt, null);
  assert.equal(restored.alreadySaved, false);
  assert.equal((await saveUrlWithStatus(libraryId, url)).alreadySaved, true);
});

test("linked PDF URLs save immediately without blocking on fetch and convert to PDF during background ingest", async (t) => {
  const { PDF_COLLECTION_SOURCE_ID } = await import("../src/server/item-state.ts");
  const libraryId = "service-library";
  const url = "https://93.184.216.34/papers/attention-is-all-you-need";
  const pdfBytes = new TextEncoder().encode("%PDF-1.7\n% linked pdf fixture\n");
  let fetchCount = 0;

  t.mock.method(globalThis, "fetch", async (input: URL) => {
    fetchCount += 1;
    assert.equal(input.href, url);
    return new Response(pdfBytes, { headers: { "content-type": "application/pdf" } });
  });
  const originalWorkerSetting = process.env.CURIOFLOW_RUN_BACKGROUND_WORKER;
  process.env.CURIOFLOW_RUN_BACKGROUND_WORKER = "false";
  t.after(() => {
    if (originalWorkerSetting === undefined) delete process.env.CURIOFLOW_RUN_BACKGROUND_WORKER;
    else process.env.CURIOFLOW_RUN_BACKGROUND_WORKER = originalWorkerSetting;
  });

  const saved = await saveUrlWithStatus(libraryId, url);
  assert.equal(fetchCount, 0, "saving a URL must not block on an outbound fetch");
  assert.equal(saved.alreadySaved, false);
  assert.equal(saved.item.status, "pending");

  const job = await prisma.job.findFirstOrThrow({
    where: { contentObjectId: saved.item.contentObjectId, type: "ingest_url" }
  });
  process.env.CURIOFLOW_RUN_BACKGROUND_WORKER = "true";
  await processArticleIngestJob(job.id);
  assert.equal(fetchCount, 1);

  const ingested = await prisma.item.findUniqueOrThrow({
    where: { id: saved.item.id },
    include: { document: { include: { cachedFile: true } }, source: true }
  });
  assert.equal(ingested.type, "pdf");
  assert.equal(ingested.status, "ready");
  assert.equal(ingested.title, "attention-is-all-you-need.pdf");
  assert.equal(ingested.source?.type, "pdf");
  assert.equal(ingested.document?.contentType, "pdf");
  assert.equal(ingested.document?.cachedFile?.mimeType, "application/pdf");

  const pdfCollection = await getInboxItems({ sourceId: PDF_COLLECTION_SOURCE_ID });
  assert.ok(pdfCollection.items.some((item) => item.id === saved.item.id));

  const duplicate = await saveUrlWithStatus(libraryId, url);
  assert.equal(duplicate.item.id, saved.item.id);
  assert.equal(duplicate.alreadySaved, true);
  assert.equal(fetchCount, 1);
});

test("Ask Library searches beyond 120 documents without returning other accounts' evidence", async () => {
  for (let index = 0; index < 121; index++) {
    const text = `UniqueAuditNeedle${String(index).padStart(3, "0")} evidence`;
    const content = await prisma.contentObject.create({ data: { canonicalKey: `search-${index}`, type: "article" } });
    const document = await prisma.document.create({ data: {
      contentObjectId: content.id, contentType: "article", text, contentHash: String(index), parserVersion: "test",
      chunks: { create: { chunkIndex: 0, text, tokenCount: 5, contentHash: String(index) } }
    } });
    await prisma.item.create({ data: {
      id: `search-${index}`, libraryId: "service-library", contentObjectId: content.id,
      documentId: document.id, type: "article", title: `Indexed article ${index}`
    } });
  }
  await prisma.account.create({ data: { id: "other-account", name: "Other" } });
  const privateContent = await prisma.contentObject.create({ data: { canonicalKey: "private-search", type: "article" } });
  const privateDocument = await prisma.document.create({ data: {
    contentObjectId: privateContent.id, ownerAccountId: "other-account", contentType: "article",
    text: "UniqueAuditNeedle000 private", contentHash: "private", parserVersion: "test",
    chunks: { create: { chunkIndex: 0, text: "UniqueAuditNeedle000 private", tokenCount: 5, contentHash: "private" } }
  } });
  await prisma.item.create({ data: { libraryId: "service-library", documentId: privateDocument.id, type: "article", title: "Private" } });
  for (let index = 0; index < 121; index++) {
    const thread = await askLibrary(`uniqueauditneedle${String(index).padStart(3, "0")}`);
    const answer = thread?.messages.find(message => message.role === "assistant");
    assert.ok(answer);
    const evidence = JSON.parse(answer.citationsJson) as { citations: Array<{ itemId: string }> };
    assert.deepEqual(evidence.citations.map(citation => citation.itemId), [`search-${index}`]);
  }
});

test("Ask Library matches non-English questions", async () => {
  const fixtures = {
    "ask-chinese": "每天醒来看到的未读数，常常让人感到焦虑。",
    "ask-russian": "роман достоевского о свободе и вине"
  };
  for (const [id, text] of Object.entries(fixtures)) {
    const content = await prisma.contentObject.create({ data: { canonicalKey: id, type: "article" } });
    const document = await prisma.document.create({ data: {
      contentObjectId: content.id, contentType: "article", text, contentHash: id, parserVersion: "test",
      chunks: { create: { chunkIndex: 0, text, tokenCount: 5, contentHash: id } }
    } });
    await prisma.item.create({ data: { id, libraryId: "service-library", contentObjectId: content.id, documentId: document.id, type: "article", title: id } });
  }
  for (const [question, expected] of [["未读数为什么让人焦虑？", "ask-chinese"], ["Достоевского свобода", "ask-russian"]]) {
    const answer = (await askLibrary(question))?.messages.find(message => message.role === "assistant");
    assert.ok(answer);
    const evidence = JSON.parse(answer.citationsJson) as { citations: Array<{ itemId: string }> };
    assert.equal(evidence.citations[0]?.itemId, expected, question);
  }
});

// PDFs are rendered from the original file, so an upload stores one document and queues no parse job.
test("PDF retries and concurrent uploads reuse one item and one document", async () => {
  const file = new File(["%PDF-1.4\n% test fixture"], "test.pdf", { type: "application/pdf" });
  const first = await savePdfToLibrary("service-library", file);
  const duplicate = await savePdfToLibrary("service-library", file);
  assert.equal(duplicate.id, first.id);
  await prisma.item.update({ where: { id: first.id }, data: { deletedAt: new Date(), archivedAt: new Date(), readingProgress: 0.5 } });
  const restored = await savePdfToLibrary("service-library", file);
  assert.equal(restored.id, first.id);
  assert.equal(restored.deletedAt, null);
  assert.equal(restored.archivedAt, null);
  assert.equal(restored.readingProgress, 0.5);
  const simultaneous = await Promise.all(Array.from({ length: 3 }, () => savePdfToLibrary("service-library", file)));
  assert.ok(simultaneous.every(item => item.id === first.id));
  assert.equal(await prisma.document.count({ where: { contentObjectId: first.contentObjectId! } }), 1);
  assert.equal(await prisma.job.count({ where: { libraryId: "service-library", contentObjectId: first.contentObjectId, type: "parse_pdf" } }), 0);
  assert.equal(await prisma.sourceEntry.count({ where: { itemId: first.id } }), 1);
  // Several fresh files raise the odds that simultaneous first uploads actually race.
  for (let round = 0; round < 5; round += 1) {
    const newFile = new File([`%PDF-1.4\n% concurrent first upload ${round}`], `new-${round}.pdf`, { type: "application/pdf" });
    const freshUploads = await Promise.all(Array.from({ length: 3 }, () => savePdfToLibrary("service-library", newFile)));
    assert.equal(new Set(freshUploads.map(item => item.id)).size, 1);
    assert.equal(await prisma.document.count({ where: { contentObjectId: freshUploads[0].contentObjectId! } }), 1);
    assert.equal(await prisma.job.count({ where: { libraryId: "service-library", contentObjectId: freshUploads[0].contentObjectId, type: "parse_pdf" } }), 0);
  }
});

test("database pagination preserves activity and feed order as dates change", async () => {
  const source = await prisma.source.create({ data: { libraryId: "service-library", type: "rss", name: "Pagination" } });
  const fixtures = [
    { id: "page-import", createdAt: new Date("2026-07-12"), lastReadAt: new Date("2026-07-11"), publishedAt: new Date("2026-06-01") },
    { id: "page-read", createdAt: new Date("2026-07-01"), lastReadAt: new Date("2026-07-13"), publishedAt: new Date("2026-07-01") },
    { id: "page-undated", createdAt: new Date("2026-06-15"), lastReadAt: null, publishedAt: null }
  ];
  for (const fixture of fixtures) {
    await prisma.item.create({ data: {
      ...fixture, libraryId: "service-library", sourceId: source.id, type: "article", title: "pagination-audit",
      sourceEntries: { create: { libraryId: "service-library", sourceId: source.id, entryKey: fixture.id } }
    } });
  }
  const first = await getInboxItems({ query: "pagination-audit" }, { pageSize: 2 });
  assert.equal(first.total, 3);
  assert.equal(first.pageCount, 2);
  assert.deepEqual(first.items.map(item => item.id), ["page-read", "page-import"]);
  const last = await getInboxItems({ query: "pagination-audit" }, { pageSize: 2, page: 99 });
  assert.equal(last.page, 2);
  assert.deepEqual(last.items.map(item => item.id), ["page-undated"]);
  await prisma.item.update({ where: { id: "page-import" }, data: { lastReadAt: new Date("2026-07-14") } });
  assert.equal((await getInboxItems({ query: "pagination-audit" }, { pageSize: 1 })).items[0].id, "page-import");
  await prisma.item.updateMany({ where: { sourceId: source.id }, data: { savedToLibrary: false } });
  const feed = await getInboxItems({ sourceId: source.id }, { pageSize: 3 });
  assert.deepEqual(feed.items.map(item => item.id), ["page-read", "page-undated", "page-import"]);
  await prisma.item.update({ where: { id: "page-import" }, data: { publishedAt: new Date("2026-07-20") } });
  assert.equal((await getInboxItems({ sourceId: source.id }, { pageSize: 1 })).items[0].id, "page-import");
});


test("library search ignores letter case", async () => {
  await prisma.item.create({ data: { id: "case-search", libraryId: "service-library", type: "article", title: "Rust Ownership Notes", author: "Ferris" } });
  for (const query of ["rust ownership", "RUST OWNERSHIP", "ferris"]) {
    assert.deepEqual((await getInboxItems({ query })).items.map(item => item.id), ["case-search"], query);
  }
});


test("RSS items keep Library membership and stars across archive and restore", async () => {
  const source = await prisma.source.create({ data: { libraryId: "service-library", type: "rss", name: "Lifecycle" } });
  await prisma.item.create({ data: {
    id: "lifecycle", libraryId: "service-library", sourceId: source.id, type: "article", title: "lifecycle-audit", savedToLibrary: false,
    sourceEntries: { create: { libraryId: "service-library", sourceId: source.id, entryKey: "lifecycle" } }
  } });
  const { applyMobileSyncUpdates } = await import("../src/server/mobile.ts");
  const apply = async (update: { archived?: boolean; savedToLibrary?: boolean; starred?: boolean }) => {
    const result = await applyMobileSyncUpdates({ itemUpdates: [{ itemId: "lifecycle", ...update }] });
    assert.equal(result.results[0].ok, true);
  };
  const visibleIn = async () => {
    const web = {
      stream: await getInboxItems({ sourceId: source.id }),
      library: await getInboxItems({ query: "lifecycle-audit" }),
      archive: await getInboxItems({ query: "lifecycle-audit", archived: true })
    };
    const lists = Object.entries(web).filter(([, page]) => page.items.some(item => item.id === "lifecycle")).map(([name]) => name);
    for (const scope of ["feeds", "library", "archive"]) {
      let found = false;
      let url: string | null = `http://localhost/api/mobile/v1/sync?scope=${scope}&limit=250`;
      while (url) {
        const page = await getMobileSyncPayload(url);
        found ||= page.items.some(item => item.id === "lifecycle");
        url = page.nextPageCursor
          ? `http://localhost/api/mobile/v1/sync?scope=${scope}&limit=250&watermark=${page.watermark}&pageCursor=${encodeURIComponent(page.nextPageCursor)}`
          : null;
      }
      if (found) lists.push(`mobile:${scope}`);
    }
    return lists;
  };

  assert.deepEqual(await visibleIn(), ["stream", "mobile:feeds"]);
  await apply({ archived: true, starred: true });
  assert.deepEqual(await visibleIn(), ["stream", "mobile:feeds"]);
  assert.equal((await prisma.item.findUniqueOrThrow({ where: { id: "lifecycle" } })).starred, true);
  assert.equal((await getInboxItems({ starred: true })).items.some((item) => item.id === "lifecycle"), true);
  assert.equal(
    (await getMobileSyncPayload("http://localhost/api/mobile/v1/sync?scope=feeds&limit=250")).items.find((item) => item.id === "lifecycle")?.starred,
    true
  );
  await apply({ starred: false });
  await apply({ savedToLibrary: true });
  assert.deepEqual(await visibleIn(), ["stream", "library", "mobile:feeds", "mobile:library"]);
  await apply({ archived: true });
  assert.deepEqual(await visibleIn(), ["stream", "archive", "mobile:feeds", "mobile:archive"]);
  assert.equal((await prisma.item.findUniqueOrThrow({ where: { id: "lifecycle" } })).savedToLibrary, true);
  await apply({ starred: true });
  assert.ok((await getInboxItems({ starred: true })).items.some((item) => item.id === "lifecycle"));
  await apply({ archived: false });
  assert.deepEqual(await visibleIn(), ["stream", "library", "mobile:feeds", "mobile:library"]);
  assert.equal((await prisma.item.findUniqueOrThrow({ where: { id: "lifecycle" } })).starred, true);
  await apply({ savedToLibrary: false, archived: false });
  assert.deepEqual(await visibleIn(), ["stream", "mobile:feeds"]);
  assert.equal((await prisma.item.findUniqueOrThrow({ where: { id: "lifecycle" } })).starred, true);
});

test("source stream counts include saved and archived items, exclude deleted items, and deduplicate shared entries", async () => {
  const { getLibrarySourcesForLibrary } = await import("../src/server/sources.ts");
  const previousTotal = (await getInboxItems({ sourceType: "rss" })).total;
  for (const id of ["count-source-a", "count-source-b"]) {
    await prisma.source.create({ data: { id, libraryId: "service-library", type: "rss", name: "Reader&#039;s feed" } });
  }
  for (const [suffix, state] of Object.entries({ pending: {}, saved: { savedToLibrary: true }, archived: { archivedAt: new Date() }, deleted: { deletedAt: new Date() } })) {
    const id = `count-${suffix}`;
    await prisma.item.create({ data: { id, libraryId: "service-library", type: "article", title: suffix, savedToLibrary: false, ...state } });
    for (const sourceId of ["count-source-a", "count-source-b"]) {
      await prisma.sourceEntry.create({ data: { libraryId: "service-library", sourceId, itemId: id, entryKey: id } });
    }
  }
  const sources = await getLibrarySourcesForLibrary("service-library");
  const a = sources.find(source => source.id === "count-source-a")!;
  assert.equal(a.pendingCount, 1);
  assert.equal(a._count.items, 3);
  assert.equal(a.name, "Reader's feed");
  const page = await getInboxItems({ sourceType: "rss" });
  assert.equal(page.total, previousTotal + 3);
  assert.equal(a.streamCount, previousTotal + 3);
});

test("newsletter membership survives organization and paginated mobile sync", async () => {
  const { getLibrarySourcesForLibrary } = await import("../src/server/sources.ts");
  const libraryId = "service-library";
  const activeId = "visibility-newsletters-active";
  const removedId = "visibility-newsletters-unsubscribed";
  await prisma.source.createMany({ data: [
    { id: activeId, libraryId, type: "newsletter", name: "Active newsletters" },
    { id: removedId, libraryId, type: "newsletter", name: "Unsubscribed newsletters", status: "unsubscribed" }
  ] });

  const prefix = "visibility-letter-";
  const states = {
    pending: { sourceId: activeId, savedToLibrary: false },
    saved: { sourceId: activeId, savedToLibrary: true },
    archived: { sourceId: activeId, savedToLibrary: true, archivedAt: new Date(), starred: true },
    legacy: { sourceId: activeId, savedToLibrary: false, archivedAt: new Date() },
    deleted: { sourceId: activeId, savedToLibrary: true, deletedAt: new Date() },
    removed: { sourceId: removedId, savedToLibrary: true }
  };
  for (const [suffix, { sourceId, ...state }] of Object.entries(states)) {
    const id = prefix + suffix;
    await prisma.item.create({ data: {
      id, libraryId, sourceId, type: "article", title: id, ...state,
      sourceEntries: { create: { libraryId, sourceId, entryKey: id } }
    } });
  }

  const expected = ["archived", "legacy", "pending", "saved"].map(suffix => prefix + suffix);
  const web = await getInboxItems({ sourceId: activeId });
  const aggregate = await getInboxItems({ sourceType: "newsletter", query: prefix });
  assert.deepEqual(web.items.map(item => item.id).sort(), expected);
  assert.deepEqual(aggregate.items.map(item => item.id).sort(), expected);
  const sources = await getLibrarySourcesForLibrary(libraryId);
  const active = sources.find(source => source.id === activeId);
  assert.equal(active?._count.items, 4);
  assert.equal(active?.pendingCount, 1);
  assert.equal(active?.unreadCount, 2);
  assert.equal(active?.streamCount, (await getInboxItems({ sourceType: "newsletter" })).total);
  assert.ok(sources.every(source => source.id !== removedId));

  const received = [];
  const endpoint = "http://localhost/api/mobile/v1/sync?scope=feeds&limit=2";
  let url: string | null = endpoint;
  for (let pageNumber = 0; url; pageNumber++) {
    assert.ok(pageNumber < 100, "feed pagination should terminate");
    const page = await getMobileSyncPayload(url);
    received.push(...page.items.filter(item => item.id.startsWith(prefix)));
    url = page.nextPageCursor
      ? `${endpoint}&watermark=${page.watermark}&pageCursor=${encodeURIComponent(page.nextPageCursor)}`
      : null;
  }
  assert.deepEqual(received.map(item => item.id).sort(), expected);
  const archived = received.find(item => item.id === prefix + "archived");
  assert.ok(archived?.archivedAt);
  assert.equal(archived.savedToLibrary, true);
  assert.equal(archived.starred, true);
});

test("RSS next article crosses pagination boundaries, includes saved entries, and skips archived entries", async () => {
  const { getNextRssItem } = await import("../src/server/reader-next.ts");
  const sourceId = "next-feed";
  await prisma.source.create({ data: { id: sourceId, libraryId: "service-library", type: "rss", name: "Next feed" } });
  for (let i = 0; i < 24; i++) {
    const id = `next-${String(i).padStart(2, "0")}`;
    await prisma.item.create({ data: { id, libraryId: "service-library", type: "article", title: id, savedToLibrary: i === 20, archivedAt: i === 21 ? new Date() : null, publishedAt: new Date(Date.UTC(2026, 0, 24 - i)), sourceEntries: { create: { libraryId: "service-library", sourceId, entryKey: id } } } });
  }
  const page = await getInboxItems({ sourceId });
  const current = page.items.at(-1)!;
  assert.equal(current.id, "next-19");
  const nextSaved = await getNextRssItem(current, { source: sourceId });
  assert.equal(nextSaved?.id, "next-20");
  const savedItem = await prisma.item.findUniqueOrThrow({ where: { id: "next-20" } });
  assert.equal((await getNextRssItem(savedItem, { source: sourceId }))?.id, "next-22");
  assert.equal(await getNextRssItem(current, { filter: "archive" }), null);
});

test("mobile cached-image links work without cookies and deletion revokes links and cleans files", async () => {
  const { cacheArticleImages, readArticleImage } = await import("../src/server/article-images.ts");
  const { GET } = await import("../src/app/api/article-images/[...path]/route.ts");
  const { applyMobileSyncUpdates } = await import("../src/server/mobile.ts");
  const { JSDOM } = await import("jsdom");
  const id = "mobile-image-test-89";
  const bytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");
  const html = await cacheArticleImages('<img src="https://example.com/test.png">', "https://example.com", id, {
    fetchImage: async () => ({ bytes, contentType: "image/png", finalUrl: "https://example.com/test.png", headers: new Headers(), status: 200 })
  });
  const content = await prisma.contentObject.create({ data: { canonicalKey: id, type: "article" } });
  const document = await prisma.document.create({ data: { contentObjectId: content.id, contentType: "article", text: "Image", articleHtml: html, contentHash: id, parserVersion: "test" } });
  await prisma.item.create({ data: { id, libraryId: "service-library", contentObjectId: content.id, documentId: document.id, type: "article", title: "Image" } });
  const page = await getMobileSyncPayload("https://reader.example.com/api/mobile/v1/sync?scope=all&cursor=0&limit=250");
  // Use a dedicated delta from immediately before a touch to avoid snapshot pagination.
  await prisma.item.update({ where: { id }, data: { title: "Image updated" } });
  const delta = await getMobileSyncPayload(`https://reader.example.com/api/mobile/v1/sync?scope=all&cursor=${page.watermark}`);
  const imageHtml = delta.items.find(item => item.id === id)?.document?.html;
  assert.ok(imageHtml);
  const url = new URL(new JSDOM(imageHtml).window.document.querySelector("img")!.getAttribute("src")!);
  assert.equal(url.origin, process.env.CURIOFLOW_APP_URL || "https://reader.example.com");
  const path = url.pathname.split("/").slice(3);
  const request = new Request(url);
  const context = { params: Promise.resolve({ path }) };
  const response = await GET(request, context);
  assert.equal(response.status, 200);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
  const badUrl = new URL(url);
  badUrl.searchParams.set("item", "another-article");
  assert.equal((await GET(new Request(badUrl), context)).status, 401);
  const result = await applyMobileSyncUpdates({ itemUpdates: [{ itemId: id, deleted: true }] });
  assert.equal(result.results[0].ok, true);
  assert.equal(await readArticleImage(path), null);
  assert.equal((await GET(request, context)).status, 404);
  const repaired = await prisma.document.findUniqueOrThrow({ where: { id: document.id } });
  assert.match(repaired.articleHtml!, /src="https:\/\/example.com\/test.png"/);
});

test("image cleanup preserves archived articles and live shared references, then retries after deletion", async () => {
  const { cacheArticleImages, readArticleImage } = await import("../src/server/article-images.ts");
  const { cleanupDeletedArticleImages, cleanupOrphanedArticleImageDirectories } = await import("../src/server/article-image-cleanup.ts");
  const { JSDOM } = await import("jsdom");
  const id = "cleanup-test-42";
  const bytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");
  const html = await cacheArticleImages('<img src="https://example.com/test.png">', "https://example.com", id, {
    fetchImage: async () => ({ bytes, contentType: "image/png", finalUrl: "https://example.com/test.png", headers: new Headers(), status: 200 })
  });
  const path = new JSDOM(html!).window.document.querySelector("img")!.getAttribute("src")!.split("/").slice(3);
  const content = await prisma.contentObject.create({ data: { canonicalKey: id, type: "article" } });
  const document = await prisma.document.create({ data: { contentObjectId: content.id, contentType: "article", text: "Image", articleHtml: html, contentHash: id, parserVersion: "test" } });
  await prisma.item.create({ data: { id, libraryId: "service-library", documentId: document.id, contentObjectId: content.id, type: "article", title: "Image", archivedAt: new Date() } });
  assert.equal(await cleanupDeletedArticleImages(id), false);
  await prisma.item.create({ data: { id: "shared-image-reader", libraryId: "service-library", documentId: document.id, type: "article", title: "Shared" } });
  await prisma.item.update({ where: { id }, data: { deletedAt: new Date() } });
  assert.equal(await cleanupDeletedArticleImages(id), false);
  assert.ok(await readArticleImage(path));
  await prisma.item.delete({ where: { id: "shared-image-reader" } });
  const job = await prisma.job.create({ data: { contentObjectId: content.id, type: "ingest_url", status: "running" } });
  assert.equal(await cleanupDeletedArticleImages(id), false);
  await prisma.job.update({ where: { id: job.id }, data: { status: "succeeded" } });
  await cleanupOrphanedArticleImageDirectories();
  assert.equal(await readArticleImage(path), null);
});

test("unsubscribing a source cleans removed articles but preserves images when keeping articles", async () => {
  const { cacheArticleImages, readArticleImage } = await import("../src/server/article-images.ts");
  const { unsubscribeSourceFromLibrary } = await import("../src/server/sources.ts");
  const { JSDOM } = await import("jsdom");
  for (const keepItems of [true, false]) {
    const id = `unsubscribe-image-${keepItems}`;
    const bytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");
    const html = await cacheArticleImages('<img src="https://example.com/test.png">', "https://example.com", id, {
      fetchImage: async () => ({ bytes, contentType: "image/png", finalUrl: "https://example.com/test.png", headers: new Headers(), status: 200 })
    });
    const path = new JSDOM(html!).window.document.querySelector("img")!.getAttribute("src")!.split("/").slice(3);
    const content = await prisma.contentObject.create({ data: { canonicalKey: id, type: "article" } });
    const document = await prisma.document.create({ data: { contentObjectId: content.id, contentType: "article", text: "Image", articleHtml: html, contentHash: id, parserVersion: "test" } });
    const source = await prisma.source.create({ data: { libraryId: "service-library", type: "rss", name: id } });
    await prisma.item.create({ data: { id, libraryId: "service-library", sourceId: source.id, documentId: document.id, contentObjectId: content.id, type: "article", title: "Image" } });
    await prisma.sourceEntry.create({ data: { libraryId: "service-library", sourceId: source.id, itemId: id, entryKey: id } });
    await unsubscribeSourceFromLibrary("service-library", source.id, { keepItems });
    assert.equal(Boolean(await prisma.item.findUnique({ where: { id } })), keepItems);
    assert.equal(Boolean(await readArticleImage(path)), keepItems);
  }
});

test("translation endpoint accepts a selected language and retains the bodyless default", async () => {
  const { GET, POST } = await import("../src/app/api/items/[id]/translations/route.ts");
  const { translationItem } = await import("../src/server/translations.ts");
  const { translationSourceHash } = await import("../src/server/translation-content.ts");
  const id = "translation-route-fixture";
  const content = await prisma.contentObject.create({ data: { canonicalKey: id, type: "article" } });
  const document = await prisma.document.create({ data: {
    contentObjectId: content.id, ownerAccountId: "service-account", contentType: "article",
    text: "An original article.", contentHash: id, parserVersion: "service-test"
  } });
  await prisma.item.create({ data: {
    id, libraryId: "service-library", type: "article", title: "Original",
    contentObjectId: content.id, documentId: document.id, status: "ready"
  } });
  const item = (await translationItem(id, "service-library", "service-account"))!;
  const sourceHash = translationSourceHash(item);
  for (const language of ["en", "ja"]) {
    await prisma.articleTranslation.create({ data: {
      itemId: id, sourceHash, language, jobId: `${id}-${language}`,
      planJson: "{}", totalChunks: 1, completedChunks: 1, title: "Translation", articleHtml: "<p>Translated text</p>"
    } });
  }
  const endpoint = `http://localhost/api/items/${id}/translations`;
  const context = { params: Promise.resolve({ id }) };
  const list = await GET(new Request(endpoint), context);
  assert.equal(list.status, 200);
  assert.ok((await list.json()).targetLanguages.includes("ja"));
  const legacy = await POST(new Request(endpoint, { method: "POST" }), context);
  assert.equal(legacy.status, 200);
  assert.equal((await legacy.json()).language, "en");
  const chosen = await POST(new Request(endpoint, { method: "POST", body: '{"language":"ja"}' }), context);
  assert.equal(chosen.status, 200);
  assert.equal((await chosen.json()).language, "ja");
  const invalid = await POST(new Request(endpoint, { method: "POST", body: '{"language":"toString"}' }), context);
  assert.equal(invalid.status, 400);
});


test("article tags are isolated, atomic, retryable, and independent of item revisions", async () => {
  const { listArticleTags, articleTagSnapshot, getTaggedArticles, mutateArticleTags, tagName } = await import("../src/server/article-tags.ts");
  const makeLibrary = async (name: string) => {
    const account = await prisma.account.create({ data: { name } });
    return prisma.library.create({ data: { accountId: account.id, name } });
  };
  const first = await makeLibrary("First");
  const other = await makeLibrary("Other");
  await prisma.item.createMany({ data: [
    { id: "active", libraryId: first.id, title: "Active", type: "article" },
    { id: "archived", libraryId: first.id, title: "Archived", type: "article", archivedAt: new Date(), savedToLibrary: false },
    { id: "feed", libraryId: first.id, title: "Feed", type: "article", savedToLibrary: false },
    { id: "foreign", libraryId: other.id, title: "Foreign", type: "article" }
  ] });

  assert.equal(tagName("  Ｓtraße   Notes  ").nameKey, "strasse notes");
  const action = { action: "create", name: "Design" } as const;
  const created = await mutateArticleTags(first, action, "create-design");
  assert.deepEqual(created, await mutateArticleTags(first, action, "create-design"));
  await assert.rejects(mutateArticleTags(first, { action: "create", name: "ＤＥＳＩＧＮ" }), { code: "tag_name_conflict" });
  const raced = await Promise.allSettled([mutateArticleTags(first, { action: "create", name: "sync" }), mutateArticleTags(first, { action: "create", name: "SYNC" })]);
  assert.equal(raced.filter(result => result.status === "fulfilled").length, 1);
  const design = (await listArticleTags(first, "design"))[0].id;
  const source = (await listArticleTags(first, "sync"))[0].id;
  await assert.rejects(mutateArticleTags(first, { action: "items", itemIds: ["active", "foreign"], addTagIds: [design] }), { status: 404 });
  assert.equal((await listArticleTags(first, "design"))[0].itemCount, 0);
  await assert.rejects(prisma.itemTag.create({ data: { libraryId: other.id, itemId: "foreign", tagId: design } }));

  const changelog = await prisma.libraryChange.count();
  await mutateArticleTags(first, { action: "items", itemIds: ["active", "archived"], addTagIds: [design] });
  await mutateArticleTags(first, { action: "items", itemIds: ["active"], addTagIds: [source] });
  assert.equal(await prisma.libraryChange.count(), changelog);
  assert.equal((await getTaggedArticles(first, design, "all"))?.items.length, 2);
  assert.deepEqual((await getTaggedArticles(first, design, "archive"))?.items.map(item => item.id), ["archived"]);
  assert.equal(await getTaggedArticles(other, design, "all"), null);

  await mutateArticleTags(first, { action: "merge", id: source, targetTagId: design }, "merge");
  assert.equal((await listArticleTags(first))[0].itemCount, 2);
  assert.equal(await prisma.itemTag.count(), 2);
  await mutateArticleTags(first, { action: "items", itemIds: ["feed"], createTagNames: ["design"], saveToLibrary: true });
  assert.equal((await prisma.item.findUnique({ where: { id: "feed" } }))?.savedToLibrary, true);
  await prisma.item.update({ where: { id: "active" }, data: { deletedAt: new Date() } });
  const snapshot = await articleTagSnapshot(first);
  assert.equal(snapshot.tags[0].itemCount, 2);
  assert.deepEqual(snapshot.tags[0].itemIds, ["archived", "feed"]);
  assert.equal(snapshot.items.length, 2);
  await mutateArticleTags(first, { action: "delete", id: design });
  assert.equal(await prisma.itemTag.count(), 0);
  assert.equal(await prisma.item.count({ where: { libraryId: { in: [first.id, other.id] } } }), 4);
});

test("article tags are limited to five per article without blocking removals", async () => {
  const { mutateArticleTags } = await import("../src/server/article-tags.ts");
  const account = await prisma.account.create({ data: { name: "Tag limit" } });
  const library = await prisma.library.create({ data: { accountId: account.id, name: "Tag limit" } });
  await prisma.item.createMany({ data: ["full", "roomy", "legacy"].map(id => ({ id: `limit-${id}`, libraryId: library.id, title: id, type: "article" })) });
  const tags = [];
  for (const name of ["a", "b", "c", "d", "e", "f", "g"]) {
    tags.push((await mutateArticleTags(library, { action: "create", name }) as { tag: { id: string } }).tag.id);
  }
  const countFor = (itemId: string) => prisma.itemTag.count({ where: { itemId } });

  await mutateArticleTags(library, { action: "items", itemIds: ["limit-full"], addTagIds: tags.slice(0, 5) });
  await assert.rejects(mutateArticleTags(library, { action: "items", itemIds: ["limit-full"], addTagIds: [tags[5]] }), { code: "tag_limit_reached", status: 409 });
  await assert.rejects(mutateArticleTags(library, { action: "items", itemIds: ["limit-full"], createTagNames: ["brand new"] }), { code: "tag_limit_reached" });
  assert.equal(await prisma.tag.count({ where: { libraryId: library.id, name: "brand new" } }), 0);
  await mutateArticleTags(library, { action: "items", itemIds: ["limit-full"], removeTagIds: [tags[0]], addTagIds: [tags[5]] });
  assert.equal(await countFor("limit-full"), 5);

  await assert.rejects(mutateArticleTags(library, { action: "items", itemIds: ["limit-full", "limit-roomy"], addTagIds: [tags[6]] }), { code: "tag_limit_reached" });
  assert.equal(await countFor("limit-roomy"), 0);

  await prisma.itemTag.createMany({ data: tags.map(tagId => ({ libraryId: library.id, itemId: "limit-legacy", tagId })) });
  await assert.rejects(mutateArticleTags(library, { action: "items", itemIds: ["limit-legacy"], removeTagIds: [tags[0]], createTagNames: ["x", "y"] }), { code: "tag_limit_reached" });
  await mutateArticleTags(library, { action: "items", itemIds: ["limit-legacy"], removeTagIds: [tags[0], tags[1]] });
  assert.equal(await countFor("limit-legacy"), 5);
});

test("summary generation suggests up to five library-scoped tags in the same LLM request", async t => {
  const { regenerateArticleSummary } = await import("../src/server/summaries.ts");
  const { readLlmSummaryFromMetadata } = await import("../src/server/summary-metadata.ts");
  const { mutateArticleTags } = await import("../src/server/article-tags.ts");
  const account = await prisma.account.create({ data: { name: "Summary tag test" } });
  const library = await prisma.library.create({ data: { accountId: account.id, name: "Summary tag test" } });
  const otherLibrary = await prisma.library.create({ data: { accountId: account.id, name: "Other tags" } });
  await prisma.llmSetting.create({ data: {
    accountId: account.id, provider: "local", model: "summary-light", askModel: "ask-large",
    baseUrl: "http://127.0.0.1:11119/v1", enabled: true, summaryLanguage: "en"
  } });
  await mutateArticleTags(library, { action: "create", name: "Design" });
  await mutateArticleTags(otherLibrary, { action: "create", name: "Private other library tag" });
  const content = await prisma.contentObject.create({ data: { canonicalKey: "summary-tag-fixture", type: "article", status: "ready" } });
  const document = await prisma.document.create({ data: {
    contentObjectId: content.id, contentType: "article", text: "Small teams use sketches and tools to improve design.",
    contentHash: "summary-tag-fixture", parserVersion: "test"
  } });
  const item = await prisma.item.create({ data: {
    libraryId: library.id, documentId: document.id, contentObjectId: content.id, type: "article", title: "Design handbook"
  } });

  const fetch = t.mock.method(globalThis, "fetch", async (url: URL, options: RequestInit) => {
    assert.equal(url.href, "http://127.0.0.1:11119/v1/chat/completions");
    const body = JSON.parse(String(options.body));
    assert.equal(body.model, "summary-light");
    assert.match(body.messages[1].content, /Existing library tag names \(JSON\): \["Design"\]/);
    assert.doesNotMatch(body.messages[1].content, /Private other library tag/);
    return Response.json({ choices: [{ message: { content: JSON.stringify({
      overview: "Sketches help teams discuss design.", points: ["Sketch together."],
      suggestedTags: [" ｄｅｓｉｇｎ ", "DESIGN", "bad\nname", null, "Prototyping", "Tools", "Research", "Writing", "Ignored sixth"]
    }) } }] });
  });

  const result = await regenerateArticleSummary({ accountId: account.id, libraryId: library.id, itemId: item.id });
  assert.equal(fetch.mock.callCount(), 1);
  const summary = readLlmSummaryFromMetadata(result.document.metadataJson, account.id, library.id);
  assert.deepEqual(summary?.suggestedTags, ["Design", "Prototyping", "Tools", "Research", "Writing"]);
  assert.equal(readLlmSummaryFromMetadata(result.document.metadataJson, account.id, otherLibrary.id)?.suggestedTags, undefined);
  assert.equal(await prisma.itemTag.count({ where: { itemId: item.id } }), 0);
  assert.equal(await prisma.tag.count({ where: { libraryId: library.id } }), 1);
});

test("article tags return sorted links and enqueue summaries once when saving an unsaved article", async () => {
  const { mutateArticleTags, getTaggedArticles } = await import("../src/server/article-tags.ts");
  const account = await prisma.account.create({ data: { name: "Sorted tag save" } });
  const library = await prisma.library.create({ data: { accountId: account.id, name: "Sorted tag save" } });
  await prisma.llmSetting.create({ data: {
    accountId: account.id, provider: "local", model: "summary-light", askModel: "ask-large",
    baseUrl: "http://127.0.0.1:11119/v1", enabled: true, summaryLanguage: "en"
  } });
  const content = await prisma.contentObject.create({ data: { canonicalKey: "sorted-tag-save", type: "article", status: "ready" } });
  const document = await prisma.document.create({ data: {
    contentObjectId: content.id, contentType: "article", text: "Feed article body waiting to be saved.",
    contentHash: "sorted-tag-save", parserVersion: "test"
  } });
  const item = await prisma.item.create({ data: {
    libraryId: library.id, documentId: document.id, contentObjectId: content.id,
    type: "article", title: "Unsaved feed post", savedToLibrary: false
  } });

  const mutation = { action: "items", itemIds: [item.id], createTagNames: ["Zebra", "Alpha", "Design"], saveToLibrary: true } as const;
  const firstResult = await mutateArticleTags(library, mutation, "save-sorted-tags") as { items: { tags: { id: string; name: string }[]; savedToLibrary: boolean }[] };
  assert.equal(firstResult.items[0].savedToLibrary, true);
  assert.deepEqual(firstResult.items[0].tags.map(tag => tag.name), ["Alpha", "Design", "Zebra"]);
  const page = await getTaggedArticles(library, firstResult.items[0].tags[0].id, "all");
  assert.deepEqual(page?.items[0].tags.map(tag => tag.name), ["Alpha", "Design", "Zebra"]);
  assert.equal(await prisma.job.count({ where: { libraryId: library.id, type: "generate_summary" } }), 1);

  await mutateArticleTags(library, mutation, "save-sorted-tags");
  assert.equal(await prisma.job.count({ where: { libraryId: library.id, type: "generate_summary" } }), 1);
});

test("RSS entries fall back to the feed body when the article page cannot be fetched", async (t) => {
  const libraryId = "service-library";
  const origin = "https://93.184.216.35";
  const paragraph = "Feed fallback paragraph with enough words to count as a complete article body. ";
  const fullBody = `<p>${paragraph.repeat(5)}</p>`;
  const pageText = "Page paragraph extracted from the original article instead of the feed copy. ".repeat(5);
  const feedBodies = new Map([
    ["paywalled", fullBody],
    ["teaser", "<p>Only a teaser.</p>"],
    ["readable", fullBody]
  ]);
  const feedXml = () => `<?xml version="1.0"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>Fallback feed</title>
${[...feedBodies].map(([slug, body]) => `<item><guid>${slug}</guid><title>${slug} entry</title><link>${origin}/${slug}</link>
<content:encoded><![CDATA[${body}]]></content:encoded></item>`).join("")}
</channel></rss>`;
  t.mock.method(globalThis, "fetch", async (input: URL) => {
    if (input.pathname === "/feed") return new Response(feedXml(), { headers: { "content-type": "application/rss+xml" } });
    if (input.pathname === "/readable") {
      return new Response(`<title>Readable page</title><article><p>${pageText}</p></article>`, { headers: { "content-type": "text/html" } });
    }
    return new Response("Subscribers only", { status: 401, headers: { "content-type": "text/html" } });
  });
  const originalWorkerSetting = process.env.CURIOFLOW_RUN_BACKGROUND_WORKER;
  t.after(() => {
    if (originalWorkerSetting === undefined) delete process.env.CURIOFLOW_RUN_BACKGROUND_WORKER;
    else process.env.CURIOFLOW_RUN_BACKGROUND_WORKER = originalWorkerSetting;
  });
  process.env.CURIOFLOW_RUN_BACKGROUND_WORKER = "true";

  const source = await prisma.source.create({ data: { libraryId, type: "rss", name: "Fallback feed", url: `${origin}/feed` } });
  const refresh = async () => {
    const job = await prisma.job.create({ data: {
      libraryId, sourceId: source.id, type: "fetch_source",
      payloadJson: JSON.stringify({ sourceId: source.id, feedUrl: `${origin}/feed`, generateSummary: false })
    } });
    await processRssSourceJob(job.id);
    const rssJob = await prisma.job.findUniqueOrThrow({ where: { id: job.id } });
    assert.equal(rssJob.status, "succeeded");
    assert.doesNotMatch(rssJob.payloadJson, /Feed fallback paragraph/);
    const ingestJobs = await prisma.job.findMany({ where: { libraryId, type: "ingest_url", status: "queued", payloadJson: { contains: source.id } } });
    await prisma.job.updateMany({ where: { id: { in: ingestJobs.map(ingest => ingest.id) } }, data: { maxAttempts: 1 } });
    for (const ingest of ingestJobs) await processArticleIngestJob(ingest.id);
    return ingestJobs;
  };
  const readEntry = (slug: string) => prisma.item.findFirstOrThrow({ where: { libraryId, url: `${origin}/${slug}` }, include: { document: true } });

  const firstJobs = await refresh();
  assert.equal(firstJobs.length, 3);
  const paywalled = await readEntry("paywalled");
  assert.equal(paywalled.status, "ready");
  assert.equal(paywalled.title, "paywalled entry");
  assert.equal(paywalled.document?.parserVersion, "feed-content-v1");
  assert.match(paywalled.document?.articleHtml ?? "", /Feed fallback paragraph/);
  assert.match(paywalled.document?.metadataJson ?? "", /"pageFetchError":"[^"]*401/);
  const paywalledJob = await prisma.job.findFirstOrThrow({ where: { contentObjectId: paywalled.contentObjectId, type: "ingest_url" } });
  assert.doesNotMatch(paywalledJob.payloadJson, /feedContentHtml/);
  const mobile = await getMobileItemPayload(paywalled.id, `http://localhost/api/mobile/v1/items/${paywalled.id}`);
  assert.match(mobile.item?.document?.html ?? "", /Feed fallback paragraph/);

  const readable = await readEntry("readable");
  assert.equal(readable.status, "ready");
  assert.equal(readable.document?.parserVersion, "readability-jsdom-v1");
  assert.match(readable.document?.text ?? "", /Page paragraph/);

  const teaser = await readEntry("teaser");
  assert.equal(teaser.status, "failed");
  assert.equal(teaser.document, null);

  // A later refresh that carries the full body recovers the failed entry, and only that one.
  feedBodies.set("teaser", fullBody);
  const secondJobs = await refresh();
  assert.deepEqual(secondJobs.map(job => job.contentObjectId), [teaser.contentObjectId]);
  const recovered = await readEntry("teaser");
  assert.equal(recovered.status, "ready");
  assert.equal(recovered.document?.parserVersion, "feed-content-v1");
  assert.equal((await refresh()).length, 0);

  // Another account saving the URL tries the page instead of reusing this feed's copy.
  await prisma.account.create({ data: { id: "fallback-account", name: "Other" } });
  await prisma.library.create({ data: { id: "fallback-library", accountId: "fallback-account", name: "Other" } });
  process.env.CURIOFLOW_RUN_BACKGROUND_WORKER = "false";
  const otherSave = await saveUrlToLibrary("fallback-library", `${origin}/paywalled`);
  assert.equal(otherSave.status, "pending");
  assert.equal(otherSave.documentId, null);
});
