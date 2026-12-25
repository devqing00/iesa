"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";
import { TextReveal } from "@/components/landing/TextReveal";
import {
  ChevronEyebrow,
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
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
import {
  LetsTalkSection,
  QuickFaqSection,
} from "@/components/landing/SharedSections";
import { useAuth } from "@/context/AuthContext";
import { getPortalDestination, isAlumni } from "@/lib/studentAccess";
import { PUBLIC_SIGNALS, type PublicSignalKey } from "@/lib/publicPalette";
import "@/styles/neiden.css";

const PHASE_SIGNALS: PublicSignalKey[] = ["teal", "lime", "crimson"];

const SOCIETY_SIGNALS: PublicSignalKey[] = [
  "teal",
  "lime",
  "lavender",
  "sunny",
  "coral",
  "crimson",
];

const IEPOD_STAT_STYLES = [
  { barCls: "bg-[#3EA898]", valueCls: "text-[#3EA898]" },
  { barCls: "bg-[#84CC3D]", valueCls: "text-[#84CC3D]" },
  { barCls: "bg-[#E0B434]", valueCls: "text-[#E0B434]" },
  { barCls: "bg-[#F02B42]", valueCls: "text-white" },
];

const PHASES = [
  {
    num: "01.",
    label: "Sharpen Your Thinking",
    sub: "LOGIC & PROBLEM SOLVING",
    img: "/images/landing/lecture-seminar.jpg",
    description:
      "Learn how to spot what is actually slowing a process down instead of jumping straight to guesses.",
    features: [
      "Focus Challenge",
      "Process Mapping Games",
      "Logic Quizzes",
      "Starter Study Track",
    ],
  },
  {
    num: "02.",
    label: "Pick Your Track",
    sub: "INTERESTS & MENTORS",
    img: "/images/landing/workshop-session.jpg",
    description:
      "Choose an engineering area you like, join a campus club, meet senior mentors, and prep your team for the hackathon.",
    features: [
      "Interest Guide",
      "Campus Club Signup",
      "Small Mentor Circles",
      "Hackathon Prep",
    ],
  },
  {
    num: "03.",
    label: "Build & Pitch",
    sub: "FINALE & OPEN DAY",
    img: "/images/landing/innovation-team.jpg",
    description:
      "Share your team's solution live on stage, walking through what you tested, what changed, and why it works.",
    features: [
      "Mixed-Level Teams",
      "Simple Build Logs",
      "Live Stage Pitches",
      "Industry Open Day",
    ],
  },
];

const SOCIETIES = [
  {
    short: "IEEE",
    name: "Institute of Electrical and Electronics Engineers",
    focus: "Technology & Automation",
  },
  {
    short: "RAIN",
    name: "Robotics and Artificial Intelligence Nigeria",
    focus: "Robotics & Applied AI",
  },
  {
    short: "ENERGY",
    name: "UI Energy Club",
    focus: "Energy Systems & Sustainability",
  },
  {
    short: "SEIH",
    name: "Student Entrepreneurs and Innovations Hub",
    focus: "Venture & Operations",
  },
  {
    short: "UIMUN",
    name: "University of Ibadan Model United Nations",
    focus: "Policy & Global Systems",
  },
  {
    short: "IPTLC",
    name: "Intellectual Property and Technology Law Club",
    focus: "IP Law & Industrial Policy",
  },
  {
    short: "SFC",
    name: "Student Finance Club",
    focus: "Quantitative Finance & Strategy",
  },
  {
    short: "NSBE",
    name: "Nigerian Society of Black Engineers",
    focus: "Engineering Excellence",
  },
  {
    short: "SARE",
    name: "Society of Agricultural and Robotics Engineers",
    focus: "Agro-Industrial Hardware",
  },
];

const IEPOD_STATS = [
  { label: "TRACK STAGES", value: "03" },
  { label: "CAMPUS CLUBS", value: "9+" },
  { label: "BUILD SPRINT", value: "48H" },
  { label: "STUDENT-LED", value: "100%" },
];

export default function IepodLandingPage() {
  const { user } = useAuth();
  const portal = user ? getPortalDestination(user) : null;
  const userIsAlumni = isAlumni(user?.currentLevel);

  return (
    <div className="nd-root nd-font-sans relative min-h-screen bg-[#111111] text-white selection:bg-[#F02B42] selection:text-white overflow-x-clip">
      <SmoothScrollController />
      <NeidenCursor />
      <ProgressiveBottomBlur />
      <ScrollEdgeProgressAndTopBtn />
      <LandingHeader />

      <main id="main-content" className="relative">
        {/* 1. Dark Atmospheric IEPOD Hero */}
        <section className="relative bg-[#111111] text-white pt-24 sm:pt-36 lg:pt-44 pb-14 sm:pb-24 overflow-hidden">
          <div aria-hidden="true" className="absolute inset-0 z-0">
            <Image
              unoptimized
              src="/images/landing/robotics-hardware.jpg"
              alt=""
              fill
              priority
              sizes="100vw"
              className="object-cover opacity-30 grayscale contrast-115 scale-[1.04]"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-black/75 via-[#111111]/75 to-[#111111]" />
          </div>
          <HeroToroidalVortexCanvas variant="footer" />
          <FilmGrainOverlay opacity={0.58} />
          <LinedGrid dark />

          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
            <div className="grid grid-cols-1 lg:grid-cols-3 lg:gap-0 pb-14 border-b border-white/[0.08]">
              <div className="hidden lg:flex flex-col justify-end pb-1 pr-6">
                <p className="nd-label text-[#3EA898]">DEVELOPMENT HUB</p>
                <p className="text-xs text-white/50 mt-1">
                  Your Process, Our Progress
                </p>
              </div>

              <div className="lg:col-span-2">
                <ChevronEyebrow tag="IEPOD HUB" sub="UI · IPE" dark />
                <TextReveal
                  as="h1"
                  text="Built by Doing."
                  revealColor="#3EA898"
                  revealColor2="#FFFFFF"
                  beforeColor="rgba(255,255,255,0.16)"
                  afterColor="#FFFFFF"
                  className="nd-display-lg text-white mt-5 mb-5"
                />
                <p className="text-sm sm:text-base text-white/70 max-w-xl leading-relaxed mb-8">
                  More than memorizing notes. Break down real problems, test
                  ideas with your team, and present work that actually holds up.
                </p>

                <div className="flex flex-wrap items-center gap-4">
                  <Link
                    href={
                      portal
                        ? userIsAlumni
                          ? "/alumni/dashboard"
                          : "/dashboard/iepod"
                        : "/login?next=/dashboard/iepod"
                    }
                    data-cursor="button"
                    className="nd-tactile nd-tactile-teal nd-roll-trigger group inline-flex items-center gap-5 px-7 py-4"
                  >
                    <RollingText
                      text={
                        portal
                          ? userIsAlumni
                            ? "OPEN ALUMNI DESK"
                            : "OPEN IEPOD HUB"
                          : "JOIN THE HUB"
                      }
                      className="nd-label"
                    />
                    <span aria-hidden="true">→</span>
                  </Link>

                  <a
                    href="#pipeline"
                    data-cursor="button"
                    className="nd-tactile nd-tactile-ghost nd-roll-trigger inline-flex items-center gap-3 px-6 py-4 nd-label"
                  >
                    <RollingText text="SEE THE PIPELINE" />
                    <span aria-hidden="true">↓</span>
                  </a>
                </div>
              </div>
            </div>

            {/* 4 Architectural Metric Tiles with Odometer Numbers */}
            <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-white/[0.08]">
              {IEPOD_STATS.map((stat, idx) => {
                const style = IEPOD_STAT_STYLES[idx % IEPOD_STAT_STYLES.length];
                return (
                <StaggerReveal
                  key={stat.label}
                  index={idx}
                  stepMs={70}
                  className="relative py-7 px-4 sm:px-6 border-r border-white/[0.08] last:border-r-0"
                >
                  <span
                    aria-hidden="true"
                    className={`absolute top-0 inset-x-0 h-[2px] ${style.barCls}`}
                  />
                  <p className="nd-label text-white/40 text-[10px] mb-2">
                    {stat.label}
                  </p>
                  <div
                    className={`text-3xl sm:text-5xl font-semibold tracking-[-0.04em] ${style.valueCls}`}
                  >
                    <OdometerNumber value={stat.value} />
                  </div>
                </StaggerReveal>
                );
              })}
            </div>
          </div>
        </section>

        {/* 2. Three-Phase IEPOD Pipeline (#pipeline) */}
        <section
          id="pipeline"
          className="relative bg-[#F5F5F5] text-black py-20 sm:py-28 border-t border-black/[0.08]"
        >
          <LinedGrid />

          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-12 lg:gap-0">
              {/* Col 1: Sticky Header */}
              <div className="lg:pr-10 lg:sticky lg:top-20 self-start">
                <ChevronEyebrow tag="THE SERIES" sub="THREE STAGES" />
                <TextReveal
                  as="h2"
                  text="Three Stages."
                  revealColor="#3EA898"
                  revealColor2="#111111"
                  beforeColor="rgba(17,17,17,0.14)"
                  afterColor="#111111"
                  className="nd-display-lg text-black mt-5 mb-4"
                />
                <p className="text-sm text-black/55 max-w-xs leading-relaxed">
                  A straightforward three-part track that takes you from curious
                  student to presenting your own project on stage.
                </p>
              </div>

              {/* Col 2..3: Phase Plates with Architectural Tapered Perspective Shadows */}
              <div className="lg:col-span-2 space-y-8">
                {PHASES.map((phase, idx) => {
                  const pSignal =
                    PUBLIC_SIGNALS[PHASE_SIGNALS[idx % PHASE_SIGNALS.length]];
                  return (
                  <StaggerReveal key={phase.num} index={idx} stepMs={80} className="pb-2">
                    <div className={`nd-depth ${pSignal.depthCls} relative grid grid-cols-1 md:grid-cols-2 bg-white group`}>
                      <div className="relative aspect-[4/3] md:aspect-auto min-h-[240px] overflow-hidden bg-[#EAEAEA]">
                        <Image
                          unoptimized
                          src={phase.img}
                          alt={phase.label}
                          fill
                          sizes="460px"
                          className="object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.03]"
                        />
                        <span
                          className={`absolute top-4 left-4 px-3 py-1 nd-label text-[10px] ${pSignal.badgeCls}`}
                        >
                          PHASE {phase.num}
                        </span>
                      </div>

                      <div className="p-7 sm:p-9 flex flex-col justify-between gap-6 border-t md:border-t-0 md:border-l border-black/[0.08]">
                        <div>
                          <p
                            className={`nd-label text-[10px] mb-2 ${pSignal.textLightCls}`}
                          >
                            {phase.sub}
                          </p>
                          <h3 className="text-2xl font-semibold tracking-[-0.03em] text-black">
                            {phase.label}
                          </h3>
                          <p className="mt-3 text-xs sm:text-sm text-black/60 leading-relaxed">
                            {phase.description}
                          </p>
                        </div>

                        <ul className="pt-4 border-t border-black/[0.06] grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {phase.features.map((feat) => (
                            <li
                              key={feat}
                              className="flex items-center gap-2 text-xs font-medium text-black/75"
                            >
                              <span
                                aria-hidden="true"
                                className={`h-1.5 w-1.5 shrink-0 ${pSignal.barCls}`}
                              />
                              <span>{feat}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </StaggerReveal>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* 3. Connected Societies 3x3 Architectural Grid */}
        <section className="relative bg-white text-black py-20 sm:py-28 border-t border-black/[0.08] overflow-hidden">
          <LinedGrid />

          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-6 lg:gap-0 items-end pb-12">
              <div className="lg:pr-8">
                <ChevronEyebrow tag="PARTNER CLUBS" sub="UI CAMPUS" />
                <p className="mt-3 text-sm text-black/55 max-w-xs leading-relaxed">
                  Student clubs and societies partnered with IEPOD across the
                  University of Ibadan.
                </p>
              </div>
              <div className="lg:col-span-2">
                <TextReveal
                  as="h2"
                  text="Connected Societies"
                  revealColor="#F02B42"
                  revealColor2="#111111"
                  beforeColor="rgba(17,17,17,0.14)"
                  afterColor="#111111"
                  className="nd-display-lg text-black"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 border-t border-l border-black/[0.08]">
              {SOCIETIES.map((soc, idx) => {
                const sSignal =
                  PUBLIC_SIGNALS[SOCIETY_SIGNALS[idx % SOCIETY_SIGNALS.length]];
                return (
                <StaggerReveal
                  key={soc.short}
                  index={idx % 3}
                  stepMs={60}
                  className="relative border-r border-b border-black/[0.08] p-7 sm:p-8 bg-white hover:bg-[#FAFAFA] transition-colors duration-500 group"
                >
                  <div className="flex items-center justify-between mb-6">
                    <span className="nd-label text-black/35">
                      {String(idx + 1).padStart(2, "0")}.
                    </span>
                    <span
                      className={`nd-label px-2.5 py-1 bg-[#F2F2F2] text-black transition-colors duration-300 ${sSignal.hoverBadgeCls}`}
                    >
                      {soc.short}
                    </span>
                  </div>
                  <h3 className="text-base sm:text-lg font-semibold tracking-[-0.02em] text-black">
                    {soc.name}
                  </h3>
                  <p className="mt-2 text-xs text-black/55">{soc.focus}</p>
                </StaggerReveal>
                );
              })}
            </div>
          </div>
        </section>

        <QuickFaqSection eyebrowTag="IEPOD FAQ" eyebrowSub="HELP DESK" />
        <LetsTalkSection eyebrowTag="SPONSOR IEPOD" eyebrowSub="PARTNERSHIPS" accentHex="#3EA898" accentVariant="teal" />
      </main>

      <LandingFooter />
    </div>
  );
}
