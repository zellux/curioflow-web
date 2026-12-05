"use client";

import Link from "next/link";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArticleTagRequestError, articleTagRequest, newTagRequestKey, tagPageHref, tagRequest, type TagLink, type TagSummary } from "@/app/article-tag-client";
import { ArticleTagDialog } from "@/app/article-tag-dialog";
import { articleTagsCopy } from "@/app/article-tags-copy";
import { maxTagsPerArticle } from "@/server/article-tag-limit";
import { foldTagName, normalizeArticleTagName } from "@/server/tag-name-fold";
import type { SystemLanguage } from "@/app/i18n";

export function TagIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 13.5 13.5 20a2 2 0 0 1-2.8 0L3 12.3V4h8.3l8.7 8.1a1 1 0 0 1 0 1.4Z" /><circle cx="7.5" cy="8.5" r="1" />
  </svg>;
}

export function ArticleTagChips({ tags, links = true }: { tags: TagLink[]; links?: boolean }) {
  if (!tags.length) return null;
  return <span className="articleTagChips">{tags.map(tag => links
    ? <Link className="articleTagChip" key={tag.id} href={tagPageHref(tag.id) as Route}>{tag.name}</Link>
    : <span className="articleTagChip" key={tag.id}>{tag.name}</span>)}</span>;
}

export type TagPickerItem = { id: string; tags: TagLink[]; unsaved?: boolean };

export function ArticleTagButton({ item, locale, className = "articleTagButton", iconOnly = false }: {
  item: TagPickerItem; locale: SystemLanguage; className?: string; iconOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const copy = articleTagsCopy(locale);
  const label = item.unsaved ? copy.saveAndEdit : copy.edit;
  return <>
    <button type="button" className={className} aria-label={label} title={label} onClick={() => setOpen(true)}>
      <TagIcon />{!iconOnly && <span>{label}</span>}
    </button>
    {open && <ArticleTagPicker items={[item]} title={label} locale={locale} close={() => setOpen(false)} onSaved={() => {
      setOpen(false);
      router.refresh();
    }} />}
  </>;
}

function TagChoice({ tag, checked, disabled, mixed, partial, onChange }: {
  tag: TagLink; checked: boolean; disabled: boolean; mixed: boolean; partial: string; onChange: (checked: boolean) => void;
}) {
  return <label className={`articleTagChoice${disabled ? " isDisabled" : ""}`}><input type="checkbox" checked={checked} disabled={disabled}
    ref={element => { if (element) element.indeterminate = mixed; }}
    aria-label={mixed ? `${tag.name} · ${partial}` : undefined} onChange={event => onChange(event.target.checked)} />
    <span>{tag.name}</span></label>;
}

export function ArticleTagPicker({ items, title, locale, close, onSaved }: {
  items: TagPickerItem[]; title: string; locale: SystemLanguage; close: () => void; onSaved: () => void;
}) {
  const copy = articleTagsCopy(locale);
  const [catalog, setCatalog] = useState<TagSummary[]>();
  const [drafts, setDrafts] = useState<TagLink[]>([]);
  const [changes, setChanges] = useState<Map<string, boolean>>(() => new Map());
  const [query, setQuery] = useState("");
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef<{ signature: string; key: string } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    articleTagRequest<{ tags: TagSummary[] }>("/api/tags", { signal: controller.signal })
      .then(result => setCatalog(result.tags))
      .catch(() => { if (!controller.signal.aborted) setLoadError(true); });
    return () => controller.abort();
  }, [retry]);

  const counts = useMemo(() => {
    const result = new Map<string, number>();
    for (const item of items) for (const tag of item.tags) result.set(tag.id, (result.get(tag.id) ?? 0) + 1);
    return result;
  }, [items]);
  const trimmed = query.normalize("NFKC").trim().replace(/\s+/gu, " ");
  const normalizedDraft = normalizeArticleTagName(query);
  const match = foldTagName(trimmed);
  const all = [...(catalog ?? []), ...drafts];
  const choices = all.filter(tag => foldTagName(tag.name).includes(match))
    .sort((a,b) => a.name.localeCompare(b.name, locale));
  const canCreate = Boolean(catalog && normalizedDraft && !all.some(tag => foldTagName(tag.name) === match));

  // Final tag count per article if saved now. Articles already over the limit may keep their count but not grow.
  const draftIds = new Set(drafts.map(tag => tag.id));
  const overLimit = items.filter(item => {
    const own = new Set(item.tags.map(tag => tag.id));
    let final = own.size;
    for (const [id, value] of changes) {
      if (value && (draftIds.has(id) || !own.has(id))) final++;
      else if (!value && own.has(id)) final--;
    }
    return final > maxTagsPerArticle && final > own.size;
  }).length;
  const single = items.length === 1 ? items[0] : undefined;
  const singleCount = single
    ? single.tags.filter(tag => changes.get(tag.id) !== false).length +
      [...changes].filter(([id, value]) => value && (draftIds.has(id) || !single.tags.some(tag => tag.id === id))).length
    : 0;
  const atLimit = Boolean(single) && singleCount >= maxTagsPerArticle;

  function change(id: string, value: boolean) {
    setChanges(current => {
      const next = new Map(current);
      if (draftIds.has(id)) {
        if (value) next.set(id, true);
        else next.delete(id);
        return next;
      }
      const count = counts.get(id) ?? 0;
      const uniform = count === 0 ? false : count === items.length ? true : undefined;
      if (uniform === value) next.delete(id);
      else next.set(id, value);
      return next;
    });
  }

  function addDraft() {
    if (!canCreate || atLimit || !normalizedDraft) return;
    const id = `draft-${newTagRequestKey()}`;
    setDrafts(current => [...current, { id, name: normalizedDraft }]);
    setChanges(current => new Map(current).set(id, true));
    setQuery("");
  }

  async function save() {
    if (busy || !catalog || overLimit) return;
    const body = {
      itemIds: items.map(item => item.id),
      addTagIds: [...changes].filter(([id, value]) => value && !draftIds.has(id)).map(([id]) => id),
      removeTagIds: [...changes].filter(([id, value]) => !value && !draftIds.has(id)).map(([id]) => id),
      createTagNames: drafts.filter(tag => changes.get(tag.id)).map(tag => tag.name),
      saveToLibrary: items.length === 1 && Boolean(items[0].unsaved)
    };
    const signature = JSON.stringify(body);
    if (request.current?.signature !== signature) request.current = { signature, key: newTagRequestKey() };
    setBusy(true);
    setError("");
    try {
      const path = items.length === 1 ? `/api/items/${encodeURIComponent(items[0].id)}/tags` : "/api/items/batch-tags";
      await articleTagRequest(path, tagRequest("PATCH", request.current.key, body));
      onSaved();
    } catch (failure) {
      setError(failure instanceof ArticleTagRequestError && failure.code === "tag_limit_reached"
        ? copy.limitReached(maxTagsPerArticle)
        : failure instanceof Error ? failure.message : copy.error);
    } finally {
      setBusy(false);
    }
  }

  return <ArticleTagDialog title={title} close={close} busy={busy}>
    <form onSubmit={event => { event.preventDefault(); void save(); }}>
      <input className="articleTagInput" type="search" aria-label={copy.pick} placeholder={copy.pick}
        value={query} onChange={event => setQuery(event.target.value)}
        onKeyDown={event => {
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          addDraft();
        }} />
      {canCreate && <button className="articleTagButton" type="button" disabled={atLimit} onClick={addDraft}>＋ {copy.add} “{trimmed}”</button>}
      {loadError && <p role="alert">{copy.error} <button type="button" className="articleTagButton" onClick={() => {
        setLoadError(false);
        setRetry(retry + 1);
      }}>{copy.retry}</button></p>}
      {!catalog && !loadError && <progress aria-label={copy.tags} />}
      <div className="articleTagChoices">
        {choices.map(tag => {
          const count = counts.get(tag.id) ?? 0;
          const checked = changes.get(tag.id) ?? count === items.length;
          return <TagChoice key={tag.id} tag={tag} checked={checked} disabled={atLimit && !checked}
            mixed={!changes.has(tag.id) && count > 0 && count < items.length} partial={copy.partial}
            onChange={checked => change(tag.id, checked)} />;
        })}
        {catalog && choices.length === 0 && <p>{copy.noMatches}</p>}
      </div>
      {single && <p className={`articleTagLimit${atLimit ? " isFull" : ""}`} aria-live="polite">
        {atLimit ? copy.limitReached(maxTagsPerArticle) : copy.tagsUsed(singleCount, maxTagsPerArticle)}</p>}
      {overLimit > 0 && <p className="articleTagError" role="alert">{copy.batchLimit(overLimit, maxTagsPerArticle)}</p>}
      {error && <p className="articleTagError" role="alert">{error}</p>}
      <div className="articleTagDialogActions">
        <button className="articleTagButton" type="button" disabled={busy} onClick={close}>{copy.cancel}</button>
        <button className="articleTagButton articleTagPrimary" type="submit" disabled={busy || !catalog || !changes.size || overLimit > 0}>{copy.save}</button>
      </div>
    </form>
  </ArticleTagDialog>;
}
