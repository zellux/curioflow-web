import { maxTagsPerArticle } from "./article-tag-limit.ts";
import { foldTagName, normalizeArticleTagName } from "./tag-name-fold.ts";

type GeneratedSummary = {
  overview: string;
  points: string[];
  suggestedTags?: string[];
};

function repairInvalidJsonEscapes(text: string) {
  return text.replace(/\\(?!["\\/bfnrtu])/g, "\\\\");
}

function parseSummaryJson(candidate: string) {
  try {
    return JSON.parse(candidate) as { overview?: unknown; points?: unknown; suggestedTags?: unknown };
  } catch (error) {
    const repaired = repairInvalidJsonEscapes(candidate);
    if (repaired === candidate) throw error;
    return JSON.parse(repaired) as { overview?: unknown; points?: unknown; suggestedTags?: unknown };
  }
}

export function readSuggestedTags(value: unknown, existingTags: readonly string[] = []): string[] {
  if (!Array.isArray(value)) return [];
  const existing = new Map(existingTags.map(name => [foldTagName(name), name]));
  const names = new Map<string, string>();
  for (const entry of value) {
    const name = normalizeArticleTagName(entry);
    if (!name) continue;
    const key = foldTagName(name);
    if (!names.has(key)) names.set(key, existing.get(key) ?? name);
    if (names.size === maxTagsPerArticle) break;
  }
  return [...names.values()];
}

export function parseSummaryResponse(text: string, existingTags: readonly string[] = []): GeneratedSummary {
  const candidate = text.match(/\{[\s\S]*\}/)?.[0] ?? text;
  const parsed = parseSummaryJson(candidate);
  const overview = typeof parsed.overview === "string" ? parsed.overview.trim() : "";
  const points = Array.isArray(parsed.points)
    ? parsed.points.filter((point): point is string => typeof point === "string").map((point) => point.trim()).filter(Boolean)
    : [];

  if (!overview || points.length === 0) {
    throw new Error("LLM summary response was missing overview or points.");
  }

  const suggestedTags = readSuggestedTags(parsed.suggestedTags, existingTags);
  return { overview, points: points.slice(0, 3), ...(suggestedTags.length ? { suggestedTags } : {}) };
}
