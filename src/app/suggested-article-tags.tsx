"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ArticleTagRequestError, articleTagRequest, newTagRequestKey, tagRequest, type TagLink } from "@/app/article-tag-client";
import { suggestedTagCopy } from "@/app/suggested-article-tags-copy";
import { maxTagsPerArticle } from "@/server/article-tag-limit";
import { foldTagName } from "@/server/tag-name-fold";
import type { SystemLanguage } from "@/app/i18n";

export type SuggestedArticleTagsData = { names: string[]; assigned: TagLink[]; unsaved: boolean };

export function SuggestedArticleTags({ itemId, suggestions, locale }: {
  itemId: string; suggestions: SuggestedArticleTagsData; locale: SystemLanguage;
}) {
  const router = useRouter();
  const copy = suggestedTagCopy(locale);
  const [pending, setPending] = useState<string>();
  const [kept, setKept] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ baseline: string; tags: TagLink[]; saved: boolean }>();
  const retryKey = useRef<{ signature: string; key: string }>(null);
  const baseline = JSON.stringify([suggestions.unsaved, suggestions.assigned]);
  const latest = result?.baseline === baseline ? result : undefined;
  const tags = latest?.tags ?? suggestions.assigned;
  const unsaved = suggestions.unsaved && !latest?.saved;
  const full = tags.length >= maxTagsPerArticle;
  // Show AI suggestions first, then the article's other tags so readers see every tag
  // here. Tags removed in this session stay visible so they can be added back.
  const chips: string[] = [];
  const seen = new Set<string>();
  for (const name of [...suggestions.names, ...tags.map(tag => tag.name), ...kept]) {
    const key = foldTagName(name);
    if (!seen.has(key)) { seen.add(key); chips.push(name); }
  }

  async function toggle(name: string, selected: TagLink | undefined) {
    if (pending) return;
    const body = selected ? { removeTagIds: [selected.id] } : { createTagNames: [name], saveToLibrary: unsaved };
    const signature = JSON.stringify(body);
    if (retryKey.current?.signature !== signature) retryKey.current = { signature, key: newTagRequestKey() };
    setPending(name);
    setError("");
    try {
      const response = await articleTagRequest<{ items: { id: string; tags: TagLink[]; savedToLibrary: boolean }[] }>(
        `/api/items/${encodeURIComponent(itemId)}/tags`, tagRequest("PATCH", retryKey.current.key, body)
      );
      const article = response.items.find(item => item.id === itemId);
      if (article) setResult({ baseline, tags: article.tags, saved: article.savedToLibrary });
      if (selected) setKept(current => [...current, selected.name]);
      retryKey.current = null;
      router.refresh();
    } catch (failure) {
      setError(failure instanceof ArticleTagRequestError && failure.code === "tag_limit_reached" ? copy.full : copy.failure);
    } finally {
      setPending(undefined);
    }
  }

  return <div className="suggestedArticleTags" role="group" aria-label={copy.title}>
    <div className="suggestedArticleTagsTitle">{copy.title}</div>
    <div className="articleTagChips">
      {chips.map(name => {
        const selected = tags.find(tag => foldTagName(tag.name) === foldTagName(name));
        return <button key={name} type="button" className="articleTagChip" aria-pressed={Boolean(selected)}
          aria-busy={pending === name || undefined} aria-label={name} disabled={Boolean(pending) || (full && !selected)}
          title={selected ? copy.remove : full ? copy.full : unsaved ? copy.saveAndAdd : copy.add}
          onClick={() => void toggle(name, selected)}>
          <span aria-hidden="true">{pending === name ? "…" : selected ? "✓" : "+"}</span> {selected?.name ?? name}
        </button>;
      })}
    </div>
    {full && chips.some(name => !tags.some(tag => foldTagName(tag.name) === foldTagName(name))) &&
      <div className="suggestedArticleTagsNote">{copy.full}</div>}
    {unsaved && <div className="suggestedArticleTagsNote">{copy.saveHint}</div>}
    {error && <div className="articleTagError" role="alert">{error}</div>}
  </div>;
}
