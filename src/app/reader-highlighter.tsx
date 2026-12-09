"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { pickLocale, type SystemLanguage } from "@/app/i18n";
import { ITEM_NOTICE_EVENT, type ItemNotice } from "@/app/item-action-form";
import { snippetReadingLanguage } from "@/app/reader-language";
import { useReaderLanguage, useSelectReaderLanguage } from "@/app/reader-translation";
import { useRouter, useSearchParams } from "next/navigation";

const HIGHLIGHT_COLORS = ["#F3D27A", "#A9D4B2", "#A9C8EC", "#EBA9A2"];
const HIGHLIGHT_COLOR_TOKENS: Record<string, string> = {
  "#f3d27a": "yellow",
  "#a9d4b2": "green",
  "#bfd8b8": "green",
  "#a9c8ec": "blue",
  "#b8d4ea": "blue",
  "#eba9a2": "red",
  "#f1b4a8": "red"
};

function highlightColorToken(color: string) {
  return HIGHLIGHT_COLOR_TOKENS[color.trim().toLowerCase()] ?? null;
}

type AnnotationInput = {
  id: string;
  quote: string;
  note: string | null;
  locationJson: string;
  createdAt: string;
};

type HighlightTarget = {
  quote: string;
  top: number;
  left: number;
};

type ReaderHighlighterProps = {
  annotations: AnnotationInput[];
  itemId: string;
  itemTitle: string;
  locale: SystemLanguage;
  targetId: string;
};

type AnnotationChange = {
  annotation: AnnotationInput | null;
  pending: boolean;
};

type ViewAnnotation = AnnotationInput & {
  color: string;
  language: string;
};

function parseAnnotationColor(locationJson: string) {
  try {
    const location = JSON.parse(locationJson) as { color?: unknown };
    return typeof location.color === "string" && location.color ? location.color : HIGHLIGHT_COLORS[0];
  } catch {
    return HIGHLIGHT_COLORS[0];
  }
}

function parseAnnotationLanguage(locationJson: string) {
  try {
    const location = JSON.parse(locationJson) as { language?: unknown };
    const value = typeof location.language === "string" ? location.language.trim() : "";
    return value || "original";
  } catch {
    return "original";
  }
}

function selectionInside(target: HTMLElement, selection: Selection) {
  if (selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (range.collapsed) return null;

  const container = range.commonAncestorContainer;
  const element = container.nodeType === Node.ELEMENT_NODE ? container : container.parentElement;
  if (!element || !target.contains(element)) return null;

  const quote = selection.toString().replace(/\s+/g, " ").trim();
  if (!quote) return null;

  const rect = range.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return null;

  return {
    quote,
    top: Math.max(12, rect.top - 12),
    left: Math.min(window.innerWidth - 160, Math.max(80, rect.left + rect.width / 2))
  };
}

function unwrapExistingHighlights(root: HTMLElement) {
  root.querySelectorAll("mark[data-annotation-id]").forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
    parent.removeChild(mark);
    parent.normalize();
  });

  root.querySelectorAll("sup[data-annotation-note]").forEach((noteMarker) => noteMarker.remove());
}

function textNodes(root: HTMLElement) {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (["SCRIPT", "STYLE", "TEXTAREA", "BUTTON", "MARK"].includes(parent.tagName)) {
        return NodeFilter.FILTER_REJECT;
      }
      if (!node.nodeValue?.trim()) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });

  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  return nodes;
}

function highlightFirstMatch(root: HTMLElement, annotation: ViewAnnotation, onOpen: (id: string) => void) {
  const quote = annotation.quote.replace(/\s+/g, " ").trim();
  if (!quote) return;

  for (const node of textNodes(root)) {
    const value = node.nodeValue ?? "";
    const normalizedValue = value.replace(/\s+/g, " ");
    const index = normalizedValue.indexOf(quote);
    if (index < 0) continue;

    const exactIndex = value.indexOf(quote);
    if (exactIndex < 0) continue;

    const range = document.createRange();
    range.setStart(node, exactIndex);
    range.setEnd(node, exactIndex + quote.length);

    const mark = document.createElement("mark");
    mark.dataset.annotationId = annotation.id;
    mark.className = "readerSavedHighlight";
    const colorToken = highlightColorToken(annotation.color);
    if (colorToken) {
      mark.dataset.highlightColor = colorToken;
    } else {
      mark.style.setProperty("--hl-custom", annotation.color);
    }
    mark.title = annotation.note || "Highlight";
    mark.addEventListener("click", (event) => {
      event.stopPropagation();
      onOpen(annotation.id);
    });

    range.surroundContents(mark);

    if (annotation.note) {
      const noteMarker = document.createElement("sup");
      noteMarker.dataset.annotationNote = annotation.id;
      noteMarker.className = "readerNoteMarker";
      noteMarker.textContent = "*";
      // Shown inline only when printing (reader-print.css); an attribute rather than a text
      // node keeps the note out of quote matching, selection, and translation.
      noteMarker.dataset.printNote = annotation.note;
      noteMarker.addEventListener("click", (event) => {
        event.stopPropagation();
        onOpen(annotation.id);
      });
      mark.after(noteMarker);
    }

    return;
  }
}

export function ReaderHighlighter({ annotations, itemId, itemTitle, locale, targetId }: ReaderHighlighterProps) {
  const readerLanguage = useReaderLanguage();
  const selectReaderLanguage = useSelectReaderLanguage();
  const router = useRouter();
  const searchParams = useSearchParams();
  const jumpAnnotationId = searchParams.get("annotation");
  const jumpLanguageParam = searchParams.get("lang")?.trim() || null;
  const lastJumpedIdRef = useRef<string | null>(null);
  const nextPendingId = useRef(0);
  const [target, setTarget] = useState<HighlightTarget | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [editor, setEditor] = useState<{ id: string; cardKey: string } | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [changes, setChanges] = useState(() => new Map<string, AnnotationChange>());
  const editingId = editor?.id;

  useEffect(() => {
    const serverAnnotations = new Map(annotations.map((annotation) => [annotation.id, annotation]));
    setChanges((current) => {
      // Keep local changes visible until a refreshed server snapshot includes them.
      const unconfirmed = [...current].filter(([id, change]) => {
        if (change.pending) return true;
        const saved = serverAnnotations.get(id);
        return change.annotation ? !saved || saved.note !== change.annotation.note : !!saved;
      });
      return unconfirmed.length === current.size ? current : new Map(unconfirmed);
    });
  }, [annotations]);

  const viewAnnotations = useMemo(() => {
    const visible = new Map(annotations.map((annotation) => [annotation.id, annotation]));
    const added: AnnotationInput[] = [];
    for (const [id, change] of changes) {
      if (!change.annotation) visible.delete(id);
      else if (visible.has(id)) visible.set(id, change.annotation);
      else added.unshift(change.annotation);
    }
    return [...added, ...visible.values()].map((annotation) => ({
      ...annotation,
      color: parseAnnotationColor(annotation.locationJson),
      language: parseAnnotationLanguage(annotation.locationJson)
    }));
  }, [annotations, changes]);

  const openAnnotation = useCallback(
    (annotationId: string) => {
      if (isSaving) return;
      const annotation = viewAnnotations.find((entry) => entry.id === annotationId);
      if (annotation && annotation.language !== readerLanguage) {
        selectReaderLanguage?.(annotation.language);
      }
      setNotesOpen(true);
      setEditor((current) => current?.id === annotationId ? current : { id: annotationId, cardKey: annotationId });
      setNoteDraft(annotation?.note ?? "");

      requestAnimationFrame(() => {
        document.querySelector(`[data-note-card="${annotationId}"]`)?.scrollIntoView({
          behavior: "smooth",
          block: "center"
        });
      });
    },
    [isSaving, readerLanguage, selectReaderLanguage, viewAnnotations]
  );

  const applyHighlights = useCallback(() => {
    const root = document.getElementById(targetId);
    if (!root) return;

    unwrapExistingHighlights(root);
    for (const annotation of viewAnnotations) {
      if (annotation.language !== readerLanguage) continue;
      highlightFirstMatch(root, annotation, openAnnotation);
    }
  }, [openAnnotation, targetId, viewAnnotations, readerLanguage]);

  useEffect(() => {
    window.getSelection()?.removeAllRanges();
    setTarget(null);
    applyHighlights();

    if (!jumpAnnotationId || lastJumpedIdRef.current === jumpAnnotationId) return;
    const jumpAnnotation = viewAnnotations.find((entry) => entry.id === jumpAnnotationId);
    const expectedLanguage = jumpLanguageParam ?? jumpAnnotation?.language ?? "original";
    if (readerLanguage !== expectedLanguage) return;

    const root = document.getElementById(targetId);
    if (!root) return;
    const mark = root.querySelector<HTMLElement>(`mark[data-annotation-id="${CSS.escape(jumpAnnotationId)}"]`);
    if (!mark) return;

    lastJumpedIdRef.current = jumpAnnotationId;
    requestAnimationFrame(() => {
      mark.scrollIntoView({ behavior: "smooth", block: "center" });
      mark.classList.add("isJumpTarget");
      window.setTimeout(() => mark.classList.remove("isJumpTarget"), 1900);
    });
  }, [applyHighlights, jumpAnnotationId, jumpLanguageParam, readerLanguage, targetId, viewAnnotations]);

  const inspectSelection = useCallback(() => {
    const root = document.getElementById(targetId);
    const selection = window.getSelection();
    if (!root || !selection) {
      setTarget(null);
      return;
    }

    setTarget(selectionInside(root, selection));
  }, [targetId]);

  useEffect(() => {
    document.addEventListener("mouseup", inspectSelection);
    document.addEventListener("keyup", inspectSelection);
    document.addEventListener("selectionchange", inspectSelection);

    const dismiss = (event: MouseEvent) => {
      const element = event.target instanceof Element ? event.target : null;
      if (element?.closest("[data-selection-toolbar]")) return;
      if (!window.getSelection()?.toString()) setTarget(null);
    };
    const clear = () => setTarget(null);

    document.addEventListener("mousedown", dismiss, true);
    window.addEventListener("scroll", clear, { passive: true });

    return () => {
      document.removeEventListener("mouseup", inspectSelection);
      document.removeEventListener("keyup", inspectSelection);
      document.removeEventListener("selectionchange", inspectSelection);
      document.removeEventListener("mousedown", dismiss, true);
      window.removeEventListener("scroll", clear);
    };
  }, [inspectSelection]);

  useEffect(() => {
    if (!notesOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      setNotesOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [notesOpen]);

  const requestAnnotationChange = async (method: "POST" | "PATCH" | "DELETE", payload: object) => {
    const response = await fetch(`/api/items/${itemId}/annotations`, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    if (!response.ok) throw new Error(`Annotation request failed: ${response.status}`);
    return response;
  };

  const reportError = (action: "save" | "remove") => {
    const copy = pickLocale(locale, {
      en: { save: "Couldn’t save the annotation. Try again.", remove: "Couldn’t remove the highlight. Try again." },
      "zh-Hans": { save: "无法保存标注，请重试。", remove: "无法删除高亮，请重试。" },
      "zh-Hant": { save: "無法儲存標註，請重試。", remove: "無法刪除醒目標示，請重試。" },
      ja: { save: "注釈を保存できませんでした。再試行してください。", remove: "ハイライトを削除できませんでした。再試行してください。" },
      ko: { save: "주석을 저장하지 못했습니다. 다시 시도해 주세요.", remove: "하이라이트를 삭제하지 못했습니다. 다시 시도해 주세요." }
    });
    window.dispatchEvent(new CustomEvent<ItemNotice>(ITEM_NOTICE_EVENT, { detail: { locale, message: copy[action] } }));
  };

  const setChange = (id: string, change?: AnnotationChange) => {
    setChanges((current) => {
      const next = new Map(current);
      if (change) next.set(id, change);
      else next.delete(id);
      return next;
    });
  };

  const createHighlight = async (color: string, openNote: boolean) => {
    if (!target || isSaving) return;
    const savedAt = new Date().toISOString();
    const location = { targetId, capture: "selection", language: readerLanguage, savedAt };
    const pending: AnnotationInput = {
      id: `pending-${++nextPendingId.current}`,
      quote: target.quote.slice(0, 4000),
      note: null,
      locationJson: JSON.stringify({ color, ...location }),
      createdAt: savedAt
    };
    const previousEditor = editor;
    const previousDraft = noteDraft;
    setIsSaving(true);
    setChange(pending.id, { annotation: pending, pending: true });
    window.getSelection()?.removeAllRanges();
    setTarget(null);
    if (openNote) {
      setNotesOpen(true);
      setEditor({ id: pending.id, cardKey: pending.id });
      setNoteDraft("");
    }

    try {
      const response = await requestAnnotationChange("POST", { color, quote: pending.quote, location });
      const body = (await response.json()) as { annotation?: AnnotationInput } | null;
      if (!body?.annotation?.id) throw new Error("Missing saved annotation");
      const saved = body.annotation;
      setChanges((current) => {
        const next = new Map(current);
        next.delete(pending.id);
        next.set(saved.id, { annotation: saved, pending: false });
        return next;
      });
      setEditor((current) => current?.id === pending.id ? { ...current, id: saved.id } : current);
      router.refresh();
    } catch {
      setChange(pending.id);
      if (openNote) {
        setEditor(previousEditor);
        setNoteDraft(previousDraft);
        if (!notesOpen) setNotesOpen(false);
      } else {
        setEditor((current) => current?.id === pending.id ? null : current);
      }
      reportError("save");
    } finally {
      setIsSaving(false);
    }
  };

  const updateNote = async () => {
    if (!editingId || isSaving) return;
    const annotation = viewAnnotations.find((entry) => entry.id === editingId);
    if (!annotation) return;
    const previousChange = changes.get(editingId);
    const updated = { ...annotation, note: noteDraft.trim() || null };
    setIsSaving(true);
    setChange(editingId, { annotation: updated, pending: true });
    try {
      await requestAnnotationChange("PATCH", { annotationId: editingId, note: noteDraft });
      setChange(editingId, { annotation: updated, pending: false });
      setEditor(null);
      router.refresh();
    } catch {
      setChange(editingId, previousChange);
      reportError("save");
    } finally {
      setIsSaving(false);
    }
  };

  const deleteAnnotation = async (annotationId: string) => {
    if (isSaving) return;
    const previousChange = changes.get(annotationId);
    setIsSaving(true);
    setChange(annotationId, { annotation: null, pending: true });
    try {
      await requestAnnotationChange("DELETE", { annotationId });
      setChange(annotationId, { annotation: null, pending: false });
      setEditor((current) => current?.id === annotationId ? null : current);
      router.refresh();
    } catch {
      setChange(annotationId, previousChange);
      reportError("remove");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <button className="readerNotesButton" onClick={() => setNotesOpen(true)} type="button">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
          <path d="M4 5h16M4 12h10M4 19h7" />
        </svg>
        Notes
        {viewAnnotations.length > 0 ? <span>{viewAnnotations.length}</span> : null}
      </button>

      {target && typeof document !== "undefined" ? createPortal(
        <div
          className="selectionToolbar"
          data-selection-toolbar="true"
          onMouseDown={(event) => event.preventDefault()}
          style={{ left: target.left, top: target.top }}
        >
          {HIGHLIGHT_COLORS.map((color) => (
            <button
              aria-label="Highlight selected text"
              disabled={isSaving}
              key={color}
              onClick={() => createHighlight(color, false)}
              style={{ backgroundColor: color }}
              title="Highlight"
              type="button"
            />
          ))}
          <i />
          <button className="selectionNoteButton" disabled={isSaving} onClick={() => createHighlight(HIGHLIGHT_COLORS[0], true)} type="button">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
            </svg>
            Note
          </button>
          <b />
        </div>,
        document.body
      ) : null}

      {notesOpen && typeof document !== "undefined" ? createPortal(
        <aside className="notesDrawer" aria-label="Highlights and notes">
          <header>
            <div>
              <h2>Highlights & notes</h2>
              <p>{itemTitle}</p>
            </div>
            <button aria-label="Close notes" onClick={() => setNotesOpen(false)} type="button">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </header>

          <div className="notesDrawerBody">
            {viewAnnotations.length > 0 ? (
              <div className="notesList">
                {viewAnnotations.map((annotation) => {
                  const isEditing = editingId === annotation.id;
                  const quoteLang = snippetReadingLanguage(annotation.language, annotation.quote);
                  const noteLang = annotation.note ? snippetReadingLanguage(null, annotation.note) : undefined;
                  const draftLang = snippetReadingLanguage(null, noteDraft);
                  return (
                    <article className="noteCard" data-note-card={annotation.id} key={isEditing ? editor?.cardKey : annotation.id}>
                      <button className="noteQuote" disabled={isSaving} onClick={() => openAnnotation(annotation.id)} type="button">
                        <span style={{ backgroundColor: annotation.color }} />
                        <strong lang={quoteLang}>{annotation.quote}</strong>
                      </button>

                      {isEditing ? (
                        <div className="noteEditor">
                          <textarea
                            autoFocus
                            lang={draftLang}
                            onChange={(event) => setNoteDraft(event.target.value)}
                            placeholder="Write a note..."
                            value={noteDraft}
                          />
                          <div>
                            <button disabled={isSaving} onClick={updateNote} type="button">
                              Save note
                            </button>
                            <button disabled={isSaving} onClick={() => setEditor(null)} type="button">
                              Cancel
                            </button>
                            <button
                              aria-label="Delete highlight"
                              className="noteDeleteIcon"
                              disabled={isSaving}
                              onClick={() => deleteAnnotation(annotation.id)}
                              title="Delete highlight"
                              type="button"
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                                <path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13" />
                              </svg>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="noteMeta">
                          {annotation.note ? <p lang={noteLang}>{annotation.note}</p> : null}
                          <div>
                            <button
                              disabled={isSaving}
                              onClick={() => {
                                setEditor({ id: annotation.id, cardKey: annotation.id });
                                setNoteDraft(annotation.note ?? "");
                              }}
                              type="button"
                            >
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                                <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                              </svg>
                              {annotation.note ? "Edit note" : "Add note"}
                            </button>
                            <button disabled={isSaving} onClick={() => deleteAnnotation(annotation.id)} type="button">
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                                <path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13" />
                              </svg>
                              Remove
                            </button>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="notesEmpty">
                <span>
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                    <path d="M4 5h16M4 12h10M4 19h7" />
                  </svg>
                </span>
                <h2>No highlights yet</h2>
                <p>Select any text in the article to highlight it or attach a note. They will collect here.</p>
              </div>
            )}
          </div>
        </aside>,
        document.body
      ) : null}
    </>
  );
}
