"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";

export type ChamferCorner = "tl" | "tr" | "br" | "tl-br";

const OUTER_CLIP: Record<ChamferCorner, string> = {
  tl: "polygon(28px 0, 100% 0, 100% 100%, 0 100%, 0 28px)",
  tr: "polygon(0 0, calc(100% - 28px) 0, 100% 28px, 100% 100%, 0 100%)",
  br: "polygon(0 0, 100% 0, 100% calc(100% - 28px), calc(100% - 28px) 100%, 0 100%)",
  "tl-br": "polygon(28px 0, 100% 0, 100% calc(100% - 28px), calc(100% - 28px) 100%, 0 100%, 0 28px)",
};

const INNER_CLIP: Record<ChamferCorner, string> = {
  tl: "polygon(27px 0, 100% 0, 100% 100%, 0 100%, 0 27px)",
  tr: "polygon(0 0, calc(100% - 27px) 0, 100% 27px, 100% 100%, 0 100%)",
  br: "polygon(0 0, 100% 0, 100% calc(100% - 27px), calc(100% - 27px) 100%, 0 100%)",
  "tl-br": "polygon(27px 0, 100% 0, 100% calc(100% - 27px), calc(100% - 27px) 100%, 0 100%, 0 27px)",
};

interface ChamferFrameProps {
  children: React.ReactNode;
  corner?: ChamferCorner;
  borderColor?: string;
  surfaceClassName?: string;
  className?: string;
  contentClassName?: string;
  centeredDepth?: boolean;
  depthColor?: string;
}

/**
 * ChamferFrame renders a true 0px architectural polygon with a continuous 2px border
 * along the 45-degree chamfer edge and an optional tapered overhead-lit base shadow.
 */
export function ChamferFrame({
  children,
  corner = "tl",
  borderColor = "#070707",
  surfaceClassName = "bg-white text-[#070707]",
  className = "",
  contentClassName = "p-6 sm:p-8",
  centeredDepth = false,
  depthColor,
}: ChamferFrameProps) {
  const hasBottomRightChamfer = corner === "br" || corner === "tl-br";
  const effectiveDepthColor = depthColor || borderColor;
  return (
    <div className={`relative isolate ${centeredDepth ? "pb-[7px]" : ""} ${className}`}>
      <div
        className="p-[2px] w-full h-full relative z-10"
        style={{
          clipPath: OUTER_CLIP[corner],
          WebkitClipPath: OUTER_CLIP[corner],
          backgroundColor: borderColor,
        }}
      >
        <div
          className={`w-full h-full relative ${surfaceClassName} ${contentClassName}`}
          style={{
            clipPath: INNER_CLIP[corner],
            WebkitClipPath: INNER_CLIP[corner],
          }}
        >
          {children}
        </div>
      </div>

      {/* Tapered caved-in overhead cast shadow aligned flush to the bottom frame edge */}
      {centeredDepth && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute left-0 ${
            hasBottomRightChamfer ? "right-[28px]" : "right-0"
          } bottom-0 h-[9px] z-0`}
          style={{
            backgroundColor: effectiveDepthColor,
            // Stay full width through the tucked 2px overlap, then taper 7px down / 8px inward matching .nd-tactile
            clipPath:
              "polygon(0 0, 100% 0, 100% 2px, calc(100% - 8px) 100%, 8px 100%, 0 2px)",
            WebkitClipPath:
              "polygon(0 0, 100% 0, 100% 2px, calc(100% - 8px) 100%, 8px 100%, 0 2px)",
          }}
        />
      )}
    </div>
  );
}

/**
 * Reusable tapered overhead-lit tactile button & link presets.
 * Shadows always match the border hue, cave in symmetrically at both ends,
 * and close the entire gap cleanly on mouse-down (:active -> translateY(7px)).
 */
export const TACTILE_CRIMSON = "nd-tactile nd-tactile-crimson";
export const TACTILE_LIGHT = "nd-tactile nd-tactile-light";
export const TACTILE_DARK = "nd-tactile nd-tactile-dark";
export const TACTILE_SNOW = "nd-tactile nd-tactile-snow";
export const TACTILE_GHOST = "nd-tactile nd-tactile-ghost";
export const TACTILE_LIME = "nd-tactile nd-tactile-lime";
export const TACTILE_TEAL = "nd-tactile nd-tactile-teal";
export const TACTILE_LAVENDER = "nd-tactile nd-tactile-lavender";
export const TACTILE_SUNNY = "nd-tactile nd-tactile-sunny";
export const TACTILE_CORAL = "nd-tactile nd-tactile-coral";

export function TactileLink({
  href,
  children,
  variant = "light",
  className = "",
}: {
  href: string;
  children: React.ReactNode;
  variant?:
    | "crimson"
    | "light"
    | "dark"
    | "snow"
    | "ghost"
    | "lime"
    | "teal"
    | "lavender"
    | "sunny"
    | "coral";
  className?: string;
}) {
  const variantClass = `nd-tactile nd-tactile-${variant}`;
  return (
    <Link
      href={href}
      data-cursor="button"
      className={`${variantClass} gap-3 px-6 py-3.5 font-bold text-sm ${className}`}
    >
      {children}
    </Link>
  );
}

export type Icon3DKind = "briefcase" | "network" | "mentorship" | "grant";

const ICON_PATHS: Record<Icon3DKind, { src: string; alt: string }> = {
  briefcase: {
    src: "/images/alumni/icon-3d-briefcase.png",
    alt: "Jobs and Internships 3D Icon",
  },
  network: {
    src: "/images/alumni/icon-3d-network.png",
    alt: "Alumni Network 3D Icon",
  },
  mentorship: {
    src: "/images/alumni/icon-3d-mentorship.png",
    alt: "Mentorship Chat 3D Icon",
  },
  grant: {
    src: "/images/alumni/icon-3d-grant.png",
    alt: "Chapter Support 3D Icon",
  },
};

export function Alumni3DIcon({
  kind,
  size = 112,
  highlight = "crimson",
  animate = true,
  className = "",
}: {
  kind: Icon3DKind;
  size?: number;
  highlight?: "crimson" | "white" | "dark" | "none";
  animate?: boolean;
  className?: string;
}) {
  const meta = ICON_PATHS[kind];
  const glowStyle =
    highlight === "crimson"
      ? "radial-gradient(circle, rgba(240,43,66,0.34) 0%, rgba(240,43,66,0.09) 48%, transparent 72%)"
      : highlight === "white"
        ? "radial-gradient(circle, rgba(255,255,255,0.42) 0%, rgba(255,255,255,0.12) 48%, transparent 72%)"
        : highlight === "dark"
          ? "radial-gradient(circle, rgba(7,7,7,0.14) 0%, rgba(240,43,66,0.10) 45%, transparent 72%)"
          : undefined;

  return (
    <div
      className={`relative shrink-0 select-none pointer-events-none flex items-center justify-center ${className}`}
      style={{ width: size, height: size }}
    >
      {glowStyle && (
        <div
          aria-hidden="true"
          className="absolute -inset-4 transition-opacity duration-500 group-hover:opacity-100 opacity-85"
          style={{ background: glowStyle }}
        />
      )}
      <div
        className={`relative w-full h-full ${
          animate ? "nd-float-3d" : ""
        }`}
      >
        <Image
          unoptimized
          loading="lazy"
          decoding="async"
          src={meta.src}
          alt={meta.alt}
          width={size}
          height={size}
          className="w-full h-full object-contain drop-shadow-[0_14px_22px_rgba(0,0,0,0.34)] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-2 group-hover:scale-110 group-hover:rotate-3"
        />
      </div>
    </div>
  );
}

export type ToggleAccent = "crimson" | "teal" | "lime" | "lavender" | "sunny" | "dark";

const TOGGLE_ACCENT_STYLES: Record<
  ToggleAccent,
  { trackOn: string; borderOn: string; badgeOn: string }
> = {
  crimson: {
    trackOn: "bg-[#F02B42]",
    borderOn: "border-[#941425]",
    badgeOn: "bg-[#F02B42] text-white",
  },
  teal: {
    trackOn: "bg-[#3EA898]",
    borderOn: "border-[#1E665B]",
    badgeOn: "bg-[#3EA898] text-[#070707]",
  },
  lime: {
    trackOn: "bg-[#84CC3D]",
    borderOn: "border-[#4A781A]",
    badgeOn: "bg-[#84CC3D] text-[#070707]",
  },
  lavender: {
    trackOn: "bg-[#8E74D1]",
    borderOn: "border-[#523E8A]",
    badgeOn: "bg-[#8E74D1] text-white",
  },
  sunny: {
    trackOn: "bg-[#E0B434]",
    borderOn: "border-[#8C6C10]",
    badgeOn: "bg-[#E0B434] text-[#070707]",
  },
  dark: {
    trackOn: "bg-[#070707]",
    borderOn: "border-[#070707]",
    badgeOn: "bg-[#070707] text-white",
  },
};

export function AlumniToggle({
  checked,
  onChange,
  title,
  description,
  onLabel = "ON",
  offLabel = "OFF",
  accent = "crimson",
  compact = false,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  title: string;
  description?: string;
  onLabel?: string;
  offLabel?: string;
  accent?: ToggleAccent;
  compact?: boolean;
  disabled?: boolean;
}) {
  const styles = TOGGLE_ACCENT_STYLES[accent];
  return (
    <div
      role="group"
      onClick={() => {
        if (!disabled) onChange(!checked);
      }}
      className={`group flex items-center justify-between gap-4 border-2 transition-colors duration-200 select-none ${
        compact ? "p-3" : "p-4"
      } ${
        disabled
          ? "opacity-55 cursor-not-allowed border-black/20 bg-black/[0.03]"
          : checked
            ? `${styles.borderOn} bg-white cursor-pointer`
            : "border-[#070707] bg-[#FAFAFA] hover:bg-white cursor-pointer"
      }`}
    >
      <div className="min-w-0">
        <p className={`font-bold text-[#070707] ${compact ? "text-xs leading-snug" : "text-sm"}`}>
          {title}
        </p>
        {description && (
          <p className="text-xs text-black/60 mt-0.5 leading-relaxed">{description}</p>
        )}
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <span
          className={`px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider transition-colors duration-200 ${
            checked ? styles.badgeOn : "bg-black/10 text-black/55"
          }`}
        >
          {checked ? onLabel : offLabel}
        </span>

        <button
          type="button"
          role="switch"
          aria-checked={checked}
          aria-label={title}
          disabled={disabled}
          data-cursor="button"
          onClick={(e) => {
            e.stopPropagation();
            if (!disabled) onChange(!checked);
          }}
          className={`relative inline-flex h-7 w-12 shrink-0 items-center border-2 p-[2px] transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F02B42] ${
            checked
              ? `${styles.trackOn} ${styles.borderOn}`
              : "bg-[#E6E6E6] border-[#070707]"
          }`}
        >
          <span
            aria-hidden="true"
            className={`relative flex h-5 w-5 items-center justify-center border border-[#070707] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              checked
                ? "translate-x-5 bg-white"
                : "translate-x-0 bg-[#070707]"
            }`}
          >
            <span
              className={`h-2.5 w-[2px] ${checked ? "bg-[#070707]" : "bg-white/80"}`}
            />
          </span>
        </button>
      </div>
    </div>
  );
}
