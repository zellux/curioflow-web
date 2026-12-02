"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { sortedFolderNames } from "@/app/feed-folders";
import { pickLocale, type SystemLanguage } from "@/app/i18n";
import { ReaderMoreMenu } from "@/app/reader-more-menu";

const MAX_FOLDER_NAME_LENGTH = 80;

const COPY = {
  en: {
    dragFeed: (name: string) => `Reorder ${name}. Drag, or use the arrow keys.`,
    dragFolder: (name: string) => `Reorder folder ${name}. Drag, or use the arrow keys.`,
    dropHere: "Drag feeds here",
    folderExists: "A folder with this name already exists.",
    movedTo: (name: string, folder: string, position: number) => `${name} moved to ${folder}, position ${position}.`,
    folderMoved: (name: string, position: number) => `Folder ${name} moved to position ${position}.`,
    manageTitle: "Manage folders",
    manageHint: "Drag the handles to reorder feeds and folders, or drop a feed into another folder. Changes save right away.",
    renameShort: "Rename",
    deleteShort: "Delete",
    deleteInline: "Its feeds move to the top level.",
    feedCount: (count: number) => `${count} ${count === 1 ? "feed" : "feeds"}`,
    noFeeds: "No RSS feeds yet.",
    done: "Done",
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
    dragFeed: (name: string) => `调整“${name}”的位置：拖动，或使用方向键。`,
    dragFolder: (name: string) => `调整文件夹“${name}”的位置：拖动，或使用方向键。`,
    dropHere: "把订阅源拖到这里",
    folderExists: "已有同名文件夹。",
    movedTo: (name: string, folder: string, position: number) => `“${name}”已移到“${folder}”第 ${position} 位。`,
    folderMoved: (name: string, position: number) => `文件夹“${name}”已移到第 ${position} 位。`,
    manageTitle: "管理文件夹",
    manageHint: "拖动手柄可以给订阅源和文件夹排序，也可以把订阅源拖进别的文件夹。改动会立即保存。",
    renameShort: "重命名",
    deleteShort: "删除",
    deleteInline: "其中的订阅源会移到最上层。",
    feedCount: (count: number) => `${count} 个订阅源`,
    noFeeds: "还没有 RSS 订阅源。",
    done: "完成",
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
    dragFeed: (name: string) => `調整「${name}」的位置：拖動，或使用方向鍵。`,
    dragFolder: (name: string) => `調整資料夾「${name}」的位置：拖動，或使用方向鍵。`,
    dropHere: "把訂閱來源拖到這裡",
    folderExists: "已有同名資料夾。",
    movedTo: (name: string, folder: string, position: number) => `「${name}」已移到「${folder}」第 ${position} 位。`,
    folderMoved: (name: string, position: number) => `資料夾「${name}」已移到第 ${position} 位。`,
    manageTitle: "管理資料夾",
    manageHint: "拖動把手可以為訂閱來源和資料夾排序，也可以把訂閱來源拖進其他資料夾。變更會立即儲存。",
    renameShort: "重新命名",
    deleteShort: "刪除",
    deleteInline: "其中的訂閱來源會移到最上層。",
    feedCount: (count: number) => `${count} 個訂閱來源`,
    noFeeds: "還沒有 RSS 訂閱來源。",
    done: "完成",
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
    dragFeed: (name: string) => `「${name}」を並べ替え：ドラッグするか矢印キーを使います。`,
    dragFolder: (name: string) => `フォルダ「${name}」を並べ替え：ドラッグするか矢印キーを使います。`,
    dropHere: "ここにフィードをドラッグ",
    folderExists: "同じ名前のフォルダがすでにあります。",
    movedTo: (name: string, folder: string, position: number) => `「${name}」を「${folder}」の ${position} 番目に移動しました。`,
    folderMoved: (name: string, position: number) => `フォルダ「${name}」を ${position} 番目に移動しました。`,
    manageTitle: "フォルダを管理",
    manageHint: "ハンドルをドラッグしてフィードやフォルダを並べ替えたり、フィードを別のフォルダへ移動できます。変更はすぐに保存されます。",
    renameShort: "名前を変更",
    deleteShort: "削除",
    deleteInline: "中のフィードは最上位に移動します。",
    feedCount: (count: number) => `${count} 件のフィード`,
    noFeeds: "RSS フィードはまだありません。",
    done: "完了",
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
    dragFeed: (name: string) => `“${name}” 순서 변경: 끌거나 화살표 키를 사용하세요.`,
    dragFolder: (name: string) => `“${name}” 폴더 순서 변경: 끌거나 화살표 키를 사용하세요.`,
    dropHere: "여기로 피드를 끌어 놓으세요",
    folderExists: "같은 이름의 폴더가 이미 있습니다.",
    movedTo: (name: string, folder: string, position: number) => `“${name}”을(를) “${folder}”의 ${position}번째로 옮겼습니다.`,
    folderMoved: (name: string, position: number) => `“${name}” 폴더를 ${position}번째로 옮겼습니다.`,
    manageTitle: "폴더 관리",
    manageHint: "핸들을 끌어 피드와 폴더 순서를 바꾸거나 피드를 다른 폴더로 옮길 수 있습니다. 변경 사항은 바로 저장됩니다.",
    renameShort: "이름 변경",
    deleteShort: "삭제",
    deleteInline: "안의 피드는 최상위로 이동합니다.",
    feedCount: (count: number) => `피드 ${count}개`,
    noFeeds: "아직 RSS 피드가 없습니다.",
    done: "완료",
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

async function sendJson(url: string, method: "PATCH" | "PUT" | "DELETE", body: unknown, fallback: string) {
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

function FolderDialog({ children, className, labelledBy, onClose }: { children: ReactNode; className?: string; labelledBy: string; onClose: () => void }) {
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
      <section className={`confirmDialogPanel folderDialogPanel${className ? ` ${className}` : ""}`}>{children}</section>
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

type ManagedFeed = { id: string; name: string; category: string | null; folderPosition?: number | null };
type FolderGroup = { name: string; feeds: ManagedFeed[] };
type Layout = { root: ManagedFeed[]; folders: FolderGroup[] };
type DragItem = { kind: "feed"; id: string; label: string } | { kind: "folder"; name: string; label: string };
// `folder: null` is the top level.
type DropTarget = { kind: "feed"; folder: string | null; index: number } | { kind: "folder"; index: number };

function layoutFromFeeds(feeds: ManagedFeed[]): Layout {
  return {
    root: feeds.filter((feed) => !feed.category),
    folders: sortedFolderNames(feeds).map((name) => ({ name, feeds: feeds.filter((feed) => feed.category === name) }))
  };
}

function feedsSignature(feeds: ManagedFeed[]) {
  return feeds.map((feed) => [feed.id, feed.name, feed.category ?? "", feed.folderPosition ?? ""].join("\u0000")).join("\u0001");
}

function groupFeeds(layout: Layout, folder: string | null) {
  return folder === null ? layout.root : layout.folders.find((group) => group.name === folder)?.feeds ?? [];
}

function withGroupFeeds(layout: Layout, folder: string | null, feeds: ManagedFeed[]): Layout {
  return folder === null
    ? { ...layout, root: feeds }
    : { ...layout, folders: layout.folders.map((group) => group.name === folder ? { ...group, feeds } : group) };
}

function locateFeed(layout: Layout, id: string) {
  const rootIndex = layout.root.findIndex((feed) => feed.id === id);
  if (rootIndex !== -1) return { folder: null as string | null, index: rootIndex };
  for (const group of layout.folders) {
    const index = group.feeds.findIndex((feed) => feed.id === id);
    if (index !== -1) return { folder: group.name as string | null, index };
  }
  return null;
}

// Move a feed to `index` in the target group, where `index` counts positions in the target
// group as it was before the move (so dropping "after itself" is a no-op).
function moveFeed(layout: Layout, id: string, folder: string | null, index: number): Layout {
  const from = locateFeed(layout, id);
  if (!from) return layout;
  const feed = groupFeeds(layout, from.folder)[from.index];
  let next = withGroupFeeds(layout, from.folder, groupFeeds(layout, from.folder).filter((item) => item.id !== id));
  const target = [...groupFeeds(next, folder)];
  const insertAt = from.folder === folder && from.index < index ? index - 1 : index;
  target.splice(Math.max(0, Math.min(insertAt, target.length)), 0, { ...feed, category: folder });
  next = withGroupFeeds(next, folder, target);
  return next;
}

function moveFolder(layout: Layout, name: string, index: number): Layout {
  const fromIndex = layout.folders.findIndex((group) => group.name === name);
  if (fromIndex === -1) return layout;
  const folders = [...layout.folders];
  const [group] = folders.splice(fromIndex, 1);
  folders.splice(Math.max(0, Math.min(fromIndex < index ? index - 1 : index, folders.length)), 0, group);
  return { ...layout, folders };
}

function sameLayout(a: Layout, b: Layout) {
  const key = (layout: Layout) => JSON.stringify([layout.root.map((feed) => feed.id), layout.folders.map((group) => [group.name, group.feeds.map((feed) => feed.id)])]);
  return key(a) === key(b);
}

function DragHandleIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="9" cy="6" r="1.6" /><circle cx="15" cy="6" r="1.6" />
      <circle cx="9" cy="12" r="1.6" /><circle cx="15" cy="12" r="1.6" />
      <circle cx="9" cy="18" r="1.6" /><circle cx="15" cy="18" r="1.6" />
    </svg>
  );
}

// "Manage folders" button on the Subscriptions page. The panel lists every feed grouped by
// folder; drag handles reorder feeds and folders and move feeds between folders.
export function ManageFoldersButton({ feeds, locale }: { feeds: ManagedFeed[]; locale: SystemLanguage }) {
  const copy = pickLocale(locale, COPY);
  const router = useRouter();
  const titleId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [layout, setLayout] = useState(() => layoutFromFeeds(feeds));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [renaming, setRenaming] = useState<{ folder: string; value: string } | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState<string | null>(null);
  const [creating, setCreating] = useState<string | null>(null);
  const [drag, setDrag] = useState<DragItem | null>(null);
  const [drop, setDrop] = useState<DropTarget | null>(null);
  const [ghost, setGhost] = useState<{ x: number; y: number } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const dropRef = useRef<DropTarget | null>(null);
  const signature = feedsSignature(feeds);

  // Resync from the server after a refresh, keeping empty folders created in this panel.
  useEffect(() => {
    setLayout((current) => {
      const next = layoutFromFeeds(feeds);
      const known = new Set(next.folders.map((group) => group.name));
      const folders = [...next.folders];
      current.folders.forEach((group, index) => {
        if (group.feeds.length === 0 && !known.has(group.name)) folders.splice(Math.min(index, folders.length), 0, group);
      });
      return { ...next, folders };
    });
    // `feeds` is rebuilt on every server render; only resync when its contents change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  function open() {
    setLayout(layoutFromFeeds(feeds));
    setError(null);
    setRenaming(null);
    setConfirmingDelete(null);
    setCreating(null);
    setIsOpen(true);
  }

  async function run(request: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await request();
      router.refresh();
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.error);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function commitLayout(next: Layout, message: string) {
    const previous = layout;
    if (sameLayout(previous, next)) return;
    setLayout(next);
    setAnnouncement(message);
    const saved = await run(() => sendJson("/api/source-folders", "PUT", {
      root: next.root.map((feed) => feed.id),
      folders: next.folders.map((group) => ({ name: group.name, feeds: group.feeds.map((feed) => feed.id) }))
    }, copy.error));
    if (!saved) setLayout(previous);
  }

  function feedMessage(next: Layout, id: string) {
    const at = locateFeed(next, id);
    const feed = at ? groupFeeds(next, at.folder)[at.index] : null;
    return feed && at ? copy.movedTo(feed.name, at.folder ?? copy.noFolder, at.index + 1) : "";
  }

  // ---- Pointer dragging -------------------------------------------------------------
  function dropTargetAt(item: DragItem, x: number, y: number): DropTarget | null {
    const element = document.elementFromPoint(x, y);
    if (!element || !listRef.current?.contains(element)) return null;
    if (item.kind === "folder") {
      const groups = Array.from(listRef.current.querySelectorAll<HTMLElement>("[data-folder-group]"));
      for (let index = 0; index < groups.length; index += 1) {
        const rect = groups[index].getBoundingClientRect();
        if (y < rect.top + rect.height / 2) return { kind: "folder", index };
      }
      return { kind: "folder", index: groups.length };
    }
    const groupElement = element.closest<HTMLElement>("[data-group]");
    if (!groupElement) return null;
    const folder = groupElement.dataset.group === "" ? null : groupElement.dataset.group ?? null;
    const row = element.closest<HTMLElement>("[data-feed-row]");
    if (row) {
      const index = Number(row.dataset.index);
      const rect = row.getBoundingClientRect();
      return { kind: "feed", folder, index: y < rect.top + rect.height / 2 ? index : index + 1 };
    }
    // Over a folder header: drop at the top of that folder. Elsewhere in the group: at the end.
    if (element.closest("[data-group-header]")) return { kind: "feed", folder, index: 0 };
    return { kind: "feed", folder, index: groupFeeds(layout, folder).length };
  }

  function autoScroll(y: number) {
    const list = listRef.current;
    if (!list) return;
    const rect = list.getBoundingClientRect();
    if (y < rect.top + 36) list.scrollTop -= 14;
    else if (y > rect.bottom - 36) list.scrollTop += 14;
  }

  function startDrag(event: React.PointerEvent<HTMLButtonElement>, item: DragItem) {
    if (busy || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag(item);
    setGhost({ x: event.clientX, y: event.clientY });
    dropRef.current = null;
    setDrop(null);
  }

  function moveDrag(event: React.PointerEvent<HTMLButtonElement>) {
    if (!drag) return;
    setGhost({ x: event.clientX, y: event.clientY });
    autoScroll(event.clientY);
    const target = dropTargetAt(drag, event.clientX, event.clientY);
    dropRef.current = target;
    setDrop(target);
  }

  function endDrag(commit: boolean) {
    const item = drag;
    const target = dropRef.current;
    setDrag(null);
    setDrop(null);
    setGhost(null);
    dropRef.current = null;
    if (!commit || !item || !target) return;
    if (item.kind === "feed" && target.kind === "feed") {
      const next = moveFeed(layout, item.id, target.folder, target.index);
      void commitLayout(next, feedMessage(next, item.id));
    } else if (item.kind === "folder" && target.kind === "folder") {
      const next = moveFolder(layout, item.name, target.index);
      void commitLayout(next, copy.folderMoved(item.name, next.folders.findIndex((group) => group.name === item.name) + 1));
    }
  }

  useEffect(() => {
    if (!drag) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      endDrag(false);
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  });

  // ---- Keyboard reordering ----------------------------------------------------------
  function keyboardMoveFeed(event: React.KeyboardEvent, id: string) {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const at = locateFeed(layout, id);
    if (!at || busy) return;
    const groups: Array<string | null> = [null, ...layout.folders.map((group) => group.name)];
    const groupIndex = groups.indexOf(at.folder);
    const size = groupFeeds(layout, at.folder).length;
    let next: Layout;
    if (event.key === "ArrowUp") {
      if (at.index > 0) next = moveFeed(layout, id, at.folder, at.index - 1);
      else if (groupIndex > 0) next = moveFeed(layout, id, groups[groupIndex - 1], groupFeeds(layout, groups[groupIndex - 1]).length);
      else return;
    } else {
      if (at.index < size - 1) next = moveFeed(layout, id, at.folder, at.index + 2);
      else if (groupIndex < groups.length - 1) next = moveFeed(layout, id, groups[groupIndex + 1], 0);
      else return;
    }
    void commitLayout(next, feedMessage(next, id));
    requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>(`[data-handle-feed="${CSS.escape(id)}"]`)?.focus());
  }

  function keyboardMoveFolder(event: React.KeyboardEvent, name: string) {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const index = layout.folders.findIndex((group) => group.name === name);
    if (index === -1 || busy) return;
    const target = event.key === "ArrowUp" ? index - 1 : index + 2;
    if (target < 0 || target > layout.folders.length) return;
    const next = moveFolder(layout, name, target);
    void commitLayout(next, copy.folderMoved(name, next.folders.findIndex((group) => group.name === name) + 1));
    requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>(`[data-handle-folder="${CSS.escape(name)}"]`)?.focus());
  }

  // ---- Folder actions ---------------------------------------------------------------
  function folderExists(name: string, except?: string) {
    return layout.folders.some((group) => group.name === name && group.name !== except);
  }

  function createFolder(event: FormEvent) {
    event.preventDefault();
    const name = (creating ?? "").replace(/\s+/g, " ").trim();
    if (!name) return;
    if (folderExists(name)) {
      setError(copy.folderExists);
      return;
    }
    setError(null);
    setLayout((current) => ({ ...current, folders: [{ name, feeds: [] }, ...current.folders] }));
    setCreating(null);
  }

  async function renameFolder(event: FormEvent) {
    event.preventDefault();
    if (!renaming) return;
    const from = renaming.folder;
    const to = renaming.value.replace(/\s+/g, " ").trim();
    if (!to || to === from) {
      setRenaming(null);
      return;
    }
    const group = layout.folders.find((item) => item.name === from);
    const merge = folderExists(to, from);
    const apply = (current: Layout): Layout => {
      const moving = current.folders.find((item) => item.name === from)?.feeds ?? [];
      const folders = merge
        ? current.folders
          .filter((item) => item.name !== from)
          .map((item) => item.name === to ? { ...item, feeds: [...item.feeds, ...moving.map((feed) => ({ ...feed, category: to }))] } : item)
        : current.folders.map((item) => item.name === from ? { name: to, feeds: item.feeds.map((feed) => ({ ...feed, category: to })) } : item);
      return { ...current, folders };
    };
    if (!group?.feeds.length) {
      setLayout(apply);
      setRenaming(null);
      return;
    }
    const renamed = await run(() => sendJson("/api/source-folders", "PATCH", { name: from, newName: to }, copy.error));
    if (!renamed) return;
    setLayout(apply);
    setRenaming(null);
  }

  async function deleteFolder(name: string) {
    const group = layout.folders.find((item) => item.name === name);
    const apply = (current: Layout): Layout => ({
      root: [...current.root, ...(current.folders.find((item) => item.name === name)?.feeds ?? []).map((feed) => ({ ...feed, category: null }))],
      folders: current.folders.filter((item) => item.name !== name)
    });
    if (group?.feeds.length) {
      const deleted = await run(() => sendJson("/api/source-folders", "DELETE", { name }, copy.error));
      if (!deleted) return;
    }
    setLayout(apply);
    setConfirmingDelete(null);
  }

  function cancelOnEscape(event: React.KeyboardEvent, cancel: () => void) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    cancel();
  }

  // ---- Rendering --------------------------------------------------------------------
  const dragging = drag !== null;
  const draggedFeedId = drag?.kind === "feed" ? drag.id : null;
  const draggedFolder = drag?.kind === "folder" ? drag.name : null;

  function renderFeeds(folder: string | null, groupFeedsList: ManagedFeed[]) {
    const indicatorAt = drop?.kind === "feed" && drop.folder === folder ? drop.index : -1;
    return (
      <ul>
        {groupFeedsList.map((feed, index) => (
          <li
            className={`manageFolderFeed${draggedFeedId === feed.id ? " isDragging" : ""}${indicatorAt === index ? " isDropBefore" : ""}${indicatorAt === index + 1 && index === groupFeedsList.length - 1 ? " isDropAfter" : ""}`}
            data-feed-row
            data-index={index}
            key={feed.id}
          >
            <button
              aria-label={copy.dragFeed(feed.name)}
              className="manageDragHandle"
              data-handle-feed={feed.id}
              onKeyDown={(event) => keyboardMoveFeed(event, feed.id)}
              onPointerCancel={() => endDrag(false)}
              onPointerUp={() => endDrag(true)}
              onPointerDown={(event) => startDrag(event, { kind: "feed", id: feed.id, label: feed.name })}
              onPointerMove={moveDrag}
              title={copy.dragFeed(feed.name)}
              type="button"
            >
              <DragHandleIcon />
            </button>
            <span className="manageFolderFeedName" title={feed.name}>{feed.name}</span>
          </li>
        ))}
        {groupFeedsList.length === 0 ? (
          <li className={`manageFolderEmptyDrop${indicatorAt === 0 ? " isActive" : ""}`}>{copy.dropHere}</li>
        ) : null}
      </ul>
    );
  }

  const folderIndicatorAt = drop?.kind === "folder" ? drop.index : -1;

  return (
    <>
      <button className="subtleActionButton manageFoldersButton" onClick={open} type="button">
        <FolderIcon />
        <span>{copy.manageTitle}</span>
      </button>
      {isOpen ? (
        <FolderDialog className={`manageFoldersPanel${dragging ? " isDraggingAny" : ""}`} labelledBy={titleId} onClose={() => setIsOpen(false)}>
          <div className="manageFoldersTop">
            <h2 id={titleId}>{copy.manageTitle}</h2>
            {creating === null ? (
              <button className="manageFolderAction" disabled={busy || dragging} onClick={() => setCreating("")} type="button">
                + {copy.newFolder}
              </button>
            ) : null}
          </div>
          <p>{copy.manageHint}</p>
          {creating !== null ? (
            <form className="manageFolderInlineForm manageFolderCreate" onSubmit={createFolder}>
              <input
                aria-label={copy.newFolder}
                autoFocus
                className="folderNameInput"
                maxLength={MAX_FOLDER_NAME_LENGTH}
                onChange={(event) => setCreating(event.target.value)}
                onKeyDown={(event) => cancelOnEscape(event, () => setCreating(null))}
                placeholder={copy.newFolderPlaceholder}
                value={creating}
              />
              <button className="manageFolderAction isPrimary" disabled={!creating.trim()} type="submit">{copy.newFolder}</button>
              <button className="manageFolderAction" onClick={() => setCreating(null)} type="button">{copy.cancel}</button>
            </form>
          ) : null}
          {error ? <small className="folderDialogError" role="alert">{error}</small> : null}
          <div className="manageFolderList" ref={listRef}>
            {(layout.root.length > 0 || layout.folders.length > 0) ? (
              <section className={`manageFolderGroup isRoot${drop?.kind === "feed" && drop.folder === null ? " isDropTarget" : ""}`} data-group="">
                <header className="manageFolderHeader" data-group-header>
                  <div className="manageFolderTitle">
                    <strong>{copy.noFolder}</strong>
                    <small>{copy.feedCount(layout.root.length)}</small>
                  </div>
                </header>
                {renderFeeds(null, layout.root)}
              </section>
            ) : (
              <p className="manageFolderEmpty">{copy.noFeeds}</p>
            )}
            {layout.folders.map((group, folderIndex) => (
              <section
                className={`manageFolderGroup${draggedFolder === group.name ? " isDragging" : ""}${drop?.kind === "feed" && drop.folder === group.name ? " isDropTarget" : ""}${folderIndicatorAt === folderIndex ? " isDropBefore" : ""}${folderIndicatorAt === folderIndex + 1 && folderIndex === layout.folders.length - 1 ? " isDropAfter" : ""}`}
                data-folder-group
                data-group={group.name}
                key={group.name}
              >
                <header className="manageFolderHeader" data-group-header>
                  {renaming?.folder === group.name ? (
                    <form className="manageFolderInlineForm" onSubmit={renameFolder}>
                      <input
                        aria-label={copy.renameTitle}
                        autoFocus
                        className="folderNameInput"
                        disabled={busy}
                        maxLength={MAX_FOLDER_NAME_LENGTH}
                        onChange={(event) => setRenaming({ folder: renaming.folder, value: event.target.value })}
                        onKeyDown={(event) => cancelOnEscape(event, () => setRenaming(null))}
                        value={renaming.value}
                      />
                      <button className="manageFolderAction isPrimary" disabled={busy || !renaming.value.trim()} type="submit">
                        {busy ? copy.saving : copy.save}
                      </button>
                      <button className="manageFolderAction" disabled={busy} onClick={() => setRenaming(null)} type="button">{copy.cancel}</button>
                    </form>
                  ) : (
                    <>
                      <div className="manageFolderTitle">
                        <button
                          aria-label={copy.dragFolder(group.name)}
                          className="manageDragHandle"
                          data-handle-folder={group.name}
                          onKeyDown={(event) => keyboardMoveFolder(event, group.name)}
                          onPointerCancel={() => endDrag(false)}
                          onPointerUp={() => endDrag(true)}
                          onPointerDown={(event) => startDrag(event, { kind: "folder", name: group.name, label: group.name })}
                          onPointerMove={moveDrag}
                          title={copy.dragFolder(group.name)}
                          type="button"
                        >
                          <DragHandleIcon />
                        </button>
                        <FolderIcon />
                        <strong>{group.name}</strong>
                        <small>{copy.feedCount(group.feeds.length)}</small>
                      </div>
                      {confirmingDelete === group.name ? (
                        <div className="manageFolderActions isConfirming">
                          <span>{copy.deleteInline}</span>
                          <button className="manageFolderAction isDanger" disabled={busy} onClick={() => void deleteFolder(group.name)} type="button">
                            {busy ? copy.deleting : copy.deleteShort}
                          </button>
                          <button className="manageFolderAction" disabled={busy} onClick={() => setConfirmingDelete(null)} type="button">{copy.cancel}</button>
                        </div>
                      ) : (
                        <div className="manageFolderActions">
                          <button
                            className="manageFolderAction"
                            disabled={busy || dragging}
                            onClick={() => {
                              setConfirmingDelete(null);
                              setRenaming({ folder: group.name, value: group.name });
                            }}
                            type="button"
                          >{copy.renameShort}</button>
                          <button
                            className="manageFolderAction isDangerText"
                            disabled={busy || dragging}
                            onClick={() => {
                              setRenaming(null);
                              setConfirmingDelete(group.name);
                            }}
                            type="button"
                          >{copy.deleteShort}</button>
                        </div>
                      )}
                    </>
                  )}
                </header>
                {renderFeeds(group.name, group.feeds)}
              </section>
            ))}
          </div>
          <div className="srOnly" aria-live="polite">{announcement}</div>
          <div className="folderDialogActions manageFoldersFooter">
            <button className="folderDialogSubmit" onClick={() => setIsOpen(false)} type="button">{copy.done}</button>
          </div>
          {drag && ghost ? (
            <div className="manageDragGhost" style={{ left: ghost.x + 12, top: ghost.y + 8 }}>
              {drag.kind === "folder" ? <FolderIcon /> : null}
              <span>{drag.label}</span>
            </div>
          ) : null}
        </FolderDialog>
      ) : null}
    </>
  );
}
