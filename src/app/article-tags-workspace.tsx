"use client";

import Link from "next/link";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ArticleTagButton, ArticleTagChips, ArticleTagPicker, TagIcon } from "@/app/article-tag-picker";
import { ArticleTagDialog } from "@/app/article-tag-dialog";
import { articleTagRequest, newTagRequestKey, tagPageHref, tagRequest, type TagLink, type TagSummary } from "@/app/article-tag-client";
import { articleTagsCopy } from "@/app/article-tags-copy";
import { ReaderMoreMenu } from "@/app/reader-more-menu";
import type { SystemLanguage } from "@/app/i18n";
import type { getTaggedArticles, TagScope } from "@/server/article-tags";
import { foldTagName } from "@/server/tag-name-fold";

function formatTagArticleDate(value: Date | string, locale: SystemLanguage) {
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC"
  }).format(new Date(value));
}

type Page = Awaited<ReturnType<typeof getTaggedArticles>>;
type Management = { action: "create" } | { action: "rename" | "merge" | "delete"; tag: TagSummary };

function ManageTag({ operation, tags, locale, close, onSave }: {
  operation: Management; tags: TagSummary[]; locale: SystemLanguage; close: () => void;
  onSave: (tag?: TagLink) => void;
}) {
  const copy = articleTagsCopy(locale);
  const [name, setName] = useState(operation.action === "rename" ? operation.tag.name : "");
  const [target, setTarget] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef<{ signature: string; key: string } | null>(null);
  const { action } = operation;
  const tag = action === "create" ? undefined : operation.tag;
  const title = action === "create" ? copy.create : action === "rename" ? copy.rename : action === "merge" ? copy.merging : copy.delete;
  const nameAction = action === "create" || action === "rename";

  async function save() {
    if (busy) return;
    setError("");
    setBusy(true);
    const body = nameAction ? { name } : action === "merge" ? { targetTagId: target } : undefined;
    const signature = JSON.stringify(body ?? null);
    if (request.current?.signature !== signature) request.current = { signature, key: newTagRequestKey() };
    try {
      const path = tag ? `/api/tags/${encodeURIComponent(tag.id)}${action === "merge" ? "/merge" : ""}` : "/api/tags";
      const method = action === "delete" ? "DELETE" : action === "rename" ? "PATCH" : "POST";
      const result = await articleTagRequest<{ tag?: TagLink }>(path, tagRequest(method, request.current.key, body));
      onSave(result.tag);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : copy.error);
    } finally {
      setBusy(false);
    }
  }

  return <ArticleTagDialog title={title} close={close} busy={busy}>
    <form onSubmit={event => { event.preventDefault(); void save(); }}>
      {nameAction ? <label className="articleTagField">{copy.name}<input className="articleTagInput" required
        value={name} onChange={event => setName(event.target.value)} /></label> : <>
        <p><strong>{tag?.name}</strong> · {copy.articles(tag?.itemCount ?? 0)}</p>
        <p>{action === "merge" ? copy.mergingHint : copy.deletion}</p>
      </>}
      {action === "merge" && <label className="articleTagField">{copy.target}<select className="articleTagInput"
        required value={target} onChange={event => setTarget(event.target.value)}>
        <option value="">{copy.target}</option>
        {tags.filter(other => other.id !== tag?.id).map(other => <option key={other.id} value={other.id}>
          {other.name} · {copy.articles(other.itemCount)}
        </option>)}
      </select></label>}
      {error && <p className="articleTagError" role="alert">{error}</p>}
      <div className="articleTagDialogActions">
        <button type="button" className="articleTagButton" disabled={busy} onClick={close}>{copy.cancel}</button>
        <button type="submit" className="articleTagButton articleTagPrimary" disabled={busy || (nameAction && !name.trim()) || (action === "merge" && !target)}>
          {action === "delete" || action === "merge" ? title : copy.save}
        </button>
      </div>
    </form>
  </ArticleTagDialog>;
}

export function ArticleTagsWorkspace({ tags, tagId, page, scope, cursor, initialQuery, locale }: {
  tags: TagSummary[]; tagId?: string; page: Page; scope: TagScope; cursor?: string; initialQuery: string; locale: SystemLanguage;
}) {
  const copy = articleTagsCopy(locale);
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [operation, setOperation] = useState<Management>();
  const [selection, setSelection] = useState<Set<string>>();
  const [editBatch, setEditBatch] = useState(false);
  const sorted = [...tags].sort((a,b) => a.name.localeCompare(b.name, locale));
  const needle = foldTagName(query.normalize("NFKC").trim().replace(/\s+/gu, " "));
  const filtered = sorted.filter(tag => foldTagName(tag.name).includes(needle));
  const scopeOptions = [["all", copy.all], ["library", copy.library], ["archive", copy.archive]] as const;
  const tagHref = (id?: string, more?: Record<string, string | undefined>) => tagPageHref(id, { q: query, ...more }) as Route;

  return <div className={`articleTagsWorkspace${tagId ? " isTagDetail" : ""}`}>
    <section className="articleTagsIndex" aria-labelledby="article-tags-title">
      <div className="articleTagsHeading">
        <h1 id="article-tags-title">{copy.allTags}</h1>
        <button className="articleTagButton articleTagPrimary" type="button" onClick={() => setOperation({ action: "create" })}>＋ {copy.create}</button>
      </div>
      <input className="articleTagInput" aria-label={copy.search} placeholder={copy.search}
        type="search" value={query} onChange={event => setQuery(event.target.value)} />
      <ul className="articleTagsList">
        {filtered.map(tag => <li key={tag.id} className={tag.id === tagId ? "active" : undefined}>
          <Link href={tagHref(tag.id)} aria-current={tag.id === tagId ? "page" : undefined}>
            <TagIcon /><strong>{tag.name}</strong><small>{copy.articles(tag.itemCount)}</small>
          </Link>
          <ReaderMoreMenu className="articleTagsMore" label={`${copy.manage} · ${tag.name}`}>
            <button type="button" className="readerMoreItem" data-close-menu onClick={() => setOperation({ action: "rename", tag })}>{copy.rename}</button>
            <button type="button" className="readerMoreItem" data-close-menu disabled={tags.length < 2} onClick={() => setOperation({ action: "merge", tag })}>{copy.merge}</button>
            <button type="button" className="readerMoreItem isDanger" data-close-menu onClick={() => setOperation({ action: "delete", tag })}>{copy.delete}</button>
          </ReaderMoreMenu>
        </li>)}
      </ul>
      {!filtered.length && <p className="articleTagMuted">
        {tags.length ? <>
          {copy.noMatches}{" "}
          <button type="button" className="articleTagButton" onClick={() => setQuery("")}>{copy.clearSearch}</button>
        </> : copy.empty}
      </p>}
    </section>
    <section className="articleTagsDetail" aria-label={copy.tags}>
      {tagId && <Link className="articleTagsBack" href={tagHref()}>‹ {copy.allTags}</Link>}
      {!page ? (tagId ? <p className="articleTagMuted">{copy.missing}</p>
        : <div className="articleTagsPlaceholder"><TagIcon /><p>{copy.listPrompt}</p></div>) : <>
        <div className="articleTagsHeading">
          <div><h1>{page.tag.name}</h1><p className="articleTagMuted">{copy.articles(tags.find(tag => tag.id === tagId)?.itemCount ?? 0)}</p></div>
          {(page.items.length > 0 || selection) && <button className="articleTagButton" type="button"
            onClick={() => setSelection(selection ? undefined : new Set())}>{selection ? copy.exitMulti : copy.multi}</button>}
        </div>
        <nav className="articleTagScopes" aria-label={copy.tags}>
          {scopeOptions.map(([value, label]) => <Link key={value} href={tagHref(tagId, { scope: value === "all" ? undefined : value })}
            aria-current={scope === value ? "page" : undefined}>{label}</Link>)}
        </nav>
        {selection && <div className="articleTagBatch"><span aria-live="polite">{copy.articles(selection.size)}</span>
          <button className="articleTagButton" type="button" disabled={!selection.size} onClick={() => setEditBatch(true)}>{copy.edit}</button>
        </div>}
        {page.items.map(item => <article key={item.id} className="taggedArticle">
          {selection && <input type="checkbox" checked={selection.has(item.id)} aria-label={item.title} onChange={event => {
            const next = new Set(selection);
            if (event.target.checked) next.add(item.id);
            else next.delete(item.id);
            setSelection(next);
          }} />}
          <div><h2><Link href={`/item/${encodeURIComponent(item.id)}?tag=${encodeURIComponent(page.tag.id)}` as Route}>{item.title}</Link></h2>
            <p>{[item.source?.name, formatTagArticleDate(item.publishedAt ?? item.createdAt, locale), item.archivedAt && copy.archive].filter(Boolean).join(" · ")}</p>
            {/* The current tag is already the page title; show only the other tags. */}
            <ArticleTagChips tags={item.tags.filter(tag => tag.id !== page.tag.id)} />
          </div>
          <ArticleTagButton item={item} locale={locale} iconOnly />
        </article>)}
        {!page.items.length && <p className="articleTagMuted">
          {copy.emptyArticles}
          {scope !== "all" && <>{" "}<Link className="articleTagInlineLink" href={tagHref(tagId)}>{copy.showAll}</Link></>}
        </p>}
        {(cursor || page.nextCursor) && <div className="articleTagBatch">
          {cursor && <Link href={tagHref(tagId, { scope })}>{copy.first}</Link>}
          {page.nextCursor && <Link href={tagHref(tagId, { scope, cursor: page.nextCursor })}>{copy.next} ›</Link>}
        </div>}
      </>}
    </section>
    {operation && <ManageTag operation={operation} tags={sorted} locale={locale} close={() => setOperation(undefined)} onSave={tag => {
      setOperation(undefined);
      if (operation.action === "create" && tag) router.push(tagPageHref(tag.id) as Route);
      else if (operation.action !== "create" && operation.tag.id === tagId && (operation.action === "delete" || operation.action === "merge")) {
        router.replace(tagPageHref(tag?.id) as Route);
      }
      router.refresh();
    }} />}
    {page && selection && editBatch && <ArticleTagPicker title={copy.edit} locale={locale}
      items={page.items.filter(item => selection.has(item.id))} close={() => setEditBatch(false)} onSaved={() => {
        setEditBatch(false);
        setSelection(undefined);
        router.refresh();
      }} />}
  </div>;
}
