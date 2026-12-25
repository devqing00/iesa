"use client";

import React from "react";

/**
 * Generates a mathematically symmetrical spur gear SVG path (evenodd)
 * with identical teeth, root fillets, and concentric center bore.
 */
function buildGearPath(
  cx: number,
  cy: number,
  teeth: number,
  rRoot: number,
  rOuter: number,
  rHole: number,
): string {
  const step = (Math.PI * 2) / teeth;
  const pts: string[] = [];

  for (let i = 0; i < teeth; i++) {
    const base = i * step - Math.PI / 2;
    const a0 = base;
    const a1 = base + step * 0.2;
    const a2 = base + step * 0.28;
    const a3 = base + step * 0.56;
    const a4 = base + step * 0.64;

    const p = (r: number, a: number) =>
      `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;

    pts.push(i === 0 ? `M ${p(rRoot, a0)}` : `L ${p(rRoot, a0)}`);
    pts.push(`L ${p(rRoot, a1)}`);
    pts.push(`L ${p(rOuter, a2)}`);
    pts.push(`L ${p(rOuter, a3)}`);
    pts.push(`L ${p(rRoot, a4)}`);
  }

  pts.push("Z");

  // Concentric center bore cut-out (evenodd)
  const hole = `M ${(cx + rHole).toFixed(2)} ${cy.toFixed(2)} A ${rHole} ${rHole} 0 1 0 ${(cx - rHole).toFixed(2)} ${cy.toFixed(2)} A ${rHole} ${rHole} 0 1 0 ${(cx + rHole).toFixed(2)} ${cy.toFixed(2)} Z`;

  return `${pts.join(" ")} ${hole}`;
}

const GEAR_PATH_10 = buildGearPath(50, 50, 10, 34, 46, 15);

/**
 * Unified IESA orbital caliper + gear loader inspired by the preloader centerpiece.
 * Works cleanly at inline button sizes (14-24px) and full section sizes (40-96px).
 */
export function GearSpinner({
  size = 18,
  className = "",
  label = "Loading",
  accentColor,
  tone = "inherit",
}: {
  size?: number;
  className?: string;
  label?: string;
  accentColor?: string;
  tone?: "inherit" | "light" | "dark";
}) {
  const isSection = size >= 36;
  const ringAccent = accentColor ?? (isSection ? "#3EA898" : "currentColor");
  const dashStroke = isSection ? 1.15 : 1.5;
  const arcStroke = isSection ? 1.7 : 2.1;
  const toneClass =
    tone === "light" ? "text-white" : tone === "dark" ? "text-[#070707]" : "";
  const dashOpacity = tone === "light" ? 0.42 : 0.22;

  return (
    <span
      role="status"
      aria-label={label}
      className={`relative inline-flex items-center justify-center shrink-0 align-middle ${toneClass} ${className}`}
      style={{ width: size, height: size }}
    >
      {/* Outer dashed caliper ring + accent sweeping arc (matches preloader centerpiece) */}
      <svg
        viewBox="0 0 100 100"
        fill="none"
        aria-hidden="true"
        className="absolute inset-0 w-full h-full animate-spin"
        style={{ animationDuration: isSection ? "5.5s" : "2.4s" }}
      >
        <circle
          cx="50"
          cy="50"
          r="46"
          stroke="currentColor"
          strokeOpacity={dashOpacity}
          strokeWidth={dashStroke * 1.4}
          strokeDasharray="6 6"
        />
        <circle
          cx="50"
          cy="50"
          r="37"
          stroke={ringAccent}
          strokeWidth={arcStroke * 1.8}
          strokeDasharray="58 180"
          strokeLinecap="round"
        />
      </svg>

      {/* Mathematically symmetrical 10-tooth spur gear rotating cleanly on center axis */}
      <svg
        viewBox="0 0 100 100"
        fill="none"
        aria-hidden="true"
        className="animate-spin"
        style={{
          width: isSection ? Math.round(size * 0.44) : Math.round(size * 0.56),
          height: isSection ? Math.round(size * 0.44) : Math.round(size * 0.56),
          animationDuration: isSection ? "3.2s" : "2.1s",
          animationDirection: "reverse",
        }}
      >
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          fill="currentColor"
          d={GEAR_PATH_10}
        />
        <circle cx="50" cy="50" r="6" fill="currentColor" />
      </svg>
    </span>
  );
}

export default GearSpinner;
