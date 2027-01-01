"use client";

import React from "react";
import { useFestive } from "@/context/FestiveContext";
import type { FestiveIconKey, FestiveSeason } from "@/lib/festive";

function FestiveIcon({ icon, accent, secondary }: { icon: FestiveIconKey; accent: string; secondary?: string | null }) {
  switch (icon) {
    case "star":
      return (
        <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true" className="shrink-0">
          <path d="M6 0.8L7.25 4.75L11.2 6L7.25 7.25L6 11.2L4.75 7.25L0.8 6L4.75 4.75L6 0.8Z" fill={accent} />
        </svg>
      );
    case "heart":
      return (
        <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true" className="shrink-0">
          <path
            d="M6 10.4L5.2 9.68C2.4 7.15 0.6 5.5 0.6 3.55C0.6 1.95 1.85 0.75 3.4 0.75C4.3 0.75 5.18 1.18 6 1.88C6.82 1.18 7.7 0.75 8.6 0.75C10.15 0.75 11.4 1.95 11.4 3.55C11.4 5.5 9.6 7.15 6.8 9.68L6 10.4Z"
            fill={accent}
          />
        </svg>
      );
    case "gear":
      return (
        <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true" className="shrink-0">
          <path
            d="M5.1 0.8H6.9L7.25 2.25C7.6 2.38 7.93 2.57 8.22 2.81L9.62 2.28L10.52 3.84L9.4 4.86C9.46 5.23 9.46 5.61 9.4 5.98L10.52 7L9.62 8.56L8.22 8.03C7.93 8.27 7.6 8.46 7.25 8.59L6.9 10.04H5.1L4.75 8.59C4.4 8.46 4.07 8.27 3.78 8.03L2.38 8.56L1.48 7L2.6 5.98C2.54 5.61 2.54 5.23 2.6 4.86L1.48 3.84L2.38 2.28L3.78 2.81C4.07 2.57 4.4 2.38 4.75 2.25L5.1 0.8Z"
            fill={accent}
          />
          <circle cx="6" cy="5.42" r="1.5" fill="currentColor" opacity="0.85" />
        </svg>
      );
    case "cross":
      return (
        <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true" className="shrink-0">
          <path d="M5.2 1H6.8V4.2H10V5.8H6.8V11H5.2V5.8H2V4.2H5.2V1Z" fill={accent} />
        </svg>
      );
    case "crescent":
      return (
        <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true" className="shrink-0">
          <path
            d="M7.6 1.2C4.95 1.2 2.8 3.35 2.8 6C2.8 8.65 4.95 10.8 7.6 10.8C8.36 10.8 9.08 10.62 9.72 10.3C8.92 10.98 7.88 11.4 6.75 11.4C3.85 11.4 1.5 9.05 1.5 6.15C1.5 3.25 3.85 0.9 6.75 0.9C7.88 0.9 8.92 1.32 9.72 2C9.08 1.5 8.36 1.2 7.6 1.2Z"
            fill={accent}
          />
          <circle cx="8.9" cy="4.1" r="1.05" fill={secondary || accent} />
        </svg>
      );
    case "flag":
      return (
        <span className="inline-flex h-[9px] w-[12px] shrink-0 overflow-hidden border border-black/20" aria-hidden="true">
          <span className="w-1/3 h-full" style={{ backgroundColor: accent }} />
          <span className="w-1/3 h-full bg-white" />
          <span className="w-1/3 h-full" style={{ backgroundColor: accent }} />
        </span>
      );
    case "crest":
      return (
        <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true" className="shrink-0">
          <path d="M6 1L10.5 2.6V6.2C10.5 8.65 8.55 10.4 6 11.2C3.45 10.4 1.5 8.65 1.5 6.2V2.6L6 1Z" fill={accent} />
          <path d="M6 2.8L8.8 3.8V6.1C8.8 7.7 7.6 8.9 6 9.45V2.8Z" fill={secondary || "#070707"} opacity="0.5" />
        </svg>
      );
    case "pine":
      return (
        <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true" className="shrink-0">
          <path d="M6 0.8L8.6 4.4H7.2L9.5 7.4H7.8L10.2 10H1.8L4.2 7.4H2.5L4.8 4.4H3.4L6 0.8Z" fill={secondary || "#008751"} />
          <circle cx="6" cy="1.1" r="1" fill={accent} />
        </svg>
      );
    case "spark":
    default:
      return (
        <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true" className="shrink-0">
          <path d="M6 0.5L7.1 4.1L10.8 3.2L8.2 6L10.8 8.8L7.1 7.9L6 11.5L4.9 7.9L1.2 8.8L3.8 6L1.2 3.2L4.9 4.1L6 0.5Z" fill={accent} />
        </svg>
      );
  }
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return `rgba(224,180,52,${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

export function FestiveLogoTagBadge({
  season,
  variant = "light",
  compact = false,
  className = "",
}: {
  season: FestiveSeason;
  variant?: "light" | "dark";
  compact?: boolean;
  className?: string;
}) {
  const isDark = variant === "dark";
  const accent = season.accent || "#E0B434";

  return (
    <span
      title={season.wish}
      aria-label={season.wish}
      className={`group/festive relative inline-flex items-center gap-1 px-1.5 py-[2.5px] font-mono text-[8.5px] sm:text-[9px] font-bold uppercase tracking-[0.12em] leading-none border whitespace-nowrap select-none shrink-0 ${className}`}
      style={{
        borderColor: isDark ? hexToRgba(accent, 0.72) : hexToRgba(accent, 0.85),
        backgroundColor: isDark ? hexToRgba(accent, 0.14) : hexToRgba(accent, 0.1),
        color: isDark ? "#FFFFFF" : "#070707",
        boxShadow: season.shimmer ? `0 0 0 1px ${hexToRgba(accent, 0.25)}` : undefined,
      }}
    >
      <FestiveIcon icon={season.icon} accent={accent} secondary={season.accentSecondary} />
      {compact ? (
        <span>{season.shortLabel}</span>
      ) : (
        <>
          <span className="sm:hidden">{season.shortLabel}</span>
          <span className="hidden sm:inline">{season.label}</span>
        </>
      )}

      {/* Desktop hover tooltip showing full festive wish */}
      <span
        role="tooltip"
        className="pointer-events-none hidden lg:group-hover/festive:block absolute left-1/2 -translate-x-1/2 top-full mt-2 z-[60] whitespace-nowrap bg-[#070707] text-white border border-white/20 px-2.5 py-1.5 font-mono text-[9.5px] font-medium normal-case tracking-[0.04em] shadow-[0_10px_28px_rgba(0,0,0,0.45)]"
        style={{ borderTopColor: accent, borderTopWidth: 2 }}
      >
        {season.wish}
      </span>
    </span>
  );
}

export default function FestiveLogoTag({
  variant = "light",
  compact = false,
  className = "",
}: {
  variant?: "light" | "dark";
  compact?: boolean;
  className?: string;
}) {
  const { season } = useFestive();
  if (!season) return null;
  return (
    <FestiveLogoTagBadge
      season={season}
      variant={variant}
      compact={compact}
      className={className}
    />
  );
}
