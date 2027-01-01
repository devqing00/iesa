"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import {
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
} from "@/components/landing/MotionPrimitives";
import { useFestive } from "@/context/FestiveContext";

export type EcosystemKind = "public" | "alumni" | "student" | "admin";

export function getEcosystemFromPath(path: string | null | undefined): EcosystemKind {
  const p = (path || "/").split("?")[0].split("#")[0];
  if (p === "/alumni" || p.startsWith("/alumni/")) return "alumni";
  if (p === "/admin" || p.startsWith("/admin/")) return "admin";
  if (p === "/dashboard" || p.startsWith("/dashboard/")) return "student";
  return "public";
}

export const ECOSYSTEM_PRELOADER_THEME: Record<
  EcosystemKind,
  {
    headerTag: string;
    mobileHeaderTag: string;
    accent: string;
    phase1: string;
    phase2Prefix: string;
    footerOrg: string;
  }
> = {
  public: {
    headerTag: "IESAUI · PUBLIC ARCHITECTURE",
    mobileHeaderTag: "IESAUI · PUBLIC",
    accent: "#F02B42",
    phase1: "[ 01 / CALIBRATING ]",
    phase2Prefix: "[ 02 / OPENING",
    footerOrg: "UNIVERSITY OF IBADAN · IPE",
  },
  alumni: {
    headerTag: "IESAUI · ALUMNI PORTAL",
    mobileHeaderTag: "IESAUI · ALUMNI",
    accent: "#F02B42",
    phase1: "[ 01 / GRADUATE NET ]",
    phase2Prefix: "[ 02 / ALUMNI ·",
    footerOrg: "UI IPE GRADUATE NETWORK",
  },
  student: {
    headerTag: "IESAUI · STUDENT PORTAL",
    mobileHeaderTag: "IESAUI · STUDENT",
    accent: "#54C1AF",
    phase1: "[ 01 / SYNCING HUB ]",
    phase2Prefix: "[ 02 / HUB ·",
    footerOrg: "UNDERGRADUATE · UI IPE",
  },
  admin: {
    headerTag: "IESAUI · ADMIN CONSOLE",
    mobileHeaderTag: "IESAUI · ADMIN",
    accent: "#C8F35B",
    phase1: "[ 01 / LOADING ]",
    phase2Prefix: "[ 02 / OPS ·",
    footerOrg: "EXECUTIVE OPERATIONS",
  },
};

function formatDestinationSlug(href: string): string {
  const clean = href.split("?")[0].split("#")[0] || "/";
  if (clean === "/") return "HOME";
  return clean.replace(/^\//, "").toUpperCase();
}

export function EcosystemPreloaderView({
  ecosystem,
  pct,
  lifted,
}: {
  ecosystem: EcosystemKind;
  pct: number;
  lifted?: boolean;
  targetSlug?: string;
}) {
  const t = ECOSYSTEM_PRELOADER_THEME[ecosystem];
  const { season } = useFestive();
  const accent = season?.accent || t.accent;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-[10000] bg-[#070707] text-white flex flex-col items-center justify-center px-4 sm:px-10 py-6 pointer-events-none select-none overflow-hidden"
      style={{
        transform: lifted ? "translate3d(0, -100%, 0)" : "translate3d(0, 0, 0)",
        transition: "transform 520ms cubic-bezier(0.77, 0, 0.175, 1)",
      }}
    >
      <HeroToroidalVortexCanvas variant="hero" />
      <FilmGrainOverlay opacity={0.48} />

      {/* Center Rotating Orbital Caliper around iesaui */}
      <div className="relative z-10 flex flex-col items-center justify-center">
        <div className="relative flex items-center justify-center">
          <svg
            viewBox="0 0 220 220"
            className="h-40 w-40 sm:h-52 sm:w-52 animate-[spin_9s_linear_infinite]"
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
              stroke={accent}
              strokeWidth="1.6"
              strokeDasharray="110 380"
              strokeLinecap="round"
            />
          </svg>
          <span className="absolute nd-font-cal text-3xl sm:text-4xl tracking-[-0.04em] lowercase text-white">
            iesaui
          </span>
        </div>

        {/* Precision horizontal progress bar */}
        <div className="mt-7 w-52 sm:w-72 h-[2px] bg-white/15 overflow-hidden">
          <div
            className="h-full"
            style={{
              width: `${pct}%`,
              backgroundColor: accent,
              transition: "width 70ms linear",
            }}
          />
        </div>
      </div>
    </div>
  );
}

function EcosystemTransitionInner() {
  const pathname = usePathname();
  const [phase, setPhase] = useState<"gone" | "loading" | "lifted">("gone");
  const [pct, setPct] = useState(0);
  const [ecosystem, setEcosystem] = useState<EcosystemKind>("public");
  const [targetSlug, setTargetSlug] = useState<string>("");

  const rafRef = useRef<number>(0);
  const timerRef = useRef<number | null>(null);
  const safetyRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const prevPathRef = useRef<string>(pathname);
  const phaseRef = useRef(phase);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  const stopAll = () => {
    cancelAnimationFrame(rafRef.current);
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (safetyRef.current) {
      window.clearTimeout(safetyRef.current);
      safetyRef.current = null;
    }
  };

  const liftCurtain = () => {
    cancelAnimationFrame(rafRef.current);
    if (safetyRef.current) {
      window.clearTimeout(safetyRef.current);
      safetyRef.current = null;
    }
    setPct(100);
    timerRef.current = window.setTimeout(() => {
      setPhase("lifted");
      timerRef.current = window.setTimeout(() => {
        setPhase("gone");
        setPct(0);
      }, 540);
    }, 90);
  };

  // Detect completed route change
  useEffect(() => {
    if (prevPathRef.current !== pathname) {
      prevPathRef.current = pathname;
      if (phaseRef.current === "loading") {
        const elapsed = performance.now() - startTimeRef.current;
        const remain = Math.max(0, 260 - elapsed);
        if (timerRef.current) window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(liftCurtain, remain);
      }
    }
  }, [pathname]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const onClickCapture = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

      const anchor = (e.target as HTMLElement | null)?.closest("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;

      const rawHref = anchor.getAttribute("href") || "";
      if (
        !rawHref ||
        rawHref.startsWith("#") ||
        rawHref.startsWith("mailto:") ||
        rawHref.startsWith("tel:") ||
        rawHref.startsWith("javascript:")
      ) {
        return;
      }

      let destUrl: URL;
      try {
        destUrl = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (destUrl.origin !== window.location.origin) return;
      if (destUrl.pathname === window.location.pathname && destUrl.search === window.location.search) {
        return;
      }
      if (destUrl.pathname.startsWith("/api/")) return;

      stopAll();
      startTimeRef.current = performance.now();
      setEcosystem(getEcosystemFromPath(destUrl.pathname));
      setTargetSlug(formatDestinationSlug(destUrl.pathname));
      setPct(12);
      setPhase("loading");

      const tick = (now: number) => {
        const elapsed = now - startTimeRef.current;
        const p = Math.min(92, Math.round(12 + (1 - Math.exp(-elapsed / 260)) * 80));
        setPct(p);
        if (phaseRef.current === "loading") {
          rafRef.current = requestAnimationFrame(tick);
        }
      };
      rafRef.current = requestAnimationFrame(tick);

      safetyRef.current = window.setTimeout(liftCurtain, 1600);
    };

    document.addEventListener("click", onClickCapture, true);
    return () => {
      document.removeEventListener("click", onClickCapture, true);
      stopAll();
    };
  }, []);

  if (phase === "gone") return null;

  return (
    <EcosystemPreloaderView
      ecosystem={ecosystem}
      pct={pct}
      lifted={phase === "lifted"}
      targetSlug={targetSlug}
    />
  );
}

export default function EcosystemRouteTransition() {
  return (
    <Suspense fallback={null}>
      <EcosystemTransitionInner />
    </Suspense>
  );
}
