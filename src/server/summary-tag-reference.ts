import { prisma } from "@/server/db";
import { estimateLlmTextTokens } from "@/server/llm-input-budget";

export async function summaryTagReference(libraryId: string, contextWindow: number | null, reservedTokens: number) {
  const budget = contextWindow === null ? 450 : Math.min(450, Math.floor((contextWindow - reservedTokens - 340) / 3));
  const names: string[] = [];
  if (budget > 0) {
    const catalog = await prisma.tag.findMany({
      where: { libraryId },
      select: { name: true },
      orderBy: [{ itemTags: { _count: "desc" } }, { nameKey: "asc" }],
      take: 150
    });
    for (const { name } of catalog) {
      if (estimateLlmTextTokens(JSON.stringify([...names, name])) <= budget) names.push(name);
    }
  }
  const text = JSON.stringify(names);
  return { names, text, additionalTokens: names.length ? estimateLlmTextTokens(text) : 0 };
}
