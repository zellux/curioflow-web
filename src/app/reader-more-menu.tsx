"use client";

import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";

type ReaderMoreMenuContextValue = {
  open: boolean;
  close: (returnFocus?: boolean) => void;
};

const ReaderMoreMenuContext = createContext<ReaderMoreMenuContextValue | null>(null);

export function useReaderMoreMenu() {
  return useContext(ReaderMoreMenuContext);
}

type ReaderMoreMenuProps = {
  children: ReactNode;
  className?: string;
  // Position the menu against the viewport so it is not clipped by a scrolling container
  // (for example the sidebar). Closes on scroll and resize.
  fixed?: boolean;
  label: string;
};

function MoreHorizontalIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="5" cy="12" r="1.75" />
      <circle cx="12" cy="12" r="1.75" />
      <circle cx="19" cy="12" r="1.75" />
    </svg>
  );
}

const MENU_GAP = 6;

export function ReaderMoreMenu({ children, className, fixed = false, label }: ReaderMoreMenuProps) {
  const [open, setOpen] = useState(false);
  const [alignStart, setAlignStart] = useState(false);
  const [fixedStyle, setFixedStyle] = useState<CSSProperties | undefined>(undefined);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const close = useCallback((returnFocus = false) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  const toggle = useCallback(() => {
    setOpen((current) => {
      const next = !current;
      if (next && triggerRef.current) {
        const rect = triggerRef.current.getBoundingClientRect();
        const nextAlignStart = rect.right < 248 && window.innerWidth - rect.left >= 220;
        setAlignStart(nextAlignStart);
        if (fixed) {
          const menuHeight = menuRef.current?.offsetHeight ?? 0;
          const fitsBelow = rect.bottom + MENU_GAP + menuHeight <= window.innerHeight;
          setFixedStyle({
            position: "fixed",
            top: fitsBelow ? rect.bottom + MENU_GAP : Math.max(MENU_GAP, rect.top - MENU_GAP - menuHeight),
            ...(nextAlignStart ? { left: rect.left, right: "auto" } : { left: "auto", right: window.innerWidth - rect.right })
          });
        }
      }
      return next;
    });
  }, [fixed]);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && event.target instanceof Node && !rootRef.current.contains(event.target)) {
        close();
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close(true);
        return;
      }

      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      const menu = menuRef.current;
      if (!menu) return;
      const items = Array.from(
        menu.querySelectorAll<HTMLElement>("a[href], button:not(:disabled)")
      );
      if (!items.length) return;

      event.preventDefault();
      const currentIndex = items.findIndex((item) => item === document.activeElement);
      const nextIndex = event.key === "ArrowDown"
        ? (currentIndex + 1) % items.length
        : (currentIndex <= 0 ? items.length - 1 : currentIndex - 1);
      items[nextIndex]?.focus();
    };

    // Unrelated scroll events fire on the page, so only close once the trigger has moved.
    const anchorTop = triggerRef.current?.getBoundingClientRect().top ?? 0;
    const onViewportChange = (event: Event) => {
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return;
      const top = triggerRef.current?.getBoundingClientRect().top ?? anchorTop;
      if (event.type === "resize" || Math.abs(top - anchorTop) > 1) close();
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    if (fixed) {
      window.addEventListener("scroll", onViewportChange, true);
      window.addEventListener("resize", onViewportChange);
    }
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("scroll", onViewportChange, true);
      window.removeEventListener("resize", onViewportChange);
    };
  }, [open, close, fixed]);

  const contextValue = useMemo(() => ({ open, close }), [open, close]);

  return (
    <ReaderMoreMenuContext.Provider value={contextValue}>
      <div
        className={className ? `readerMore ${className}` : "readerMore"}
        data-open={open ? "true" : undefined}
        ref={rootRef}
      >
        <button
          aria-controls={menuId}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-label={label}
          className="readerIconButton readerMoreTrigger"
          onClick={toggle}
          ref={triggerRef}
          title={label}
          type="button"
        >
          <MoreHorizontalIcon />
        </button>
        <div
          aria-hidden={!open}
          aria-label={label}
          className={`readerMoreMenu${open ? " isOpen" : ""}${alignStart ? " isAlignStart" : ""}`}
          id={menuId}
          inert={!open}
          onClick={(event) => {
            if (event.target instanceof Element && event.target.closest("a[href], [data-close-menu]")) {
              close();
            }
          }}
          ref={menuRef}
          role="menu"
          style={fixed ? fixedStyle : undefined}
        >
          {children}
        </div>
      </div>
    </ReaderMoreMenuContext.Provider>
  );
}
