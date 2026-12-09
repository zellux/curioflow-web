"use server";

import { SHOW_DRAFT_READING_TOOLS } from "@/app/workspace-features";
import { tryCleanupDeletedArticleImages } from "@/server/article-image-cleanup";
import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { saveUrlToCurrentLibrary } from "@/server/ingest/url";
import { addRssSourceToCurrentLibrary } from "@/server/ingest/rss";
import { refetchArticleItemContent, refetchFailedSourceArticles } from "@/server/ingest/articles";
import { importOpmlFeeds } from "@/server/ingest/opml";
import { askLibrary, deleteChatThread } from "@/server/chat";
import { enqueueArticleSummaryGeneration, enqueueFailedArticleSummaryRetries, regenerateArticleSummary } from "@/server/summaries";
import { prisma } from "@/server/db";
import { activeSubscriptionEntry } from "@/server/item-state";
import { authenticateUser, createSession, destroyCurrentSession, getCurrentAccount, getCurrentLibrary, getCurrentUser } from "@/server/auth";
import { createFirstRunOwnerAccount } from "@/server/first-run-setup";
import { assertEntitlement, canAddSource, canGenerateBrief, canImportOpmlFeeds } from "@/server/entitlements";
import { markSourceStreamRead, unsubscribeSourceFromCurrentLibrary } from "@/server/sources";
import { saveLlmSettingsForCurrentAccount } from "@/server/settings";
import { authThrottleStatus, delayAfterFailedAuth, requestIpAddress, resetAuthThrottle } from "@/server/auth-rate-limit";
import { passwordResetEmailReady, requestPasswordReset, resetPasswordWithToken } from "@/server/password-reset";
import { changePasswordForUser } from "@/server/password-change";
import { allowPasswordResetRequest } from "@/server/password-reset-rate-limit";
import { safeReturnTo } from "@/server/return-to";
import { appHref } from "@/app/routes";
import { requestBaseUrl } from "@/server/request-base-url";
import { clientNameFromUserAgent } from "@/server/device-login-codes";

export async function loginAction(formData: FormData) {
  const identifier = String(formData.get("identifier") ?? "");
  const password = String(formData.get("password") ?? "");
  const returnTo = safeReturnTo(String(formData.get("returnTo") ?? ""));
  const requestHeaders = await headers();
  const ipAddress = requestIpAddress(requestHeaders);
  const throttle = await authThrottleStatus(identifier, ipAddress);

  if (!throttle.allowed) {
    const params = new URLSearchParams({ error: "throttled" });
    if (returnTo !== "/home") params.set("returnTo", returnTo);
    redirect(`/login?${params.toString()}` as Route);
  }

  const user = await authenticateUser(identifier, password);

  if (!user) {
    await delayAfterFailedAuth(identifier, ipAddress);
    const params = new URLSearchParams({ error: "invalid" });
    if (returnTo !== "/home") params.set("returnTo", returnTo);
    redirect(`/login?${params.toString()}` as Route);
  }

  await resetAuthThrottle(identifier, ipAddress);
  await createSession(user.id, { clientName: clientNameFromUserAgent(requestHeaders.get("user-agent")) });
  redirect(returnTo as Route);
}

export async function logoutAction() {
  await destroyCurrentSession();
  redirect("/login" as Route);
}

export async function setupOwnerAccountAction(formData: FormData) {
  const username = String(formData.get("username") ?? "");
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");
  const returnTo = safeReturnTo(String(formData.get("returnTo") ?? ""));

  function redirectWithError(error: string): never {
    const params = new URLSearchParams({ error });
    if (returnTo !== "/home") params.set("returnTo", returnTo);
    redirect(`/register?${params.toString()}` as Route);
  }

  if (password !== confirmPassword) {
    return redirectWithError("mismatch");
  }

  const result = await createFirstRunOwnerAccount({ username, email, password });
  if (!result.ok) {
    return redirectWithError(result.reason);
  }

  await createSession(result.user.id, { clientName: clientNameFromUserAgent((await headers()).get("user-agent")) });
  redirect(returnTo as Route);
}

export async function requestPasswordResetAction(formData: FormData) {
  const identifier = String(formData.get("identifier") ?? "");
  const requestHeaders = await headers();
  const ipAddress = requestIpAddress(requestHeaders);

  if (!passwordResetEmailReady()) {
    redirect("/forgot-password?status=not-configured" as Route);
  }

  if (!allowPasswordResetRequest(identifier, ipAddress)) {
    redirect("/forgot-password?status=sent" as Route);
  }

  try {
    await requestPasswordReset(identifier, requestBaseUrl(requestHeaders));
  } catch (error) {
    console.error("Password reset email failed", error);
    redirect("/forgot-password?status=email-error" as Route);
  }

  redirect("/forgot-password?status=sent" as Route);
}

export async function resetPasswordAction(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const password = String(formData.get("password") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  if (password !== confirmPassword) {
    const params = new URLSearchParams({ token, error: "mismatch" });
    redirect(`/reset-password?${params.toString()}` as Route);
  }

  const result = await resetPasswordWithToken(token, password);

  if (!result.ok) {
    const params = new URLSearchParams({ token, error: result.reason });
    redirect(`/reset-password?${params.toString()}` as Route);
  }

  redirect("/login?reset=success" as Route);
}

function passwordSettingsHref(returnTo: string, status: string) {
  const url = new URL(safeReturnTo(returnTo), "http://localhost");
  url.searchParams.set("settings", "1");
  url.searchParams.set("password", status);
  return `${url.pathname}${url.search}${url.hash}` as Route;
}

function savedLlmSettingsHref(returnTo: string, contextWindowError: string | null, settingsTab: string) {
  const url = new URL(safeReturnTo(returnTo), "http://localhost");
  url.searchParams.set("settings", "1");
  url.searchParams.set("saved", "llm");
  if (settingsTab === "language" || settingsTab === "model") url.searchParams.set("settingsTab", settingsTab);
  if (contextWindowError) url.searchParams.set("llmError", contextWindowError);
  else url.searchParams.delete("llmError");
  return `${url.pathname}${url.search}${url.hash}` as Route;
}

export async function changePasswordAction(formData: FormData) {
  const currentPassword = String(formData.get("currentPassword") ?? "");
  const newPassword = String(formData.get("newPassword") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");
  const returnTo = String(formData.get("returnTo") ?? "");

  if (newPassword !== confirmPassword) {
    redirect(passwordSettingsHref(returnTo, "mismatch"));
  }

  const user = await getCurrentUser();
  const result = await changePasswordForUser(user.id, currentPassword, newPassword);

  if (!result.ok) {
    redirect(passwordSettingsHref(returnTo, result.reason));
  }

  await createSession(user.id, { clientName: clientNameFromUserAgent((await headers()).get("user-agent")) });
  redirect(passwordSettingsHref(returnTo, "success"));
}

export async function saveUrlAction(formData: FormData) {
  const url = String(formData.get("url") ?? "");
  if (!url.trim()) return;

  const item = await saveUrlToCurrentLibrary(url);
  revalidatePath("/", "layout");
  redirect(appHref({ item: item.id }) as Route);
}

export async function addRssSourceAction(formData: FormData) {
  const url = String(formData.get("url") ?? "");
  const autoSaveToLibrary = String(formData.get("autoSaveToLibrary") ?? "") === "true";
  if (!url.trim()) return;

  let result: Awaited<ReturnType<typeof addRssSourceToCurrentLibrary>>;
  try {
    const account = await getCurrentAccount();
    assertEntitlement(await canAddSource(account));
    result = await addRssSourceToCurrentLibrary(url, { autoSaveToLibrary });
  } catch (error) {
    const params = {
      add: "rss",
      rssPreview: url,
      rssError: error instanceof Error ? error.message : "Unable to subscribe to this feed"
    };
    redirect(appHref(params) as Route);
  }

  revalidatePath("/", "layout");
  revalidatePath(`/source/feed/${result.source.id}`);
  redirect(appHref({ source: result.source.id, sourceKind: "feed" }) as Route);
}

export async function importOpmlSourcesAction(formData: FormData) {
  const feedUrls = formData.getAll("feedUrl").map((value) => String(value));
  const feedTitles = formData.getAll("feedTitle").map((value) => String(value));
  const feedHtmlUrls = formData.getAll("feedHtmlUrl").map((value) => String(value));
  const feedCategories = formData.getAll("feedCategory").map((value) => String(value));

  if (feedUrls.length === 0) {
    redirect(appHref({ settings: "import", opmlError: "Select at least one feed to import" }) as Route);
  }

  const account = await getCurrentAccount();
  try {
    assertEntitlement(canImportOpmlFeeds(account, feedUrls.length));
    assertEntitlement(await canAddSource(account, { requestedSources: feedUrls.length }));
  } catch (error) {
    redirect(appHref({
      settings: "import",
      opmlError: error instanceof Error ? error.message : "Unable to import these feeds"
    }) as Route);
  }

  const result = await importOpmlFeeds(
    feedUrls.map((xmlUrl, index) => ({
      xmlUrl,
      title: feedTitles[index] || xmlUrl,
      htmlUrl: feedHtmlUrls[index] || null,
      category: feedCategories[index] || null
    }))
  );
  revalidatePath("/", "layout");

  if (result.imported === 0) {
    const error = result.failed[0]?.error ?? "Could not import any feeds from this OPML file";
    const params = {
      settings: "import",
      opmlError: error
    };
    redirect(appHref(params) as Route);
  }

  const params: Record<string, string | undefined> = {
    opmlImported: String(result.imported)
  };
  if (result.failed.length > 0) params.opmlFailed = String(result.failed.length);
  redirect(appHref(params) as Route);
}

export async function unsubscribeSourceAction(formData: FormData) {
  const sourceId = String(formData.get("sourceId") ?? "");
  const requestedReturnFilter = String(formData.get("returnFilter") ?? "");
  const returnFilter = requestedReturnFilter === "newsletters"
    ? requestedReturnFilter
    : "recent-posts";
  if (!sourceId) return;

  await unsubscribeSourceFromCurrentLibrary(sourceId, { keepItems: true });
  revalidatePath("/", "layout");
  revalidatePath("/subscriptions");
  redirect(appHref({ filter: returnFilter }) as Route);
}

export async function markSourceStreamReadAction(formData: FormData) {
  const sourceId = String(formData.get("sourceId") ?? "");
  const sourceType = String(formData.get("sourceType") ?? "");
  if (sourceId) {
    await markSourceStreamRead({ sourceId });
  } else if (sourceType === "rss" || sourceType === "newsletter") {
    await markSourceStreamRead({ sourceType });
  } else {
    return;
  }
  revalidatePath("/", "layout");
}

/** Re-queue one feed's articles whose full text could not be retrieved; returns how many were queued. */
export async function retryFailedSourceArticlesAction(sourceId: string) {
  if (!sourceId) return 0;
  const library = await getCurrentLibrary();
  const queued = await refetchFailedSourceArticles({ libraryId: library.id, sourceId });
  if (queued) revalidatePath("/", "layout");
  return queued;
}

export async function retryFailedArticleSummariesAction() {
  const library = await getCurrentLibrary();
  await enqueueFailedArticleSummaryRetries(library.id);
  revalidatePath("/", "layout");
}

export async function askLibraryAction(formData: FormData) {
  const question = String(formData.get("question") ?? "");
  const itemId = String(formData.get("itemId") ?? "") || null;
  const threadId = String(formData.get("threadId") ?? "") || null;
  const returnView = String(formData.get("returnView") ?? "");

  const thread = await askLibrary(question, itemId, threadId);
  if (!thread) throw new Error("Unable to load chat thread");
  revalidatePath("/", "layout");
  if (returnView === "ask") redirect(appHref({ view: "ask", thread: thread.id }) as Route);
  if (returnView === "brief") redirect(`${appHref({ view: "brief", thread: thread.id })}#ask` as Route);
  if (itemId) redirect(`${appHref({ item: itemId, thread: thread.id })}#ask` as Route);
  redirect(returnView === "ask" ? appHref({ view: "ask", thread: thread.id }) as Route : `${appHref({ thread: thread.id })}#ask` as Route);
}

export async function deleteChatThreadAction(formData: FormData) {
  const threadId = String(formData.get("threadId") ?? "");
  if (!threadId) return;

  await deleteChatThread(threadId);
  revalidatePath("/ask");
  redirect("/ask" as Route);
}

export async function toggleItemSavedAction(formData: FormData) {
  const itemId = String(formData.get("itemId") ?? "");
  const savedToLibrary = String(formData.get("savedToLibrary") ?? "") === "true";
  const library = await getCurrentLibrary();

  if (!itemId) return;

  const item = await prisma.item.findFirst({
    where: { id: itemId, libraryId: library.id, deletedAt: null },
    select: {
      id: true,
      sourceId: true,
      source: { select: { type: true } }
    }
  });

  if (!item) throw new Error("Item not found");

  await prisma.item.updateMany({
    where: {
      id: itemId,
      libraryId: library.id,
      deletedAt: null,
      ...(savedToLibrary
        ? { archivedAt: null, savedToLibrary: false }
        : { sourceEntries: { some: activeSubscriptionEntry } })
    },
    data: { savedToLibrary, ...(savedToLibrary ? {} : { archivedAt: null }) }
  });

  if (savedToLibrary) {
    await enqueueArticleSummaryGeneration({ libraryId: library.id, itemId });
  }

  revalidatePath("/", "layout");
  revalidatePath("/subscriptions");
  revalidatePath("/newsletters");
  revalidatePath(`/item/${item.id}`);

  if (item.sourceId) {
    revalidatePath(`/source/${item.sourceId}`);
    if (item.source?.type === "rss") revalidatePath(`/source/feed/${item.sourceId}`);
    if (item.source?.type === "newsletter") revalidatePath(`/source/newsletter/${item.sourceId}`);
  }
}

export async function setItemStarredAction(formData: FormData) {
  const itemId = String(formData.get("itemId") ?? "");
  const starred = formData.get("starred");
  if (!itemId || (starred !== "true" && starred !== "false")) return;
  const library = await getCurrentLibrary();
  await prisma.item.updateMany({
    where: { id: itemId, libraryId: library.id, deletedAt: null },
    data: { starred: starred === "true" }
  });
  revalidatePath("/", "layout");
}

export async function removeItemFromLibraryAction(formData: FormData) {
  formData.set("savedToLibrary", "false");
  await toggleItemSavedAction(formData);
  const returnTo = safeReturnTo(String(formData.get("returnTo") ?? ""));
  redirect(returnTo as Route);
}

export async function archiveItemAction(formData: FormData) {
  const itemId = String(formData.get("itemId") ?? "");
  const returnTo = String(formData.get("returnTo") ?? "");
  const library = await getCurrentLibrary();

  if (!itemId) return;

  const item = await prisma.item.findFirst({
    where: { id: itemId, libraryId: library.id, deletedAt: null },
    select: {
      id: true,
      sourceId: true,
      source: { select: { type: true } }
    }
  });

  if (!item) throw new Error("Item not found");

  await prisma.item.updateMany({
    where: { id: itemId, libraryId: library.id, deletedAt: null, savedToLibrary: true, archivedAt: null },
    data: { archivedAt: new Date() }
  });

  revalidatePath("/", "layout");
  revalidatePath("/archive");
  revalidatePath("/subscriptions");
  revalidatePath("/newsletters");
  revalidatePath(`/item/${item.id}`);

  if (item.sourceId) {
    revalidatePath(`/source/${item.sourceId}`);
    if (item.source?.type === "rss") revalidatePath(`/source/feed/${item.sourceId}`);
    if (item.source?.type === "newsletter") revalidatePath(`/source/newsletter/${item.sourceId}`);
  }

  if (returnTo.startsWith("/")) redirect(returnTo as Route);
}

export async function unarchiveItemAction(formData: FormData) {
  const itemId = String(formData.get("itemId") ?? "");
  const library = await getCurrentLibrary();

  if (!itemId) return;

  const item = await prisma.item.findFirst({
    where: { id: itemId, libraryId: library.id, deletedAt: null },
    select: {
      id: true,
      sourceId: true,
      source: { select: { type: true } }
    }
  });

  if (!item) throw new Error("Item not found");

  await prisma.item.updateMany({
    where: { id: itemId, libraryId: library.id, deletedAt: null, archivedAt: { not: null } },
    data: { archivedAt: null, savedToLibrary: true }
  });

  revalidatePath("/", "layout");
  revalidatePath("/archive");
  revalidatePath("/subscriptions");
  revalidatePath("/newsletters");
  revalidatePath(`/item/${item.id}`);

  if (item.sourceId) {
    revalidatePath(`/source/${item.sourceId}`);
    if (item.source?.type === "rss") revalidatePath(`/source/feed/${item.sourceId}`);
    if (item.source?.type === "newsletter") revalidatePath(`/source/newsletter/${item.sourceId}`);
  }
}

export async function deleteItemAction(formData: FormData) {
  const itemId = String(formData.get("itemId") ?? "");
  const returnTo = String(formData.get("returnTo") ?? "");
  const library = await getCurrentLibrary();

  if (!itemId) return;

  const result = await prisma.item.updateMany({
    where: { id: itemId, libraryId: library.id, deletedAt: null, sourceEntries: { none: activeSubscriptionEntry } },
    data: { deletedAt: new Date() }
  });
  if (result.count > 0) await tryCleanupDeletedArticleImages(itemId);

  revalidatePath("/", "layout");
  redirect(returnTo.startsWith("/") ? (returnTo as Route) : "/");
}

export async function refetchArticleContentAction(formData: FormData) {
  const itemId = String(formData.get("itemId") ?? "");
  const returnTo = String(formData.get("returnTo") ?? "");
  if (!itemId) return;

  const library = await getCurrentLibrary();
  await refetchArticleItemContent({ libraryId: library.id, itemId });
  revalidatePath("/", "layout");
  const redirectTo = returnTo.startsWith("/") ? returnTo : appHref({ item: itemId });
  redirect(redirectTo as Route);
}

export async function regenerateArticleSummaryAction(formData: FormData) {
  const itemId = String(formData.get("itemId") ?? "");
  const returnTo = String(formData.get("returnTo") ?? "");
  if (!itemId) return;

  const library = await getCurrentLibrary();
  const redirectTo = returnTo.startsWith("/") ? returnTo : appHref({ item: itemId });
  const separator = redirectTo.includes("?") ? "&" : "?";

  try {
    const account = await getCurrentAccount();
    assertEntitlement(canGenerateBrief(account));
    await regenerateArticleSummary({ accountId: account.id, libraryId: library.id, itemId });
  } catch (error) {
    const reason = error instanceof Error && /api key/i.test(error.message) ? "missing-llm" : "error";
    redirect(`${redirectTo}${separator}summary=${reason}` as Route);
  }

  revalidatePath("/", "layout");
  redirect(`${redirectTo}${separator}summary=regenerated` as Route);
}

export async function createAnnotationAction(formData: FormData) {
  const itemId = String(formData.get("itemId") ?? "");
  const quote = String(formData.get("quote") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim();
  const [library, user] = await Promise.all([getCurrentLibrary(), getCurrentUser()]);

  if (!itemId || !quote) return;

  const item = await prisma.item.findFirst({
    where: { id: itemId, libraryId: library.id, deletedAt: null },
    select: { id: true, documentId: true }
  });

  if (!item?.documentId) return;

  await prisma.annotation.create({
    data: {
      userId: user.id,
      itemId: item.id,
      documentId: item.documentId,
      quote,
      note: note || null
    }
  });

  revalidatePath("/", "layout");
  redirect(`${appHref({ item: item.id })}#notes` as Route);
}

export async function updateLlmSettingsAction(formData: FormData) {
  const enabled = String(formData.get("enabled") ?? "") === "true";
  const provider = String(formData.get("provider") ?? "");
  const baseUrl = String(formData.get("baseUrl") ?? "");
  const model = String(formData.get("model") ?? "");
  const systemLanguage = String(formData.get("systemLanguage") ?? "");
  const summaryLanguage = String(formData.get("summaryLanguage") ?? "");
  const summaryConcurrency = String(formData.get("summaryConcurrency") ?? "");
  const apiKey = String(formData.get("apiKey") ?? "");
  const returnTo = String(formData.get("returnTo") ?? "");
  const settingsTab = String(formData.get("settingsTab") ?? "model");

  const result = await saveLlmSettingsForCurrentAccount({
    enabled,
    provider,
    baseUrl,
    model,
    contextWindowLimit: String(formData.get("contextWindowLimit") ?? ""),
    ...(SHOW_DRAFT_READING_TOOLS ? {
      askModel: String(formData.get("askModel") ?? ""),
      askContextWindowLimit: String(formData.get("askContextWindowLimit") ?? "")
    } : {}),
    systemLanguage,
    summaryLanguage,
    summaryConcurrency,
    apiKey
  }, { probeAskModel: SHOW_DRAFT_READING_TOOLS });

  revalidatePath("/", "layout");
  redirect(savedLlmSettingsHref(returnTo, result.contextWindowError, settingsTab));
}
