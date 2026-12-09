"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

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
  // Portal to <body>: the tag button lives inside containers such as the feed card's
  // hover action bar, whose `pointer-events: none` and `form { display: inline-flex }`
  // rules would otherwise be inherited by the modal (unclickable Cancel, one-row layout).
  return createPortal(<dialog className="articleTagDialog" aria-labelledby={id} ref={dialog} onCancel={event => {
    event.preventDefault();
    if (!busy) close();
  }}>
    <h2 id={id}>{title}</h2>
    {children}
  </dialog>, document.body);
}
