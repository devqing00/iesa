"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ChamferFrame,
  TACTILE_CRIMSON,
  TACTILE_DARK,
  TACTILE_GHOST,
  TACTILE_LIGHT,
  TACTILE_SNOW,
  TACTILE_LIME,
  TACTILE_TEAL,
  TACTILE_LAVENDER,
  TACTILE_SUNNY,
  TACTILE_CORAL,
  type ChamferCorner,
} from "@/components/alumni/AlumniPrimitives";
import {
  ChevronEyebrow,
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
} from "@/components/landing/MotionPrimitives";
import { TextReveal } from "@/components/landing/TextReveal";

export {
  ChamferFrame,
  TACTILE_CRIMSON,
  TACTILE_DARK,
  TACTILE_GHOST,
  TACTILE_LIGHT,
  TACTILE_SNOW,
  TACTILE_LIME,
  TACTILE_TEAL,
  TACTILE_LAVENDER,
  TACTILE_SUNNY,
  TACTILE_CORAL,
  type ChamferCorner,
};

export type StudentIcon3DKind =
  | "calendar"
  | "vault"
  | "treasury"
  | "growth"
  | "briefcase"
  | "network"
  | "mentorship"
  | "grant";

const STUDENT_ICON_PATHS: Record<StudentIcon3DKind, { src: string; alt: string }> = {
  calendar: {
    src: "/images/student/icon-3d-calendar.png",
    alt: "Timetable and Academic Schedule 3D Icon",
  },
  vault: {
    src: "/images/student/icon-3d-vault.png",
    alt: "Academic Resources Vault 3D Icon",
  },
  treasury: {
    src: "/images/student/icon-3d-treasury.png",
    alt: "Payments and Treasury 3D Icon",
  },
  growth: {
    src: "/images/student/icon-3d-growth.png",
    alt: "Growth Hub and Optimization 3D Icon",
  },
  briefcase: {
    src: "/images/alumni/icon-3d-briefcase.png",
    alt: "Industry Openings 3D Icon",
  },
  network: {
    src: "/images/alumni/icon-3d-network.png",
    alt: "Network and Cohorts 3D Icon",
  },
  mentorship: {
    src: "/images/alumni/icon-3d-mentorship.png",
    alt: "Mentorship Chat 3D Icon",
  },
  grant: {
    src: "/images/alumni/icon-3d-grant.png",
    alt: "Support and Aid 3D Icon",
  },
};

export function Student3DIcon({
  kind,
  size = 104,
  highlight = "crimson",
  animate = true,
  className = "",
}: {
  kind: StudentIcon3DKind;
  size?: number;
  highlight?: "crimson" | "white" | "dark" | "teal" | "none";
  animate?: boolean;
  className?: string;
}) {
  const meta = STUDENT_ICON_PATHS[kind];
  const glowStyle =
    highlight === "crimson"
      ? "radial-gradient(circle, rgba(240,43,66,0.34) 0%, rgba(240,43,66,0.09) 48%, transparent 72%)"
      : highlight === "white"
        ? "radial-gradient(circle, rgba(255,255,255,0.42) 0%, rgba(255,255,255,0.12) 48%, transparent 72%)"
        : highlight === "teal"
          ? "radial-gradient(circle, rgba(84,193,175,0.35) 0%, rgba(84,193,175,0.10) 48%, transparent 72%)"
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
      <div className={`relative w-full h-full ${animate ? "nd-float-3d" : ""}`}>
        <Image
          unoptimized
          loading="eager"
          decoding="sync"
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

export function StudentTactileLink({
  href,
  children,
  variant = "light",
  className = "",
}: {
  href: string;
  children: React.ReactNode;
  variant?: "crimson" | "light" | "dark" | "snow" | "ghost";
  className?: string;
}) {
  return (
    <Link
      href={href}
      data-cursor="button"
      className={`nd-tactile nd-tactile-${variant} gap-3 px-6 py-3.5 font-bold text-sm ${className}`}
    >
      {children}
    </Link>
  );
}

export function StudentHeroBand({
  tag,
  sub,
  title,
  description,
  headerRightSlot,
  actionsSlot,
  rightSlot,
  belowSlot,
  marqueeItems,
}: {
  tag: string;
  sub: string;
  title: string;
  description: string;
  headerRightSlot?: React.ReactNode;
  actionsSlot?: React.ReactNode;
  rightSlot?: React.ReactNode;
  belowSlot?: React.ReactNode;
  marqueeItems?: string[];
}) {
  return (
    <section className="relative bg-[#070707] text-white border-b border-white/[0.12] overflow-x-clip">
      <HeroToroidalVortexCanvas variant="hero" />
      <FilmGrainOverlay opacity={0.48} />
      <LinedGrid dark withTicks />

      <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10 py-10 sm:py-14 space-y-7 group">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-end">
          <div className={rightSlot ? "lg:col-span-7 space-y-4" : "lg:col-span-12 space-y-4"}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <ChevronEyebrow tag={tag} sub={sub} dark />
              {headerRightSlot}
            </div>

            <TextReveal
              as="h1"
              trigger="onAppear"
              duration={140}
              pause={0}
              delay={0}
              text={title}
              revealColor="#F02B42"
              revealColor2="#FFFFFF"
              beforeColor="rgba(255,255,255,0.12)"
              afterColor="#FFFFFF"
              className="font-display font-bold tracking-[-0.04em] text-4xl sm:text-5xl lg:text-6xl leading-[0.95] text-white"
            />

            <p className="text-sm sm:text-base text-white/70 max-w-2xl leading-relaxed">
              {description}
            </p>

            {actionsSlot && <div className="flex flex-wrap items-center gap-3 pt-1 pb-2">{actionsSlot}</div>}
          </div>

          {rightSlot && <div className="lg:col-span-5">{rightSlot}</div>}
        </div>

        {belowSlot && <div className="space-y-3 pb-1">{belowSlot}</div>}
      </div>

      {marqueeItems && marqueeItems.length > 0 && (
        <div className="relative z-10 border-t border-white/10 bg-[#040404]/90 py-2.5 overflow-hidden nd-marquee-pause">
          <div className="nd-marquee-track items-center gap-10">
            {[...marqueeItems, ...marqueeItems].map((item, idx) => (
              <div key={idx} className="inline-flex items-center gap-10 whitespace-nowrap">
                <span className="nd-label text-[10px] text-white/60">{item}</span>
                <span className="h-1.5 w-1.5 bg-[#F02B42]" aria-hidden="true" />
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

export function StudentDraftingSection({
  children,
  className = "",
  surface = "paper",
}: {
  children: React.ReactNode;
  className?: string;
  surface?: "paper" | "white";
}) {
  return (
    <section
      className={`relative overflow-x-clip border-b border-black/15 ${
        surface === "white" ? "bg-white" : "bg-[#F2F2F2]"
      } text-[#070707] ${className}`}
    >
      <LinedGrid withTicks />
      <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10 py-10 sm:py-14">
        {children}
      </div>
    </section>
  );
}
