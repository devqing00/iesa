"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";

type RevealDirection = "left" | "right";
type RevealTrigger = "onAppear" | "inView";
type HeadingTag = "h1" | "h2" | "h3" | "h4" | "p" | "div" | "span";

export interface TextRevealProps {
  /** Single line string or array of lines so each line gets its own crisp block wipe */
  text: string | string[];
  as?: HeadingTag;
  className?: string;
  lineClassName?: string;
  /** Primary wipe accent color (default Neiden crimson #F02B42) */
  revealColor?: string;
  /** Secondary wipe cover color (switches behind text reveal) */
  revealColor2?: string;
  /** Initial text color before reveal finishes (default transparent) */
  beforeColor?: string;
  /** Final text color after reveal */
  afterColor?: string;
  /** Wipe direction */
  direction?: RevealDirection;
  /** Trigger mode */
  trigger?: RevealTrigger;
  /** Duration per wipe leg in ms (Mahadeva cubic-bezier(0.7, 0, 0.3, 1)) */
  duration?: number;
  /** Pause between wipe-in and wipe-out in ms */
  pause?: number;
  /** Initial delay before reveal starts in ms */
  delay?: number;
  /** Extra vertical padding on the block wipe overlay in px (Mahadeva default 4) */
  overlayVerticalPadding?: number;
  /** Stagger between lines in ms when `text` is an array */
  lineStagger?: number;
  /** Horizontal alignment of lines and wrapped words */
  align?: "left" | "center" | "center-mobile";
}

/**
 * Dual-layer horizontal block-wipe text reveal modeled directly on Mahadeva's
 * TextReveal.BzGNp1YB component: word-level spans with `cubic-bezier(0.7, 0, 0.3, 1)`
 * color transition hidden behind two staggered `scaleX` overlays whose
 * `transformOrigin` flips from entry edge to exit edge.
 */
export function TextReveal({
  text,
  as = "h2",
  className = "",
  lineClassName = "",
  revealColor = "#F02B42",
  revealColor2 = "#111111",
  beforeColor = "transparent",
  afterColor = "#000000",
  direction = "left",
  trigger = "inView",
  duration = 280,
  pause = 20,
  delay = 0,
  overlayVerticalPadding = 4,
  lineStagger = 80,
  align = "left",
}: TextRevealProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const completedRef = useRef(false);
  const [revealedLines, setRevealedLines] = useState<Record<number, boolean>>({});
  const textKey = Array.isArray(text) ? text.join("\n") : text;

  const lines = useMemo(() => {
    const raw = textKey.split("\n");
    return raw.map((line) => {
      const words = line.trim().split(/\s+/).filter(Boolean);
      return words.map((w, idx) => (idx < words.length - 1 ? `${w} ` : w));
    });
  }, [textKey]);

  const lineCount = lines.length;

  useEffect(() => {
    if (typeof window === "undefined") return;
    const root = containerRef.current;
    if (!root) return;

    const showAllTextImmediately = () => {
      completedRef.current = true;
      const all: Record<number, boolean> = {};
      for (let i = 0; i < lineCount; i++) {
        all[i] = true;
      }
      setRevealedLines(all);
      root.querySelectorAll<HTMLElement>(".reveal-overlay, .reveal-overlay-2").forEach((ov) => {
        ov.style.transform = "scaleX(0)";
      });
    };

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || completedRef.current) {
      showAllTextImmediately();
      return;
    }

    let cancelled = false;
    let started = false;
    const timers: number[] = [];
    const animations: Animation[] = [];

    const runSequence = () => {
      if (cancelled || started) return;
      started = true;

      const blockEls = Array.from(
        root.querySelectorAll<HTMLElement>("[data-reveal-block]")
      );

      if (blockEls.length === 0) {
        showAllTextImmediately();
        return;
      }

      const easing = "cubic-bezier(0.7, 0, 0.3, 1)";
      const enterFromLeft = direction === "left";
      const enterOrigin = enterFromLeft ? "left center" : "right center";
      const exitOrigin = enterFromLeft ? "right center" : "left center";

      const maxTotalMs = delay + blockEls.length * lineStagger + duration * 4 + pause + 250;

      blockEls.forEach((blockEl, lineIndex) => {
        const overlay1 = blockEl.querySelector<HTMLElement>(".reveal-overlay");
        const overlay2 = blockEl.querySelector<HTMLElement>(".reveal-overlay-2");
        if (!overlay1 || !overlay2) return;

        const rect = blockEl.getBoundingClientRect();
        const w = Math.max(rect.width, blockEl.offsetWidth);
        const h = Math.max(rect.height, blockEl.offsetHeight);
        const pad = overlayVerticalPadding;

        [overlay1, overlay2].forEach((ov) => {
          ov.style.left = "0px";
          ov.style.top = `-${pad}px`;
          ov.style.width = `${w}px`;
          ov.style.height = `${h + pad * 2}px`;
          ov.style.transform = "scaleX(0)";
          ov.style.transformOrigin = enterOrigin;
        });

        const lineDelay = delay + lineIndex * lineStagger;

        const t1 = window.setTimeout(() => {
          if (cancelled) return;
          const anim1 = overlay1.animate(
            [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }],
            { duration, fill: "forwards", easing }
          );
          animations.push(anim1);

          anim1.onfinish = () => {
            if (cancelled) return;
            const anim2 = overlay2.animate(
              [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }],
              { duration, fill: "forwards", easing }
            );
            animations.push(anim2);

            anim2.onfinish = () => {
              if (cancelled) return;
              setRevealedLines((prev) =>
                prev[lineIndex] ? prev : { ...prev, [lineIndex]: true }
              );

              overlay1.style.transformOrigin = exitOrigin;
              overlay2.style.transformOrigin = exitOrigin;

              const t2 = window.setTimeout(() => {
                if (cancelled) return;
                const exit2 = overlay2.animate(
                  [{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }],
                  { duration, fill: "forwards", easing }
                );
                animations.push(exit2);

                exit2.onfinish = () => {
                  if (cancelled) return;
                  const exit1 = overlay1.animate(
                    [{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }],
                    { duration, fill: "forwards", easing }
                  );
                  animations.push(exit1);
                  exit1.onfinish = () => {
                    if (lineIndex === blockEls.length - 1) {
                      completedRef.current = true;
                    }
                  };
                };
              }, pause);
              timers.push(t2);
            };
          };
        }, lineDelay);

        // Deterministic fallback timer guarantees text always flips to afterColor on schedule
        const tRevealFallback = window.setTimeout(() => {
          if (!cancelled) {
            setRevealedLines((prev) =>
              prev[lineIndex] ? prev : { ...prev, [lineIndex]: true }
            );
          }
        }, lineDelay + duration * 2 + 40);

        timers.push(t1, tRevealFallback);
      });

      // Guarantee final revealed state even if tab was throttled
      const safety = window.setTimeout(() => {
        if (!cancelled) showAllTextImmediately();
      }, maxTotalMs);
      timers.push(safety);
    };

    let observer: IntersectionObserver | null = null;
    let rafId = 0;

    const checkInViewport = () => {
      if (cancelled || started) return;
      const r = root.getBoundingClientRect();
      const vh = window.innerHeight || 900;
      if (r.top < vh * 0.92 && r.bottom > vh * 0.04) {
        runSequence();
        observer?.disconnect();
        window.removeEventListener("scroll", onScrollCheck);
      }
    };

    const onScrollCheck = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(checkInViewport);
    };

    if (trigger === "onAppear") {
      rafId = requestAnimationFrame(runSequence);
    } else {
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              runSequence();
              observer?.disconnect();
              window.removeEventListener("scroll", onScrollCheck);
              break;
            }
          }
        },
        { threshold: 0.15, rootMargin: "0px 0px -8% 0px" }
      );
      observer.observe(root);
      window.addEventListener("scroll", onScrollCheck, { passive: true });
      rafId = requestAnimationFrame(checkInViewport);
    }

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener("scroll", onScrollCheck);
      timers.forEach((t) => window.clearTimeout(t));
      animations.forEach((a) => {
        try {
          a.cancel();
        } catch {
          // ignore
        }
      });
    };
  }, [delay, direction, duration, lineCount, lineStagger, overlayVerticalPadding, pause, trigger]);

  const Tag = as;

  return (
    <Tag ref={containerRef as React.RefObject<never>} className={className}>
      <span
        className={
          align === "center"
            ? "inline-flex flex-col items-center text-center"
            : align === "center-mobile"
            ? "inline-flex flex-col items-center text-center lg:items-start lg:text-left"
            : "inline-flex flex-col items-start"
        }
      >
      {lines.map((words, lineIdx) => {
          const isLineRevealed = Boolean(revealedLines[lineIdx]);
          return (
          <span
            key={lineIdx}
            data-reveal-block="true"
            className={`relative inline-block m-0 p-0 ${lineClassName}`}
          >
            <span
              className={
                align === "center"
                  ? "inline-flex flex-wrap items-baseline justify-center"
                  : align === "center-mobile"
                  ? "inline-flex flex-wrap items-baseline justify-center lg:justify-start"
                  : "inline-flex flex-wrap items-baseline"
              }
            >
              {words.map((word, wordIdx) => (
                <span
                  key={wordIdx}
                  data-reveal-child="true"
                  data-after-color={afterColor}
                  style={{
                    color: isLineRevealed ? afterColor : beforeColor,
                    transition: "color 0.25s cubic-bezier(0.7, 0, 0.3, 1)",
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {word}
                </span>
              ))}
            </span>

            <span
              aria-hidden="true"
              className="reveal-overlay pointer-events-none absolute top-0 left-0 w-full h-full"
              style={{
                background: revealColor,
                transform: "scaleX(0)",
                zIndex: 5,
              }}
            />
            <span
              aria-hidden="true"
              className="reveal-overlay-2 pointer-events-none absolute top-0 left-0 w-full h-full"
              style={{
                background: revealColor2,
                transform: "scaleX(0)",
                zIndex: 6,
              }}
            />
          </span>
          );
        })}
      </span>
    </Tag>
  );
}
