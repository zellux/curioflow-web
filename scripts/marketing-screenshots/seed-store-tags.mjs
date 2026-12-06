// Seeds the App Store tag scenes (test/fixtures/marketing/store-tags-v1.json) into a fresh
// marketing database: one English and one Simplified Chinese account, each with the canonical
// eight articles, their tags, and one summary that carries tag suggestions.
import { createHash, scrypt as scryptCallback } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { PrismaClient } from "@prisma/client";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
const password = process.env.MARKETING_SCREENSHOT_PASSWORD?.trim() ?? "";
if (!databaseUrl.includes("curioflow-marketing")) {
  throw new Error("Refusing to seed: DATABASE_URL must contain curioflow-marketing");
}
if (!password) throw new Error("MARKETING_SCREENSHOT_PASSWORD is required");

const fixtureUrl = new URL("../../test/fixtures/marketing/store-tags-v1.json", import.meta.url);
const fixture = JSON.parse(await readFile(fileURLToPath(fixtureUrl), "utf8"));
const prisma = new PrismaClient();
const scrypt = promisify(scryptCallback);
const hash = value => createHash("sha256").update(value).digest("hex");

async function hashPassword(value) {
  const derived = await scrypt(value, fixture.version, 64);
  return `scrypt-v1$${fixture.version}$${Buffer.from(derived).toString("base64url")}`;
}

async function seedLocale(locale, passwordHash) {
  const { workspace } = locale;
  const key = `${fixture.version}-${locale.locale}`;
  const captured = new Date(fixture.captureTime);
  await prisma.account.create({ data: { id: workspace.accountId, name: workspace.accountName } });
  await prisma.user.create({
    data: { id: workspace.userId, accountId: workspace.accountId, username: workspace.username, email: workspace.email, displayName: workspace.displayName, passwordHash }
  });
  await prisma.library.create({ data: { id: workspace.libraryId, accountId: workspace.accountId, name: workspace.libraryName } });
  await prisma.readingPreference.create({
    data: { id: `reading-preference-${key}`, accountId: workspace.accountId, theme: "broadsheet", font: "serif", colorMode: "bright", fontScale: 1 }
  });
  // Summaries only render when language-model features are on. The endpoint is never called during capture.
  await prisma.llmSetting.create({
    data: {
      id: `llm-setting-${key}`, accountId: workspace.accountId, enabled: true, provider: "local", baseUrl: "http://127.0.0.1:9/v1",
      model: "demo", askModel: "demo", systemLanguage: locale.locale, summaryLanguage: locale.locale, summaryConcurrency: 1
    }
  });

  const tagIds = new Map();
  for (const [index, name] of locale.tags.entries()) {
    const id = `tag-${key}-${index + 1}`;
    await prisma.tag.create({ data: { id, libraryId: workspace.libraryId, name, nameKey: name.toLowerCase(), createdAt: captured, updatedAt: captured } });
    tagIds.set(name, id);
  }

  for (const article of locale.articles) {
    const articleKey = `${key}-${article.id}`;
    const url = `https://${article.host}/${article.id}`;
    const publishedAt = new Date(`${article.date}T16:00:00.000Z`);
    const sourceId = `source-${articleKey}`;
    // Reading time is derived from whitespace-separated words (240 per minute), so pad
    // English bodies to the fixture's read time. Chinese text has no spaces and reads as 1 min.
    const body = article.id === locale.readerSummary.articleId ? [...locale.body] : [article.summary];
    const words = () => body.join(" ").split(/\s+/u).filter(Boolean).length;
    for (let section = 1; locale.locale === "en" && words() < article.minutes * 240; section += 1) {
      body.push(`${article.summary} Section ${section} follows the idea through one more practical example, a counterpoint, and a small suggestion for the next reading session.`);
    }
    const summary = article.id === locale.readerSummary.articleId ? {
      summary: {
        overview: locale.readerSummary.overview,
        points: locale.readerSummary.points,
        suggestedTags: locale.readerSummary.suggestedTags,
        tagLibraryId: workspace.libraryId
      },
      summaryAccountId: workspace.accountId,
      summaryGeneratedAt: captured.toISOString(),
      summaryLanguage: locale.locale,
      summarySource: "llm",
      summaryStatus: "succeeded"
    } : {};

    await prisma.source.create({
      data: {
        id: sourceId, libraryId: workspace.libraryId, type: "rss", name: article.source, url: `https://${article.host}/feed.xml`, status: "active",
        nextFetchAt: new Date("2099-01-01T00:00:00.000Z"), autoSaveToLibrary: false, createdAt: publishedAt
      }
    });
    await prisma.contentObject.create({
      data: {
        id: `content-${articleKey}`, canonicalKey: `marketing:${articleKey}`, type: "article", cacheScope: "public_web", normalizedUrl: url,
        urlHash: hash(`${locale.locale}:${url}`), latestDocumentId: `document-${articleKey}`, status: "ready", firstSeenAt: publishedAt, lastSeenAt: publishedAt, createdAt: publishedAt
      }
    });
    await prisma.document.create({
      data: {
        id: `document-${articleKey}`, contentObjectId: `content-${articleKey}`, contentType: "text/html", title: article.title,
        articleHtml: body.map(paragraph => `<p>${paragraph}</p>`).join("\n"), text: body.join("\n\n"),
        contentHash: `marketing-${articleKey}`, parserVersion: fixture.version, language: locale.locale,
        metadataJson: JSON.stringify({ excerpt: article.summary, fixture: fixture.version, source: article.source, readingMinutes: article.minutes, ...summary }),
        createdAt: publishedAt
      }
    });
    await prisma.item.create({
      data: {
        id: `item-${articleKey}`, libraryId: workspace.libraryId, sourceId, contentObjectId: `content-${articleKey}`, documentId: `document-${articleKey}`,
        type: "article", title: article.title, url, author: article.source, publishedAt, status: "ready",
        readStatus: article.progress >= 1 ? "read" : "unread", savedToLibrary: true, readingProgress: article.progress,
        lastReadAt: null, createdAt: publishedAt, updatedAt: publishedAt
      }
    });
    await prisma.sourceEntry.create({
      data: {
        id: `source-entry-${articleKey}`, libraryId: workspace.libraryId, sourceId, itemId: `item-${articleKey}`, entryKey: `marketing:${articleKey}`,
        url, title: article.title, author: article.source, publishedAt, firstSeenAt: publishedAt, lastSeenAt: publishedAt
      }
    });
    for (const name of article.tags) {
      await prisma.itemTag.create({ data: { libraryId: workspace.libraryId, itemId: `item-${articleKey}`, tagId: tagIds.get(name) } });
    }
  }
}

try {
  const passwordHash = await hashPassword(password);
  for (const locale of fixture.locales) await seedLocale(locale, passwordHash);
  console.log(`Seeded ${fixture.version}: ${fixture.locales.map(locale => `${locale.locale} (${locale.workspace.username})`).join(", ")}`);
} finally {
  await prisma.$disconnect();
}
