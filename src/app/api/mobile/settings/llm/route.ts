import { ContextWindowValidationError } from "@/llm-context";
import { NextResponse } from "next/server";
import { AuthRequiredError } from "@/server/auth";
import { EntitlementDeniedError } from "@/server/entitlements";
import { getMobileContext } from "@/server/mobile";
import { getLlmSettingsForAccount, saveLlmSettingsForAccount } from "@/server/settings";

function llmSettingsErrorResponse(error: unknown) {
  if (error instanceof ContextWindowValidationError) return NextResponse.json({ error: error.message }, { status: 400 });
  if (error instanceof AuthRequiredError) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  if (error instanceof EntitlementDeniedError) {
    return NextResponse.json({ code: error.code, message: error.message, retryable: false }, { status: error.status });
  }

  throw error;
}

// iOS builds before the single-model change still decode an optional askModel; every feature now uses `model`.
function withLegacyAskModel<T extends { model: string }>(settings: T) {
  return { ...settings, askModel: settings.model };
}

export async function GET() {
  try {
    const { user } = await getMobileContext();
    const settings = await getLlmSettingsForAccount(user.accountId);
    return NextResponse.json({ settings: withLegacyAskModel(settings) });
  } catch (error) {
    return llmSettingsErrorResponse(error);
  }
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    enabled?: boolean;
    provider?: string;
    baseUrl?: string;
    model?: string;
    systemLanguage?: string;
    summaryLanguage?: string;
    summaryConcurrency?: number | string;
    apiKey?: string;
    contextWindowLimit?: number | string | null;
  } | null;

  if (!body) {
    return NextResponse.json({ error: "settings are required" }, { status: 400 });
  }

  try {
    const { user } = await getMobileContext();
    const result = await saveLlmSettingsForAccount(user.accountId, {
      enabled: body.enabled,
      provider: body.provider ?? "",
      baseUrl: body.baseUrl ?? "",
      model: body.model ?? "",
      contextWindowLimit: body.contextWindowLimit,
      systemLanguage: body.systemLanguage,
      summaryLanguage: body.summaryLanguage,
      summaryConcurrency: body.summaryConcurrency,
      apiKey: body.apiKey
    });
    const settings = await getLlmSettingsForAccount(result.saved.accountId);
    return NextResponse.json({
      settings: withLegacyAskModel(settings),
      contextWindowError: result.contextWindowError
    });
  } catch (error) {
    return llmSettingsErrorResponse(error);
  }
}
