"use client";

import Lenis from "lenis";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/** Eased wheel scrolling. Touch, keyboard and reduced-motion users keep native scrolling. */
export function SmoothScroll() {
  const ref = useRef<Lenis | null>(null);
  const path = usePathname();
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || !matchMedia("(pointer: fine)").matches) return;
    const lenis = new Lenis({ lerp: 0.12, autoRaf: true, prevent: (n) => !!n.closest("dialog") });
    ref.current = lenis;
    return () => { lenis.destroy(); ref.current = null; };
  }, []);
  useEffect(() => ref.current?.scrollTo(0, { immediate: true, force: true }), [path]);
  return null;
}
