"use client";

import React from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import {
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
} from "@/components/landing/MotionPrimitives";
import { TextReveal } from "@/components/landing/TextReveal";

export interface AdminHeaderMetric {
  label: string;
  value: string;
  sublabel: string;
  delta?: string;
  deltaAccent?: boolean;
  accentColor?: string;
  href?: string;
  visual?: React.ReactNode;
}

interface AdminPageHeaderProps {
  kicker: string;
  title: string;
  subtitle: string;
  action?: React.ReactNode;
  metrics: AdminHeaderMetric[];
  /** When true, stretches to fill the remainder of the desktop initial viewport aligned with the sidebar */
  fillViewport?: boolean;
}

function BlueprintCrosshair({ reverse = false }: { reverse?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="h-4 w-4 text-white/40 animate-spin"
      style={{
        animationDuration: "14s",
        animationDirection: reverse ? "reverse" : "normal",
      }}
    >
      <circle cx="12" cy="12" r="7" stroke="currentColor" strokeWidth="1.2" strokeDasharray="3 3" />
      <line x1="12" y1="1" x2="12" y2="23" stroke="currentColor" strokeWidth="1.2" />
      <line x1="1" y1="12" x2="23" y2="12" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

export function AdminPageHeader({
  kicker,
  title,
  subtitle,
  action,
  metrics,
  fillViewport = true,
}: AdminPageHeaderProps) {
  return (
    <section
      className={`relative bg-gradient-to-b from-[#1D1D21] via-[#131316] to-[#0B0B0D] text-white border border-white/[0.12] overflow-hidden ${
        fillViewport ? "lg:min-h-[calc(100vh-114px)] flex flex-col justify-between" : ""
      }`}
    >
      {/* Top Hero Zone */}
      <div
        className={`relative border-b border-dashed border-white/15 overflow-hidden ${
          fillViewport ? "flex-1 flex flex-col justify-center" : ""
        }`}
      >
        <HeroToroidalVortexCanvas variant="hero" />
        <FilmGrainOverlay opacity={0.38} />
        <LinedGrid dark withTicks />

        {/* Rotating flank crosshairs on desktop */}
        <div
          aria-hidden="true"
          className="pointer-events-none hidden md:flex items-center justify-between absolute inset-x-7 top-1/2 -translate-y-1/2 z-10"
        >
          <BlueprintCrosshair />
          <BlueprintCrosshair reverse />
        </div>

        <div className="relative z-10 px-5 sm:px-10 py-10 sm:py-12 lg:py-14 flex flex-col items-center text-center gap-4">
          <div className="inline-flex items-center gap-2 font-mono text-[10px] sm:text-[11px] uppercase tracking-[0.2em] text-white/60">
            <span className="h-1.5 w-1.5 bg-[#F02B42]" />
            <span>{kicker}</span>
          </div>

          <TextReveal
            as="h1"
            align="center"
            trigger="onAppear"
            duration={140}
            pause={0}
            delay={0}
            text={title}
            revealColor="#F02B42"
            revealColor2="#FFFFFF"
            beforeColor="rgba(255,255,255,0.16)"
            afterColor="#FFFFFF"
            className="font-display !font-medium text-center mx-auto text-3xl sm:text-5xl lg:text-[54px] leading-[1.06] tracking-[-0.04em] text-white max-w-4xl [text-wrap:balance]"
          />

          <p className="max-w-xl text-sm sm:text-[15px] leading-relaxed text-white/62">
            {subtitle}
          </p>

          {action && (
            <div className="pt-2 flex flex-wrap items-center justify-center">
              {action}
            </div>
          )}
        </div>
      </div>

      {/* Integrated 4-Column Dark-Glass KPI Strip */}
      <div className="relative z-10 p-4 sm:p-5 lg:p-6 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {metrics.map((metric) => {
          const cardClass =
            "group relative flex h-full flex-col justify-between gap-4 bg-white/[0.04] border border-white/[0.12] p-5 transition-colors hover:bg-white/[0.07] hover:border-white/[0.25]";

          const inner = (
            <>
              <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-white/55">
                <span className="flex items-center gap-2 min-w-0 truncate">
                  {metric.accentColor && (
                    <span
                      className="h-1.5 w-1.5 shrink-0"
                      style={{ backgroundColor: metric.accentColor }}
                    />
                  )}
                  <span className="truncate">{metric.label}</span>
                </span>
                {metric.delta && (
                  <span
                    className={`shrink-0 tabular-nums font-bold ${
                      metric.deltaAccent ? "text-[#F02B42]" : "text-white/80"
                    }`}
                  >
                    {metric.delta}
                  </span>
                )}
              </div>

              <div className="flex items-end justify-between gap-3">
                <div className="font-display !font-medium text-3xl sm:text-[34px] leading-none tracking-[-0.03em] text-white tabular-nums truncate">
                  {metric.value}
                </div>
                {metric.visual && <div className="shrink-0">{metric.visual}</div>}
              </div>

              <div className="flex items-center justify-between gap-2 font-mono text-[10px] tracking-[0.06em] text-white/50">
                <span className="truncate">{metric.sublabel}</span>
                {metric.href && (
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-white group-hover:opacity-100" />
                )}
              </div>
            </>
          );

          if (metric.href) {
            return (
              <Link key={metric.label} href={metric.href} className={cardClass}>
                {inner}
              </Link>
            );
          }

          return (
            <div key={metric.label} className={cardClass}>
              {inner}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default AdminPageHeader;
