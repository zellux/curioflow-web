import { assertJobLease, type JobLease } from "@/server/job-claim";
import { prisma } from "@/server/db";
import { chunkText, sha256 } from "@/server/ingest/articles";
import { findActiveNewsletterAddresses } from "@/server/newsletter-address";
import { sanitizeNewsletterContent } from "@/server/newsletter-content";
import { cacheNewsletterImages } from "@/server/newsletter-images";
import {
  NEWSLETTER_IDENTITY_KIND,
  decideNewsletterGrouping,
  newsletterSourceName,
  normalizeNewsletterEmailAddress,
  normalizeNewsletterListId,
  type NewsletterGroupingSource
} from "@/server/newsletter-grouping";

export const NEWSLETTER_SOURCE_TYPE = "newsletter";
export const NEWSLETTER_ITEM_TYPE = "newsletter";
const NEWSLETTER_PARSER_VERSION = "newsletter-email-v3";

export function buildNewsletterDocumentContent(message: { html?: string | null; text?: string | null }, subject: string) {
  const content = sanitizeNewsletterContent(message);
  const text = content.text || subject;
  return {
    document: { articleHtml: content.html, text, contentHash: sha256(text), parserVersion: NEWSLETTER_PARSER_VERSION },
    htmlWithImages: content.htmlWithImages,
    chunks: chunkText(text).map((chunk, chunkIndex) => ({
      chunkIndex,
      text: chunk,
      tokenCount: Math.ceil(chunk.length / 4),
      contentHash: sha256(chunk),
      metadataJson: JSON.stringify({ source: NEWSLETTER_PARSER_VERSION })
    }))
  };
}

async function attachNewsletterImages(itemId: string, document: { id: string; articleHtml: string | null }, html: string, lease?: JobLease) {
  const articleHtml = await cacheNewsletterImages(html, itemId, { previousHtml: document.articleHtml });
  if (articleHtml === document.articleHtml) return;

  await prisma.$transaction(async tx => {
    if (lease) await assertJobLease(tx, lease);
    await tx.document.updateMany({
      where: {
        id: document.id,
        articleHtml: document.articleHtml,
        items: { some: { id: itemId, deletedAt: null } }
      },
      data: { articleHtml }
    });
  });
}

export type NewsletterVerdict = "fail" | "gray" | "pass" | "processing_failed" | "unknown";

export type InboundNewsletterMessage = {
  address: string;
  authenticatedDomain?: string | null;
  authenticatedFrom: boolean;
  dkimVerdict?: NewsletterVerdict;
  dmarcVerdict?: NewsletterVerdict;
  envelopeFrom?: string | null;
  fromAddress?: string | null;
  fromName?: string | null;
  html?: string | null;
  listIdHeader?: string | null;
  messageId?: string | null;
  providerMessageId: string;
  rawStorageKey?: string | null;
  receivedAt: Date;
  spamVerdict?: NewsletterVerdict;
  spfVerdict?: NewsletterVerdict;
  subject?: string | null;
  text?: string | null;
  virusVerdict?: NewsletterVerdict;
  webVersionUrl?: string | null;
};

export type NewsletterIngestResult = {
  action: "blocked" | "duplicate" | "ingested" | "quarantined" | "rejected";
  inboundEmailId?: string;
  itemId?: string;
  sourceId?: string;
};

function normalizedVerdict(value: NewsletterVerdict | undefined) {
  return value ?? "unknown";
}

function normalizeMessageId(value: string | null | undefined) {
  const trimmed = value?.trim().replace(/^<|>$/g, "").trim().toLowerCase();
  return trimmed || null;
}

function safeWebVersionUrl(value: string | null | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function groupingSources(rows: Array<{
  id: string;
  status: string;
  newsletterIdentities: Array<{ blockedAt: Date | null; kind: string; value: string }>;
}>): NewsletterGroupingSource[] {
  return rows.map((row) => ({
    id: row.id,
    status: row.status,
    identities: row.newsletterIdentities.flatMap((identity) => (
      identity.kind === NEWSLETTER_IDENTITY_KIND.FROM_ADDRESS || identity.kind === NEWSLETTER_IDENTITY_KIND.LIST_ID
        ? [{ blocked: Boolean(identity.blockedAt), kind: identity.kind, value: identity.value }]
        : []
    ))
  }));
}

async function recordTerminalInbound(input: {
  addressId: string;
  libraryId: string;
  message: InboundNewsletterMessage;
  sourceId?: string;
  status: "blocked" | "quarantined" | "rejected";
  lease?: JobLease;
}) {
  return prisma.$transaction(async tx => {
    if (input.lease) await assertJobLease(tx, input.lease);
    return tx.inboundEmail.create({
    data: {
      libraryId: input.libraryId,
      addressId: input.addressId,
      sourceId: input.sourceId,
      providerMessageId: input.message.providerMessageId,
      messageId: normalizeMessageId(input.message.messageId),
      envelopeFrom: normalizeNewsletterEmailAddress(input.message.envelopeFrom),
      fromAddress: normalizeNewsletterEmailAddress(input.message.fromAddress),
      fromName: input.message.fromName?.trim() || null,
      listId: normalizeNewsletterListId(input.message.listIdHeader),
      subject: input.message.subject?.trim() || "(No subject)",
      status: input.status,
      spfVerdict: normalizedVerdict(input.message.spfVerdict),
      dkimVerdict: normalizedVerdict(input.message.dkimVerdict),
      dmarcVerdict: normalizedVerdict(input.message.dmarcVerdict),
      spamVerdict: normalizedVerdict(input.message.spamVerdict),
      virusVerdict: normalizedVerdict(input.message.virusVerdict),
      rawStorageKey: input.message.rawStorageKey,
      receivedAt: input.message.receivedAt,
      processedAt: new Date()
    }
  });
  });
}

export async function ingestNewsletterMessage(message: InboundNewsletterMessage, lease?: JobLease): Promise<NewsletterIngestResult> {
  // Resolve by token so a job queued just before a domain change still finds its inbox.
  const [address] = await findActiveNewsletterAddresses([message.address]);
  if (!address) return { action: "rejected" };

  const normalizedMessageId = normalizeMessageId(message.messageId);
  const duplicate = await prisma.inboundEmail.findFirst({
    where: {
      addressId: address.id,
      OR: [
        { providerMessageId: message.providerMessageId },
        ...(normalizedMessageId ? [{ messageId: normalizedMessageId }] : [])
      ]
    }
  });
  if (duplicate) {
    // A worker can resume after the text was saved but before the images were attached.
    if (lease && duplicate.status === "processed" && duplicate.itemId && duplicate.providerMessageId === message.providerMessageId) {
      const document = await prisma.document.findFirst({
        where: { parserVersion: NEWSLETTER_PARSER_VERSION, items: { some: { id: duplicate.itemId, deletedAt: null } } },
        select: { id: true, articleHtml: true }
      });
      const htmlWithImages = document && sanitizeNewsletterContent(message).htmlWithImages;
      if (document && htmlWithImages) await attachNewsletterImages(duplicate.itemId, document, htmlWithImages, lease);
    }
    return {
      action: "duplicate",
      inboundEmailId: duplicate.id,
      itemId: duplicate.itemId ?? undefined,
      sourceId: duplicate.sourceId ?? undefined
    };
  }

  if (message.virusVerdict === "fail") {
    const inbound = await recordTerminalInbound({
      addressId: address.id,
      libraryId: address.libraryId,
      lease,
      message,
      status: "rejected"
    });
    return { action: "rejected", inboundEmailId: inbound.id };
  }

  if (message.spamVerdict === "fail") {
    const inbound = await recordTerminalInbound({
      addressId: address.id,
      libraryId: address.libraryId,
      lease,
      message,
      status: "quarantined"
    });
    return { action: "quarantined", inboundEmailId: inbound.id };
  }

  const listId = normalizeNewsletterListId(message.listIdHeader);
  const fromAddress = normalizeNewsletterEmailAddress(message.fromAddress);
  const identityValues = [listId, fromAddress].filter((value): value is string => Boolean(value));
  const candidateRows = identityValues.length > 0
    ? await prisma.source.findMany({
        where: {
          libraryId: address.libraryId,
          type: NEWSLETTER_SOURCE_TYPE,
          newsletterIdentities: { some: { value: { in: identityValues } } }
        },
        include: { newsletterIdentities: true }
      })
    : [];
  const decision = decideNewsletterGrouping({
    authenticatedFrom: message.authenticatedFrom,
    fromAddress,
    listId
  }, groupingSources(candidateRows));

  if (decision.action === "blocked") {
    const inbound = await recordTerminalInbound({
      addressId: address.id,
      libraryId: address.libraryId,
      lease,
      message,
      sourceId: decision.sourceId,
      status: "blocked"
    });
    return { action: "blocked", inboundEmailId: inbound.id, sourceId: decision.sourceId };
  }

  const subject = message.subject?.trim() || "(No subject)";
  const content = buildNewsletterDocumentContent(message, subject);
  const sourceName = newsletterSourceName({
    fromAddress,
    fromName: message.fromName,
    listIdHeader: message.listIdHeader
  });
  const canonicalKey = `newsletter:${address.accountId}:${sha256(message.providerMessageId)}`;
  const entryKey = normalizedMessageId ?? message.providerMessageId;
  const webVersionUrl = safeWebVersionUrl(message.webVersionUrl);
  const now = new Date();

  const result = await prisma.$transaction(async (tx) => {
    if (lease) await assertJobLease(tx, lease);
    const source = decision.action === "match"
      ? await tx.source.update({
          where: { id: decision.sourceId },
          data: decision.promote ? { status: "active" } : {}
        })
      : await tx.source.create({
          data: {
            libraryId: address.libraryId,
            type: NEWSLETTER_SOURCE_TYPE,
            name: sourceName,
            status: listId && message.authenticatedFrom ? "active" : "provisional"
          }
        });

    if (listId && message.authenticatedFrom) {
      await tx.newsletterIdentity.upsert({
        where: { sourceId_kind_value: { sourceId: source.id, kind: NEWSLETTER_IDENTITY_KIND.LIST_ID, value: listId } },
        update: { lastSeenAt: now, authenticatedDomain: message.authenticatedDomain?.toLowerCase() || null, confidence: "high" },
        create: {
          libraryId: address.libraryId,
          sourceId: source.id,
          kind: NEWSLETTER_IDENTITY_KIND.LIST_ID,
          value: listId,
          authenticatedDomain: message.authenticatedDomain?.toLowerCase() || null,
          confidence: "high"
        }
      });
    }

    if (fromAddress && message.authenticatedFrom) {
      await tx.newsletterIdentity.upsert({
        where: { sourceId_kind_value: { sourceId: source.id, kind: NEWSLETTER_IDENTITY_KIND.FROM_ADDRESS, value: fromAddress } },
        update: { lastSeenAt: now, authenticatedDomain: message.authenticatedDomain?.toLowerCase() || null },
        create: {
          libraryId: address.libraryId,
          sourceId: source.id,
          kind: NEWSLETTER_IDENTITY_KIND.FROM_ADDRESS,
          value: fromAddress,
          authenticatedDomain: message.authenticatedDomain?.toLowerCase() || null,
          confidence: "medium"
        }
      });
    }

    const contentObject = await tx.contentObject.create({
      data: {
        canonicalKey,
        type: NEWSLETTER_ITEM_TYPE,
        cacheScope: "account_private",
        ownerAccountId: address.accountId,
        sourceFingerprint: listId ?? fromAddress,
        status: "ready"
      }
    });
    const document = await tx.document.create({
      data: {
        contentObjectId: contentObject.id,
        ownerAccountId: address.accountId,
        contentType: "text/html",
        title: subject,
        ...content.document,
        metadataJson: JSON.stringify({
          fromName: message.fromName?.trim() || null,
          groupingReason: decision.reason,
          listId,
          receivedAt: message.receivedAt.toISOString(),
          webVersionUrl
        }),
        chunks: { createMany: { data: content.chunks } }
      }
    });
    await tx.contentObject.update({
      where: { id: contentObject.id },
      data: { latestDocumentId: document.id }
    });
    const item = await tx.item.create({
      data: {
        libraryId: address.libraryId,
        sourceId: source.id,
        contentObjectId: contentObject.id,
        documentId: document.id,
        type: NEWSLETTER_ITEM_TYPE,
        title: subject,
        url: webVersionUrl,
        author: message.fromName?.trim() || fromAddress,
        publishedAt: message.receivedAt,
        status: "ready",
        savedToLibrary: false
      }
    });
    await tx.sourceEntry.create({
      data: {
        libraryId: address.libraryId,
        sourceId: source.id,
        itemId: item.id,
        entryKey,
        url: webVersionUrl,
        title: subject,
        author: message.fromName?.trim() || fromAddress,
        publishedAt: message.receivedAt
      }
    });
    const inbound = await tx.inboundEmail.create({
      data: {
        libraryId: address.libraryId,
        addressId: address.id,
        sourceId: source.id,
        itemId: item.id,
        providerMessageId: message.providerMessageId,
        messageId: normalizedMessageId,
        envelopeFrom: normalizeNewsletterEmailAddress(message.envelopeFrom),
        fromAddress,
        fromName: message.fromName?.trim() || null,
        listId,
        subject,
        status: "processed",
        spfVerdict: normalizedVerdict(message.spfVerdict),
        dkimVerdict: normalizedVerdict(message.dkimVerdict),
        dmarcVerdict: normalizedVerdict(message.dmarcVerdict),
        spamVerdict: normalizedVerdict(message.spamVerdict),
        virusVerdict: normalizedVerdict(message.virusVerdict),
        rawStorageKey: message.rawStorageKey,
        receivedAt: message.receivedAt,
        processedAt: now
      }
    });
    return { inbound, item, source, document };
  });

  if (content.htmlWithImages) {
    await attachNewsletterImages(result.item.id, result.document, content.htmlWithImages, lease);
  }

  return {
    action: "ingested",
    inboundEmailId: result.inbound.id,
    itemId: result.item.id,
    sourceId: result.source.id
  };
}
