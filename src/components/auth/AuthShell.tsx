"use client";

import React from "react";
import Link from "next/link";
import { LandingHeader } from "@/components/landing/LandingHeader";
import {
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
  NeidenCursor,
  SmoothScrollController,
} from "@/components/landing/MotionPrimitives";
import "@/styles/neiden.css";

interface AuthShellProps {
  eyebrow: string;
  eyebrowSub?: string;
  headline: string;
  headlineMuted: string;
  subtitle: string;
  quote?: string;
  children: React.ReactNode;
}

export function AuthShell({
  eyebrow,
  headline,
  headlineMuted,
  subtitle,
  children,
}: AuthShellProps) {
  return (
    <div className="nd-root nd-font-sans relative min-h-screen bg-white text-black selection:bg-[#F02B42] selection:text-white overflow-x-clip">
      <SmoothScrollController />
      <NeidenCursor />
      <LandingHeader />

      <div className="pt-11 min-h-screen flex flex-col lg:flex-row">
        {/* Left Minimal Dark Editorial Panel */}
        <aside className="relative bg-[#070707] text-white lg:w-[44%] xl:w-[42%] lg:sticky lg:top-11 lg:h-[calc(100svh-2.75rem)] overflow-hidden flex flex-col justify-between p-6 sm:p-10 lg:p-12 border-b lg:border-b-0 lg:border-r border-white/[0.08]">
          <HeroToroidalVortexCanvas variant="footer" />
          <FilmGrainOverlay opacity={0.52} />
          <LinedGrid dark />

          {/* Subtle background wordmark */}
          <div
            aria-hidden="true"
            className="pointer-events-none select-none absolute -bottom-8 -left-6 nd-font-cal text-[9rem] sm:text-[13rem] lowercase leading-none tracking-[-0.06em] text-white/[0.03] z-[1]"
          >
            iesaui
          </div>

          <div className="relative z-10 flex items-center justify-between">
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-white/55">
              {eyebrow}
            </span>
            <span className="font-mono text-[10px] tracking-[0.14em] text-white/35">
              2018–26©
            </span>
          </div>

          {/* Simplified Core Typography */}
          <div className="relative z-10 my-8 sm:my-10 lg:my-auto space-y-5 max-w-sm">
            <span aria-hidden="true" className="block w-8 h-[2px] bg-[#F02B42]" />

            <h2 className="text-4xl sm:text-5xl xl:text-[56px] font-semibold tracking-[-0.05em] leading-[0.94]">
              <span className="text-white block">{headline}</span>
              <span className="text-white/40 block">{headlineMuted}</span>
            </h2>

            <p className="text-sm text-white/60 leading-relaxed">
              {subtitle}
            </p>
          </div>

          <div className="relative z-10 hidden sm:flex items-center justify-between pt-4 font-mono text-[10px] uppercase tracking-[0.14em] text-white/35">
            <span>UI · INDUSTRIAL ENGINEERING</span>
            <Link
              href="/"
              className="text-white/60 hover:text-[#F02B42] transition-colors"
            >
              ↩ HOME
            </Link>
          </div>
        </aside>

        {/* Right Minimal Open Poster Canvas */}
        <main
          id="main-content"
          className="relative flex-1 bg-white text-black flex flex-col justify-center px-5 py-12 sm:px-12 lg:px-20"
        >
          <LinedGrid />
          <div className="relative z-10 w-full max-w-md mx-auto">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
