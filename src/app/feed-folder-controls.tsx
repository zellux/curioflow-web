"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { pickLocale, type SystemLanguage } from "@/app/i18n";
import { ReaderMoreMenu } from "@/app/reader-more-menu";

const MAX_FOLDER_NAME_LENGTH = 80;

const COPY = {
  en: {
    moveToFolder: "Move to folder…",
    moveTitle: (name: string) => `Move “${name}”`,
    moveHint: "Choose a folder for this feed.",
    noFolder: "No folder",
    noFolderHint: "Show at the top level",
    newFolder: "New folder",
    newFolderPlaceholder: "Folder name",
    move: "Move",
    moving: "Moving…",
    cancel: "Cancel",
    folderOptions: (name: string) => `Folder options for ${name}`,
    rename: "Rename folder",
    renameTitle: "Rename folder",
    renameHint: "Using the name of another folder merges the two.",
    save: "Save",
    saving: "Saving…",
    delete: "Delete folder",
    deleteTitle: (name: string) => `Delete “${name}”?`,
    deleteMessage: (count: number) => `${count === 1 ? "Its feed moves" : `Its ${count} feeds move`} to the top level. Nothing is unsubscribed.`,
    deleting: "Deleting…",
    error: "Something went wrong. Try again."
  },
  "zh-Hans": {
    moveToFolder: "移动到文件夹…",
    moveTitle: (name: string) => `移动“${name}”`,
    moveHint: "为这个订阅源选择一个文件夹。",
    noFolder: "不放入文件夹",
    noFolderHint: "显示在最上层",
    newFolder: "新建文件夹",
    newFolderPlaceholder: "文件夹名称",
    move: "移动",
    moving: "正在移动…",
    cancel: "取消",
    folderOptions: (name: string) => `文件夹“${name}”选项`,
    rename: "重命名文件夹",
    renameTitle: "重命名文件夹",
    renameHint: "如果改成已有文件夹的名字，两个文件夹会合并。",
    save: "保存",
    saving: "正在保存…",
    delete: "删除文件夹",
    deleteTitle: (name: string) => `删除“${name}”？`,
    deleteMessage: (count: number) => `其中的 ${count} 个订阅源会移到最上层，不会取消订阅。`,
    deleting: "正在删除…",
    error: "操作失败，请重试。"
  },
  "zh-Hant": {
    moveToFolder: "移動到資料夾…",
    moveTitle: (name: string) => `移動「${name}」`,
    moveHint: "為這個訂閱來源選擇一個資料夾。",
    noFolder: "不放入資料夾",
    noFolderHint: "顯示在最上層",
    newFolder: "新增資料夾",
    newFolderPlaceholder: "資料夾名稱",
    move: "移動",
    moving: "正在移動…",
    cancel: "取消",
    folderOptions: (name: string) => `資料夾「${name}」選項`,
    rename: "重新命名資料夾",
    renameTitle: "重新命名資料夾",
    renameHint: "如果改成既有資料夾的名稱，兩個資料夾會合併。",
    save: "儲存",
    saving: "正在儲存…",
    delete: "刪除資料夾",
    deleteTitle: (name: string) => `刪除「${name}」？`,
    deleteMessage: (count: number) => `其中的 ${count} 個訂閱來源會移到最上層，不會取消訂閱。`,
    deleting: "正在刪除…",
    error: "操作失敗，請再試一次。"
  },
  ja: {
    moveToFolder: "フォルダへ移動…",
    moveTitle: (name: string) => `「${name}」を移動`,
    moveHint: "このフィードのフォルダを選択してください。",
    noFolder: "フォルダなし",
    noFolderHint: "最上位に表示",
    newFolder: "新規フォルダ",
    newFolderPlaceholder: "フォルダ名",
    move: "移動",
    moving: "移動中…",
    cancel: "キャンセル",
    folderOptions: (name: string) => `フォルダ「${name}」のオプション`,
    rename: "フォルダ名を変更",
    renameTitle: "フォルダ名を変更",
    renameHint: "既存のフォルダと同じ名前にすると、2つのフォルダが統合されます。",
    save: "保存",
    saving: "保存中…",
    delete: "フォルダを削除",
    deleteTitle: (name: string) => `「${name}」を削除しますか？`,
    deleteMessage: (count: number) => `${count} 件のフィードは最上位に移動します。購読は解除されません。`,
    deleting: "削除中…",
    error: "問題が発生しました。もう一度お試しください。"
  },
  ko: {
    moveToFolder: "폴더로 이동…",
    moveTitle: (name: string) => `“${name}” 이동`,
    moveHint: "이 피드를 넣을 폴더를 선택하세요.",
    noFolder: "폴더 없음",
    noFolderHint: "최상위에 표시",
    newFolder: "새 폴더",
    newFolderPlaceholder: "폴더 이름",
    move: "이동",
    moving: "이동 중…",
    cancel: "취소",
    folderOptions: (name: string) => `“${name}” 폴더 옵션`,
    rename: "폴더 이름 변경",
    renameTitle: "폴더 이름 변경",
    renameHint: "기존 폴더와 같은 이름으로 바꾸면 두 폴더가 합쳐집니다.",
    save: "저장",
    saving: "저장 중…",
    delete: "폴더 삭제",
    deleteTitle: (name: string) => `“${name}”을(를) 삭제할까요?`,
    deleteMessage: (count: number) => `피드 ${count}개가 최상위로 이동합니다. 구독은 해지되지 않습니다.`,
    deleting: "삭제 중…",
    error: "문제가 발생했습니다. 다시 시도하세요."
  }
} satisfies Record<SystemLanguage, unknown>;

type FolderCopy = (typeof COPY)["en"];

async function sendJson(url: string, method: "PATCH" | "DELETE", body: unknown, fallback: string) {
  const response = await fetch(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
  if (response.ok) return;
  const result = await response.json().catch(() => null) as { error?: string } | null;
  throw new Error(result?.error ?? fallback);
}

function FolderIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
    </svg>
  );
}

function FolderDialog({ children, labelledBy, onClose }: { children: ReactNode; labelledBy: string; onClose: () => void }) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return createPortal(
    <div className="confirmDialog sourceConfirmDialog open" role="dialog" aria-labelledby={labelledBy} aria-modal="true">
      <button className="addDialogBackdrop" onClick={onClose} type="button" aria-label="Close" tabIndex={-1} />
      <section className="confirmDialogPanel folderDialogPanel">{children}</section>
    </div>,
    document.body
  );
}

function useFolderMutation(copy: FolderCopy) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<void>) {
    setPending(true);
    setError(null);
    try {
      await action();
      router.refresh();
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.error);
      return false;
    } finally {
      setPending(false);
    }
  }

  return { error, pending, run, setError };
}

const NEW_FOLDER = "\u0000new";
const NO_FOLDER = "";

// "Move to folder…" item for a feed's options menu.
export function MoveFeedToFolderButton({
  currentFolder,
  folders,
  locale,
  sourceId,
  sourceName
}: {
  currentFolder: string | null;
  folders: string[];
  locale: SystemLanguage;
  sourceId: string;
  sourceName: string;
}) {
  const copy = pickLocale(locale, COPY);
  const titleId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [choice, setChoice] = useState(currentFolder ?? NO_FOLDER);
  const [newName, setNewName] = useState("");
  const newNameRef = useRef<HTMLInputElement>(null);
  const { error, pending, run, setError } = useFolderMutation(copy);

  function open() {
    setChoice(currentFolder ?? NO_FOLDER);
    setNewName("");
    setError(null);
    setIsOpen(true);
  }

  useEffect(() => {
    if (choice === NEW_FOLDER) newNameRef.current?.focus();
  }, [choice]);

  const target = choice === NEW_FOLDER ? newName.trim() : choice;
  const unchanged = choice !== NEW_FOLDER && target === (currentFolder ?? NO_FOLDER);
  const canSubmit = !pending && !unchanged && (choice !== NEW_FOLDER || Boolean(target));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    const moved = await run(() => sendJson(
      `/api/sources/${encodeURIComponent(sourceId)}`,
      "PATCH",
      { category: target || null },
      copy.error
    ));
    if (moved) setIsOpen(false);
  }

  return (
    <>
      <button className="readerMoreItem" data-close-menu onClick={open} role="menuitem" type="button">
        <FolderIcon />
        <span>{copy.moveToFolder}</span>
      </button>
      {isOpen ? (
        <FolderDialog labelledBy={titleId} onClose={() => setIsOpen(false)}>
          <h2 id={titleId}>{copy.moveTitle(sourceName)}</h2>
          <p>{copy.moveHint}</p>
          <form className="folderDialogForm" onSubmit={submit}>
            <div className="folderChoiceList" role="radiogroup" aria-labelledby={titleId}>
              <label className="folderChoice">
                <input checked={choice === NO_FOLDER} name="folder" onChange={() => setChoice(NO_FOLDER)} type="radio" value={NO_FOLDER} />
                <span>
                  <strong>{copy.noFolder}</strong>
                  <small>{copy.noFolderHint}</small>
                </span>
              </label>
              {folders.map((folder) => (
                <label className="folderChoice" key={folder}>
                  <input checked={choice === folder} name="folder" onChange={() => setChoice(folder)} type="radio" value={folder} />
                  <span><strong>{folder}</strong></span>
                </label>
              ))}
              <label className="folderChoice">
                <input checked={choice === NEW_FOLDER} name="folder" onChange={() => setChoice(NEW_FOLDER)} type="radio" value={NEW_FOLDER} />
                <span><strong>{copy.newFolder}</strong></span>
              </label>
              {choice === NEW_FOLDER ? (
                <input
                  aria-label={copy.newFolder}
                  className="folderNameInput"
                  maxLength={MAX_FOLDER_NAME_LENGTH}
                  onChange={(event) => setNewName(event.target.value)}
                  placeholder={copy.newFolderPlaceholder}
                  ref={newNameRef}
                  value={newName}
                />
              ) : null}
            </div>
            {error ? <small className="folderDialogError" role="alert">{error}</small> : null}
            <div className="folderDialogActions">
              <button className="dialogCancelButton" onClick={() => setIsOpen(false)} type="button">{copy.cancel}</button>
              <button className="folderDialogSubmit" disabled={!canSubmit} type="submit">{pending ? copy.moving : copy.move}</button>
            </div>
          </form>
        </FolderDialog>
      ) : null}
    </>
  );
}

// "…" menu on a sidebar folder header, with Rename and Delete.
export function FeedFolderMenu({
  feedCount,
  folder,
  locale,
  onRenamed
}: {
  feedCount: number;
  folder: string;
  locale: SystemLanguage;
  onRenamed: (from: string, to: string) => void;
}) {
  const copy = pickLocale(locale, COPY);
  const titleId = useId();
  const [dialog, setDialog] = useState<"rename" | "delete" | null>(null);
  const [newName, setNewName] = useState(folder);
  const renameRef = useRef<HTMLInputElement>(null);
  const { error, pending, run, setError } = useFolderMutation(copy);

  useEffect(() => {
    if (dialog !== "rename") return;
    renameRef.current?.focus();
    renameRef.current?.select();
  }, [dialog]);

  function openDialog(next: "rename" | "delete") {
    setNewName(folder);
    setError(null);
    setDialog(next);
  }

  const trimmedName = newName.replace(/\s+/g, " ").trim();
  const canRename = !pending && Boolean(trimmedName) && trimmedName !== folder;

  async function rename(event: FormEvent) {
    event.preventDefault();
    if (!canRename) return;
    const renamed = await run(() => sendJson("/api/source-folders", "PATCH", { name: folder, newName: trimmedName }, copy.error));
    if (!renamed) return;
    onRenamed(folder, trimmedName);
    setDialog(null);
  }

  async function remove(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    const deleted = await run(() => sendJson("/api/source-folders", "DELETE", { name: folder }, copy.error));
    if (deleted) setDialog(null);
  }

  return (
    <>
      <ReaderMoreMenu className="feedCategoryMore" fixed label={copy.folderOptions(folder)}>
        <button className="readerMoreItem" data-close-menu onClick={() => openDialog("rename")} role="menuitem" type="button">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
          </svg>
          <span>{copy.rename}</span>
        </button>
        <div className="readerMoreDivider" role="separator" />
        <button className="readerMoreItem isDanger" data-close-menu onClick={() => openDialog("delete")} role="menuitem" type="button">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
          </svg>
          <span>{copy.delete}</span>
        </button>
      </ReaderMoreMenu>

      {dialog === "rename" ? (
        <FolderDialog labelledBy={titleId} onClose={() => setDialog(null)}>
          <h2 id={titleId}>{copy.renameTitle}</h2>
          <p>{copy.renameHint}</p>
          <form className="folderDialogForm" onSubmit={rename}>
            <input
              aria-label={copy.newFolderPlaceholder}
              className="folderNameInput"
              disabled={pending}
              maxLength={MAX_FOLDER_NAME_LENGTH}
              onChange={(event) => setNewName(event.target.value)}
              ref={renameRef}
              value={newName}
            />
            {error ? <small className="folderDialogError" role="alert">{error}</small> : null}
            <div className="folderDialogActions">
              <button className="dialogCancelButton" onClick={() => setDialog(null)} type="button">{copy.cancel}</button>
              <button className="folderDialogSubmit" disabled={!canRename} type="submit">{pending ? copy.saving : copy.save}</button>
            </div>
          </form>
        </FolderDialog>
      ) : null}

      {dialog === "delete" ? (
        <FolderDialog labelledBy={titleId} onClose={() => setDialog(null)}>
          <h2 id={titleId}>{copy.deleteTitle(folder)}</h2>
          <p>{copy.deleteMessage(feedCount)}</p>
          <form className="folderDialogForm" onSubmit={remove}>
            {error ? <small className="folderDialogError" role="alert">{error}</small> : null}
            <div className="folderDialogActions">
              <button className="dialogCancelButton" onClick={() => setDialog(null)} type="button">{copy.cancel}</button>
              <button className="folderDialogSubmit isDanger" disabled={pending} type="submit">{pending ? copy.deleting : copy.delete}</button>
            </div>
          </form>
        </FolderDialog>
      ) : null}
    </>
  );
}
