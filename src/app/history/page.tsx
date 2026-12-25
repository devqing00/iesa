"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { TextReveal } from "@/components/landing/TextReveal";
import {
  ChevronEyebrow,
  FilmGrainOverlay,
  LinedGrid,
  NeidenCursor,
  OdometerNumber,
  ProgressiveBottomBlur,
  RollingText,
  ScrollEdgeProgressAndTopBtn,
  SmoothScrollController,
  StaggerReveal,
} from "@/components/landing/MotionPrimitives";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { LetsTalkSection } from "@/components/landing/SharedSections";
import { getSignalByIndex, PUBLIC_SIGNALS, type PublicSignalKey } from "@/lib/publicPalette";
import "@/styles/neiden.css";

const PRINCIPLE_SIGNALS: PublicSignalKey[] = ["lime", "teal", "lavender"];

const HERITAGE_MILESTONES = [
  {
    year: "2018",
    title: "Where It Started",
    img: "/images/landing/study-group.jpg",
    description:
      "IESA started with UI Industrial & Production Engineering students coming together to share notes and build a real community.",
  },
  {
    year: "2019",
    title: "First Engineering Summit",
    img: "/images/landing/lecture-seminar.jpg",
    description:
      "Hosted our very first open day bringing UI lecturers, industry guests, and undergraduates into one conversation.",
  },
  {
    year: "2020",
    title: "Open Study Drive",
    img: "/images/landing/workshop-session.jpg",
    description:
      "Moved peer tutorials online and organized past questions cleanly for every level from 100L to 500L.",
  },
  {
    year: "2021–22",
    title: "Plant Tours & First Website",
    img: "/images/landing/robotics-hardware.jpg",
    description:
      "Took students on more factory visits across Southwest Nigeria alongside our first online chapter hub.",
  },
  {
    year: "2023–24",
    title: "IEPOD & TIMP Mentoring",
    img: "/images/landing/team-mentor.jpg",
    description:
      "Reached 500+ students supported across levels while pairing newer students with 200L–500L peer mentors through TIMP.",
  },
  {
    year: "2025–26",
    title: "One Modern Student Portal",
    img: "/images/landing/innovation-team.jpg",
    description:
      "Instant QR receipts, live class timetables, IESA Press stories, and study tools built by students for students.",
  },
];

const HERITAGE_PILLARS = [
  {
    num: "01.",
    title: "Shared Learning",
    desc: "Clean 100L–500L past questions, tutorial groups, and exam prep open to every UI IPE student.",
  },
  {
    num: "02.",
    title: "Plant Tours",
    desc: "Factory visits, IEPOD competitions, and honest career talks with engineers working across Nigeria.",
  },
  {
    num: "03.",
    title: "Trust & Continuity",
    desc: "Clear dues receipts, open chapter updates, and smooth handovers from one student council to the next.",
  },
];

export default function HistoryPage() {
  const [activeIdx, setActiveIdx] = useState(0);
  const itemRefs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const idx = Number((entry.target as HTMLElement).dataset.histIdx);
            if (!Number.isNaN(idx)) setActiveIdx(idx);
          }
        });
      },
      { threshold: 0.45, rootMargin: "-15% 0px -25% 0px" },
    );
    itemRefs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  const lineFill =
    ((activeIdx + 1) / Math.max(1, HERITAGE_MILESTONES.length)) * 100;

  return (
    <div className="nd-root nd-font-sans relative min-h-screen bg-[#111111] text-white selection:bg-[#F02B42] selection:text-white overflow-x-clip">
      <SmoothScrollController />
      <NeidenCursor />
      <ProgressiveBottomBlur />
      <ScrollEdgeProgressAndTopBtn />
      <LandingHeader />

      <main id="main-content" className="relative">
        {/* 1. Light Architectural Heritage Hero */}
        <section className="relative bg-white text-black pt-24 sm:pt-36 lg:pt-44 overflow-hidden">
          <LinedGrid />

          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
            <div className="grid grid-cols-1 lg:grid-cols-3 lg:gap-0 pb-14 sm:pb-24">
              <div className="hidden lg:flex flex-col justify-end pb-1 pr-6">
                <p className="nd-label text-black/45">FOUNDED 2018</p>
                <p className="text-xs text-black/55 mt-1">
                  Faculty of Technology · UI Ibadan
                </p>
              </div>

              <div className="lg:col-span-2">
                <ChevronEyebrow tag="HERITAGE" sub="EST. 2018" />
                <TextReveal
                  as="h1"
                  text="Since 2018."
                  revealColor="#8E74D1"
                  revealColor2="#111111"
                  beforeColor="rgba(17,17,17,0.14)"
                  afterColor="#111111"
                  className="nd-display-lg text-black mt-5 mb-5"
                />
                <p className="text-sm sm:text-base text-black/55 max-w-lg leading-relaxed">
                  From a small student study circle in IPE to a connected online
                  chapter, here is how our UI community grew over eight years.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 border-t border-black/[0.08]">
              <div className="relative bg-[#F4F1FA] px-5 sm:px-6 py-5 flex items-center justify-between">
                <span aria-hidden="true" className="absolute top-0 inset-x-0 h-[2px] bg-[#8E74D1]" />
                <span className="nd-label text-[#4B3682]">ESTABLISHED</span>
                <span className="text-xl font-semibold tracking-[-0.03em] text-black">
                  <OdometerNumber value="2018" />
                </span>
              </div>
              <div className="relative border-t sm:border-t-0 sm:border-l border-black/[0.08] px-5 sm:px-6 py-5 flex items-center justify-between">
                <span aria-hidden="true" className="absolute top-0 inset-x-0 h-[2px] bg-[#E0B434]" />
                <span className="nd-label text-black/55">CHAPTER YEARS</span>
                <span className="text-xl font-semibold tracking-[-0.03em] text-black">
                  <OdometerNumber value="8+" />
                </span>
              </div>
              <div className="relative border-t sm:border-t-0 sm:border-l border-black/[0.08] px-5 sm:px-6 py-5 flex items-center justify-between">
                <span aria-hidden="true" className="absolute top-0 inset-x-0 h-[2px] bg-[#84CC3D]" />
                <span className="nd-label text-black/55">STUDENTS SERVED</span>
                <span className="text-xl font-semibold tracking-[-0.03em] text-black">
                  <OdometerNumber value="500+" />
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Dark Scroll-Tracked Chronicled Timeline with Crimson Hairline */}
        <section className="relative bg-[#111111] text-white py-20 sm:py-28 border-t border-white/[0.08] overflow-x-clip">
          <FilmGrainOverlay opacity={0.54} />
          <LinedGrid dark />

          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-12 lg:gap-0 items-start">
              {/* Col 1: Sticky Intro */}
              <div className="lg:pr-8 lg:sticky lg:top-24">
                <ChevronEyebrow tag="TIMELINE" sub="2018–2026" dark />
                <TextReveal
                  as="h2"
                  text="Chapter Chronicle"
                  revealColor="#F02B42"
                  revealColor2="#FFFFFF"
                  beforeColor="rgba(255,255,255,0.14)"
                  afterColor="#FFFFFF"
                  className="nd-display-lg text-white mt-5 mb-4"
                />
                <p className="text-sm text-white/55 max-w-xs leading-relaxed">
                  Eight academic sessions of steady growth at the University of
                  Ibadan.
                </p>

                <div className="mt-8 pt-6 border-t border-white/[0.08]">
                  <Link
                    href="/about"
                    data-cursor="button"
                    className="nd-tactile nd-tactile-lavender nd-roll-trigger group inline-flex items-center gap-4 px-6 py-3.5"
                  >
                    <RollingText text="ABOUT IESA" className="nd-label" />
                    <span aria-hidden="true">→</span>
                  </Link>
                </div>
              </div>

              {/* Col 2: Sticky Active Visual Frame with Architectural Perspective Depth */}
              <div className="lg:px-4 lg:sticky lg:top-24 pb-2">
                <div className={`nd-depth ${getSignalByIndex(activeIdx).depthCls} relative aspect-[4/3] w-full bg-black`}>
                  <div className="relative h-full w-full overflow-hidden">
                  {HERITAGE_MILESTONES.map((item, idx) => (
                    <Image
                      key={item.year}
                      unoptimized
                      src={item.img}
                      alt={item.title}
                      fill
                      sizes="440px"
                      className={`object-cover transition-opacity duration-700 ${
                        activeIdx === idx ? "opacity-90" : "opacity-0"
                      }`}
                    />
                  ))}
                  <div
                    className={`absolute bottom-4 left-4 px-3 py-1 ${
                      getSignalByIndex(activeIdx).badgeCls
                    }`}
                  >
                    <span className="nd-label">
                      {HERITAGE_MILESTONES[activeIdx]?.year}
                    </span>
                  </div>
                  </div>
                </div>
              </div>

              {/* Col 3: Multi-Signal Progress Hairline + Scrollable Milestones */}
              <div className="relative pl-6 sm:pl-8">
                <div
                  aria-hidden="true"
                  className="absolute left-0 top-2 bottom-2 w-px bg-white/10"
                >
                  <div
                    className="w-[2px] -ml-[0.5px] transition-all duration-500 ease-out"
                    style={{
                      height: `${lineFill}%`,
                      background:
                        "linear-gradient(to bottom, #8E74D1, #3EA898, #84CC3D, #F02B42)",
                    }}
                  />
                </div>

                <div className="space-y-12">
                  {HERITAGE_MILESTONES.map((item, idx) => {
                    const isActive = activeIdx === idx;
                    const eraSignal = getSignalByIndex(idx);
                    return (
                      <div
                        key={item.year}
                        ref={(el) => {
                          itemRefs.current[idx] = el;
                        }}
                        data-hist-idx={idx}
                        onClick={() => setActiveIdx(idx)}
                        className="cursor-pointer transition-opacity duration-500"
                        style={{ opacity: isActive ? 1 : 0.45 }}
                      >
                        <div className="flex items-center gap-3 mb-2">
                          <span
                            className={`h-2 w-2 rounded-full transition-colors duration-300 ${
                              isActive ? eraSignal.barCls : "bg-white/30"
                            }`}
                          />
                          <span
                            className={`nd-label ${
                              isActive ? eraSignal.textDarkCls : "text-white/55"
                            }`}
                          >
                            {item.year}
                          </span>
                        </div>
                        <h3 className="text-xl sm:text-2xl font-semibold tracking-[-0.03em] text-white">
                          {item.title}
                        </h3>
                        <p className="mt-2 text-xs sm:text-sm text-white/60 leading-relaxed">
                          {item.description}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. White Core Commitments Grid */}
        <section className="relative bg-[#F5F5F5] text-black py-20 sm:py-28 border-t border-black/[0.08] overflow-hidden">
          <LinedGrid />

          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
            <div className="pb-10">
              <ChevronEyebrow tag="PRINCIPLES" sub="UI · IPE" />
              <TextReveal
                as="h2"
                text="Built to Last."
                revealColor="#F02B42"
                revealColor2="#111111"
                beforeColor="rgba(17,17,17,0.14)"
                afterColor="#111111"
                className="nd-display-lg text-black mt-5"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {HERITAGE_PILLARS.map((pillar, idx) => {
                const pSig =
                  PUBLIC_SIGNALS[PRINCIPLE_SIGNALS[idx % PRINCIPLE_SIGNALS.length]];
                return (
                <StaggerReveal
                  key={pillar.num}
                  index={idx}
                  stepMs={80}
                  className="pb-1.5"
                >
                  <div className="nd-depth-sm relative bg-white p-8 sm:p-10 h-full">
                    <span
                      className={`inline-block px-2 py-0.5 nd-label ${pSig.badgeCls}`}
                    >
                      {pillar.num}
                    </span>
                    <h3 className="text-xl sm:text-2xl font-semibold tracking-[-0.03em] text-black mt-4 mb-3">
                      {pillar.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-black/60 leading-relaxed">
                      {pillar.desc}
                    </p>
                  </div>
                </StaggerReveal>
                );
              })}
            </div>
          </div>
        </section>

        <LetsTalkSection eyebrowTag="ARCHIVE & JOIN" eyebrowSub="DEPT. DESK" accentHex="#8E74D1" accentVariant="lavender" />
      </main>

      <LandingFooter />
    </div>
  );
}
