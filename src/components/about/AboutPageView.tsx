"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { toast } from "sonner";
import { TextReveal } from "@/components/landing/TextReveal";
import {
  ChevronEyebrow,
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
  NeidenButton,
  NeidenCursor,
  OdometerNumber,
  ParallaxPlate,
  PreloaderCurtain,
  ProgressiveBottomBlur,
  RollingText,
  ScrollEdgeProgressAndTopBtn,
  ScrollWordReveal,
  SmoothScrollController,
  StaggerReveal,
} from "@/components/landing/MotionPrimitives";
import {
  JourneyTimelineAndKPIs,
  TeamAndBelief,
} from "@/components/landing/LandingSections";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { Alumni3DIcon } from "@/components/alumni/AlumniPrimitives";
import {
  CopyEmailLink,
  PUBLIC_CONTACT_PHONE,
  PUBLIC_CONTACT_PHONE_HREF,
} from "@/components/landing/CopyEmailLink";
import { getApiUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { getPortalDestination, isAlumni } from "@/lib/studentAccess";
import { PUBLIC_SIGNALS, type PublicSignalKey } from "@/lib/publicPalette";
import "@/styles/neiden.css";

const MILESTONE_SIGNALS: PublicSignalKey[] = [
  "crimson",
  "sunny",
  "lavender",
  "teal",
  "coral",
  "lime",
];

const ABOUT_METRIC_STYLES = [
  { barCls: "bg-[#84CC3D]", subCls: "text-[#84CC3D]" },
  { barCls: "bg-[#E0B434]", subCls: "text-[#E0B434]" },
  { barCls: "bg-[#3EA898]", subCls: "text-[#3EA898]" },
];

const CHAPTER_PILLAR_STYLES = [
  "bg-[#8E74D1] text-white",
  "bg-[#3EA898] text-[#070707]",
  "bg-[#84CC3D] text-[#070707]",
];

const MILESTONE_LEDGER = [
  {
    program: "IEPOD SUMMIT",
    focus: "Annual Student–Industry Open Day",
    year: "2025–26",
    img: "/images/landing/innovation-team.jpg",
    href: "/iepod",
  },
  {
    program: "TIMP MENTORSHIP",
    focus: "200L–500L Peer Mentorship Program",
    year: "2025",
    img: "/images/landing/team-mentor.jpg",
    href: "/dashboard/timp",
  },
  {
    program: "STUDY DRIVE",
    focus: "100L–500L Shared Notes & Past Questions",
    year: "2024–26",
    img: "/images/landing/lecture-seminar.jpg",
    href: "/dashboard/resources",
  },
  {
    program: "FACTORY TOURS",
    focus: "Visits to Real Nigerian Plants",
    year: "2024",
    img: "/images/landing/robotics-hardware.jpg",
    href: "/events",
  },
  {
    program: "IESA PRESS",
    focus: "Student Stories & Campus Notes",
    year: "2023–25",
    img: "/images/landing/workshop-session.jpg",
    href: "/blog",
  },
  {
    program: "UI IPE CHAPTER",
    focus: "Started at Faculty of Technology, UI",
    year: "2018",
    img: "/images/landing/study-group.jpg",
    href: "/history",
  },
];

const CHAPTER_PILLARS = [
  {
    num: "001",
    sub: "LECTURES",
    title: "Different Perspectives",
    img: "/images/landing/lecture-seminar.jpg",
  },
  {
    num: "002",
    sub: "WORKSHOPS",
    title: "Different Disciplines",
    img: "/images/landing/robotics-hardware.jpg",
  },
  {
    num: "003",
    sub: "COMMUNITY",
    title: "One Chapter",
    img: "/images/landing/community-gathering.jpg",
  },
];

export function AboutPageView() {
  const { user } = useAuth();
  const portal = user ? getPortalDestination(user) : null;
  const userIsAlumni = isAlumni(user?.currentLevel);
  const [hoveredRow, setHoveredRow] = useState<number | null>(null);
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactMessage, setContactMessage] = useState("");
  const [contactSent, setContactSent] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleAboutContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactName.trim() || !contactEmail.trim()) return;
    if (contactMessage.trim().length < 10) {
      toast.error("Please write at least 10 characters in your message.");
      return;
    }
    setIsSubmitting(true);
    try {
      const bodyMsg = contactPhone.trim()
        ? `Phone / Matric: ${contactPhone.trim()}\n\n${contactMessage.trim()}`
        : contactMessage.trim();
      const res = await fetch(getApiUrl("/api/v1/contact"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: contactName.trim(),
          email: contactEmail.trim(),
          subject: "About Page Inquiry",
          message: bodyMsg,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.detail || "Could not send message.");
      }
      setContactSent(true);
      setContactName("");
      setContactPhone("");
      setContactEmail("");
      setContactMessage("");
      toast.success("Message sent to the IESA desk.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send message.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="nd-root min-h-screen overflow-x-clip">
      <PreloaderCurtain />
      <SmoothScrollController />
      <NeidenCursor />
      <ScrollEdgeProgressAndTopBtn />
      <ProgressiveBottomBlur />
      <LandingHeader />

      <main id="main-content" className="pt-11">
        {/* 1. Light Editorial Hero Band matching Neiden About page (page_030.png) */}
        <section className="relative bg-white text-black border-b border-black/[0.08] overflow-hidden">
          <LinedGrid />

          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10 pt-24 sm:pt-36 lg:pt-44 pb-16 sm:pb-24">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-0">
              <div className="hidden lg:block" />
              <div className="lg:col-span-2">
                <div className="mb-5">
                  <ChevronEyebrow tag="CHAPTER" sub="UI · IPE" />
                </div>

                <TextReveal
                  as="h1"
                  text="About IESA®"
                  trigger="onAppear"
                  duration={240}
                  delay={80}
                  revealColor="#8E74D1"
                  revealColor2="#111111"
                  beforeColor="rgba(0,0,0,0.12)"
                  afterColor="#000000"
                  className="nd-font-sans font-semibold text-[clamp(2.8rem,7.2vw,6.25rem)] leading-[0.88] tracking-[-0.065em] text-black mb-5"
                />

                <p className="text-sm sm:text-base text-black/60 max-w-md leading-relaxed">
                  The student home for Industrial &amp; Production Engineering
                  at UI — helping students learn well, meet engineers, and
                  grow together.
                </p>
              </div>
            </div>
          </div>

          {/* Left corner year tab bridging cleanly into #F2F2F2 Philosophy section */}
          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-0">
              <div className="relative bg-[#F2F2F2] py-3 text-center nd-label text-black/80 border-t border-black/[0.08]">
                <span aria-hidden="true" className="absolute top-0 inset-x-0 h-[2px] bg-[#8E74D1]" />
                2018–26©
              </div>
              <div className="hidden lg:block lg:col-span-2" />
            </div>
          </div>
        </section>

        {/* 2. Origin & Philosophy Statement Band (#F2F2F2, matching page_035.png) */}
        <section className="relative bg-[#F2F2F2] text-black py-16 sm:py-24 border-b border-black/[0.08]">
          <LinedGrid />

          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-10 lg:gap-0 items-start">
              {/* Col 1: Portrait plate with overlapping crimson Patung script signature */}
              <div className="lg:pr-8">
                <ParallaxPlate speed={22} className="w-full max-w-[270px]">
                  <div className="relative aspect-[4/5] w-full overflow-visible">
                    <div
                      data-cursor="case"
                      className="relative h-full w-full overflow-hidden bg-[#e5e5e5] border border-black/[0.08] nd-chamfer-tl"
                    >
                      <Image
                        unoptimized
                        src="/images/landing/study-group.jpg"
                        alt="IESA students in collaborative systems session"
                        fill
                        sizes="(max-width: 1024px) 70vw, 270px"
                        className="object-cover grayscale contrast-115"
                      />
                    </div>
                    <span className="pointer-events-none nd-font-script text-3xl sm:text-4xl text-[#F02B42] absolute -bottom-4 -right-3 sm:-right-6 z-10 whitespace-nowrap">
                      ui systems.
                    </span>
                  </div>
                </ParallaxPlate>
              </div>

              {/* Col 2..3: Philosophy ScrollWordReveal + Two Equal Editorial Columns */}
              <div className="lg:col-span-2">
                <div className="mb-6">
                  <ChevronEyebrow tag="OUR PHILOSOPHY" sub="EST. 2018" />
                </div>

                <ScrollWordReveal
                  baseOpacity={0.2}
                  text="IESA UI began in 2018 with a clear idea: studying engineering should feel practical, supportive, and connected to real work. We still build around that."
                  className="text-2xl sm:text-3xl lg:text-[42px] font-semibold tracking-[-0.045em] leading-[1.12] text-black mb-12"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 lg:gap-0 pt-2">
                  <p className="text-xs sm:text-sm text-black/65 leading-relaxed lg:pr-8">
                    Good engineering starts with solving the right problem. Our
                    shared study bank gives every class clean past questions and
                    notes, while workshops turn theory into hands-on practice.
                  </p>
                  <p className="text-xs sm:text-sm text-black/65 leading-relaxed">
                    We bring academics, friendly mentoring, and Nigerian
                    companies together in one community — so every student grows
                    step by step from 100L to 500L.
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-16 pt-5 border-t border-black/[0.08] flex items-center justify-between nd-label text-black">
              <span>EST. 2018</span>
              <span className="inline-flex items-baseline gap-1.5">
                <OdometerNumber value="45+" />
                <span>PROGRAMS &amp; CLINICS</span>
              </span>
            </div>
          </div>
        </section>

        {/* 3. Life at IESA UI + Dark 3-Column Odometer KPIs (#FFFFFF -> #111111, matching page_038/039) */}
        <section className="relative bg-white text-black pt-16 sm:pt-24">
          <LinedGrid />

          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10 pb-14 sm:pb-20">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-8 lg:gap-0 items-start">
              <div className="lg:pr-8">
                <ChevronEyebrow tag="CHAPTER LIFE" sub="IBADAN" />
                <div className="mt-5">
                  <TextReveal
                    as="h2"
                    text={["Life at", "IESA UI"]}
                    revealColor="#F02B42"
                    revealColor2="#111111"
                    beforeColor="rgba(0,0,0,0.12)"
                    afterColor="#000000"
                    className="nd-display-lg text-black mb-4"
                  />
                </div>
                <p className="text-sm text-black/60 max-w-xs leading-relaxed">
                  A look at the workshops, study sessions, and plant visits that
                  make up student life in UI IPE.
                </p>
              </div>

              <div className="lg:col-span-2 pb-2">
                <div
                  data-cursor="case"
                  className="nd-depth nd-depth-lavender group relative aspect-[16/10] w-full bg-[#eaeaea]"
                >
                  <div className="relative h-full w-full overflow-hidden">
                  <Image
                    unoptimized
                    src="/images/landing/workshop-session.jpg"
                    alt="IESA Ibadan workshop discussion"
                    fill
                    sizes="(max-width: 1024px) 100vw, 900px"
                    className="object-cover group-hover:scale-[1.03] transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Dark 3-Column Metric Bar */}
          <div className="relative bg-[#111111] text-white border-t border-white/[0.08] overflow-hidden">
            <FilmGrainOverlay opacity={0.52} />
            <LinedGrid dark />
            <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-0">
                {[
                  {
                    rightTag: "Programs Delivered",
                    sub: "↑ +IEPOD Annually",
                    value: "45+",
                  },
                  {
                    rightTag: "Years Creating",
                    sub: "Since 2018",
                    value: "8Y",
                  },
                  {
                    rightTag: "Members Across Levels",
                    sub: "100L–500L Coverage",
                    value: "500+",
                  },
                ].map((stat, i) => {
                  const mStyle = ABOUT_METRIC_STYLES[i % ABOUT_METRIC_STYLES.length];
                  return (
                  <StaggerReveal
                    key={stat.rightTag}
                    index={i}
                    stepMs={85}
                    className={`relative py-8 sm:py-10 flex flex-col justify-between min-h-[160px] border-b md:border-b-0 border-white/[0.08] ${
                      i < 2 ? "md:border-r md:pr-8" : ""
                    } ${i > 0 ? "md:pl-8" : ""}`}
                  >
                    <span
                      aria-hidden="true"
                      className={`absolute top-0 left-0 right-0 h-[2px] ${mStyle.barCls}`}
                    />
                    <div className="flex justify-end text-[11px] font-medium text-white/70">
                      {stat.rightTag}
                    </div>
                    <div className="pt-4">
                      <p className={`text-[11px] font-medium mb-1.5 ${mStyle.subCls}`}>{stat.sub}</p>
                      <div className="nd-font-sans font-semibold text-4xl sm:text-5xl tracking-[-0.06em] text-white">
                        <OdometerNumber value={stat.value} />
                      </div>
                    </div>
                  </StaggerReveal>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* 4. One Chapter — Staggered 3-Photo Editorial Section (#F2F2F2, matching page_039 & page_041) */}
        <section className="relative bg-[#F2F2F2] text-black py-16 sm:py-24 border-t border-black/[0.08]">
          <LinedGrid />

          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
            <div className="flex justify-end mb-6">
              <span className="nd-label text-black/45 inline-flex items-baseline gap-1">
                MENTORSHIP RETENTION{" "}
                <span className="text-black font-bold ml-1">
                  <OdometerNumber value="92%" />
                </span>
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-6 lg:gap-0 items-center pb-12 sm:pb-16">
              <div className="lg:pr-8">
                <ChevronEyebrow tag="TOGETHER" sub="100L–500L" />
                <p className="mt-4 text-sm text-black/60 max-w-xs leading-relaxed">
                  Students across every level learning, collaborating, and
                  supporting one another.
                </p>
              </div>
              <div className="lg:col-span-2">
                <TextReveal
                  as="h2"
                  text="One Chapter."
                  revealColor="#F02B42"
                  revealColor2="#111111"
                  beforeColor="rgba(0,0,0,0.12)"
                  afterColor="#000000"
                  className="nd-display-xl text-black"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
              {CHAPTER_PILLARS.map((card, idx) => (
                <StaggerReveal
                  key={card.num}
                  index={idx}
                  stepMs={90}
                  className="group pb-1.5"
                >
                  <div
                    data-cursor="case"
                    className="nd-depth-sm relative aspect-[4/3] w-full bg-[#e4e4e4]"
                  >
                    <div className="relative h-full w-full overflow-hidden">
                    <Image
                      unoptimized
                      src={card.img}
                      alt={card.title}
                      fill
                      sizes="(max-width: 640px) 100vw, 450px"
                      className="object-cover group-hover:scale-[1.04] transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
                    <span
                      className={`absolute bottom-3 left-3 px-2.5 py-1 nd-label text-[10px] ${
                        CHAPTER_PILLAR_STYLES[idx % CHAPTER_PILLAR_STYLES.length]
                      }`}
                    >
                      {card.num} /{" "}
                      <span className="opacity-75">{card.sub}</span>
                    </span>
                    </div>
                  </div>
                  <p className="pt-4 text-sm font-semibold tracking-[-0.02em] text-black">
                    {card.title}
                  </p>
                </StaggerReveal>
              ))}
            </div>
          </div>
        </section>

        {/* 5. Interactive Hover-Preview Milestones Ledger (#FFFFFF, matching page_044 & page_046) */}
        <section className="relative bg-white text-black py-20 sm:py-28 border-t border-black/[0.08]">
          <LinedGrid />

          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-12 lg:gap-0 items-start">
              {/* Left Sticky Intro & CTA */}
              <div className="flex flex-col justify-between gap-10 lg:pr-10">
                <div>
                  <ChevronEyebrow tag="RECOGNITION" sub="MILESTONES" />
                  <div className="mt-5">
                    <TextReveal
                      as="h2"
                      text={["Key", "Milestones"]}
                      revealColor="#F02B42"
                      revealColor2="#111111"
                      beforeColor="rgba(0,0,0,0.12)"
                      afterColor="#000000"
                      className="nd-display-lg text-black mb-4"
                    />
                  </div>
                  <p className="text-sm text-black/60 max-w-xs leading-relaxed">
                    Key student programs, annual IEPOD conferences, and chapter
                    highlights since 2018.
                  </p>
                </div>

                <NeidenButton
                  href="/events"
                  label="VIEW OUR EVENTS"
                  variant="dark"
                  icon="plus"
                  className="w-full sm:max-w-[260px]"
                />
              </div>

              {/* Right 2-Col Interactive Table + Floating Hover Photo Card */}
              <div className="lg:col-span-2 relative">
                <div className="grid grid-cols-12 pb-3 border-b border-black/[0.08] text-[10px] uppercase tracking-[-0.01em] text-black/40">
                  <span className="col-span-5">PROGRAM</span>
                  <span className="col-span-5">IMPACT FOCUS</span>
                  <span className="col-span-2 text-right">YEAR</span>
                </div>

                <div
                  className="relative"
                  onMouseLeave={() => setHoveredRow(null)}
                >
                  {MILESTONE_LEDGER.map((row, idx) => {
                    const mSignal =
                      PUBLIC_SIGNALS[
                        MILESTONE_SIGNALS[idx % MILESTONE_SIGNALS.length]
                      ];
                    const resolvedHref = row.href.startsWith("/dashboard")
                      ? user
                        ? userIsAlumni
                          ? "/alumni/mentorship"
                          : row.href
                        : `/login?next=${encodeURIComponent(row.href)}`
                      : row.href;
                    return (
                    <Link
                      key={row.program}
                      href={resolvedHref}
                      data-cursor="case"
                      onMouseEnter={() => setHoveredRow(idx)}
                      onFocus={() => setHoveredRow(idx)}
                      className="group grid grid-cols-12 items-center py-4 border-b border-black/[0.08] transition-colors duration-400 hover:bg-black/[0.02]"
                    >
                      <span
                        className={`col-span-5 nd-label text-black ${mSignal.hoverTextLightCls} transition-colors duration-400 pr-2 inline-flex items-center gap-2.5`}
                      >
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 shrink-0 ${mSignal.barCls}`}
                        />
                        {row.program}
                      </span>
                      <span className="col-span-5 text-xs text-black/65 pr-2">
                        {row.focus}
                      </span>
                      <span className="col-span-2 text-right nd-label text-black/40">
                        {row.year}
                      </span>
                    </Link>
                    );
                  })}

                  {/* Floating Editorial Preview Card on Desktop Hover matching page_044 & page_046 */}
                  <div
                    aria-hidden="true"
                    className={`hidden md:block pointer-events-none absolute left-[42%] -translate-x-1/2 w-[155px] h-[185px] bg-[#161616] overflow-hidden shadow-2xl border-2 z-20 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      hoveredRow !== null
                        ? "opacity-100 scale-100"
                        : "opacity-0 scale-95"
                    }`}
                    style={{
                      borderColor:
                        hoveredRow !== null
                          ? PUBLIC_SIGNALS[
                              MILESTONE_SIGNALS[
                                hoveredRow % MILESTONE_SIGNALS.length
                              ]
                            ].hex
                          : "rgba(0,0,0,0.15)",
                      top:
                        hoveredRow !== null
                          ? `${Math.max(0, Math.min(180, hoveredRow * 46 - 24))}px`
                          : "20px",
                    }}
                  >
                    {MILESTONE_LEDGER.map((row, idx) => (
                      <Image
                        key={row.program}
                        unoptimized
                        src={row.img}
                        alt=""
                        fill
                        sizes="160px"
                        className={`object-cover transition-opacity duration-400 ${
                          hoveredRow === idx ? "opacity-100" : "opacity-0"
                        }`}
                      />
                    ))}
                  </div>
                </div>

                {/* Partner / Ecosystem Strip matching page_046 bottom right */}
                <div className="mt-10 pt-6 flex flex-wrap items-center justify-between gap-6 text-xs font-bold tracking-[-0.02em] text-black/75">
                  <span><span className="text-[#4B3682]">▪</span> Academic Drive</span>
                  <span><span className="text-[#B8182C]">◎</span> IEPOD Summit</span>
                  <span><span className="text-[#6F5300]">◈</span> TIMP Network</span>
                  <span><span className="text-[#15574D]">▣</span> UI Engineering</span>
                  <span><span className="text-[#872E15]">▸</span> IESA Press</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 6. Reused Timeline & Team Sections matching Neiden About flow (frames 47–56) */}
        <JourneyTimelineAndKPIs showKpis={false} />
        <TeamAndBelief showBelief={false} />

        {/* 7. Dark Contact Inquiry Band matching Neiden Let's Talk + Footer */}
        <section className="relative bg-[#111111] text-white py-20 sm:py-24 border-t border-white/[0.08] overflow-hidden">
          <HeroToroidalVortexCanvas variant="footer" />
          <FilmGrainOverlay opacity={0.54} />
          <LinedGrid dark />

          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-10 lg:gap-0 pb-14 border-b border-white/[0.08] items-end">
              <div className="lg:pr-8">
                <ChevronEyebrow tag="JOIN IESA" sub="DEPT. DESK" dark />
                <p className="mt-4 text-sm text-white/55 max-w-xs leading-relaxed">
                  Whether starting 100L orientation or partnering for IEPOD,
                  our executive desk is open.
                </p>
              </div>
              <div className="lg:col-span-2 flex flex-col sm:flex-row sm:items-end justify-between gap-6">
                <TextReveal
                  as="h2"
                  text="Let's Talk"
                  revealColor="#F02B42"
                  revealColor2="#FFFFFF"
                  beforeColor="rgba(255,255,255,0.14)"
                  afterColor="#FFFFFF"
                  className="nd-display-lg text-white"
                />
                <span className="nd-label text-white/80">
                  SESSION <span className="text-white/45">2025/26 OPEN</span>
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-10 lg:gap-0 pt-12">
              <div className="flex flex-col justify-between gap-8 lg:pr-8">
                <div>
                  <p className="nd-label text-white/35 mb-4">CHAPTER DESK</p>
                  <p className="text-xl font-medium tracking-[-0.03em] text-white">
                    Department of IPE
                  </p>
                  <div className="mt-2 space-y-1.5">
                    <div>
                      <CopyEmailLink dark className="text-sm sm:text-base" />
                    </div>
                    <a
                      href={PUBLIC_CONTACT_PHONE_HREF}
                      data-cursor="link"
                      className="block text-sm text-white/75 hover:text-white transition-colors"
                    >
                      {PUBLIC_CONTACT_PHONE}
                    </a>
                  </div>
                  <p className="text-xs text-white/40 mt-3 leading-relaxed">
                    Faculty of Technology, University of Ibadan, Nigeria
                  </p>
                </div>
                <div className="hidden sm:block py-2">
                  <Alumni3DIcon kind="mentorship" size={88} highlight="crimson" />
                </div>
                <p className="nd-label text-white/40">MON–FRI · 09:00–17:00 WAT</p>
              </div>

              <form
                onSubmit={handleAboutContact}
                className="lg:col-span-2 space-y-5"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="nd-corner-tri border border-white/[0.12] bg-white/[0.03] focus-within:border-[#F02B42] transition-colors">
                    <input
                      type="text"
                      required
                      aria-label="Your name"
                      value={contactName}
                      onChange={(e) => {
                        setContactName(e.target.value);
                        if (contactSent) setContactSent(false);
                      }}
                      placeholder="NAME"
                      className="w-full h-12 bg-transparent px-4 text-xs text-white placeholder:text-white/30 focus:outline-none"
                    />
                  </div>
                  <div className="nd-corner-tri border border-white/[0.12] bg-white/[0.03] focus-within:border-[#F02B42] transition-colors">
                    <input
                      type="text"
                      aria-label="Matric or phone"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      placeholder="MATRIC / PHONE"
                      className="w-full h-12 bg-transparent px-4 text-xs text-white placeholder:text-white/30 focus:outline-none"
                    />
                  </div>
                </div>
                <div className="nd-corner-tri border border-white/[0.12] bg-white/[0.03] focus-within:border-[#F02B42] transition-colors">
                  <input
                    type="email"
                    required
                    aria-label="Email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="EMAIL (student@ui.edu.ng)"
                    className="w-full h-12 bg-transparent px-4 text-xs text-white placeholder:text-white/30 focus:outline-none"
                  />
                </div>
                <div className="nd-corner-tri border border-white/[0.14] bg-white/[0.03] focus-within:border-[#F02B42] transition-colors">
                  <textarea
                    rows={3}
                    required
                    minLength={10}
                    aria-label="Message"
                    value={contactMessage}
                    onChange={(e) => setContactMessage(e.target.value)}
                    placeholder="Your inquiry or sponsorship note..."
                    className="w-full bg-transparent px-4 py-3 text-xs text-white placeholder:text-white/30 focus:outline-none resize-none"
                  />
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                  <button
                    type="submit"
                    disabled={
                      isSubmitting ||
                      !contactName.trim() ||
                      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim()) ||
                      contactMessage.trim().length < 10
                    }
                    data-cursor="button"
                    className="nd-tactile nd-tactile-lavender nd-roll-trigger group inline-flex items-center justify-between gap-6 px-7 py-4 sm:min-w-[260px]"
                  >
                    <RollingText
                      text={
                        isSubmitting
                          ? "SENDING..."
                          : contactSent
                            ? "MESSAGE RECEIVED"
                            : "START CONVERSATION"
                      }
                      className="nd-label"
                    />
                    <span aria-hidden="true">{contactSent ? "✓" : "+"}</span>
                  </button>
                  <Link
                    href={portal ? portal.href : "/register"}
                    data-cursor="link"
                    className="nd-label text-white/65 hover:text-[#F02B42] transition-colors"
                  >
                    {portal ? `${portal.actionLabel} →` : "CREATE STUDENT ACCOUNT →"}
                  </Link>
                </div>
              </form>
            </div>
          </div>
        </section>
      </main>

      <LandingFooter />
    </div>
  );
}
