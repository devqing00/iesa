"use client";

import React from "react";
import Link from "next/link";
import { TextReveal } from "@/components/landing/TextReveal";
import {
  ChevronEyebrow,
  LinedGrid,
  NeidenCursor,
  ProgressiveBottomBlur,
  RollingText,
  ScrollEdgeProgressAndTopBtn,
  SmoothScrollController,
} from "@/components/landing/MotionPrimitives";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { LetsTalkSection } from "@/components/landing/SharedSections";
import "@/styles/neiden.css";

export function NotFoundView() {
  return (
    <div className="nd-root nd-font-sans relative min-h-screen bg-[#111111] text-white selection:bg-[#F02B42] selection:text-white overflow-x-clip">
      <SmoothScrollController />
      <NeidenCursor />
      <ProgressiveBottomBlur />
      <ScrollEdgeProgressAndTopBtn />
      <LandingHeader />

      <main id="main-content" className="relative">
        {/* White 404 Architectural Hero matching Neiden page_065 */}
        <section className="relative bg-white text-black pt-28 sm:pt-36 lg:pt-48 overflow-hidden">
          <LinedGrid />

          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
            <div className="grid grid-cols-1 lg:grid-cols-3 lg:gap-0 pb-20 sm:pb-28">
              <div className="hidden lg:block" />
              <div className="lg:col-span-2">
                <ChevronEyebrow tag="404" sub="NOT FOUND" />
                <TextReveal
                  as="h1"
                  text="Page not found"
                  revealColor="#F02B42"
                  revealColor2="#111111"
                  beforeColor="rgba(17,17,17,0.14)"
                  afterColor="#111111"
                  className="nd-display-lg text-black mt-6 mb-5"
                />
                <p className="text-sm sm:text-base text-black/55 max-w-md leading-relaxed">
                  We couldn&apos;t find that page. Head back home or message the
                  IESA team below if you need help.
                </p>
              </div>
            </div>

            {/* Bottom Full-Grid Action Row matching page_065 */}
            <div className="grid grid-cols-1 lg:grid-cols-3 lg:gap-0 border-t border-black/[0.08]">
              <Link
                href="/"
                data-cursor="button"
                className="nd-tactile nd-tactile-dark nd-roll-trigger group flex items-center justify-between gap-4 px-5 sm:px-6 py-4"
              >
                <RollingText text="GO BACK HOME" className="nd-label text-white" />
                <span
                  aria-hidden="true"
                  className="text-sm leading-none transition-transform duration-300 group-hover:-translate-x-1"
                >
                  ↩
                </span>
              </Link>

              <div className="hidden lg:block" />

              <div className="flex items-center justify-between lg:justify-end px-5 sm:px-6 py-4 bg-white/70 lg:bg-transparent border-t lg:border-t-0 border-black/[0.06]">
                <Link
                  href="/events"
                  data-cursor="link"
                  className="lg:hidden nd-label text-black/55 hover:text-[#F02B42] transition-colors"
                >
                  EXPLORE EVENTS ↗
                </Link>
                <span className="nd-label text-black/65">404 ERROR</span>
              </div>
            </div>
          </div>
        </section>

        <LetsTalkSection />
      </main>

      <LandingFooter />
    </div>
  );
}
