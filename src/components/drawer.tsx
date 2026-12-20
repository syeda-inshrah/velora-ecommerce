"use client";

import { useEffect, useRef } from "react";

/** Modal side panel on the native dialog element, which provides the focus trap and Escape. */
export function Drawer({ open, onClose, title, className = "", headerExtra, children }: { open: boolean; onClose: () => void; title: string; className?: string; headerExtra?: React.ReactNode; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const from = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      from.current = document.activeElement as HTMLElement | null;
      d.showModal();
    } else if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={`drawer ${className}`}
      aria-label={title}
      onClose={() => { onClose(); from.current?.focus({ preventScroll: true }); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="drawer-in">
        <header className="drawer-head">
          <h2>{title}</h2>
          {headerExtra}
          <button type="button" className="link-btn" onClick={onClose}>Close</button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
