"use client";

import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

const emptySubscribe = () => () => {};

interface BirthdayCelebrantDelightProps {
  firstName?: string;
}

const CELEBRATION_COLORS = ["#FFE074", "#E0B434", "#F02B42", "#84CC3D", "#3EA898", "#8E74D1"];
const INTERVAL_MS = 18_000;
const MAX_AUTO_BURSTS = 12;

const AMBIENT_SPARKLES = [
  { left: "6%", top: "14%", size: 11, dur: "3.4s", delay: "0s" },
  { left: "18%", top: "28%", size: 8, dur: "4.1s", delay: "0.9s" },
  { left: "84%", top: "16%", size: 12, dur: "3.8s", delay: "0.4s" },
  { left: "92%", top: "32%", size: 9, dur: "4.4s", delay: "1.3s" },
  { left: "76%", top: "24%", size: 8, dur: "3.9s", delay: "1.8s" },
  { left: "11%", top: "42%", size: 9, dur: "4.6s", delay: "0.6s" },
] as const;

export default function BirthdayCelebrantDelight({
  firstName,
}: BirthdayCelebrantDelightProps) {
  const [dismissed, setDismissed] = useState(false);
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const burstCountRef = useRef(0);
  const confettiFnRef = useRef<((opts?: Record<string, unknown>) => Promise<null> | null) | null>(
    null,
  );

  const ensureConfetti = useCallback(async () => {
    if (confettiFnRef.current) return confettiFnRef.current;
    try {
      const mod = await import("canvas-confetti");
      confettiFnRef.current = mod.default as unknown as (
        opts?: Record<string, unknown>,
      ) => Promise<null> | null;
      return confettiFnRef.current;
    } catch {
      return null;
    }
  }, []);

  const fireBurst = useCallback(
    async (style: "grand" | "gentle") => {
      if (typeof window === "undefined") return;
      if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
      if (document.visibilityState !== "visible") return;

      const confetti = await ensureConfetti();
      if (!confetti) return;

      if (style === "grand") {
        // Dual-corner celebratory welcome salute
        void confetti({
          particleCount: 48,
          angle: 60,
          spread: 58,
          origin: { x: 0.04, y: 0.72 },
          colors: CELEBRATION_COLORS,
          scalar: 0.9,
          ticks: 210,
          disableForReducedMotion: true,
        });
        void confetti({
          particleCount: 48,
          angle: 120,
          spread: 58,
          origin: { x: 0.96, y: 0.72 },
          colors: CELEBRATION_COLORS,
          scalar: 0.9,
          ticks: 210,
          disableForReducedMotion: true,
        });
      } else {
        // Light, charming periodic pop from alternating side
        const fromLeft = burstCountRef.current % 2 === 0;
        void confetti({
          particleCount: 24,
          angle: fromLeft ? 62 : 118,
          spread: 46,
          origin: { x: fromLeft ? 0.06 : 0.94, y: 0.78 },
          colors: CELEBRATION_COLORS,
          scalar: 0.82,
          ticks: 180,
          disableForReducedMotion: true,
        });
      }
    },
    [ensureConfetti],
  );

  useEffect(() => {
    if (dismissed) return;

    // Initial welcome pop shortly after page settles
    const initialTimer = window.setTimeout(() => {
      burstCountRef.current = 1;
      void fireBurst("grand");
    }, 650);

    // Gentle periodic pops while tab is visible (capped so it stays delightful)
    const interval = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      if (burstCountRef.current >= MAX_AUTO_BURSTS) return;
      burstCountRef.current += 1;
      void fireBurst("gentle");
    }, INTERVAL_MS);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, [dismissed, fireBurst]);

  if (!mounted || dismissed) return null;

  const displayName = firstName?.trim() || "Champ";

  return createPortal(
    <>
      {/* Subtle non-interactive ambient golden sparkles near top edges */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[38] overflow-hidden"
      >
        {AMBIENT_SPARKLES.map((s, idx) => (
          <span
            key={idx}
            className="nd-birthday-twinkle absolute text-[#FFE074] select-none"
            style={
              {
                left: s.left,
                top: s.top,
                fontSize: `${s.size}px`,
                "--nd-dur": s.dur,
                "--nd-delay": s.delay,
                textShadow: "0 0 10px rgba(255, 224, 116, 0.7)",
              } as React.CSSProperties
            }
          >
            ✦
          </span>
        ))}
      </div>

      {/* Minimalistic floating golden birthday keepsake pill (bottom-left, away from Chat dock) */}
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-4 left-4 z-[52] flex items-center gap-2.5 px-3.5 py-2 bg-[#0B0B0B]/95 text-white border border-[#E0B434]/80 shadow-[0_0_24px_rgba(224,180,52,0.32),0_10px_28px_rgba(0,0,0,0.45)] backdrop-blur-md"
      >
        <span
          aria-hidden="true"
          className="nd-birthday-twinkle text-[#FFE074] text-xs leading-none"
          style={{ ["--nd-dur" as string]: "2.6s" }}
        >
          ✦
        </span>

        <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#FFF3BD]">
          Happy Birthday, {displayName}
        </span>

        <button
          type="button"
          onClick={() => void fireBurst("grand")}
          title="Pop confetti"
          data-cursor="button"
          className="px-2 py-0.5 bg-[#E0B434] text-[#070707] hover:bg-[#FFE074] font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] transition-colors cursor-pointer"
        >
          Pop ✦
        </button>

        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Hide birthday celebration"
          title="Hide"
          className="text-white/45 hover:text-white text-xs leading-none pl-0.5 cursor-pointer"
        >
          ×
        </button>
      </div>
    </>,
    document.body,
  );
}
