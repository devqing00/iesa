"use client";

import { useEffect } from "react";

let activeLocks = 0;
let prevHtmlOverflow = "";
let prevBodyOverflow = "";

function applyLock(locked: boolean) {
  if (typeof document === "undefined") return;
  const html = document.documentElement;
  const body = document.body;

  if (locked) {
    if (activeLocks === 0) {
      prevHtmlOverflow = html.style.overflow;
      prevBodyOverflow = body.style.overflow;
      html.style.overflow = "hidden";
      body.style.overflow = "hidden";
      html.dataset.scrollLocked = "true";
      window.dispatchEvent(new CustomEvent("iesa:scroll-lock", { detail: { locked: true } }));
    }
    activeLocks += 1;
  } else {
    activeLocks = Math.max(0, activeLocks - 1);
    if (activeLocks === 0) {
      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
      delete html.dataset.scrollLocked;
      window.dispatchEvent(new CustomEvent("iesa:scroll-lock", { detail: { locked: false } }));
    }
  }
}

/**
 * Ref-counted background scroll lock that halts both native scrolling
 * and Lenis smooth scrolling while a dropdown, drawer, or dock is open.
 */
export function useScrollLock(locked: boolean) {
  useEffect(() => {
    if (!locked) return;
    applyLock(true);
    return () => applyLock(false);
  }, [locked]);
}
