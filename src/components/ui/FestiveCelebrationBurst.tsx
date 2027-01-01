"use client";

import { useEffect } from "react";
import { useFestive } from "@/context/FestiveContext";
import { getLagosDateParts } from "@/lib/festive";

/**
 * Fires a brief, tasteful one-time confetti burst on major festive days
 * (New Year's Day, Christmas Day, Eid Day 1, Oct 1, or custom confetti-enabled season).
 * Gated per-day in localStorage and respects prefers-reduced-motion.
 */
export default function FestiveCelebrationBurst({
  audience = "student",
}: {
  audience?: "student" | "admin" | "alumni";
}) {
  const { season } = useFestive();

  useEffect(() => {
    if (!season || !season.isMajorDay) return;
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const { key: todayKey } = getLagosDateParts();
    const storageKey = `iesaui:festive-burst:${season.id}:${todayKey}:${audience}`;
    try {
      if (window.localStorage.getItem(storageKey) === "1") return;
    } catch {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (cancelled) return;
      try {
        const confettiModule = await import("canvas-confetti");
        const confetti = confettiModule.default;
        if (cancelled || !confetti) return;

        const colors = [
          season.accent,
          season.accentSecondary || "#FFFFFF",
          "#F02B42",
        ];

        confetti({
          particleCount: 38,
          angle: 60,
          spread: 58,
          origin: { x: 0.04, y: 0.65 },
          colors,
          disableForReducedMotion: true,
        });
        window.setTimeout(() => {
          if (cancelled) return;
          confetti({
            particleCount: 38,
            angle: 120,
            spread: 58,
            origin: { x: 0.96, y: 0.65 },
            colors,
            disableForReducedMotion: true,
          });
        }, 220);

        try {
          window.localStorage.setItem(storageKey, "1");
        } catch {
          // ignore storage quota errors
        }
      } catch {
        // non-critical
      }
    }, 650);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [season, audience]);

  return null;
}
