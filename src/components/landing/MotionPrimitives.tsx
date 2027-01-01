"use client";

import React, { useEffect, useRef, useState } from "react";
import { useFestive } from "@/context/FestiveContext";
import Link from "next/link";
import Lenis from "lenis";

/* ─── SmoothScrollController: Official Lenis 60/120fps inertial scroller (no CSS scroll-behavior drag) ─── */
export function SmoothScrollController() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const root = document.documentElement;
    const prevScrollBehavior = root.style.scrollBehavior;
    root.style.scrollBehavior = "auto";

    const lenis = new Lenis({
      lerp: 0.088,
      smoothWheel: true,
      wheelMultiplier: 1.0,
      touchMultiplier: 1.4,
      prevent: (node) =>
        Boolean(node.closest("[role='dialog'], [data-lenis-prevent]")),
    });

    let rafId = 0;
    let hidden = document.visibilityState === "hidden";
    const onScrollTop = () => lenis.scrollTo(0, { duration: 1.05 });
    const onScrollLock = (e: Event) => {
      const locked = Boolean((e as CustomEvent<{ locked?: boolean }>).detail?.locked);
      if (locked) {
        lenis.stop();
      } else {
        lenis.start();
      }
    };
    window.addEventListener("iesa:scroll-top", onScrollTop);
    window.addEventListener("iesa:scroll-lock", onScrollLock);

    const raf = (time: number) => {
      if (hidden) {
        rafId = 0;
        return;
      }
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    };
    const onVis = () => {
      hidden = document.visibilityState === "hidden";
      if (!hidden && !rafId) {
        rafId = requestAnimationFrame(raf);
      }
    };
    document.addEventListener("visibilitychange", onVis);
    if (!hidden) rafId = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("iesa:scroll-top", onScrollTop);
      window.removeEventListener("iesa:scroll-lock", onScrollLock);
      lenis.destroy();
      root.style.scrollBehavior = prevScrollBehavior;
    };
  }, []);

  return null;
}

/* ─── PreloaderCurtain: Choreographed engineering screenplay intro + font readiness gate ─── */
export function PreloaderCurtain() {
  const { season } = useFestive();
  const preloaderAccent = season?.accent || "#F02B42";
  const [pct, setPct] = useState(0);
  const [phase, setPhase] = useState<"loading" | "lifted" | "gone">("loading");

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const id = requestAnimationFrame(() => setPhase("gone"));
      return () => cancelAnimationFrame(id);
    }

    let fontsDone = false;
    document.fonts.ready.then(() => {
      fontsDone = true;
    });

    const start = performance.now();
    let rafId = 0;
    const minDuration = 720;

    const tick = (now: number) => {
      const elapsed = now - start;
      const rawProgress = Math.min(1, elapsed / minDuration);
      const eased = 1 - Math.pow(1 - rawProgress, 3);
      const displayPct = fontsDone ? Math.round(eased * 100) : Math.min(92, Math.round(eased * 92));
      setPct(displayPct);

      if (rawProgress >= 1 && (fontsDone || elapsed > 1400)) {
        setPct(100);
        window.setTimeout(() => setPhase("lifted"), 110);
        window.setTimeout(() => setPhase("gone"), 860);
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  if (phase === "gone") return null;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-[10000] bg-[#070707] text-white flex flex-col items-center justify-center px-5 sm:px-10 py-6 pointer-events-none select-none overflow-hidden"
      style={{
        transform: phase === "lifted" ? "translate3d(0, -100%, 0)" : "translate3d(0, 0, 0)",
        transition: "transform 740ms cubic-bezier(0.77, 0, 0.175, 1)",
      }}
    >
      <div className="nd-film-grain pointer-events-none absolute inset-0 opacity-[0.07]" />
      <LinedGrid dark />

      {/* Center Rotating Orbital Caliper around IESAUI */}
      <div className="relative z-10 flex flex-col items-center justify-center">
        <div className="relative flex items-center justify-center">
          <svg
            viewBox="0 0 220 220"
            className="h-44 w-44 sm:h-56 sm:w-56 animate-[spin_10s_linear_infinite]"
          >
            <circle
              cx="110"
              cy="110"
              r="98"
              fill="none"
              stroke="rgba(255,255,255,0.12)"
              strokeWidth="1"
              strokeDasharray="6 6"
            />
            <circle
              cx="110"
              cy="110"
              r="76"
              fill="none"
              stroke={preloaderAccent}
              strokeWidth="1.5"
              strokeDasharray="110 380"
              strokeLinecap="round"
            />
          </svg>
          <span className="absolute nd-font-cal text-3xl sm:text-4xl tracking-[-0.04em] lowercase text-white">
            iesaui
          </span>
        </div>

        {/* Precision horizontal progress bar */}
        <div className="mt-8 w-52 sm:w-72 h-[2px] bg-white/15 overflow-hidden">
          <div
            className="h-full"
            style={{ width: `${pct}%`, backgroundColor: preloaderAccent, transition: "width 80ms linear" }}
          />
        </div>
      </div>
    </div>
  );
}

/* ─── BlurReveal: Neiden bottom blur-to-sharp entrance ─── */
export function BlurReveal({
  children,
  className = "",
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const id = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(id);
    }

    let rafId = 0;
    const checkVisible = () => {
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 900;
      if (rect.top < vh + 140 && rect.bottom > -80) {
        setVisible(true);
        observer.disconnect();
        window.removeEventListener("scroll", onScroll);
      }
    };

    const onScroll = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(checkVisible);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
            window.removeEventListener("scroll", onScroll);
            break;
          }
        }
      },
      { threshold: 0.01, rootMargin: "140px 0px 140px 0px" }
    );

    observer.observe(el);
    window.addEventListener("scroll", onScroll, { passive: true });
    rafId = requestAnimationFrame(checkVisible);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  return (
    <div
      ref={ref}
      data-visible={visible ? "true" : "false"}
      style={{ transitionDelay: `${delay}ms` }}
      className={`nd-blur-reveal ${className}`}
    >
      {children}
    </div>
  );
}

/* ─── ScrollWordReveal: Direct DOM-ref spring word-by-word scroll illumination (60fps zero React churn) ─── */
export function ScrollWordReveal({
  text,
  className = "",
  baseOpacity = 0.16,
}: {
  text: string;
  className?: string;
  baseOpacity?: number;
}) {
  const containerRef = useRef<HTMLParagraphElement>(null);
  const wordRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const words = text.split(/\s+/).filter(Boolean);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      wordRefs.current.forEach((w) => {
        if (w) w.style.opacity = "1";
      });
      return;
    }

    let currentP = 0;
    let rafId = 0;
    let inViewport = false;

    const step = () => {
      if (!inViewport) {
        rafId = 0;
        return;
      }
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 900;
      const start = vh * 0.9;
      const end = vh * 0.28;
      const targetP = Math.max(0, Math.min(1, (start - rect.top) / (start - end)));
      currentP += (targetP - currentP) * 0.18;

      wordRefs.current.forEach((span, idx) => {
        if (!span) return;
        const wordStart = (idx / words.length) * 0.85;
        const local = Math.max(0, Math.min(1, (currentP - wordStart) / 0.15));
        const op = baseOpacity + (1 - baseOpacity) * local;
        span.style.opacity = op.toFixed(3);
      });

      if (Math.abs(targetP - currentP) > 0.004) {
        rafId = requestAnimationFrame(step);
      } else {
        rafId = 0;
      }
    };

    const trigger = () => {
      if (inViewport && !rafId) rafId = requestAnimationFrame(step);
    };

    const io = new IntersectionObserver(
      (entries) => {
        inViewport = entries[0]?.isIntersecting ?? false;
        if (inViewport) trigger();
      },
      { rootMargin: "200px 0px" }
    );
    io.observe(el);

    window.addEventListener("scroll", trigger, { passive: true });
    window.addEventListener("resize", trigger, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      io.disconnect();
      window.removeEventListener("scroll", trigger);
      window.removeEventListener("resize", trigger);
    };
  }, [baseOpacity, words.length]);

  return (
    <p ref={containerRef} className={className}>
      {words.map((word, idx) => (
        <span
          key={idx}
          ref={(node) => {
            wordRefs.current[idx] = node;
          }}
          style={{ opacity: baseOpacity }}
        >
          {word}
          {idx < words.length - 1 ? " " : ""}
        </span>
      ))}
    </p>
  );
}

/* ─── Shared Batched Parallax Coordinator: single scroll/rAF loop, zero layout thrashing ─── */
interface ParallaxEntry {
  el: HTMLDivElement;
  speed: number;
  curOffset: number;
  lastWritten: number;
  visible: boolean;
}

const parallaxEntries = new Set<ParallaxEntry>();
let parallaxRafId = 0;
let parallaxListenersBound = false;
let parallaxIO: IntersectionObserver | null = null;

function stepAllParallax() {
  parallaxRafId = 0;
  const vh = window.innerHeight || 900;
  const isMobile = window.innerWidth < 640;
  const speedScale = isMobile ? 0.55 : 1;
  const lerpFactor = isMobile ? 0.24 : 0.18;

  // Phase 1: BATCH ALL DOM READS (zero interleaved forced reflows)
  const updates: { entry: ParallaxEntry; target: number }[] = [];
  for (const entry of parallaxEntries) {
    if (!entry.visible) continue;
    const rect = entry.el.getBoundingClientRect();
    const effectiveSpeed = entry.speed * speedScale;
    const center = rect.top + rect.height * 0.5;
    const norm = (center - vh * 0.5) / vh;
    const target = Math.max(-effectiveSpeed, Math.min(effectiveSpeed, norm * effectiveSpeed));
    updates.push({ entry, target });
  }

  // Phase 2: BATCH ALL DOM WRITES
  let needsAnotherFrame = false;
  for (const { entry, target } of updates) {
    const next = entry.curOffset + (target - entry.curOffset) * lerpFactor;
    entry.curOffset = next;
    if (Math.abs(next - entry.lastWritten) >= 0.2) {
      entry.lastWritten = next;
      entry.el.style.transform = `translate3d(0, ${next.toFixed(1)}px, 0)`;
    }
    if (Math.abs(target - next) > 0.25) {
      needsAnotherFrame = true;
    }
  }

  if (needsAnotherFrame) {
    parallaxRafId = requestAnimationFrame(stepAllParallax);
  }
}

function scheduleParallaxFrame() {
  if (!parallaxRafId && parallaxEntries.size > 0) {
    parallaxRafId = requestAnimationFrame(stepAllParallax);
  }
}

function ensureParallaxInfra() {
  if (typeof window === "undefined") return;
  if (!parallaxIO) {
    parallaxIO = new IntersectionObserver(
      (records) => {
        for (const rec of records) {
          for (const entry of parallaxEntries) {
            if (entry.el === rec.target) {
              entry.visible = rec.isIntersecting;
              entry.el.style.willChange = rec.isIntersecting ? "transform" : "auto";
              if (rec.isIntersecting) scheduleParallaxFrame();
              break;
            }
          }
        }
      },
      { rootMargin: "180px 0px" }
    );
  }
  if (!parallaxListenersBound) {
    parallaxListenersBound = true;
    window.addEventListener("scroll", scheduleParallaxFrame, { passive: true });
    window.addEventListener("resize", scheduleParallaxFrame, { passive: true });
  }
}

function registerParallax(entry: ParallaxEntry) {
  ensureParallaxInfra();
  parallaxEntries.add(entry);
  parallaxIO?.observe(entry.el);
  scheduleParallaxFrame();
}

function unregisterParallax(entry: ParallaxEntry) {
  parallaxIO?.unobserve(entry.el);
  entry.el.style.willChange = "auto";
  parallaxEntries.delete(entry);
  if (parallaxEntries.size === 0 && parallaxListenersBound) {
    window.removeEventListener("scroll", scheduleParallaxFrame);
    window.removeEventListener("resize", scheduleParallaxFrame);
    parallaxListenersBound = false;
    if (parallaxRafId) {
      cancelAnimationFrame(parallaxRafId);
      parallaxRafId = 0;
    }
  }
}

/* ─── ParallaxPlate: Batched GPU-only multi-speed parallax (optimized for mobile & desktop) ─── */
export function ParallaxPlate({
  children,
  speed = 45,
  blurOnEntry: _blurOnEntry = false,
  className = "",
}: {
  children: React.ReactNode;
  speed?: number;
  blurOnEntry?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void _blurOnEntry;
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const entry: ParallaxEntry = {
      el,
      speed,
      curOffset: 0,
      lastWritten: 99999,
      visible: false,
    };
    registerParallax(entry);
    return () => unregisterParallax(entry);
  }, [_blurOnEntry, speed]);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

/* ─── ScrollFocusReveal: Direct DOM-ref GPU lift + scale + opacity (no continuous full-card blur jank) ─── */
export function ScrollFocusReveal({
  children,
  className = "",
  maxBlur: _maxBlur = 10,
  maxShift = 24,
}: {
  children: React.ReactNode;
  className?: string;
  maxBlur?: number;
  maxShift?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void _maxBlur;
    const el = ref.current;
    if (
      !el ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      window.matchMedia("(hover: none) and (pointer: coarse)").matches
    ) {
      return;
    }

    let curP = 1;
    let rafId = 0;
    let inViewport = false;

    const apply = (p: number) => {
      if (p >= 0.995) {
        // Clear compositor hints once settled so Retina text renders crisp natively
        el.style.opacity = "";
        el.style.transform = "";
        el.style.willChange = "auto";
        return;
      }
      const inv = 1 - p;
      el.style.willChange = "transform, opacity";
      el.style.opacity = (0.35 + 0.65 * p).toFixed(3);
      el.style.transform = `translate3d(0, ${(inv * maxShift).toFixed(2)}px, 0)`;
    };

    const getTarget = () => {
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 900;
      const start = vh * 0.98;
      const end = vh * 0.56;
      return Math.max(0, Math.min(1, (start - rect.top) / (start - end)));
    };

    curP = getTarget();
    apply(curP);

    const step = () => {
      if (!inViewport) {
        rafId = 0;
        return;
      }
      const target = getTarget();
      curP += (target - curP) * 0.16;
      apply(curP);
      if (Math.abs(target - curP) > 0.004) {
        rafId = requestAnimationFrame(step);
      } else {
        rafId = 0;
      }
    };

    const onScroll = () => {
      if (inViewport && !rafId) rafId = requestAnimationFrame(step);
    };

    const io = new IntersectionObserver(
      (entries) => {
        inViewport = entries[0]?.isIntersecting ?? false;
        if (inViewport) onScroll();
      },
      { rootMargin: "240px 0px" }
    );
    io.observe(el);

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      io.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [_maxBlur, maxShift]);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

/* ─── OdometerNumber: Multi-cycle fast vertical slot-reel scroll animation (strictly in-view) ─── */
export function OdometerNumber({
  value,
  delayMs = 0,
  className = "",
}: {
  value: string;
  delayMs?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [active, setActive] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const id = requestAnimationFrame(() => setActive(true));
      return () => cancelAnimationFrame(id);
    }

    let timer: ReturnType<typeof setTimeout> | null = null;
    const trigger = () => {
      if (delayMs > 0) {
        timer = setTimeout(() => setActive(true), delayMs);
      } else {
        setActive(true);
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          trigger();
          observer.disconnect();
        }
      },
      // Wait until the number is genuinely inside the viewport (match all other animations)
      { threshold: 0.35, rootMargin: "0px 0px -8% 0px" }
    );
    observer.observe(el);

    return () => {
      if (timer) clearTimeout(timer);
      observer.disconnect();
    };
  }, [delayMs]);

  const chars = value.split("");
  // 3 stacked decades (30 digits total) so every number performs a crisp fast vertical scroll on entry
  const digits = [
    "0", "1", "2", "3", "4", "5", "6", "7", "8", "9",
    "0", "1", "2", "3", "4", "5", "6", "7", "8", "9",
    "0", "1", "2", "3", "4", "5", "6", "7", "8", "9",
  ];

  return (
    <span
      ref={ref}
      className={`inline-flex items-baseline tabular-nums ${className}`}
    >
      {chars.map((ch, idx) => {
        const num = Number(ch);
        if (!Number.isInteger(num) || ch === " ") {
          return (
            <span
              key={idx}
              className="inline-block transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{
                opacity: active ? 1 : 0,
                transform: active ? "translateY(0)" : "translateY(0.35em)",
                transitionDelay: `${idx * 70}ms`,
              }}
            >
              {ch}
            </span>
          );
        }
        const targetIndex = 20 + num;
        return (
          <span
            key={idx}
            className="relative inline-block h-[1em] overflow-hidden align-top leading-none text-center"
            style={{
              width: active && ch === "1" ? "0.46em" : "0.62em",
              transition: "width 520ms cubic-bezier(0.22, 1, 0.36, 1)",
            }}
          >
            <span
              className="inline-flex flex-col w-full items-center will-change-transform"
              style={{
                transform: active
                  ? `translate3d(0, -${(targetIndex / 30) * 100}%, 0)`
                  : "translate3d(0, 0%, 0)",
                transition: `transform ${820 + idx * 110}ms cubic-bezier(0.16, 1, 0.3, 1)`,
                transitionDelay: `${idx * 55}ms`,
              }}
            >
              {digits.map((d, di) => (
                <span key={di} className="block h-[1em] leading-none">
                  {d}
                </span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}

/* ─── StaggerReveal: Smooth GPU staggered entrance for cards & grid elements ─── */
export function StaggerReveal({
  children,
  index = 0,
  stepMs = 75,
  y = 22,
  className = "",
}: {
  children: React.ReactNode;
  index?: number;
  stepMs?: number;
  y?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const id = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(id);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.14, rootMargin: "0px 0px -6% 0px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={className}
      style={{
        opacity: visible ? 1 : 0,
        transform: visible ? "translate3d(0, 0, 0)" : `translate3d(0, ${y}px, 0)`,
        transition:
          "opacity 520ms cubic-bezier(0.22, 1, 0.36, 1), transform 560ms cubic-bezier(0.22, 1, 0.36, 1)",
        transitionDelay: visible ? `${index * stepMs}ms` : "0ms",
        willChange: visible ? "auto" : "opacity, transform",
      }}
    >
      {children}
    </div>
  );
}

/* ─── ScriptTagline: Delayed left-to-right blur-typing signature reveal ("built around systems.") ─── */
export function ScriptTagline({
  text = "built around systems.",
  trigger = "afterLoad",
  delayMs = 850,
  charStepMs = 34,
  className = "",
  style,
}: {
  text?: string;
  trigger?: "afterLoad" | "inView";
  delayMs?: number;
  charStepMs?: number;
  className?: string;
  style?: React.CSSProperties;
}) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const id = requestAnimationFrame(() => setStarted(true));
      return () => cancelAnimationFrame(id);
    }

    let timer: number | undefined;
    let cancelled = false;

    const scheduleStart = () => {
      if (cancelled) return;
      const run = () => {
        timer = window.setTimeout(() => {
          if (!cancelled) setStarted(true);
        }, delayMs);
      };
      if (document.fonts?.ready) {
        document.fonts.ready.then(run).catch(run);
      } else {
        run();
      }
    };

    if (trigger === "afterLoad") {
      if (document.readyState === "complete") {
        scheduleStart();
      } else {
        window.addEventListener("load", scheduleStart, { once: true });
      }
      return () => {
        cancelled = true;
        window.removeEventListener("load", scheduleStart);
        if (timer) window.clearTimeout(timer);
      };
    }

    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          scheduleStart();
        }
      },
      { threshold: 0.2 }
    );
    io.observe(el);

    return () => {
      cancelled = true;
      io.disconnect();
      if (timer) window.clearTimeout(timer);
    };
  }, [trigger, delayMs]);

  return (
    <p
      ref={ref}
      aria-label={text}
      className={`nd-font-script ${className}`}
      style={style}
    >
      {started ? (
        text.split("").map((ch, idx) => (
          <span
            key={idx}
            className="nd-script-char"
            style={{ animationDelay: `${idx * charStepMs}ms` }}
          >
            {ch === " " ? "\u00A0" : ch}
          </span>
        ))
      ) : (
        <span className="opacity-0" aria-hidden="true">
          {text}
        </span>
      )}
    </p>
  );
}

/* ─── RollingText: Vertical slot-machine text hover ─── */
export function RollingText({
  text,
  className = "",
}: {
  text: string;
  className?: string;
}) {
  return (
    <span
      className={`nd-roll-wrap ${className}`}
      style={{ height: "1.25em", lineHeight: "1.25em" }}
    >
      <span className="nd-roll-track">
        <span className="flex h-[1.25em] shrink-0 items-center whitespace-nowrap leading-[1.25em]">
          {text}
        </span>
        <span
          className="flex h-[1.25em] shrink-0 items-center whitespace-nowrap leading-[1.25em]"
          aria-hidden="true"
        >
          {text}
        </span>
      </span>
    </span>
  );
}

/* ─── ChevronEyebrow: Exact Neiden `▸▸▸▸ [IESA® — TAG / 副題]` indicator ─── */
export function ChevronEyebrow({
  tag,
  sub,
  dark = false,
}: {
  tag: string;
  sub: string;
  dark?: boolean;
}) {
  return (
    <div className="inline-flex items-center gap-3">
      <div className="flex items-center gap-[2px]" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <svg
            key={i}
            width="6"
            height="9"
            viewBox="0 0 6 9"
            fill="#F02B42"
            style={{ opacity: 0.4 + i * 0.2 }}
          >
            <path d="M0 0.5L6 4.5L0 8.5V0.5Z" />
          </svg>
        ))}
      </div>
      <div className="nd-label tracking-[-0.01em] whitespace-nowrap">
        <span className={dark ? "text-white" : "text-black"}>
          [ IESA<sup className="text-[8px]">®</sup> — {tag}
        </span>
        <span className={dark ? "text-white/40 ml-1" : "text-black/40 ml-1"}>
          / {sub} ]
        </span>
      </div>
    </div>
  );
}

/* ─── LinedGrid: Architectural 3-Column Vertical Hairline Grid with Corner Ticks ─── */
export function LinedGrid({
  dark = false,
  withTicks = false,
}: {
  dark?: boolean;
  withTicks?: boolean;
}) {
  const borderCls = dark ? "border-white/[0.08]" : "border-black/[0.08]";
  const tickCls = dark ? "bg-white/80" : "bg-black/80";

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 mx-auto max-w-[1440px] px-5 sm:px-10"
    >
      <div className="relative grid h-full grid-cols-1 md:grid-cols-3">
        <div className={`border-x ${borderCls}`} />
        <div className={`hidden md:block border-r ${borderCls}`} />
        <div className={`hidden md:block border-r ${borderCls}`} />

        {withTicks && (
          <>
            <span className={`absolute -top-0.5 left-0 h-1.5 w-1.5 ${tickCls}`} />
            <span className={`hidden md:block absolute -top-0.5 left-1/3 -ml-[2px] h-1.5 w-1.5 ${tickCls}`} />
            <span className={`hidden md:block absolute -top-0.5 left-2/3 -ml-[2px] h-1.5 w-1.5 ${tickCls}`} />
            <span className={`absolute -top-0.5 right-0 h-1.5 w-1.5 ${tickCls}`} />
          </>
        )}
      </div>
    </div>
  );
}

/* ─── NeidenButton: Sharp button with crimson fill hover & slot text ─── */
export function NeidenButton({
  href,
  label,
  variant = "dark",
  icon = "plus",
  className = "",
  onClick,
}: {
  href?: string;
  label: string;
  variant?:
    | "dark"
    | "light"
    | "crimson"
    | "lime"
    | "teal"
    | "lavender"
    | "sunny"
    | "coral"
    | "outline-dark"
    | "outline-light";
  icon?: "plus" | "arrow";
  className?: string;
  onClick?: () => void;
}) {
  const styles: Record<string, string> = {
    dark: "nd-tactile nd-tactile-dark",
    light: "nd-tactile nd-tactile-snow",
    crimson: "nd-tactile nd-tactile-crimson",
    lime: "nd-tactile nd-tactile-lime",
    teal: "nd-tactile nd-tactile-teal",
    lavender: "nd-tactile nd-tactile-lavender",
    sunny: "nd-tactile nd-tactile-sunny",
    coral: "nd-tactile nd-tactile-coral",
    "outline-dark": "nd-tactile nd-tactile-ghost",
    "outline-light": "nd-tactile nd-tactile-light hover:bg-[#F02B42] hover:text-white",
  };

  const inner = (
    <>
      <span className="w-4" aria-hidden="true" />
      <RollingText text={label} className="nd-label" />
      <span className="inline-flex h-4 w-4 items-center justify-center transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:rotate-90">
        {icon === "plus" ? (
          <svg
            width="12"
            height="12"
            viewBox="0 0 12 12"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          >
            <path d="M6 1v10M1 6h10" />
          </svg>
        ) : (
          <svg
            width="12"
            height="12"
            viewBox="0 0 12 12"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          >
            <path d="M2 10L10 2M10 2H4M10 2v6" />
          </svg>
        )}
      </span>
    </>
  );

  const classes = `nd-roll-trigger group inline-flex items-center justify-between gap-4 px-6 py-[17px] ${styles[variant]} ${className}`;

  if (href) {
    return (
      <Link href={href} data-cursor="button" className={classes}>
        {inner}
      </Link>
    );
  }
  return (
    <button type="button" data-cursor="button" onClick={onClick} className={classes}>
      {inner}
    </button>
  );
}

/* ─── NeidenCursor: Compact 4K SVG Vector Multi-Form Morphing Cursor (ZERO Bitmap Pixelation) ─── */
type CursorMode =
  | "default"
  | "button"
  | "link"
  | "case"
  | "play"
  | "quote"
  | "avatar"
  | "text"
  | "disabled"
  | "grab"
  | "dragging"
  | "external"
  | "zoom"
  | "copy"
  | "loading";

const CURSOR_MODE_ATTRS = new Set<string>([
  "button",
  "link",
  "case",
  "play",
  "quote",
  "avatar",
  "text",
  "disabled",
  "grab",
  "dragging",
  "external",
  "zoom",
  "copy",
  "loading",
]);

export function NeidenCursor() {
  const outerWrapRef = useRef<HTMLDivElement>(null);
  const innerWrapRef = useRef<HTMLDivElement>(null);
  const outerShapeRef = useRef<SVGRectElement>(null);
  const innerCircleRef = useRef<SVGCircleElement>(null);
  const innerSquareRef = useRef<SVGRectElement>(null);
  const innerPlayRef = useRef<SVGPathElement>(null);
  const innerBeamRef = useRef<SVGGElement>(null);
  const innerDisabledRef = useRef<SVGGElement>(null);
  const innerGrabRef = useRef<SVGGElement>(null);
  const innerDragRef = useRef<SVGGElement>(null);
  const innerExternalRef = useRef<SVGGElement>(null);
  const innerZoomRef = useRef<SVGGElement>(null);
  const innerCopyRef = useRef<SVGGElement>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (
      !window.matchMedia("(pointer: fine)").matches ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const outerEl = outerWrapRef.current;
    const innerEl = innerWrapRef.current;
    const outerRect = outerShapeRef.current;
    const innerCircle = innerCircleRef.current;
    const innerSquare = innerSquareRef.current;
    const innerPlay = innerPlayRef.current;
    const innerBeam = innerBeamRef.current;
    const innerDisabled = innerDisabledRef.current;
    const innerGrab = innerGrabRef.current;
    const innerDrag = innerDragRef.current;
    const innerExternal = innerExternalRef.current;
    const innerZoom = innerZoomRef.current;
    const innerCopy = innerCopyRef.current;
    if (
      !outerEl ||
      !innerEl ||
      !outerRect ||
      !innerCircle ||
      !innerSquare ||
      !innerPlay ||
      !innerBeam ||
      !innerDisabled ||
      !innerGrab ||
      !innerDrag ||
      !innerExternal ||
      !innerZoom ||
      !innerCopy
    ) {
      return;
    }

    const innerLayers: SVGElement[] = [
      innerCircle,
      innerSquare,
      innerPlay,
      innerBeam,
      innerDisabled,
      innerGrab,
      innerDrag,
      innerExternal,
      innerZoom,
      innerCopy,
    ];

    const showOnlyInner = (active: SVGElement | null) => {
      for (const layer of innerLayers) {
        layer.style.opacity = layer === active ? "1" : "0";
      }
    };

    let mouseX = -100;
    let mouseY = -100;
    let ringX = -100;
    let ringY = -100;
    let dotX = -100;
    let dotY = -100;
    let curOuterW = 28;
    let targetOuterW = 28;
    let curInnerW = 8;
    let targetInnerW = 8;
    let curInnerH = 8;
    let targetInnerH = 8;
    let curOuterOp = 1;
    let targetOuterOp = 1;
    let curRot = 0;
    let targetRot = 0;
    let visible = false;
    let pointerPressed = false;
    let lastTime = performance.now();
    let activeMode: CursorMode = "default";
    let lastTarget: HTMLElement | null = null;
    let rafId = 0;

    const applyModeGeometry = (mode: CursorMode) => {
      if (mode === activeMode) return;
      activeMode = mode;

      if (mode === "text") {
        // Compact open-center architectural caliper so typed text is unobstructed
        outerRect.setAttribute("rx", "0");
        outerRect.setAttribute("stroke-dasharray", "none");
        targetOuterW = 18;
        targetOuterOp = 0;
        targetRot = 0;
        targetInnerW = 12;
        targetInnerH = 20;
        showOnlyInner(innerBeam);
      } else if (mode === "disabled") {
        outerRect.setAttribute("rx", "4");
        outerRect.setAttribute("stroke-dasharray", "6 4");
        targetOuterW = 28;
        targetOuterOp = 0.7;
        targetRot = 0;
        targetInnerW = 14;
        targetInnerH = 14;
        showOnlyInner(innerDisabled);
      } else if (mode === "grab") {
        outerRect.setAttribute("rx", "8");
        outerRect.setAttribute("stroke-dasharray", "none");
        targetOuterW = 32;
        targetOuterOp = 1;
        targetRot = 0;
        targetInnerW = 15;
        targetInnerH = 15;
        showOnlyInner(innerGrab);
      } else if (mode === "dragging") {
        outerRect.setAttribute("rx", "4");
        outerRect.setAttribute("stroke-dasharray", "none");
        targetOuterW = 24;
        targetOuterOp = 1;
        targetRot = 45;
        targetInnerW = 12;
        targetInnerH = 12;
        showOnlyInner(innerDrag);
      } else if (mode === "external") {
        outerRect.setAttribute("rx", "8");
        outerRect.setAttribute("stroke-dasharray", "none");
        targetOuterW = 32;
        targetOuterOp = 1;
        targetRot = 0;
        targetInnerW = 13;
        targetInnerH = 13;
        showOnlyInner(innerExternal);
      } else if (mode === "zoom") {
        outerRect.setAttribute("rx", "50");
        outerRect.setAttribute("stroke-dasharray", "none");
        targetOuterW = 34;
        targetOuterOp = 1;
        targetRot = 0;
        targetInnerW = 14;
        targetInnerH = 14;
        showOnlyInner(innerZoom);
      } else if (mode === "copy") {
        outerRect.setAttribute("rx", "6");
        outerRect.setAttribute("stroke-dasharray", "none");
        targetOuterW = 32;
        targetOuterOp = 1;
        targetRot = 0;
        targetInnerW = 14;
        targetInnerH = 14;
        showOnlyInner(innerCopy);
      } else if (mode === "loading") {
        outerRect.setAttribute("rx", "50");
        outerRect.setAttribute("stroke-dasharray", "14 8");
        targetOuterW = 30;
        targetOuterOp = 1;
        targetRot = 360;
        targetInnerW = 8;
        targetInnerH = 8;
        showOnlyInner(innerCircle);
      } else if (mode === "button") {
        outerRect.setAttribute("rx", "10");
        outerRect.setAttribute("stroke-dasharray", "none");
        targetOuterW = 34;
        targetOuterOp = 1;
        targetRot = 45;
        targetInnerW = 15;
        targetInnerH = 15;
        showOnlyInner(innerCircle);
      } else if (mode === "link") {
        outerRect.setAttribute("rx", "28");
        outerRect.setAttribute("stroke-dasharray", "none");
        targetOuterW = 32;
        targetOuterOp = 1;
        targetRot = 0;
        targetInnerW = 12;
        targetInnerH = 12;
        showOnlyInner(innerCircle);
      } else if (mode === "case") {
        outerRect.setAttribute("rx", "8");
        outerRect.setAttribute("stroke-dasharray", "none");
        targetOuterW = 38;
        targetOuterOp = 1;
        targetRot = 45;
        targetInnerW = 18;
        targetInnerH = 18;
        showOnlyInner(innerSquare);
      } else if (mode === "play") {
        outerRect.setAttribute("rx", "50");
        outerRect.setAttribute("stroke-dasharray", "10 6");
        targetOuterW = 42;
        targetOuterOp = 1;
        targetRot = 180;
        targetInnerW = 18;
        targetInnerH = 18;
        showOnlyInner(innerPlay);
      } else if (mode === "quote") {
        outerRect.setAttribute("rx", "6");
        outerRect.setAttribute("stroke-dasharray", "none");
        targetOuterW = 36;
        targetOuterOp = 1;
        targetRot = 0;
        targetInnerW = 14;
        targetInnerH = 14;
        showOnlyInner(innerSquare);
      } else if (mode === "avatar") {
        outerRect.setAttribute("rx", "50");
        outerRect.setAttribute("stroke-dasharray", "none");
        targetOuterW = 34;
        targetOuterOp = 1;
        targetRot = 0;
        targetInnerW = 10;
        targetInnerH = 10;
        showOnlyInner(innerCircle);
      } else {
        outerRect.setAttribute("rx", "50");
        outerRect.setAttribute("stroke-dasharray", "none");
        targetOuterW = 28;
        targetOuterOp = 1;
        targetRot = 0;
        targetInnerW = 8;
        targetInnerH = 8;
        showOnlyInner(innerCircle);
      }
    };

    const resolveMode = (target: HTMLElement | null): CursorMode => {
      if (!target) return "default";

      const modeEl = target.closest("[data-cursor]") as HTMLElement | null;
      const attrMode = modeEl?.getAttribute("data-cursor") || "";

      const disabledEl = target.closest(
        'button:disabled, input:disabled, select:disabled, textarea:disabled, [aria-disabled="true"], [data-disabled="true"], .cursor-not-allowed'
      );
      if (disabledEl) return "disabled";

      if (attrMode && CURSOR_MODE_ATTRS.has(attrMode)) {
        if (attrMode === "grab" && pointerPressed) return "dragging";
        return attrMode as CursorMode;
      }

      if (target.closest('[aria-busy="true"], [data-loading="true"]')) {
        return "loading";
      }

      if (target.closest('.cursor-grabbing')) return "dragging";
      if (target.closest('[draggable="true"], .cursor-grab')) {
        return pointerPressed ? "dragging" : "grab";
      }

      if (target.closest('.cursor-zoom-in, .cursor-zoom-out')) return "zoom";
      if (target.closest('.cursor-copy')) return "copy";

      if (
        target.closest(
          'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="file"]):not([type="color"]), textarea, [contenteditable="true"], [contenteditable=""]'
        )
      ) {
        return "text";
      }

      const anchor = target.closest("a") as HTMLAnchorElement | null;
      if (anchor) {
        return anchor.target === "_blank" ? "external" : "link";
      }

      if (target.closest("button, [role='button'], .nd-roll-trigger")) {
        return "button";
      }

      return "default";
    };

    const startRaf = () => {
      if (!rafId) {
        lastTime = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    const onMove = (e: MouseEvent) => {
      mouseX = e.clientX;
      mouseY = e.clientY;
      visible = true;
      lastTarget = e.target as HTMLElement | null;
      applyModeGeometry(resolveMode(lastTarget));
      startRaf();
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerPressed = true;
      lastTarget = e.target as HTMLElement | null;
      applyModeGeometry(resolveMode(lastTarget));
      startRaf();
    };

    const onPointerUp = () => {
      pointerPressed = false;
      applyModeGeometry(resolveMode(lastTarget));
      startRaf();
    };

    const onLeave = () => {
      visible = false;
      pointerPressed = false;
      outerEl.style.opacity = "0";
      innerEl.style.opacity = "0";
      cancelAnimationFrame(rafId);
      rafId = 0;
    };

    const tick = (now: number) => {
      if (!visible) {
        rafId = 0;
        return;
      }

      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const dotLerp = 1 - Math.exp(-dt * 26);
      const ringLerp = 1 - Math.exp(-dt * 12);
      const shapeLerp = 1 - Math.exp(-dt * 15);

      dotX += (mouseX - dotX) * dotLerp;
      dotY += (mouseY - dotY) * dotLerp;
      ringX += (mouseX - ringX) * ringLerp;
      ringY += (mouseY - ringY) * ringLerp;
      curOuterW += (targetOuterW - curOuterW) * shapeLerp;
      curInnerW += (targetInnerW - curInnerW) * shapeLerp;
      curInnerH += (targetInnerH - curInnerH) * shapeLerp;
      curOuterOp += (targetOuterOp - curOuterOp) * shapeLerp;
      if (activeMode === "loading") {
        curRot = (curRot + dt * 210) % 360;
      } else {
        curRot += (targetRot - curRot) * shapeLerp;
      }

      const ow = `${curOuterW.toFixed(1)}px`;
      outerEl.style.opacity = curOuterOp.toFixed(3);
      outerEl.style.width = ow;
      outerEl.style.height = ow;
      outerEl.style.transform = `translate3d(${ringX}px, ${ringY}px, 0) translate(-50%, -50%) rotate(${curRot.toFixed(1)}deg)`;

      innerEl.style.opacity = "1";
      innerEl.style.width = `${curInnerW.toFixed(1)}px`;
      innerEl.style.height = `${curInnerH.toFixed(1)}px`;
      const innerRot = activeMode === "quote" || activeMode === "case" || activeMode === "dragging" ? 45 : 0;
      innerEl.style.transform = `translate3d(${dotX}px, ${dotY}px, 0) translate(-50%, -50%) rotate(${innerRot}deg)`;

      const settled =
        activeMode !== "loading" &&
        Math.abs(mouseX - ringX) < 0.15 &&
        Math.abs(mouseY - ringY) < 0.15 &&
        Math.abs(mouseX - dotX) < 0.15 &&
        Math.abs(mouseY - dotY) < 0.15 &&
        Math.abs(targetOuterW - curOuterW) < 0.1 &&
        Math.abs(targetRot - curRot) < 0.2;

      if (settled) {
        rafId = 0;
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("pointerup", onPointerUp, { passive: true });
    window.addEventListener("dragstart", onPointerDown as EventListener, { passive: true });
    window.addEventListener("dragend", onPointerUp, { passive: true });
    document.addEventListener("mouseleave", onLeave);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("dragstart", onPointerDown as EventListener);
      window.removeEventListener("dragend", onPointerUp);
      document.removeEventListener("mouseleave", onLeave);
    };
  }, []);

  return (
    <>
      {/* 1:1 DPI SVG outer stroke reticle */}
      <div
        ref={outerWrapRef}
        aria-hidden="true"
        className="pointer-events-none fixed top-0 left-0 z-[9998] hidden mix-blend-difference md:block opacity-0"
        style={{ width: "28px", height: "28px" }}
      >
        <svg viewBox="0 0 100 100" className="h-full w-full overflow-visible">
          <rect
            ref={outerShapeRef}
            x="4"
            y="4"
            width="92"
            height="92"
            rx="50"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="1.25"
            vectorEffect="non-scaling-stroke"
            style={{ transition: "rx 220ms cubic-bezier(0.22, 1, 0.36, 1)" }}
          />
        </svg>
      </div>

      {/* 1:1 DPI SVG compact multi-state inner core */}
      <div
        ref={innerWrapRef}
        aria-hidden="true"
        className="pointer-events-none fixed top-0 left-0 z-[9999] hidden mix-blend-difference md:block opacity-0"
        style={{ width: "8px", height: "8px" }}
      >
        <svg viewBox="0 0 100 100" className="h-full w-full overflow-visible">
          <circle
            ref={innerCircleRef}
            cx="50"
            cy="50"
            r="46"
            fill="#FFFFFF"
            style={{ transition: "opacity 140ms ease" }}
          />
          <rect
            ref={innerSquareRef}
            x="8"
            y="8"
            width="84"
            height="84"
            rx="16"
            fill="#FFFFFF"
            style={{ opacity: 0, transition: "opacity 140ms ease" }}
          />
          <path
            ref={innerPlayRef}
            d="M22 14L88 50L22 86Z"
            fill="#FFFFFF"
            style={{ opacity: 0, transition: "opacity 140ms ease" }}
          />
          {/* Open-center architectural I-beam */}
          <g ref={innerBeamRef} style={{ opacity: 0, transition: "opacity 110ms ease" }}>
            <path
              d="M32 6 H68 M50 6 V28 M50 72 V94 M32 94 H68"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="1.25"
              vectorEffect="non-scaling-stroke"
              strokeLinecap="square"
            />
          </g>
          {/* Disabled slash prohibition emblem */}
          <g ref={innerDisabledRef} style={{ opacity: 0, transition: "opacity 120ms ease" }}>
            <circle cx="50" cy="50" r="34" fill="none" stroke="#FFFFFF" strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
            <path d="M26 74 L74 26" fill="none" stroke="#FFFFFF" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
          </g>
          {/* Grab 4-axis handle */}
          <g ref={innerGrabRef} style={{ opacity: 0, transition: "opacity 120ms ease" }}>
            <path
              d="M50 14 V86 M14 50 H86 M40 24 L50 14 L60 24 M40 76 L50 86 L60 76 M24 40 L14 50 L24 60 M76 40 L86 50 L76 60"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="1.35"
              vectorEffect="non-scaling-stroke"
              strokeLinecap="square"
            />
          </g>
          {/* Dragging compressed diamond core */}
          <g ref={innerDragRef} style={{ opacity: 0, transition: "opacity 100ms ease" }}>
            <rect x="20" y="20" width="60" height="60" fill="#FFFFFF" />
          </g>
          {/* External link NE arrow */}
          <g ref={innerExternalRef} style={{ opacity: 0, transition: "opacity 120ms ease" }}>
            <path
              d="M22 78 L78 22 M36 22 H78 V64"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
              strokeLinecap="square"
            />
          </g>
          {/* Zoom optical loupe crosshair */}
          <g ref={innerZoomRef} style={{ opacity: 0, transition: "opacity 120ms ease" }}>
            <path
              d="M50 18 V82 M18 50 H82"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="1.4"
              vectorEffect="non-scaling-stroke"
              strokeLinecap="square"
            />
          </g>
          {/* Copy twin-frame glyph */}
          <g ref={innerCopyRef} style={{ opacity: 0, transition: "opacity 120ms ease" }}>
            <rect x="14" y="30" width="48" height="56" fill="none" stroke="#FFFFFF" strokeWidth="1.35" vectorEffect="non-scaling-stroke" />
            <path d="M32 30 V14 H86 V70 H62" fill="none" stroke="#FFFFFF" strokeWidth="1.35" vectorEffect="non-scaling-stroke" />
          </g>
        </svg>
      </div>
    </>
  );
}

/* ─── ProgressiveBottomBlur: Graduated multi-band optical blur ramp, hidden at Hero AND bottom Footer ─── */
export function ProgressiveBottomBlur() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    let rafPending = false;
    const update = () => {
      rafPending = false;
      const y = window.scrollY;
      const vh = window.innerHeight || 900;
      const maxH = document.documentElement.scrollHeight;
      const distToBottom = maxH - (y + vh);
      const show = y > 48 && distToBottom > 280;
      el.style.opacity = show ? "1" : "0";
    };

    const scheduleUpdate = () => {
      if (rafPending) return;
      rafPending = true;
      requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate, { passive: true });
    return () => {
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
    };
  }, []);

  // Two graduated masked blur bands match the progressive optical ramp at half the GPU fill-rate cost
  const bands = [
    { blur: "3px", top: "0%", maskStart: "0%", maskEnd: "62%" },
    { blur: "12px", top: "38%", maskStart: "0%", maskEnd: "100%" },
  ];

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="hidden sm:block pointer-events-none fixed inset-x-0 bottom-0 z-30 h-[84px] opacity-0 transition-opacity duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-opacity"
    >
      {bands.map((b, i) => (
        <div
          key={i}
          className="absolute inset-x-0 bottom-0"
          style={{
            top: b.top,
            backdropFilter: `blur(${b.blur}) saturate(1.12)`,
            WebkitBackdropFilter: `blur(${b.blur}) saturate(1.12)`,
            maskImage: `linear-gradient(to bottom, rgba(0,0,0,0) ${b.maskStart}, rgb(0,0,0) ${b.maskEnd})`,
            WebkitMaskImage: `linear-gradient(to bottom, rgba(0,0,0,0) ${b.maskStart}, rgb(0,0,0) ${b.maskEnd})`,
          }}
        />
      ))}
    </div>
  );
}

/* ─── ScrollEdgeProgressAndTopBtn: 1.5px crimson top progress bar + fixed 40x40 back-to-top ─── */
export function ScrollEdgeProgressAndTopBtn({
  hideBackToTop = false,
}: {
  hideBackToTop?: boolean;
} = {}) {
  const barRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const bar = barRef.current;
    const btn = btnRef.current;
    if (!bar || !btn) return;

    let rafPending = false;
    const update = () => {
      rafPending = false;
      const y = window.scrollY;
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const pct = Math.max(0, Math.min(100, (y / max) * 100));
      bar.style.transform = `scaleX(${(pct / 100).toFixed(4)})`;

      if (y > 420) {
        btn.style.opacity = "1";
        btn.style.transform = "translate3d(0, 0, 0)";
        btn.style.pointerEvents = "auto";
      } else {
        btn.style.opacity = "0";
        btn.style.transform = "translate3d(0, 16px, 0)";
        btn.style.pointerEvents = "none";
      }
    };

    const scheduleUpdate = () => {
      if (rafPending) return;
      rafPending = true;
      requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    return () => window.removeEventListener("scroll", scheduleUpdate);
  }, []);

  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed top-0 left-0 right-0 z-[70] h-[1.5px] bg-transparent"
      >
        <div
          ref={barRef}
          className="h-full w-full origin-left bg-[#F02B42]"
          style={{ transform: "scaleX(0)" }}
        />
      </div>

      {!hideBackToTop && (
        <button
          ref={btnRef}
          type="button"
          aria-label="Scroll back to top"
          data-cursor="button"
          onClick={() => window.dispatchEvent(new CustomEvent("iesa:scroll-top"))}
          className="fixed bottom-0 right-0 z-[55] flex h-10 w-10 items-center justify-center bg-[#141414] text-white border-t border-l border-white/15 hover:bg-[#F02B42] hover:border-[#F02B42] transition-all duration-300 opacity-0"
          style={{ pointerEvents: "none" }}
        >
          <svg
            width="13"
            height="13"
            viewBox="0 0 12 12"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          >
            <path d="M6 10V2M6 2L2 6M6 2l4 4" />
          </svg>
        </button>
      )}
    </>
  );
}

/* ─── ParticleWaveCanvas: Lightweight GPU-friendly subtle flow stream for CTA backdrop ─── */
export function ParticleWaveCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    let width = 0;
    let height = 0;
    let rafId = 0;
    let time = 0;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      width = parent.clientWidth;
      height = parent.clientHeight;
      canvas.width = width;
      canvas.height = height;
    };

    resize();
    window.addEventListener("resize", resize);

    const ribbons = 10;
    const dotsPerRibbon = 46;
    const BUCKETS = 6;
    const bucketStyles = Array.from({ length: BUCKETS }, (_, b) => {
      const a = 0.1 + ((b + 0.5) / BUCKETS) * 0.34;
      return `rgba(255,255,255,${a.toFixed(2)})`;
    });
    const bucketX: number[][] = Array.from({ length: BUCKETS }, () => []);
    const bucketY: number[][] = Array.from({ length: BUCKETS }, () => []);

    const renderFrame = () => {
      ctx.clearRect(0, 0, width, height);
      for (let b = 0; b < BUCKETS; b++) {
        bucketX[b].length = 0;
        bucketY[b].length = 0;
      }
      for (let r = 0; r < ribbons; r++) {
        const ratio = r / ribbons;
        const sinRatio = Math.sin(ratio * Math.PI);
        for (let i = 0; i < dotsPerRibbon; i++) {
          const u = i / dotsPerRibbon;
          const x = u * (width + 120) - 60 + Math.cos(u * 2.5 + time * 0.4 + ratio) * 20;
          const y =
            height * 0.48 +
            Math.sin(u * 4 + time * 0.5 + ratio * 3) * (height * 0.16) +
            (ratio - 0.5) * 140;
          const norm = Math.max(0, Math.min(0.999, Math.sin(u * Math.PI) * sinRatio));
          const b = Math.floor(norm * BUCKETS);
          bucketX[b].push(x);
          bucketY[b].push(y);
        }
      }
      for (let b = 0; b < BUCKETS; b++) {
        const xs = bucketX[b];
        if (xs.length === 0) continue;
        const ys = bucketY[b];
        ctx.fillStyle = bucketStyles[b];
        ctx.beginPath();
        for (let k = 0; k < xs.length; k++) {
          ctx.rect(xs[k], ys[k], 2, 2);
        }
        ctx.fill();
      }
    };

    if (prefersReduced) {
      renderFrame();
      return () => window.removeEventListener("resize", resize);
    }

    let visible = true;
    let tabHidden = document.hidden;
    const maybeStart = () => {
      if (visible && !tabHidden && !rafId && !prefersReduced) {
        rafId = requestAnimationFrame(loop);
      }
    };
    const obs = new IntersectionObserver(
      (entries) => {
        visible = entries[0]?.isIntersecting ?? true;
        maybeStart();
      },
      { rootMargin: "120px 0px" }
    );
    obs.observe(canvas);
    const onVis = () => {
      tabHidden = document.hidden;
      maybeStart();
    };
    document.addEventListener("visibilitychange", onVis);

    const loop = () => {
      if (!visible || tabHidden) {
        rafId = 0;
        return;
      }
      time += 0.015;
      renderFrame();
      rafId = requestAnimationFrame(loop);
    };
    maybeStart();

    return () => {
      cancelAnimationFrame(rafId);
      obs.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={{ contain: "strict" }}
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="h-full w-full block opacity-85"
      />
    </div>
  );
}

/* ─── HeroToroidalVortexCanvas: Cached pre-rendered involute vortex + live dynamic subtle grain ─── */
export function HeroToroidalVortexCanvas({
  variant = "hero",
}: {
  variant?: "hero" | "footer";
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const outerCanvasRef = useRef<HTMLCanvasElement>(null);
  const innerCanvasRef = useRef<HTMLCanvasElement>(null);
  const [inView, setInView] = useState(true);

  useEffect(() => {
    const outer = outerCanvasRef.current;
    const inner = innerCanvasRef.current;
    const wrap = wrapRef.current;
    if (!outer || !inner || !wrap) return;

    const isFooter = variant === "footer";

    const drawOrbital = (
      canvas: HTMLCanvasElement,
      size: number,
      ringCount: number,
      twist: number,
      alphaMax: number,
      withTicks: boolean
    ) => {
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const cx = size * 0.5;
      const cy = size * 0.5;
      ctx.clearRect(0, 0, size, size);

      // Soft annular glow cradling center IESAUI
      const glow = ctx.createRadialGradient(cx, cy, size * 0.14, cx, cy, size * 0.49);
      glow.addColorStop(0, "rgba(255,255,255,0)");
      glow.addColorStop(
        0.32,
        isFooter ? "rgba(240,43,66,0.032)" : "rgba(255,255,255,0.055)"
      );
      glow.addColorStop(
        0.55,
        isFooter ? "rgba(255,255,255,0.025)" : "rgba(255,255,255,0.028)"
      );
      glow.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, size, size);

      // Concentric involute streamlines & dotted orbital nodes
      for (let i = 0; i < ringCount; i++) {
        const t = i / (ringCount - 1);
        const r = size * (0.17 + t * 0.31);
        const fade = Math.sin(t * Math.PI);
        ctx.strokeStyle = `rgba(255,255,255,${(fade * alphaMax).toFixed(3)})`;
        ctx.lineWidth = i % 3 === 0 ? 1.4 : 0.85;
        ctx.beginPath();
        const steps = 96;
        for (let s = 0; s <= steps; s++) {
          const ang = (s / steps) * Math.PI * 2;
          const wave = Math.sin(ang * 3 + t * twist) * (size * 0.016) + Math.cos(ang * 5 - t * 4) * (size * 0.008);
          const px = cx + Math.cos(ang) * (r + wave);
          const py = cy + Math.sin(ang) * (r + wave);
          if (s === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();

        // Engineering radial pitch nodes along alternating streamlines
        if (withTicks && i % 2 === 0) {
          const dotCount = 32;
          for (let d = 0; d < dotCount; d++) {
            const ang = (d / dotCount) * Math.PI * 2 + t * 0.65;
            const wave = Math.sin(ang * 3 + t * twist) * (size * 0.016);
            const dx = cx + Math.cos(ang) * (r + wave);
            const dy = cy + Math.sin(ang) * (r + wave);
            ctx.fillStyle = `rgba(255,255,255,${(fade * alphaMax * 1.35).toFixed(3)})`;
            ctx.fillRect(dx - 0.8, dy - 0.8, 1.6, 1.6);
          }
        }
      }
    };

    drawOrbital(outer, 960, 18, 6.2, isFooter ? 0.085 : 0.13, true);
    drawOrbital(inner, 720, 12, -4.8, isFooter ? 0.065 : 0.1, false);

    let isIntersecting = true;
    const syncPlayState = () => {
      setInView(isIntersecting && !document.hidden);
    };
    const io = new IntersectionObserver(
      (entries) => {
        isIntersecting = entries[0]?.isIntersecting ?? true;
        syncPlayState();
      },
      { rootMargin: "160px 0px" }
    );
    io.observe(wrap);
    document.addEventListener("visibilitychange", syncPlayState);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", syncPlayState);
    };
  }, [variant]);

  const isFooter = variant === "footer";

  return (
    <div
      ref={wrapRef}
      className={`pointer-events-none absolute inset-0 overflow-hidden ${
        isFooter ? "bg-[#0B0B0B]" : "bg-[#070707]"
      }`}
      style={{ contain: "strict" }}
    >
      {/* Subtle radial gallery spotlight / soft footer crimson atmosphere */}
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{
          background: isFooter
            ? "radial-gradient(ellipse 75% 65% at 68% 58%, rgba(240,43,66,0.06) 0%, rgba(16,16,16,0.28) 46%, rgba(10,10,10,0.96) 100%)"
            : "radial-gradient(ellipse 68% 64% at 50% 48%, rgba(255,255,255,0.05) 0%, rgba(18,18,18,0.22) 48%, rgba(7,7,7,0.96) 100%)",
        }}
      />
      <canvas
        ref={outerCanvasRef}
        aria-hidden="true"
        className={`nd-orbit-cw absolute h-[1260px] w-[1260px] max-w-none pointer-events-none ${
          isFooter ? "top-[55%] left-[64%] opacity-75" : "top-[48%] left-1/2"
        }`}
        style={{ animationPlayState: inView ? "running" : "paused" }}
      />
      <canvas
        ref={innerCanvasRef}
        aria-hidden="true"
        className={`nd-orbit-ccw absolute h-[980px] w-[980px] max-w-none pointer-events-none ${
          isFooter ? "top-[55%] left-[64%] opacity-75" : "top-[48%] left-1/2"
        }`}
        style={{ animationPlayState: inView ? "running" : "paused" }}
      />
    </div>
  );
}

/* ─── FilmGrainOverlay: Zero-canvas-repaint GPU CSS optical grain tile (pauses offscreen) ─── */
const GRAIN_TILE_SIZE = 256;
let cachedGrainDataUrl: string | null = null;

function getMicroGrainDataUrl(): string | null {
  if (cachedGrainDataUrl) return cachedGrainDataUrl;
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = GRAIN_TILE_SIZE;
  c.height = GRAIN_TILE_SIZE;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  const img = ctx.createImageData(GRAIN_TILE_SIZE, GRAIN_TILE_SIZE);
  const d = img.data;
  let seed = 918273;
  for (let i = 0; i < d.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    const r1 = (seed >>> 24) & 255;
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    const r2 = (seed >>> 24) & 255;
    if (r1 < 222) {
      d[i + 3] = 0;
    } else {
      const lum = 105 + Math.floor((r2 / 255) * 90);
      const intensity = (r1 - 222) / 33;
      d[i] = lum;
      d[i + 1] = lum;
      d[i + 2] = lum;
      d[i + 3] = Math.round(16 + intensity * intensity * 56);
    }
  }
  ctx.putImageData(img, 0, 0);
  cachedGrainDataUrl = c.toDataURL("image/png");
  return cachedGrainDataUrl;
}

export function FilmGrainOverlay({
  opacity = 0.55,
  className = "",
}: {
  opacity?: number;
  className?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [tileUrl, setTileUrl] = useState<string | null>(null);
  const [inView, setInView] = useState(true);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const url = getMicroGrainDataUrl();
      if (url) setTileUrl(url);
    });
    const el = wrapRef.current;
    if (!el) return () => cancelAnimationFrame(id);

    let isIntersecting = true;
    const syncPlayState = () => {
      setInView(isIntersecting && !document.hidden);
    };
    const io = new IntersectionObserver(
      (entries) => {
        isIntersecting = entries[0]?.isIntersecting ?? true;
        syncPlayState();
      },
      { rootMargin: "120px 0px" }
    );
    io.observe(el);
    document.addEventListener("visibilitychange", syncPlayState);
    return () => {
      cancelAnimationFrame(id);
      io.disconnect();
      document.removeEventListener("visibilitychange", syncPlayState);
    };
  }, []);

  return (
    <div
      ref={wrapRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 z-[2] overflow-hidden ${className}`}
      style={{ opacity, contain: "strict" }}
    >
      {tileUrl && (
        <div
          className="nd-grain-live absolute -inset-6"
          style={{
            backgroundImage: `url("${tileUrl}")`,
            backgroundRepeat: "repeat",
            backgroundSize: `${GRAIN_TILE_SIZE}px ${GRAIN_TILE_SIZE}px`,
            animationPlayState: inView ? "running" : "paused",
          }}
        />
      )}
    </div>
  );
}

/* ─── BrandSocialIcon: Exact geometric X, Instagram, LinkedIn, and Globe glyphs ─── */
export function BrandSocialIcon({
  name,
  size = 14,
  className = "",
}: {
  name: "x" | "instagram" | "linkedin" | "globe";
  size?: number;
  className?: string;
}) {
  if (name === "x") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
        className={className}
      >
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
      </svg>
    );
  }
  if (name === "instagram") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
        className={className}
      >
        <path d="M7.8 2h8.4C19.4 2 22 4.6 22 7.8v8.4a5.8 5.8 0 0 1-5.8 5.8H7.8C4.6 22 2 19.4 2 16.2V7.8A5.8 5.8 0 0 1 7.8 2m-.2 2A3.6 3.6 0 0 0 4 7.6v8.8C4 18.39 5.61 20 7.6 20h8.8a3.6 3.6 0 0 0 3.6-3.6V7.6C20 5.61 18.39 4 16.4 4H7.6m9.65 1.5a1.25 1.25 0 0 1 1.25 1.25A1.25 1.25 0 0 1 17.25 8 1.25 1.25 0 0 1 16 6.75a1.25 1.25 0 0 1 1.25-1.25M12 7a5 5 0 0 1 5 5 5 5 0 0 1-5 5 5 5 0 0 1-5-5 5 5 0 0 1 5-5m0 2a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3z" />
      </svg>
    );
  }
  if (name === "linkedin") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
        className={className}
      >
        <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93zM6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37z" />
      </svg>
    );
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <circle cx="12" cy="12" r="9.25" />
      <ellipse cx="12" cy="12" rx="4.25" ry="9.25" />
      <path d="M3.2 9.2h17.6M3.2 14.8h17.6" />
    </svg>
  );
}

/* ─── FooterParticleWordmark: Interactive Cursor-Scattering Cal Sans Particle Cloud ─── */
export function FooterParticleWordmark({
  text = "iesaui",
  className = "",
}: {
  text?: string;
  className?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) {
      const id = requestAnimationFrame(() => setReducedMotion(true));
      return () => cancelAnimationFrame(id);
    }

    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    // Flat Float32Array stride 6: [x, y, ox, oy, vx, vy]
    let particles = new Float32Array(0);
    let count = 0;
    let rafId = 0;
    let isVisible = false;
    let isSettled = true;

    const pointer = { x: -9999, y: -9999, active: false };

    const sampleParticles = () => {
      const rect = wrap.getBoundingClientRect();
      width = Math.max(300, Math.round(rect.width));
      height = Math.max(120, Math.round(width * 0.315));

      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      const off = document.createElement("canvas");
      off.width = width;
      off.height = height;
      const octx = off.getContext("2d");
      if (!octx) return;

      let fontSize = Math.min(340, Math.max(76, Math.round(width * 0.36)));
      octx.font = `400 ${fontSize}px "Cal Sans", "DM Sans", sans-serif`;
      const measured = octx.measureText(text).width;
      if (measured > width * 0.96) {
        fontSize = Math.floor(fontSize * ((width * 0.96) / measured));
      }
      octx.clearRect(0, 0, width, height);
      octx.fillStyle = "#FFFFFF";
      octx.textBaseline = "middle";
      octx.textAlign = "left";
      octx.font = `400 ${fontSize}px "Cal Sans", "DM Sans", sans-serif`;
      octx.fillText(text, 2, height * 0.52);

      const imgData = octx.getImageData(0, 0, width, height).data;
      const step = width < 520 ? 3 : 4;
      const coords: number[] = [];

      for (let y = 0; y < height; y += step) {
        for (let x = 0; x < width; x += step) {
          const alpha = imgData[(y * width + x) * 4 + 3];
          if (alpha > 110) {
            coords.push(x, y);
          }
        }
      }

      count = coords.length / 2;
      particles = new Float32Array(count * 6);
      for (let i = 0; i < count; i++) {
        const px = coords[i * 2];
        const py = coords[i * 2 + 1];
        const base = i * 6;
        particles[base] = px;
        particles[base + 1] = py;
        particles[base + 2] = px;
        particles[base + 3] = py;
        particles[base + 4] = 0;
        particles[base + 5] = 0;
      }
      isSettled = false;
      startLoop();
    };

    const drawStaticOrTick = () => {
      rafId = 0;
      if (!isVisible || count === 0) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const radius = Math.max(64, width * 0.105);
      const rSq = radius * radius;
      let maxEnergy = 0;
      const pSize = width < 520 ? 2.1 : 2.55;

      // Batch resting crisp white dots first, highlighted scattered dots cleanly
      ctx.fillStyle = "#F4F4F4";
      ctx.beginPath();

      for (let i = 0; i < count; i++) {
        const b = i * 6;
        let x = particles[b];
        let y = particles[b + 1];
        const ox = particles[b + 2];
        const oy = particles[b + 3];
        let vx = particles[b + 4];
        let vy = particles[b + 5];

        if (pointer.active) {
          const dx = x - pointer.x;
          const dy = y - pointer.y;
          const dSq = dx * dx + dy * dy;
          if (dSq < rSq && dSq > 0.01) {
            const dist = Math.sqrt(dSq);
            const force = (1 - dist / radius) * 9.5;
            const inv = 1 / dist;
            vx += dx * inv * force + -dy * inv * (force * 0.14);
            vy += dy * inv * force + dx * inv * (force * 0.14);
          }
        }

        // Calm spring return home
        vx += (ox - x) * 0.068;
        vy += (oy - y) * 0.068;
        vx *= 0.85;
        vy *= 0.85;
        x += vx;
        y += vy;

        particles[b] = x;
        particles[b + 1] = y;
        particles[b + 4] = vx;
        particles[b + 5] = vy;

        const disp = Math.abs(x - ox) + Math.abs(y - oy) + Math.abs(vx) + Math.abs(vy);
        if (disp > maxEnergy) maxEnergy = disp;

        if (disp < 8) {
          ctx.rect(x - pSize * 0.5, y - pSize * 0.5, pSize, pSize);
        }
      }
      ctx.fill();

      // Render high-energy scattered crimson accent particles on separate crisp pass
      ctx.fillStyle = "#F02B42";
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const b = i * 6;
        const x = particles[b];
        const y = particles[b + 1];
        const disp =
          Math.abs(x - particles[b + 2]) +
          Math.abs(y - particles[b + 3]) +
          Math.abs(particles[b + 4]) +
          Math.abs(particles[b + 5]);
        if (disp >= 8) {
          ctx.rect(x - pSize * 0.55, y - pSize * 0.55, pSize * 1.1, pSize * 1.1);
        }
      }
      ctx.fill();

      if (pointer.active || maxEnergy > 0.18) {
        isSettled = false;
        rafId = requestAnimationFrame(drawStaticOrTick);
      } else {
        isSettled = true;
      }
    };

    const startLoop = () => {
      if (!rafId && isVisible) {
        rafId = requestAnimationFrame(drawStaticOrTick);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
      pointer.active = true;
      if (isSettled) startLoop();
    };

    const onPointerLeave = () => {
      pointer.active = false;
      pointer.x = -9999;
      pointer.y = -9999;
      if (isVisible) startLoop();
    };

    const io = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? false;
        if (isVisible) startLoop();
      },
      { threshold: 0.02 }
    );
    io.observe(wrap);

    const ro = new ResizeObserver(() => sampleParticles());
    ro.observe(wrap);

    document.fonts?.ready?.then(() => sampleParticles());
    sampleParticles();

    canvas.addEventListener("pointermove", onPointerMove, { passive: true });
    canvas.addEventListener("pointerleave", onPointerLeave, { passive: true });

    return () => {
      cancelAnimationFrame(rafId);
      io.disconnect();
      ro.disconnect();
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerleave", onPointerLeave);
    };
  }, [text]);

  if (reducedMotion) {
    return (
      <div
        className={`nd-font-cal font-normal text-white lowercase select-none ${className}`}
        style={{
          fontSize: "clamp(5.2rem, 20.5vw, 19.8rem)",
          lineHeight: 0.76,
          letterSpacing: "-0.055em",
        }}
      >
        {text}
      </div>
    );
  }

  return (
    <div ref={wrapRef} className={`relative w-full ${className}`} data-cursor="link">
      <span className="sr-only">{text}</span>
      <canvas ref={canvasRef} className="block w-full touch-none" />
    </div>
  );
}
