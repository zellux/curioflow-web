import { ContextWindowValidationError, effectiveContextWindow, modelContextWindowPreset, parseContextWindowLimit } from "@/llm-context";
import { prisma } from "@/server/db";
import { getCurrentUser } from "@/server/auth";
import { openSecret, requireSecretEncryptionKeyForWrite, sealSecret } from "@/server/secrets";
import { fetchLlmContextWindow } from "@/server/llm-context-window";

const DEFAULT_LLM_SETTINGS = {
  enabled: true,
  provider: "openai",
  baseUrl: "https://api.openai.com/v1",
  // One model serves summaries, translations, briefings and Ask.
  model: "gpt-6-luna",
  systemLanguage: "en",
  summaryLanguage: "en",
  summaryConcurrency: 5
};

const DEFAULT_PROVIDER_BASE_URLS: Record<string, string> = {
  anthropic: "https://api.anthropic.com/v1",
  meta: "https://api.meta.ai/v1",
  local: "http://localhost:11434/v1",
  openai: "https://api.openai.com/v1",
  openrouter: "https://openrouter.ai/api/v1"
};

import { normalizeSummaryLanguage as normalizeSummaryLang, normalizeSystemLanguage } from "@/app/i18n";

function normalizeLanguage(value: string | null | undefined) {
  return normalizeSystemLanguage(value);
}

function normalizeSummaryLanguage(value: string | null | undefined) {
  return normalizeSummaryLang(value);
}

export function normalizeSummaryConcurrency(value: number | string | null | undefined) {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return DEFAULT_LLM_SETTINGS.summaryConcurrency;
  return Math.max(1, Math.min(10, Math.floor(parsed)));
}

export async function getLlmSettingsForAccount(accountId: string) {
  const settings = await prisma.llmSetting.findUnique({
    where: { accountId }
  });

  if (!settings) {
    return {
      ...DEFAULT_LLM_SETTINGS,
      contextWindowLimit: null,
      modelContextWindow: null,
      hasApiKey: false,
      updatedAt: null
    };
  }

  return {
    enabled: settings.enabled,
    provider: settings.provider,
    baseUrl: settings.baseUrl ?? DEFAULT_PROVIDER_BASE_URLS[settings.provider] ?? DEFAULT_LLM_SETTINGS.baseUrl,
    model: settings.model,
    systemLanguage: normalizeLanguage(settings.systemLanguage),
    summaryLanguage: normalizeSummaryLanguage(settings.summaryLanguage),
    summaryConcurrency: normalizeSummaryConcurrency(settings.summaryConcurrency),
    contextWindowLimit: settings.contextWindowLimit,
    modelContextWindow: settings.modelContextWindow,
    hasApiKey: Boolean(settings.apiKey),
    updatedAt: settings.updatedAt
  };
}

export async function getLlmSettingsForCurrentAccount() {
  const user = await getCurrentUser();
  return getLlmSettingsForAccount(user.accountId);
}

export async function getLlmRuntimeSettingsForAccount(accountId: string) {
  const settings = await prisma.llmSetting.findUnique({
    where: { accountId }
  });

  return {
    enabled: settings?.enabled ?? DEFAULT_LLM_SETTINGS.enabled,
    provider: settings?.provider ?? DEFAULT_LLM_SETTINGS.provider,
    baseUrl: settings?.baseUrl ?? DEFAULT_PROVIDER_BASE_URLS[settings?.provider ?? ""] ?? DEFAULT_LLM_SETTINGS.baseUrl,
    model: settings?.model ?? DEFAULT_LLM_SETTINGS.model,
    systemLanguage: normalizeLanguage(settings?.systemLanguage),
    summaryLanguage: normalizeSummaryLanguage(settings?.summaryLanguage),
    summaryConcurrency: normalizeSummaryConcurrency(settings?.summaryConcurrency),
    modelContextWindow: effectiveContextWindow(settings?.modelContextWindow ?? null, settings?.contextWindowLimit ?? null, modelContextWindowPreset(settings?.provider ?? DEFAULT_LLM_SETTINGS.provider, settings?.model ?? DEFAULT_LLM_SETTINGS.model)),
    apiKey: openSecret(settings?.apiKey)
  };
}

export async function getLlmRuntimeSettingsForCurrentAccount() {
  const user = await getCurrentUser();
  return getLlmRuntimeSettingsForAccount(user.accountId);
}

export type LlmSettingsInput = {
  enabled?: boolean | string;
  provider: string;
  baseUrl: string;
  model: string;
  systemLanguage?: string;
  summaryLanguage?: string;
  summaryConcurrency?: number | string;
  apiKey?: string;
  contextWindowLimit?: number | string | null;
};

export async function upsertLlmSettingsForAccount(accountId: string, input: LlmSettingsInput) {
  const enabled = input.enabled === undefined
    ? undefined
    : input.enabled === true || input.enabled === "true" || input.enabled === "on";
  const provider = input.provider.trim() || DEFAULT_LLM_SETTINGS.provider;
  const baseUrl = input.baseUrl.trim() || DEFAULT_PROVIDER_BASE_URLS[provider] || DEFAULT_LLM_SETTINGS.baseUrl;
  const model = input.model.trim() || DEFAULT_LLM_SETTINGS.model;
  const systemLanguage = normalizeLanguage(input.systemLanguage);
  const summaryLanguage = normalizeSummaryLanguage(input.summaryLanguage);
  const summaryConcurrency = normalizeSummaryConcurrency(input.summaryConcurrency);
  const before = await prisma.llmSetting.findUnique({ where: { accountId } });
  const connectionChanged = before?.provider !== provider || before?.baseUrl !== baseUrl;
  const modelChanged = connectionChanged || before?.model !== model;
  const contextWindowLimit = parseContextWindowLimit(input.contextWindowLimit) ?? (input.contextWindowLimit === undefined && !modelChanged ? before?.contextWindowLimit : null) ?? null;
  const capacity = (!modelChanged ? before?.modelContextWindow : null) ?? modelContextWindowPreset(provider, model);
  if (contextWindowLimit && capacity && contextWindowLimit > capacity) {
    throw new ContextWindowValidationError(`Context limit cannot exceed this model's ${capacity.toLocaleString("en-US")}-token capacity.`);
  }
  const apiKey = input.apiKey?.trim();
  if (apiKey) {
    requireSecretEncryptionKeyForWrite();
  }
  const storedApiKey = apiKey ? sealSecret(apiKey) : null;

  return prisma.llmSetting.upsert({
    where: { accountId },
    update: {
      ...(enabled !== undefined ? { enabled } : {}),
      provider,
      baseUrl,
      model,
      systemLanguage,
      summaryLanguage,
      summaryConcurrency,
      contextWindowLimit,
      ...(storedApiKey ? { apiKey: storedApiKey } : {})
    },
    create: {
      accountId,
      enabled: enabled ?? DEFAULT_LLM_SETTINGS.enabled,
      provider,
      baseUrl,
      model,
      systemLanguage,
      summaryLanguage,
      summaryConcurrency,
      contextWindowLimit,
      apiKey: storedApiKey
    }
  });
}

export async function upsertLlmSettingsForCurrentAccount(input: LlmSettingsInput) {
  const user = await getCurrentUser();
  return upsertLlmSettingsForAccount(user.accountId, input);
}

function contextProbeError(error: unknown) {
  const message = error instanceof Error ? error.message : "Unknown context-window detection error.";
  return message.replace(/\s+/g, " ").trim().slice(0, 700);
}

export async function saveLlmSettingsForAccount(accountId: string, input: LlmSettingsInput) {
  const before = await prisma.llmSetting.findUnique({ where: { accountId } });
  const saved = await upsertLlmSettingsForAccount(accountId, input);
  const savedBaseUrl = saved.baseUrl ?? DEFAULT_PROVIDER_BASE_URLS[saved.provider] ?? DEFAULT_LLM_SETTINGS.baseUrl;
  const beforeBaseUrl = before?.baseUrl
    ?? DEFAULT_PROVIDER_BASE_URLS[before?.provider ?? ""]
    ?? DEFAULT_LLM_SETTINGS.baseUrl;
  const contextWindowNeedsRefresh = !before
    || before.provider !== saved.provider
    || beforeBaseUrl !== savedBaseUrl
    || Boolean(input.apiKey?.trim())
    || before.model !== saved.model
    || saved.modelContextWindow === null;

  if (!contextWindowNeedsRefresh) {
    return { contextWindowError: null, contextWindowsFetched: false, saved };
  }

  await prisma.llmSetting.update({ where: { accountId }, data: { modelContextWindow: null } });

  let contextWindowError: string | null = null;
  try {
    const modelContextWindow = await fetchLlmContextWindow({
      apiKey: openSecret(saved.apiKey),
      baseUrl: savedBaseUrl,
      provider: saved.provider
    }, saved.model);
    await prisma.llmSetting.update({ where: { accountId }, data: { modelContextWindow } });
  } catch (error) {
    contextWindowError = `${saved.model}: ${contextProbeError(error)}`.slice(0, 1000);
  }

  return { contextWindowError, contextWindowsFetched: true, saved };
}

export async function saveLlmSettingsForCurrentAccount(input: LlmSettingsInput) {
  const user = await getCurrentUser();
  return saveLlmSettingsForAccount(user.accountId, input);
}
