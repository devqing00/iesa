"use client";

import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

const emptySubscribe = () => () => {};

export interface PortalTabItem<T extends string = string> {
  key: T;
  label: string;
}

interface StickyPortalTabsProps<T extends string> {
  tabs: PortalTabItem<T>[];
  activeTab: T;
  onChange: (key: T) => void;
  label?: string;
  accentColor?: string;
}

/**
 * Hero-embedded view switcher that strictly constrains mobile width (zero horizontal bleed)
 * and reveals a sleek sticky obsidian bar right below the navbar once scrolled past.
 */
export function StickyPortalTabs<T extends string>({
  tabs,
  activeTab,
  onChange,
  label = "Switch View",
  accentColor = "#F02B42",
}: StickyPortalTabsProps<T>) {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);
  const [navBottom, setNavBottom] = useState(44);
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  useEffect(() => {
    let raf = 0;
    const evaluate = () => {
      raf = 0;
      const el = sentinelRef.current;
      if (!el) return;
      const header = document.querySelector("header");
      const offset = header ? Math.round(header.getBoundingClientRect().height) : 44;
      setNavBottom(offset);
      const rect = el.getBoundingClientRect();
      // Sticky activates only when the bottom of the hero tab bar scrolls behind the navbar
      setStuck(rect.bottom <= offset + 12);
    };
    const onScroll = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(evaluate);
    };
    evaluate();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const handleSelect = (key: T) => {
    onChange(key);
  };

  return (
    <>
      {/* Sentinel placed right above the in-hero tab bar */}
      <div ref={sentinelRef} className="w-full min-w-0 max-w-5xl pt-3">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/45 mb-2 text-center">
          {label}
        </p>

        <div className="relative w-full min-w-0 max-w-full flex justify-center">
          {/* Dynamic fade masks on compact screens */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-7 bg-gradient-to-r from-[#070707] to-transparent z-10 md:hidden"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-7 bg-gradient-to-l from-[#070707] to-transparent z-10 md:hidden"
          />

          <div className="flex items-center gap-1 overflow-x-auto md:flex-wrap md:justify-center w-full md:w-auto max-w-full border border-white/25 bg-black/50 backdrop-blur-sm p-1 px-2 md:px-1 no-scrollbar">
            {tabs.map((t) => {
              const active = activeTab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => handleSelect(t.key)}
                  className="px-3 sm:px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-wider whitespace-nowrap shrink-0 transition-colors"
                  style={{
                    backgroundColor: active ? accentColor : "transparent",
                    color: active ? "#FFFFFF" : "rgba(255,255,255,0.72)",
                  }}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Floating sticky bar portaled to body so ancestor overflow/transforms never clip it */}
      {mounted &&
        createPortal(
          <div
            aria-hidden={!stuck}
            className={`fixed left-0 right-0 z-[40] bg-[#070707]/95 backdrop-blur-md border-b-2 border-[#070707] transition-opacity duration-150 ${
              stuck
                ? "opacity-100 pointer-events-auto"
                : "opacity-0 pointer-events-none"
            }`}
            style={{
              top: `${navBottom}px`,
              boxShadow: stuck ? "0 4px 18px rgba(0,0,0,0.28)" : undefined,
            }}
          >
            <div className="relative mx-auto max-w-7xl px-2 sm:px-6 lg:px-8 flex justify-center">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 w-7 bg-gradient-to-r from-[#070707] to-transparent z-10 md:hidden"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 w-7 bg-gradient-to-l from-[#070707] to-transparent z-10 md:hidden"
              />
              <div className="flex items-center gap-1 overflow-x-auto max-w-full py-1.5 px-2 no-scrollbar">
                {tabs.map((t) => {
                  const active = activeTab === t.key;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => handleSelect(t.key)}
                      className="px-3 sm:px-3.5 py-1.5 font-mono text-[10px] sm:text-[11px] font-bold uppercase tracking-wider whitespace-nowrap shrink-0 transition-colors"
                      style={{
                        backgroundColor: active ? accentColor : "transparent",
                        color: active ? "#FFFFFF" : "rgba(255,255,255,0.68)",
                      }}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
