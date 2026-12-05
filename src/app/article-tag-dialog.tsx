"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";

export function ArticleTagDialog({ title, children, close, busy }: {
  title: string; children: ReactNode; close: () => void; busy: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => element.close();
  }, []);
  return <dialog className="articleTagDialog" aria-labelledby={id} ref={dialog} onCancel={event => {
    event.preventDefault();
    if (!busy) close();
  }}>
    <h2 id={id}>{title}</h2>
    {children}
  </dialog>;
}
