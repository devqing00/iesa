"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { TextReveal } from "./TextReveal";
import { Alumni3DIcon } from "@/components/alumni/AlumniPrimitives";
import { useAuth } from "@/context/AuthContext";
import { isAlumni } from "@/lib/studentAccess";
import {
  ChevronEyebrow,
  FilmGrainOverlay,
  LinedGrid,
  NeidenButton,
  OdometerNumber,
  ParallaxPlate,
  ScrollFocusReveal,
  ScrollWordReveal,
  StaggerReveal,
} from "./MotionPrimitives";

/* ─── 1. Initiatives Showcase + Interactive Hover-Thumbnail More Programs List ─── */
const MORE_PROGRAMS = [
  {
    num: "01.",
    year: "ANNUAL",
    title: "IEPOD Open Day & Case Challenge",
    sub: "Factory Talks · Student Pitch",
    href: "/iepod",
    img: "/images/landing/lecture-seminar.jpg",
    numCls: "text-[#F02B42]",
    arrowCls: "border-[#F02B42] bg-[#F02B42] text-white",
  },
  {
    num: "02.",
    year: "SEMESTER",
    title: "Factory & Warehouse Field Visits",
    sub: "Plant Tours · Real Operations",
    href: "/events",
    img: "/images/landing/robotics-hardware.jpg",
    numCls: "text-[#3EA898]",
    arrowCls: "border-[#3EA898] bg-[#3EA898] text-[#070707]",
  },
  {
    num: "03.",
    year: "COHORTS",
    title: "TIMP Peer Mentorship & Study Clinics",
    sub: "200L–500L Mentors · Peer Support",
    href: "/dashboard/timp",
    img: "/images/landing/design-sprint.jpg",
    numCls: "text-[#84CC3D]",
    arrowCls: "border-[#84CC3D] bg-[#84CC3D] text-[#070707]",
  },
];

const FEATURED_INITIATIVES = [
  {
    num: "01.",
    year: "2025",
    program: "IEPOD SUMMIT",
    tagline: "CONNECTING STUDENTS TO REAL INDUSTRY",
    scopes: ["CAREER TALKS", "CASE CHALLENGE", "NETWORKING"],
    href: "/iepod",
    img: "/images/landing/innovation-team.jpg",
    hoverCls: "group-hover:text-[#F02B42]",
    dotCls: "bg-[#F02B42]",
  },
  {
    num: "02.",
    year: "2025",
    program: "PLANT TOURS",
    tagline: "SEEING LECTURE IDEAS ON REAL FLOORS",
    scopes: ["PRODUCTION", "SUPPLY CHAIN", "SAFETY & QA"],
    href: "/events",
    img: "/images/landing/robotics-hardware.jpg",
    hoverCls: "group-hover:text-[#3EA898]",
    dotCls: "bg-[#3EA898]",
  },
  {
    num: "03.",
    year: "2026",
    program: "TECH CLINICS",
    tagline: "BUILDING PRACTICAL TOOLS EVERY WEEK",
    scopes: ["PYTHON & DATA", "CAD STUDIO", "PEER STUDY"],
    href: "/blog",
    img: "/images/landing/engineering-lab.jpg",
    hoverCls: "group-hover:text-[#84CC3D]",
    dotCls: "bg-[#84CC3D]",
  },
];

export function InitiativesShowcase() {
  const { user } = useAuth();
  const userIsAlumni = isAlumni(user?.currentLevel);
  const [hoveredCase, setHoveredCase] = useState<number>(0);
  const [activeCase, setActiveCase] = useState<number>(0);
  const caseRefs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    let rafPending = false;
    const updateActive = () => {
      rafPending = false;
      const vh = window.innerHeight || 900;
      const mid = vh * 0.48;
      let bestIdx = 0;
      let bestDist = Infinity;
      caseRefs.current.forEach((node, idx) => {
        if (!node) return;
        const r = node.getBoundingClientRect();
        const center = r.top + r.height * 0.5;
        const d = Math.abs(center - mid);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = idx;
        }
      });
      setActiveCase((prev) => (prev === bestIdx ? prev : bestIdx));
    };

    const scheduleUpdate = () => {
      if (rafPending) return;
      rafPending = true;
      requestAnimationFrame(updateActive);
    };

    updateActive();
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate, { passive: true });
    return () => {
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
    };
  }, []);

  return (
    <section
      id="initiatives"
      className="relative bg-[#0B0B0B] text-white border-t border-white/[0.08] overflow-x-clip"
    >
      {/* Header Intro Band matching Neiden 77a32ff2.jpg */}
      <div className="relative z-20 py-16 sm:py-24 border-b border-white/[0.08] bg-[#0E0E0E]">
        <LinedGrid dark withTicks />
        <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-6 lg:gap-0 items-end">
            <div className="lg:pr-8">
              <ChevronEyebrow tag="INITIATIVES" sub="UI · IPE" dark />
              <p className="mt-4 text-sm text-white/55 max-w-xs leading-relaxed">
                Hands-on programs that help students apply what they learn
                outside lecture halls.
              </p>
            </div>
            <div className="lg:col-span-2 overflow-hidden">
              <div className="nd-marquee-track items-baseline gap-12">
                {[
                  "Case studies.",
                  "IEPOD Summit.",
                  "Field Studies.",
                  "Case studies.",
                  "IEPOD Summit.",
                  "Field Studies.",
                ].map((word, idx) => (
                  <span
                    key={idx}
                    className="nd-display-xl text-white whitespace-nowrap"
                  >
                    {word}
                  </span>
                ))}
              </div>
              <div className="mt-5 grid grid-cols-2 nd-label text-white/50">
                <span>© 2018–26</span>
                <span className="text-right">UI · IPE CHAPTER</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ONE Shared Sticky Lightly-Blurred Background Across ALL In-View Case Studies */}
      <div className="relative bg-[#090909]">
        <div
          aria-hidden="true"
          className="pointer-events-none sticky top-0 h-[100svh] w-full overflow-hidden z-0"
        >
          {FEATURED_INITIATIVES.map((item, idx) => (
            <div
              key={item.num}
              className={`absolute inset-0 transition-opacity duration-700 ease-out ${
                activeCase === idx ? "opacity-100" : "opacity-0"
              }`}
            >
              <Image
                unoptimized
                src={item.img}
                alt=""
                fill
                loading="eager"
                sizes="100vw"
                className="object-cover scale-[1.08] blur-[15px] sm:blur-[20px] brightness-[0.52] saturate-115"
              />
            </div>
          ))}
          <div className="absolute inset-0 bg-gradient-to-b from-[#090909]/60 via-black/25 to-[#090909]/65" />
          <FilmGrainOverlay opacity={0.58} />
        </div>

        <LinedGrid dark />

        {/* Foreground Case Study Rows flowing seamlessly over the shared general background */}
        <div className="relative z-10 -mt-[100svh]">
          {FEATURED_INITIATIVES.map((item, idx) => (
            <div
              key={item.num}
              ref={(node) => {
                caseRefs.current[idx] = node;
              }}
              className="py-12 sm:py-18 lg:py-24"
            >
              <div className="mx-auto max-w-[1440px] px-5 sm:px-10">
                {/* Top 3-column metadata row compact on mobile, hairline-aligned on tablet/desktop */}
                <div className="grid grid-cols-3 gap-2 md:gap-0 pb-3 sm:pb-4 nd-label text-[10px] sm:text-[12px]">
                  <span className="text-white/60 md:pr-6 inline-flex items-center gap-2">
                    <span className={`h-1.5 w-1.5 ${item.dotCls}`} aria-hidden="true" />
                    {item.num}
                  </span>
                  <span>
                    <span className="text-white/45 mr-1.5 sm:mr-2">YEAR</span>
                    <span className="text-white">{item.year}</span>
                  </span>
                  <span className="text-right md:text-left">
                    <span className="text-white/45 mr-1.5 sm:mr-2 hidden sm:inline">PROGRAM</span>
                    <span className="text-white">{item.program}</span>
                  </span>
                </div>

                {/* Center sharp high-resolution case showcase plate */}
                <Link
                  href={item.href}
                  data-cursor="case"
                  className="group relative block"
                >
                  <div className="relative h-[38vh] sm:h-[52vh] lg:h-[64vh] w-full overflow-hidden bg-[#141414]">
                    <Image
                      unoptimized
                      src={item.img}
                      alt={item.program}
                      fill
                      loading="eager"
                      sizes="(max-width: 1440px) 100vw, 1360px"
                      className="object-cover group-hover:scale-[1.03] transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-transparent" />
                  </div>

                  {/* Bottom 3-column caption & stacked scope list flush on Col 2 & Col 3 vertical hairlines */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-y-4 md:gap-0 pt-5 items-start">
                    <div className="hidden md:block" />
                    <p className={`nd-label text-white ${item.hoverCls} transition-colors duration-500 md:pr-6`}>
                      {item.tagline}
                    </p>
                    <div className="space-y-0.5 text-[11px] uppercase tracking-[-0.01em] text-white/60 leading-snug">
                      {item.scopes.map((s) => (
                        <div key={s}>{s}</div>
                      ))}
                    </div>
                  </div>
                </Link>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* [IESA® — MORE CASES] Interactive Row-Hover Thumbnail Preview (m2_cases_more) */}
      <div className="relative z-20 py-16 sm:py-24 border-t border-white/[0.08] bg-[#111111]">
        <LinedGrid dark />
        <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10 grid grid-cols-1 lg:grid-cols-3 gap-y-8 lg:gap-0 items-start">
          <div className="flex flex-col justify-between gap-8 lg:pr-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <ChevronEyebrow tag="MORE CASES" sub="STUDENT WORK" dark />
                <p className="mt-4 text-sm text-white/55 max-w-xs leading-relaxed">
                  See how IESA connects UI coursework with Nigerian factories and
                  alumni mentors.
                </p>
              </div>
              <div className="hidden sm:block shrink-0">
                <Alumni3DIcon kind="briefcase" size={84} highlight="crimson" />
              </div>
            </div>

            {/* Floating Preview Thumbnail that slides & swaps on row hover */}
            <div className="hidden lg:block relative aspect-[16/10] w-full max-w-[340px] overflow-hidden bg-[#1a1a1a] nd-chamfer-tl border border-white/[0.1]">
              {MORE_PROGRAMS.map((prog, idx) => (
                <div
                  key={prog.num}
                  className={`absolute inset-0 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    hoveredCase === idx
                      ? "opacity-100 translate-y-0 scale-100 z-10"
                      : idx < hoveredCase
                        ? "opacity-0 -translate-y-4 scale-95 pointer-events-none"
                        : "opacity-0 translate-y-4 scale-105 pointer-events-none"
                  }`}
                >
                  <Image unoptimized
                    src={prog.img}
                    alt={prog.title}
                    fill
                    sizes="340px"
                    className="object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                  <span className="absolute bottom-3 left-3 nd-label text-white">
                    {prog.num} {prog.year}
                  </span>
                </div>
              ))}
            </div>

            <div>
              <NeidenButton
                href="/events"
                label="ALL EVENTS"
                variant="light"
                icon="plus"
                className="min-w-[220px]"
              />
            </div>
          </div>

          <div className="lg:col-span-2 border-t border-white/[0.1]">
            {MORE_PROGRAMS.map((prog, idx) => {
              const isActive = hoveredCase === idx;
              const resolvedHref = prog.href.startsWith("/dashboard")
                ? user
                  ? userIsAlumni
                    ? "/alumni/mentorship"
                    : prog.href
                  : `/login?next=${encodeURIComponent(prog.href)}`
                : prog.href;
              return (
                <Link
                  key={prog.num}
                  href={resolvedHref}
                  data-cursor="case"
                  onMouseEnter={() => setHoveredCase(idx)}
                  onFocus={() => setHoveredCase(idx)}
                  className="group grid grid-cols-12 items-center gap-4 border-b border-white/[0.1] py-7 px-2 hover:bg-white/[0.03] transition-colors"
                >
                  <span
                    className={`col-span-2 sm:col-span-1 nd-label transition-colors ${
                      isActive ? prog.numCls : "text-white/35"
                    }`}
                  >
                    {prog.num}
                  </span>

                  <div className="col-span-8 sm:col-span-9">
                    <span className="nd-label text-white/40 block mb-1.5">
                      {prog.year}
                    </span>
                    <h3
                      className={`text-lg sm:text-2xl font-semibold tracking-[-0.03em] transition-colors ${
                        isActive ? "text-white" : "text-white/75"
                      }`}
                    >
                      {prog.title}
                    </h3>
                    <p className="text-xs text-white/45 mt-1">{prog.sub}</p>
                  </div>

                  <div className="col-span-2 flex justify-end">
                    <span
                      className={`flex h-9 w-9 items-center justify-center border transition-all duration-300 ${
                        isActive
                          ? prog.arrowCls
                          : "border-white/15 text-white/50"
                      }`}
                    >
                      <svg
                        width="11"
                        height="11"
                        viewBox="0 0 12 12"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                      >
                        <path d="M2 10L10 2M10 2H4M10 2v6" />
                      </svg>
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ─── 2. Highlights Scroll-Assembling 3×3 Bento + Opposing Wordmark Ticker (m3_showreel_bento) ─── */
const BENTO_TILES = [
  {
    src: "/images/landing/engineering-lab.jpg",
    alt: "Systems Lab",
    dx: -36,
    dy: -28,
  },
  {
    src: "/images/landing/robotics-hardware.jpg",
    alt: "Production Workshop",
    dx: 0,
    dy: -34,
  },
  {
    src: "/images/landing/workshop-session.jpg",
    alt: "Design Workshop",
    dx: 36,
    dy: -28,
  },
  {
    src: "/images/landing/study-group.jpg",
    alt: "Cohort Collaboration",
    dx: -42,
    dy: 0,
  },
  null, // Center Showreel Hero Tile
  {
    src: "/images/landing/lecture-seminar.jpg",
    alt: "Technical Seminar",
    dx: 42,
    dy: 0,
  },
  {
    src: "/images/landing/community-gathering.jpg",
    alt: "Campus Community",
    dx: -36,
    dy: 28,
  },
  {
    src: "/images/landing/students-discussion.jpg",
    alt: "Study Clinic",
    dx: 0,
    dy: 34,
  },
  {
    src: "/images/landing/design-sprint.jpg",
    alt: "Mentorship Session",
    dx: 36,
    dy: 28,
  },
];

export function HighlightsBento() {
  const runwayRef = useRef<HTMLDivElement>(null);
  const centerRef = useRef<HTMLAnchorElement>(null);
  const titleRef = useRef<HTMLDivElement>(null);
  const playRef = useRef<HTMLDivElement>(null);
  const tileRefs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    const el = runwayRef.current;
    if (!el) return;

    const applyProgress = (p: number) => {
      // Phase 1 (0 -> 0.50): Native full-res Showreel downscales crisply from 1.0 (fullscreen) -> 0.3333 (center bento tile)
      // ZERO bitmap upscaling (>1x), completely eliminating pixelation!
      const shrinkP = Math.max(0, Math.min(1, (p - 0.14) / 0.42));
      const smoothShrink = shrinkP * shrinkP * (3 - 2 * shrinkP);
      const centerScale = 1 - smoothShrink * 0.6667;

      // "Showreel ©26" title ONLY reveals once Showreel approaches full viewport occupancy, then crossfades gently to play icon
      const enterOp = Math.max(0, Math.min(1, (p - 0.04) / 0.12));
      const exitOp = Math.max(0, 1 - Math.max(0, p - 0.24) * 5);
      const titleOp = enterOp * exitOp;
      const playOp = Math.max(0, Math.min(1, (p - 0.4) * 3.8));

      if (centerRef.current) {
        centerRef.current.style.transform = `scale(${centerScale.toFixed(4)})`;
      }
      if (titleRef.current) {
        titleRef.current.style.opacity = titleOp.toFixed(3);
        const slideY = (1 - enterOp) * 18;
        titleRef.current.style.transform = `translate3d(0, ${slideY.toFixed(1)}px, 0)`;
      }
      if (playRef.current) {
        playRef.current.style.opacity = playOp.toFixed(3);
      }

      // Phase 2 & 3 (m3_showreel_bento): Middle flanking tiles (3, 5) slide in first, then top & bottom rows close in smoothly!
      BENTO_TILES.forEach((tile, idx) => {
        const node = tileRefs.current[idx];
        if (!tile || !node) return;
        const isMiddleRow = idx === 3 || idx === 5;
        const start = isMiddleRow ? 0.24 : 0.44;
        const span = isMiddleRow ? 0.4 : 0.46;
        const raw = Math.max(0, Math.min(1, (p - start) / span));
        const eased = 1 - Math.pow(1 - raw, 3);
        const inv = 1 - eased;

        node.style.transform = `translate3d(${(tile.dx * 5.2 * inv).toFixed(1)}px, ${(
          tile.dy *
          4.8 *
          inv
        ).toFixed(1)}px, 0) scale(${(0.88 + 0.12 * eased).toFixed(4)})`;
        node.style.opacity = eased.toFixed(3);
      });
    };

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      applyProgress(1);
      return;
    }

    let curP = 0;
    let rafId = 0;
    let inViewport = false;

    const getTarget = () => {
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight || 900;
      const maxScroll = Math.max(1, el.offsetHeight - vh);
      return Math.max(0, Math.min(1, -r.top / maxScroll));
    };

    curP = getTarget();
    applyProgress(curP);

    const step = () => {
      if (!inViewport) {
        rafId = 0;
        return;
      }
      const target = getTarget();
      curP += (target - curP) * 0.16;
      applyProgress(curP);
      if (Math.abs(target - curP) > 0.004) {
        rafId = requestAnimationFrame(step);
      } else {
        rafId = 0;
      }
    };

    const onScroll = () => {
      if (inViewport && !rafId) rafId = requestAnimationFrame(step);
    };

    const io = new IntersectionObserver(
      (entries) => {
        inViewport = entries[0]?.isIntersecting ?? false;
        if (inViewport) onScroll();
      },
      { rootMargin: "220px 0px" }
    );
    io.observe(el);

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      io.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <section className="relative bg-[#0E0E0E] text-white pt-16 pb-0 overflow-x-clip border-t border-white/[0.08]">
      <FilmGrainOverlay opacity={0.52} />
      <LinedGrid dark withTicks />

      <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
        {/* Heading Row flush to 1/3 hairline — Commanding Showcase Display */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-6 lg:gap-0 items-end pb-10">
          <div className="lg:pr-8">
            <ChevronEyebrow tag="SHOWCASE" sub="CAMPUS LIFE" dark />
            <p className="mt-4 text-sm text-white/60 max-w-xs leading-relaxed">
              Moments from our workshops, factory tours, and annual IEPOD events.
            </p>
          </div>
          <div className="lg:col-span-2">
            <TextReveal
              as="h2"
              text="Showcase."
              revealColor="#F02B42"
              revealColor2="#FFFFFF"
              beforeColor="rgba(255,255,255,0.12)"
              afterColor="#FFFFFF"
              className="nd-font-sans font-semibold tracking-[-0.075em] text-[clamp(2.9rem,10.5vw,8.2rem)] leading-[0.78] text-white"
            />
            <div className="mt-4 flex items-center justify-between nd-label text-white/50">
              <span>© 2018–26</span>
              <span>HIGHLIGHTS REEL · UI IPE</span>
            </div>
          </div>
        </div>
      </div>

      {/* Fullscreen Razor-Sharp Showreel ©26 -> Downscales smoothly into Center 3×3 Bento Tile */}
      <div ref={runwayRef} className="relative md:min-h-[255vh]">
        <div className="md:sticky md:top-11 md:h-[calc(100vh-2.75rem)] flex items-center justify-center overflow-hidden">
          <div className="relative w-full max-w-[1440px] mx-auto px-5 sm:px-10">
            <div className="relative grid grid-cols-2 md:grid-cols-3 gap-0">
              {BENTO_TILES.map((tile, idx) => {
                if (!tile) {
                  return (
                    <div
                      key="center-placeholder"
                      className="col-span-2 md:col-span-1 aspect-[16/10]"
                    >
                      <Link
                        href="/events"
                        data-cursor="play"
                        className="md:hidden relative flex items-center justify-center w-full h-full overflow-hidden bg-[#181818] border border-white/15 group"
                      >
                        <Image
                          unoptimized
                          src="/images/landing/innovation-team.jpg"
                          alt="IESA Highlights Reel"
                          fill
                          loading="eager"
                          sizes="100vw"
                          className="object-cover opacity-90"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-black/20" />
                        <div className="relative z-10 flex flex-col items-center gap-2 text-center">
                          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/80 text-white border border-white/30">
                            <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
                              <path d="M3 2l9 5-9 5V2z" />
                            </svg>
                          </span>
                          <span className="text-sm font-semibold tracking-[-0.03em] text-white">
                            Showreel ©26
                          </span>
                        </div>
                        <div className="absolute bottom-2.5 inset-x-3 flex items-center justify-between text-[10px] font-bold uppercase tracking-tight text-white/80">
                          <span>2025–26</span>
                          <span>1:25 MIN.</span>
                        </div>
                      </Link>
                    </div>
                  );
                }

                return (
                  <div
                    key={idx}
                    ref={(node) => {
                      tileRefs.current[idx] = node;
                    }}
                    className="group relative aspect-[16/10] overflow-hidden bg-[#161616] border border-white/[0.06] will-change-transform"
                  >
                    <Image
                      unoptimized
                      src={tile.src}
                      alt={tile.alt}
                      fill
                      loading="eager"
                      sizes="480px"
                      className="object-cover grayscale group-hover:grayscale-0 group-hover:scale-105 transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    />
                  </div>
                );
              })}

              {/* Native full-width high-res Showreel tile overlay scaling DOWN from 1.0 -> 0.3333 (zero upscaling pixelation!) */}
              <Link
                ref={centerRef}
                href="/events"
                data-cursor="play"
                style={{ zIndex: 30, transformOrigin: "center center" }}
                className="hidden md:block absolute left-0 right-0 top-1/2 -translate-y-1/2 w-full aspect-[16/10] overflow-hidden bg-[#181818] border border-white/15 will-change-transform group"
              >
                <Image
                  unoptimized
                  src="/images/landing/innovation-team.jpg"
                  alt="IESA Highlights Reel"
                  fill
                  loading="eager"
                  sizes="(max-width: 1440px) 100vw, 1360px"
                  className="object-cover opacity-90 group-hover:scale-[1.03] group-hover:opacity-100 transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/25 to-black/25" />

                {/* Reveals calmly only once Showreel frame is settled in view */}
                <div
                  ref={titleRef}
                  style={{ opacity: 0 }}
                  className="pointer-events-none absolute inset-0 flex items-center justify-center text-center p-6"
                >
                  <span className="text-4xl lg:text-6xl font-semibold tracking-[-0.05em] text-white drop-shadow-md">
                    Showreel ©26
                  </span>
                </div>

                {/* Play Button + Metadata fading in once collage closes around center cell */}
                <div
                  ref={playRef}
                  style={{ opacity: 0 }}
                  className="absolute inset-0 flex flex-col items-center justify-center p-8 text-center"
                >
                  <span className="flex h-24 w-24 items-center justify-center rounded-full bg-black/80 backdrop-blur-md border border-white/30 text-white group-hover:scale-110 group-hover:bg-[#F02B42] group-hover:border-[#F02B42] transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]">
                    <svg width="26" height="26" viewBox="0 0 14 14" fill="currentColor">
                      <path d="M3 2l9 5-9 5V2z" />
                    </svg>
                  </span>

                  <div className="absolute bottom-6 inset-x-8 flex items-center justify-between text-base sm:text-xl font-bold uppercase tracking-tight text-white/90">
                    <span>2025–26</span>
                    <span>1:25 MIN. OVERVIEW</span>
                  </div>
                </div>
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Recognition Strip exact Neiden Image 2 (media_1796415177692_9f109ae6.png) */}
      <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10 pt-14">
        <StaggerReveal index={0} y={18}>
          <div className="grid grid-cols-1 md:grid-cols-3 border-y border-white/[0.12] relative bg-[#101010]/80">
            <span className="absolute -top-[3px] -left-[3px] h-1.5 w-1.5 bg-white" />
            <span className="absolute -top-[3px] -right-[3px] h-1.5 w-1.5 bg-white" />
            <span className="absolute -bottom-[3px] -left-[3px] h-1.5 w-1.5 bg-white" />
            <span className="absolute -bottom-[3px] -right-[3px] h-1.5 w-1.5 bg-white" />

            {/* Col 1: Crimson Spiral Crest + Chapter Workshop Milestone */}
            <div className="py-7 px-7 sm:px-8 flex flex-col justify-between gap-5 border-b md:border-b-0 md:border-r border-white/[0.12]">
              <div className="flex justify-end nd-label text-white/35">
                <span>2021–2026</span>
              </div>
              <div className="flex items-center gap-4">
                <svg width="26" height="26" viewBox="0 0 32 32" fill="none" aria-hidden="true" className="shrink-0">
                  <circle cx="16" cy="16" r="14" fill="#F02B42" />
                  <path d="M9 14c4-5 10-5 14 0M7 18c6-5 12-5 18 0M11 22c3-3 7-3 10 0" stroke="#111" strokeWidth="2.1" strokeLinecap="round" />
                </svg>
                <div>
                  <p className="text-sm font-semibold text-white flex items-baseline gap-1.5">
                    <span className="font-bold"><OdometerNumber value="25+" /></span>
                    <span>Technical Workshops</span>
                  </p>
                  <p className="text-xs text-white/45 mt-0.5">
                    Operations &amp; Systems Design
                  </p>
                </div>
              </div>
            </div>

            {/* Col 2: Bold Typographic Mark + Member Recognition */}
            <div className="py-7 px-7 sm:px-8 flex flex-col justify-between gap-5 border-b md:border-b-0 md:border-r border-white/[0.12]">
              <div className="flex justify-end nd-label text-white/35">
                <span>2023/24/25</span>
              </div>
              <div className="flex items-center gap-4">
                <span className="text-2xl font-extrabold tracking-[-0.06em] text-white leading-none">
                  ipe.
                </span>
                <div>
                  <p className="text-sm font-semibold text-white flex items-baseline gap-1.5">
                    <span className="font-bold"><OdometerNumber value="500+" /></span>
                    <span>Chapter Members</span>
                  </p>
                  <p className="text-xs text-white/45 mt-0.5">
                    IEPOD Summit &amp; Academic Archive
                  </p>
                </div>
              </div>
            </div>

            {/* Col 3: Concise Systems Statement matching Image 2 right cell */}
            <div className="py-7 px-7 sm:px-8 flex items-center">
              <p className="text-xs sm:text-sm text-white/65 leading-relaxed max-w-sm">
                We organize study notes, mentorship, and events in one place so
                every student starts the semester prepared.
              </p>
            </div>
          </div>
        </StaggerReveal>
      </div>

      {/* Seamless Opposing Blurred/Sharp Double Marquee Anchored at Section Floor (media_1796415177692_9f109ae6.png) */}
      <div className="mt-20 pt-8 pb-0 overflow-hidden select-none">
        <div className="nd-marquee-track-reverse items-center blur-[2px] opacity-30 leading-[0.8] -mb-1.5">
          {[0, 1].map((dup) => (
            <div key={dup} className="flex shrink-0 items-center">
              {Array.from({ length: 12 }).map((_, i) => (
                <span
                  key={i}
                  className="nd-font-sans text-sm sm:text-base font-medium tracking-[-0.06em] text-white lowercase pr-12"
                >
                  iesaui
                </span>
              ))}
            </div>
          ))}
        </div>
        <div className="nd-marquee-track items-end leading-[0.78] -mb-[0.1em]">
          {[0, 1].map((dup) => (
            <div key={dup} className="flex shrink-0 items-end">
              {Array.from({ length: 12 }).map((_, i) => (
                <span
                  key={i}
                  className="nd-font-sans text-base sm:text-lg font-bold tracking-[-0.06em] text-white lowercase pr-12"
                >
                  iesaui
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ─── 2B. From Entry to Impact — Moving Black Highlight Sweeping Clockwise per Scroll (sheet_04 / sheet_05) ─── */
const PATHWAY_STEPS = [
  {
    num: "01.",
    tag: "START",
    title: "Settle in easily",
    desc: "New 100L students get past questions, class updates, and friendly mentors from week one.",
    gridPos: "sm:order-1",
  },
  {
    num: "02.",
    tag: "LEARN",
    title: "Build practical skills",
    desc: "Bi-weekly labs in Excel, Python, CAD, and problem-solving alongside classmates.",
    gridPos: "sm:order-2",
  },
  {
    num: "03.",
    tag: "EXPLORE",
    title: "Tour working plants",
    desc: "Visit Nigerian factories and hear directly from engineers running real lines.",
    gridPos: "sm:order-4",
  },
  {
    num: "04.",
    tag: "LEAD",
    title: "Step into industry",
    desc: "Guide newer cohorts through TIMP as you prepare for internships and graduate roles.",
    gridPos: "sm:order-3",
  },
];

export function PathwayProcessSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const moverRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    const sec = sectionRef.current;
    const mover = moverRef.current;
    if (!sec) return;

    const ease = (t: number) => t * t * (3 - 2 * t);
    let curP = 0;
    let rafId = 0;

    const getTarget = () => {
      const r = sec.getBoundingClientRect();
      const vh = window.innerHeight || 900;
      const total = Math.max(1, sec.offsetHeight - vh);
      return Math.max(0, Math.min(1, -r.top / total));
    };

    const apply = (p: number) => {
      if (window.innerWidth < 1024) {
        // On mobile/tablet (< lg), activate whichever card sits closest to viewport center
        const mid = (window.innerHeight || 844) * 0.48;
        let best = 0;
        let bestDist = Infinity;
        cardRefs.current.forEach((node, idx) => {
          if (!node) return;
          const r = node.getBoundingClientRect();
          const d = Math.abs(r.top + r.height * 0.5 - mid);
          if (d < bestDist) {
            bestDist = d;
            best = idx;
          }
        });
        setActiveIdx((prev) => (prev === best ? prev : best));
        return;
      }

      if (!mover) return;
      let x = 0;
      let y = 0;
      let nearest = 0;

      if (p < 0.12) {
        x = 0;
        y = 0;
        nearest = 0;
      } else if (p < 0.34) {
        const t = ease((p - 0.12) / 0.22);
        x = t * 100;
        y = 0;
        nearest = t < 0.5 ? 0 : 1;
      } else if (p < 0.48) {
        x = 100;
        y = 0;
        nearest = 1;
      } else if (p < 0.68) {
        const t = ease((p - 0.48) / 0.2);
        x = 100;
        y = t * 100;
        nearest = t < 0.5 ? 1 : 2;
      } else if (p < 0.78) {
        x = 100;
        y = 100;
        nearest = 2;
      } else if (p < 0.94) {
        const t = ease((p - 0.78) / 0.16);
        x = (1 - t) * 100;
        y = 100;
        nearest = t < 0.5 ? 2 : 3;
      } else {
        x = 0;
        y = 100;
        nearest = 3;
      }

      mover.style.transform = `translate3d(${x.toFixed(2)}%, ${y.toFixed(2)}%, 0)`;
      setActiveIdx((prev) => (prev === nearest ? prev : nearest));
    };

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      apply(0);
      return;
    }

    curP = getTarget();
    apply(curP);

    let inViewport = false;
    const step = () => {
      if (!inViewport) {
        rafId = 0;
        return;
      }
      const target = getTarget();
      curP += (target - curP) * 0.16;
      apply(curP);
      if (Math.abs(target - curP) > 0.004) {
        rafId = requestAnimationFrame(step);
      } else {
        rafId = 0;
      }
    };

    const onScroll = () => {
      if (inViewport && !rafId) rafId = requestAnimationFrame(step);
    };

    const io = new IntersectionObserver(
      (entries) => {
        inViewport = entries[0]?.isIntersecting ?? false;
        if (inViewport) onScroll();
      },
      { rootMargin: "220px 0px" }
    );
    io.observe(sec);

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      io.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <section
      ref={sectionRef}
      className="relative bg-white text-black lg:min-h-[420vh] border-t border-black/[0.08]"
    >
      <LinedGrid />

      <div className="relative z-10 lg:sticky lg:top-11 lg:min-h-[calc(100vh-2.75rem)] flex items-center py-16 sm:py-24">
        <div className="mx-auto w-full max-w-[1440px] px-5 sm:px-10">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-10 lg:gap-0 items-start">
            {/* Left column */}
            <div className="flex flex-col justify-between gap-12 lg:pr-8">
              <div>
                <ChevronEyebrow tag="PATHWAY" sub="100L–500L" />
                <div className="mt-6">
                  <TextReveal
                    as="h2"
                    text={["From Entry", "to Impact"]}
                    revealColor="#F02B42"
                    revealColor2="#111111"
                    beforeColor="rgba(0,0,0,0.12)"
                    afterColor="#000000"
                    className="nd-display-lg text-black mb-4"
                  />
                </div>
                <p className="text-sm text-black/60 max-w-xs leading-relaxed">
                  From first-year orientation to your final-year project — clear
                  steps all the way.
                </p>
              </div>

              <div className="pt-8 border-t border-black/[0.08]">
                <p className="text-base font-medium text-black leading-snug max-w-xs mb-4">
                  Nobody should figure UI engineering out alone. Every semester
                  brings clearer support and hands-on practice.
                </p>
                <div className="flex items-center gap-3">
                  <div className="relative h-9 w-9 rounded-full overflow-hidden grayscale border border-black/15">
                    <Image unoptimized
                      src="/images/landing/team-mentor.jpg"
                      alt="IESA Mentorship Desk"
                      fill
                      sizes="36px"
                      className="object-cover"
                    />
                  </div>
                  <div className="text-xs">
                    <p className="font-bold text-black">IESA Academic &amp; TIMP</p>
                    <p className="text-black/50">100L – 500L Progression</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Clockwise 2×2 Grid with lg+ sliding solid #111111 block & smart mobile/tablet viewport/tap activation */}
            <div className="lg:col-span-2 relative bg-white grid grid-cols-1 sm:grid-cols-2 border-t border-l border-black/[0.08] overflow-hidden">
              {/* Moving solid dark block sweeping clockwise 01 -> 02 -> 03 -> 04 on desktop */}
              <div
                ref={moverRef}
                aria-hidden="true"
                className="hidden lg:block pointer-events-none absolute top-0 left-0 w-1/2 h-1/2 bg-[#111111] z-0 will-change-transform"
              />

              {PATHWAY_STEPS.map((step, idx) => {
                const isActive = activeIdx === idx;
                return (
                  <div
                    key={step.num}
                    ref={(node) => {
                      cardRefs.current[idx] = node;
                    }}
                    onClick={() => setActiveIdx(idx)}
                    data-cursor="case"
                    className={`${step.gridPos} relative min-h-[230px] sm:min-h-[280px] lg:min-h-[320px] p-6 sm:p-8 lg:p-9 border-r border-b border-black/[0.08] flex flex-col justify-between gap-8 sm:gap-10 transition-colors duration-500 ${
                      isActive ? "bg-[#111111] lg:bg-transparent" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`relative z-20 inline-flex h-8 w-8 items-center justify-center rounded-md nd-label transition-colors duration-300 ${
                          isActive
                            ? [
                                "bg-[#F02B42] text-white",
                                "bg-[#84CC3D] text-[#070707]",
                                "bg-[#3EA898] text-[#070707]",
                                "bg-[#E0B434] text-[#070707]",
                              ][idx % 4]
                            : "bg-[#F2F2F2] text-black/80 border border-black/10"
                        }`}
                      >
                        {step.num}
                      </span>
                      <span className="relative z-10 nd-label text-white/75 mix-blend-difference">
                        {step.tag}
                      </span>
                    </div>

                    {/* White text with mix-blend-difference automatically reads black on white & crisp white wherever black block glides! */}
                    <div className="relative z-10 mix-blend-difference">
                      <h3 className="text-2xl font-semibold tracking-[-0.03em] leading-snug mb-3 text-white">
                        {step.title}
                      </h3>
                      <p className="text-xs sm:text-sm leading-relaxed text-white/75">
                        {step.desc}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ─── 2C. True Stories — Student & Alumni Voices + More Voices (sheet_05 03:32–03:47) ─── */
const VOICE_STORIES = [
  {
    quote:
      "We finally have one portal where every UI IPE student can find class notes, mentors, receipts, and events without confusion.",
    author: "Alexander Adetayo",
    role: "400L IPE · Class Rep & IEPOD Lead",
    img: "/images/landing/alexander-adetayo.jpg",
    metric1: "3x",
    label1: "Better Internship Readiness",
    metric2: "+68%",
    label2: "Weekly Study Drive Use",
  },
  {
    quote:
      "Walking through real factory floors during our plant tours made everything we learned in lectures click right away.",
    author: "Chidinma Okafor",
    role: "500L Finalist · Chapter Volunteer",
    img: "/images/landing/avatar-female-1.jpg",
    metric1: "25+",
    label1: "Workshops & Tours Yearly",
    metric2: "100%",
    label2: "Coverage From 100L to 500L",
  },
];

export function TrueStoriesAndVoices() {
  const [storyIdx, setStoryIdx] = useState(0);
  const current = VOICE_STORIES[storyIdx];

  return (
    <section className="relative bg-white text-black py-20 sm:py-28 border-t border-black/[0.08]">
      <LinedGrid />

      <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
        {/* Top Row: Eyebrow + 100px True Stories. Headline aligned flush on 1/3 hairline */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-6 lg:gap-0 items-end pb-12">
          <div className="lg:pr-8">
            <ChevronEyebrow tag="VOICES" sub="UI STUDENTS" />
            <p className="mt-4 text-sm text-black/60 max-w-xs leading-relaxed">
              Words from UI Industrial Engineering students and alumni.
            </p>
          </div>
          <div className="lg:col-span-2 flex flex-wrap items-end justify-between gap-4">
            <TextReveal
              as="h2"
              text="True Stories."
              revealColor="#F02B42"
              revealColor2="#111111"
              beforeColor="rgba(0,0,0,0.1)"
              afterColor="#000000"
              className="nd-display-xl text-black"
            />
            <div className="flex items-center gap-2">
              {VOICE_STORIES.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setStoryIdx(idx)}
                  className={`h-8 px-3 nd-label border transition-colors ${
                    storyIdx === idx
                      ? "bg-[#F02B42] text-white border-[#F02B42]"
                      : "bg-white text-black border-black/15 hover:border-black"
                  }`}
                >
                  0{idx + 1}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Main 3-Column Quote Feature + Dark Metric Cards (s07_truestories exact match) */}
        <div className="grid grid-cols-1 lg:grid-cols-3 border-t border-l border-black/[0.08]">
          {/* Column 1: Portrait top + Avatar rating cell bottom aligning seamlessly with dark metric blocks */}
          <div className="flex flex-col justify-between">
            <div className="border-r border-b border-black/[0.08] p-6 sm:p-8 bg-[#FAFAFA]">
              <div className="relative aspect-[4/5] w-full overflow-hidden nd-chamfer-tl bg-[#eaeaea]">
                <Image
                  unoptimized
                  src={current.img}
                  alt={current.author}
                  fill
                  sizes="420px"
                  className="object-cover"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-4 right-5 nd-font-sans text-7xl font-bold leading-none text-white/75 select-none"
                >
                  &ldquo;
                </span>
              </div>
            </div>

            {/* Bottom Col-1 rating strip filling cleanly beside dark metric blocks */}
            <div className="border-r border-b border-black/[0.08] p-6 sm:p-8 bg-white flex items-center justify-between gap-4 min-h-[170px]">
              <div className="flex -space-x-2.5">
                {[
                  "/images/landing/alexander-adetayo.jpg",
                  "/images/landing/avatar-female-1.jpg",
                  "/images/landing/avatar-male-2.jpg",
                  "/images/landing/avatar-male-1.jpg",
                ].map((src, idx) => (
                  <div
                    key={idx}
                    className="relative h-9 w-9 rounded-full overflow-hidden border-2 border-white grayscale"
                  >
                    <Image
                      unoptimized
                      src={src}
                      alt=""
                      fill
                      sizes="36px"
                      className="object-cover"
                    />
                  </div>
                ))}
                <span className="flex h-9 px-2.5 items-center justify-center rounded-full bg-[#111111] text-[10px] font-bold text-white border-2 border-white">
                  500+
                </span>
              </div>

              <div>
                <div className="flex items-center gap-1 mb-1">
                  {[0, 1, 2, 3, 4].map((d) => (
                    <span key={d} className="h-2 w-2 rounded-full bg-[#F02B42]" />
                  ))}
                </div>
                <p className="nd-label text-black/55">UI IPE · ACTIVE COHORT</p>
              </div>
            </div>
          </div>

          {/* Right 2 Columns: 45px Blockquote + 2 Dark Metric Contrast Blocks */}
          <div className="lg:col-span-2 flex flex-col justify-between">
            <div className="border-r border-b border-black/[0.08] p-8 sm:p-12 flex flex-col justify-between gap-10 flex-1">
              <div className="flex items-center justify-between nd-label text-black/45">
                <span>FOCUS:</span>
                <span>Operations Research · Systems</span>
              </div>

              <ScrollFocusReveal maxBlur={8} maxShift={18}>
                <p className="nd-font-sans font-medium text-2xl sm:text-4xl lg:text-[45px] lg:leading-[1.1] tracking-[-0.05em] text-black">
                  &ldquo;{current.quote}&rdquo;
                </p>
              </ScrollFocusReveal>

              <div className="flex items-end justify-between gap-4">
                <div>
                  <p className="text-sm font-bold text-black">{current.author}</p>
                  <p className="text-xs text-black/50 mt-0.5">{current.role}</p>
                </div>
                <span className="nd-label text-black">UI · IPE</span>
              </div>
            </div>

            <div className="grid grid-cols-2">
              <div className="border-r border-b border-black/[0.08] bg-[#111111] text-white p-5 sm:p-8 flex flex-col justify-between min-h-[140px] sm:min-h-[170px]">
                <span className="nd-label text-[10px] sm:text-xs text-white/45">{current.label1}</span>
                <div className="nd-font-sans font-semibold text-4xl sm:text-6xl tracking-[-0.06em] text-white pt-4">
                  <OdometerNumber value={current.metric1} />
                </div>
              </div>
              <div className="border-r border-b border-black/[0.08] bg-[#161616] text-white p-5 sm:p-8 flex flex-col justify-between min-h-[140px] sm:min-h-[170px]">
                <span className="nd-label text-[10px] sm:text-xs text-white/45">{current.label2}</span>
                <div className="nd-font-sans font-semibold text-4xl sm:text-6xl tracking-[-0.06em] text-[#3EA898] pt-4">
                  <OdometerNumber value={current.metric2} />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* More Voices Row (70px Left Rail + Two Compact Star Reviews) */}
        <div className="pt-16 grid grid-cols-1 lg:grid-cols-3 gap-y-8 lg:gap-0 items-start">
          <div className="lg:pr-8">
            <TextReveal
              as="h3"
              text={["More", "Voices"]}
              revealColor="#F02B42"
              revealColor2="#111111"
              beforeColor="rgba(0,0,0,0.12)"
              afterColor="#000000"
              className="nd-display-lg text-black mb-4"
            />
            <p className="text-sm text-black/55 max-w-xs leading-relaxed">
              Honest feedback from students across all five levels at UI.
            </p>
          </div>

          <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 border-t border-l border-black/[0.08]">
            {[
              {
                text: "The unified portal cut hours spent hunting for past questions down to seconds before mid-semester exams.",
                who: "300L Class Rep · Academic Drive",
              },
              {
                text: "My 400L TIMP mentor walked me through tough 100L and 200L courses so I never felt lost before exams.",
                who: "TIMP Mentee · 200L Student",
              },
            ].map((rev, idx) => (
              <StaggerReveal
                key={rev.who}
                index={idx}
                stepMs={95}
                className="border-r border-b border-black/[0.08] p-7 bg-[#FAFAFA] flex flex-col justify-between gap-8"
              >
                <div className="flex items-center gap-1" aria-label="5 out of 5">
                  {[0, 1, 2, 3, 4].map((d) => (
                    <span
                      key={d}
                      className={`h-2 w-2 rounded-full ${
                        idx === 0 ? "bg-[#8E74D1]" : "bg-[#E0B434]"
                      }`}
                    />
                  ))}
                </div>
                <p className="text-sm text-black/80 leading-relaxed font-medium">
                  &ldquo;{rev.text}&rdquo;
                </p>
                <span className="nd-label text-black/45">{rev.who}</span>
              </StaggerReveal>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ─── 3. How We Work / Interactive Features Bento (sheet_05 03:52.5 - 04:02.5) ─── */
const WORK_CHECKLIST = [
  {
    title: "Study Drive & Past Questions",
    detail:
      "All 100L–500L IPE lecture notes, lab guides, and exam past questions organized cleanly by course code.",
  },
  {
    title: "TIMP Peer Mentorship",
    detail:
      "We pair newer students with helpful 200L–500L mentors inside UI IPE for study tips, course clarity, and campus guidance.",
  },
  {
    title: "IEPOD & Factory Visits",
    detail:
      "Yearly industry open day, student case challenges, and real plant tours across Southwest Nigeria.",
  },
];

export function FeaturesBento() {
  const [openIdx, setOpenIdx] = useState(-1);

  return (
    <section className="relative bg-[#F2F2F2] text-black py-20 sm:py-28 border-t border-black/[0.08]">
      <LinedGrid />

      <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-6 lg:gap-0 items-end pb-12">
          <div className="lg:pr-8">
            <ChevronEyebrow tag="THE PORTAL" sub="STUDENT HUB" />
            <p className="mt-4 text-sm text-black/60 max-w-xs leading-relaxed">
              How our UI student chapter runs study support, mentorship, and
              events every semester.
            </p>
          </div>
          <div className="lg:col-span-2">
            <TextReveal
              as="h2"
              text="How We Work"
              revealColor="#F02B42"
              revealColor2="#111111"
              beforeColor="rgba(0,0,0,0.12)"
              afterColor="#000000"
              className="nd-display-xl text-black"
            />
          </div>
        </div>

        {/* 2×3 Bento Grid: 1-col mobile, spacious 2-col tablet, 3-col desktop */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-0 border-t border-l border-black/[0.08] bg-white">
          {/* Card 1: iesa® + Student Leadership Avatars + IESA Workflows */}
          <StaggerReveal index={0} className="border-r border-b border-black/[0.08] p-7 sm:p-9 bg-[#FAFAFA] flex flex-col justify-between gap-8 min-h-[420px]">
            <div className="flex items-center justify-between">
              <span className="nd-font-sans font-semibold text-base tracking-[-0.04em] text-black">
                iesa<sup className="text-[9px]">®</sup>
              </span>
              <div className="flex -space-x-2">
                {[
                  "/images/landing/avatar-female-1.jpg",
                  "/images/landing/avatar-male-2.jpg",
                  "/images/landing/avatar-male-1.jpg",
                  "/images/landing/team-mentor.jpg",
                ].map((s, i) => (
                  <div
                    key={i}
                    className="relative h-8 w-8 rounded-full overflow-hidden border-2 border-white grayscale"
                  >
                    <Image unoptimized src={s} alt="" fill sizes="32px" className="object-cover" />
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h3 className="nd-card-title text-black mb-2">
                Everything in one place
              </h3>
              <p className="text-sm text-black/60 leading-relaxed mb-7">
                Keep 100L–500L study packs, class timetables, dues receipts,
                and TIMP mentors inside one simple UI IPE portal.
              </p>

              <div className="border-t border-black/[0.08]">
                {WORK_CHECKLIST.map((item, idx) => {
                  const open = openIdx === idx;
                  return (
                    <button
                      key={item.title}
                      type="button"
                      data-cursor="button"
                      onClick={() => setOpenIdx(open ? -1 : idx)}
                      className="w-full text-left py-3.5 border-b border-black/[0.08] transition-colors duration-500 hover:bg-black/[0.02]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold transition-all duration-500 ${
                              open
                                ? "border-[#15574D] bg-[#3EA898] text-[#070707]"
                                : "border-black/20 text-black/65"
                            }`}
                          >
                            ✓
                          </span>
                          <span className="text-xs sm:text-sm font-semibold text-black">
                            {item.title}
                          </span>
                        </div>
                        <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-black/15 text-[9px] text-black/40">
                          i
                        </span>
                      </div>
                      <div
                        className={`grid transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          open ? "grid-rows-[1fr] opacity-100 mt-2" : "grid-rows-[0fr] opacity-0"
                        }`}
                      >
                        <p className="overflow-hidden pl-8 text-xs text-black/60 leading-relaxed">
                          {item.detail}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </StaggerReveal>

          {/* Card 2: IESA Student Portal Mobile Telemetry Screen over giant iesaui® watermark */}
          <StaggerReveal index={1} className="border-r border-b border-black/[0.08] bg-[#E8E8E8] relative overflow-hidden flex items-center justify-center min-h-[420px] p-6">
            <span
              aria-hidden="true"
              className="pointer-events-none select-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center nd-font-cal text-[120px] xl:text-[150px] leading-none tracking-[-0.06em] text-white/90"
            >
              iesa®
            </span>

            {/* Student Portal Device Frame */}
            <div className="relative z-10 w-[196px] h-[340px] rounded-[30px] bg-[#0B0B0B] border-[5px] border-[#191919] shadow-[0_24px_60px_rgba(0,0,0,0.28)] overflow-hidden flex flex-col justify-between p-4">
              <div className="mx-auto h-1.5 w-12 rounded-full bg-white/15" />
              <svg viewBox="0 0 180 180" className="w-full h-44" aria-hidden="true">
                <defs>
                  <linearGradient id="iesaTelCurve" x1="0" y1="1" x2="1" y2="0">
                    <stop offset="0%" stopColor="#84CC3D" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#84CC3D" stopOpacity="1" />
                  </linearGradient>
                </defs>
                <path
                  d="M 10 155 C 50 150, 72 118, 95 112 C 120 105, 134 74, 152 30"
                  fill="none"
                  stroke="url(#iesaTelCurve)"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />
                <circle cx="152" cy="30" r="6" fill="#84CC3D" />
                <circle cx="152" cy="30" r="14" fill="#84CC3D" fillOpacity="0.24" />
              </svg>
              <span className="text-center nd-font-sans text-[10px] tracking-[-0.03em] text-white/45">
                portal.iesaui.org
              </span>
            </div>

            {/* Floating Pill Left: Course Drive Status */}
            <div className="z-20 absolute left-3 sm:left-5 top-[58%] flex items-center gap-2.5 rounded-xl bg-[#111111]/92 backdrop-blur-md text-white px-3 sm:px-3.5 py-2 sm:py-2.5 shadow-xl border border-white/10">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-[10px]">
                ✓
              </span>
              <div className="leading-tight">
                <p className="text-[11px] font-bold">Course Archive</p>
                <p className="text-[10px] text-white/60">100L – 500L Live</p>
              </div>
              <span className="ml-1 h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            </div>

            {/* Floating Pill Top Right: 95% Past Questions Coverage */}
            <div className="z-20 absolute right-3 sm:right-4 top-[22%] sm:top-[26%] flex items-center gap-2.5 rounded-xl bg-white/92 backdrop-blur-md px-3 sm:px-3.5 py-2 sm:py-2.5 shadow-lg border border-black/[0.06]">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#84CC3D] text-[#070707] text-[10px] font-bold">
                ✓
              </span>
              <div className="leading-tight">
                <p className="text-xs font-bold text-black">
                  100L–500L
                </p>
                <p className="text-[10px] text-black/55">Past questions</p>
              </div>
            </div>

            {/* Floating Pill Bottom Right: 500+ Verified IPE Profiles */}
            <div className="z-20 absolute right-3 sm:right-4 bottom-[16%] sm:bottom-[18%] flex items-center gap-2.5 rounded-xl bg-white/92 backdrop-blur-md px-3 sm:px-3.5 py-2 sm:py-2.5 shadow-lg border border-black/[0.06]">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-black text-white text-[10px]">
                ↗
              </span>
              <div className="leading-tight">
                <p className="text-xs font-bold text-black">
                  <OdometerNumber value="500+" />
                </p>
                <p className="text-[10px] text-black/55">UI IPE students</p>
              </div>
            </div>
          </StaggerReveal>

          {/* Card 3: Full-Bleed Crimson [ UI · IPE LEGACY ] Card */}
          <StaggerReveal
            index={2}
            className="border-r border-b border-black/[0.08] p-7 sm:p-9 text-white flex flex-col justify-between min-h-[420px]"
          >
            <div
              className="flex-1 -m-7 sm:-m-9 p-7 sm:p-9 flex flex-col justify-between"
              style={{
                background:
                  "linear-gradient(155deg, #F02B42 0%, #ef223b 62%, #d1172f 100%)",
              }}
            >
              <div className="flex items-center justify-between nd-label text-white/90">
                <span>[ UI · IPE CHAPTER ]</span>
                <span>EST. 2018</span>
              </div>

              <div className="pt-8">
                <div className="nd-font-sans font-semibold text-7xl sm:text-8xl xl:text-[116px] tracking-[-0.07em] leading-none text-white/90">
                  <OdometerNumber value="8+" />
                </div>
                <p className="text-2xl sm:text-3xl font-semibold tracking-[-0.04em] leading-[1.08] text-white/85 mt-2">
                  Years
                  <br />
                  Industrial Eng.
                  <br />
                  Leadership
                </p>
              </div>
            </div>
          </StaggerReveal>

          {/* Row 2 Col 1: Academic Clarity with Lavender Optimization Ring */}
          <StaggerReveal index={3} className="border-r border-b border-black/[0.08] p-7 sm:p-9 bg-[#F4F1FA] flex flex-col justify-between gap-6 min-h-[380px]">
            <div className="flex items-center justify-between">
              <span className="text-base font-bold tracking-[-0.03em] text-black">
                Academic Clarity
              </span>
              <span className="nd-label text-[#4B3682]">100L – 500L</span>
            </div>

            <div className="flex items-center justify-center py-2">
              <svg viewBox="0 0 200 130" className="w-44 h-28 drop-shadow-[0_14px_20px_rgba(75,54,130,0.22)]" aria-hidden="true">
                <defs>
                  <linearGradient id="iesaTorusRim" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#CFC3EC" />
                    <stop offset="48%" stopColor="#8E74D1" />
                    <stop offset="100%" stopColor="#4B3682" />
                  </linearGradient>
                  <linearGradient id="iesaTorusHi" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#ffffff" stopOpacity="0.65" />
                    <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <ellipse cx="100" cy="65" rx="64" ry="44" fill="none" stroke="url(#iesaTorusRim)" strokeWidth="22" />
                <ellipse cx="100" cy="62" rx="64" ry="44" fill="none" stroke="url(#iesaTorusHi)" strokeWidth="5" />
              </svg>
            </div>

            <div>
              <h4 className="nd-card-title text-black mb-1.5">
                One Portal. Zero Stress.
              </h4>
              <p className="text-xs sm:text-sm text-black/60 leading-relaxed">
                Find class timetables, dues receipts, study packs, and
                announcements without hunting through chats.
              </p>
            </div>
          </StaggerReveal>

          {/* Row 2 Col 2: Engineering Readiness Full-Bleed UI IPE Lab Photo */}
          <StaggerReveal index={4} className="relative border-r border-b border-black/[0.08] p-7 sm:p-9 bg-[#121212] text-white flex flex-col justify-between min-h-[380px] overflow-hidden group">
            <Image
              unoptimized
              src="/images/landing/engineering-lab.jpg"
              alt="IESA Industrial Engineering Readiness"
              fill
              sizes="480px"
              className="object-cover opacity-55 brightness-75 contrast-125 group-hover:scale-[1.04] transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/65" />

            <div className="relative z-10">
              <span className="text-base font-bold tracking-[-0.03em] text-white">
                Career &amp; Lab Prep
              </span>
            </div>

            <div className="relative z-10">
              <p className="nd-label text-[#E0B434] mb-2">↑ IEPOD &amp; SIWES</p>
              <div className="nd-font-sans font-semibold text-5xl xl:text-6xl tracking-[-0.06em] leading-none text-[#E0B434]">
                SIWES
              </div>
              <p className="text-xs text-white/60 mt-2">
                Hands-on prep for factory, product, and logistics internships
              </p>
            </div>
          </StaggerReveal>

          {/* Row 2 Col 3: Built for Real Operations Precision Rotor Card */}
          <StaggerReveal index={5} className="border-r border-b border-black/[0.08] p-7 sm:p-9 bg-[#F5F5F5] relative overflow-hidden flex flex-col justify-between gap-6 min-h-[380px]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="nd-font-sans font-semibold text-base tracking-[-0.04em] text-black">
                  iesaui<sup className="text-[9px]">®</sup>
                </span>
                <span className="text-[10px] text-[#D96846] tracking-[-2px]" aria-hidden="true">
                  ▸▸▸▸
                </span>
              </div>
              <div className="flex items-center gap-2 rounded-xl bg-white/90 px-3 py-2 border border-black/[0.06] shadow-sm">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-black text-white text-[10px]">
                  ◷
                </span>
                <div className="leading-tight">
                  <p className="text-[10px] font-bold text-black">Verification</p>
                  <p className="text-[9px] text-black/50">Under 2 Mins</p>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-center py-1">
              <svg viewBox="0 0 180 120" className="w-44 h-28 drop-shadow-[0_12px_18px_rgba(0,0,0,0.18)]" aria-hidden="true">
                <circle cx="98" cy="60" r="46" fill="#222" />
                <circle cx="98" cy="60" r="36" fill="#e5e5e5" />
                <path d="M72 44 A30 30 0 0 0 72 76" fill="none" stroke="#D96846" strokeWidth="10" strokeLinecap="round" />
                <circle cx="98" cy="60" r="14" fill="#d4d4d4" stroke="#999" strokeWidth="2" />
                <path d="M18 52h26M10 62h32M22 72h22" stroke="#d4d4d4" strokeWidth="2.5" strokeLinecap="round" />
              </svg>
            </div>

            <div>
              <h4 className="nd-card-title text-black mb-1.5">
                Fast &amp; Verified
              </h4>
              <p className="text-xs sm:text-sm text-black/60 leading-relaxed">
                Instant QR receipts for dues and quick sign-ups for events and
                workshops all semester.
              </p>
            </div>
          </StaggerReveal>
        </div>
      </div>
    </section>
  );
}

/* ─── 4. Sticky Scroll-Scrubbed Crimson Timeline + Crimson Odometer KPI Band (m4_timeline_kpi) ─── */
const TIMELINE_MILESTONES = [
  {
    period: "2018–19",
    title: "Starting at UI Ibadan",
    desc: "Founded by IPE students to help cohorts study together, share notes, and stay connected.",
    img: "/images/landing/study-group.jpg",
  },
  {
    period: "2020–22",
    title: "Growing Our Study Drive",
    desc: "Built an open bank of past exam questions, class tutorials, and skill workshops across every level.",
    img: "/images/landing/lecture-seminar.jpg",
  },
  {
    period: "2023–24",
    title: "IEPOD & Factory Visits",
    desc: "Expanded factory tours across Southwest Nigeria and welcomed engineers to campus for Open Day.",
    img: "/images/landing/robotics-hardware.jpg",
  },
  {
    period: "2025–PRESENT",
    title: "Our Online Portal & TIMP",
    desc: "Launched our all-in-one student portal with QR receipts, study tools, and alumni mentoring.",
    img: "/images/landing/innovation-team.jpg",
  },
];

export function JourneyTimelineAndKPIs({ showKpis = true }: { showKpis?: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const beamRef = useRef<HTMLDivElement>(null);
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const el = containerRef.current;
    if (!el) return;
    let rafId = 0;
    let curP = 0;
    let inViewport = false;

    const getTarget = () => {
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 900;
      const total = Math.max(1, rect.height - vh * 0.45);
      const passed = vh * 0.48 - rect.top;
      return Math.max(0, Math.min(1, passed / total));
    };

    const applyBeam = (p: number) => {
      if (beamRef.current) {
        beamRef.current.style.height = `${Math.max(6, p * 100).toFixed(2)}%`;
      }
    };

    const tick = () => {
      if (!inViewport) {
        rafId = 0;
        return;
      }
      const target = getTarget();
      curP += (target - curP) * 0.16;
      applyBeam(curP);
      const idx = Math.min(
        TIMELINE_MILESTONES.length - 1,
        Math.floor(curP * (TIMELINE_MILESTONES.length - 0.001))
      );
      setActiveIdx((prev) => (prev === idx ? prev : idx));
      if (Math.abs(target - curP) > 0.004) {
        rafId = requestAnimationFrame(tick);
      } else {
        rafId = 0;
      }
    };

    const onScroll = () => {
      if (inViewport && !rafId) rafId = requestAnimationFrame(tick);
    };

    curP = getTarget();
    applyBeam(curP);

    const io = new IntersectionObserver(
      (entries) => {
        inViewport = entries[0]?.isIntersecting ?? false;
        if (inViewport) onScroll();
      },
      { rootMargin: "220px 0px" }
    );
    io.observe(el);

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      io.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <>
      <section
        ref={containerRef}
        className="relative bg-[#141414] text-white py-20 sm:py-28 border-t border-white/[0.08] overflow-x-clip"
      >
        <FilmGrainOverlay opacity={0.52} />
        <LinedGrid dark />

        <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-10 lg:gap-0 items-start">
            {/* Column 1: Sticky Header + Decorative Outlined Quotation & Author (frame_001.png) */}
            <div className="lg:sticky lg:top-24 flex flex-col justify-between gap-20 lg:pr-10">
              <div>
                <ChevronEyebrow tag="TIMELINE" sub="2018–2026" dark />
                <div className="mt-6">
                  <TextReveal
                    as="h2"
                    text={["The", "Journey"]}
                    revealColor="#F02B42"
                    revealColor2="#FFFFFF"
                    beforeColor="rgba(255,255,255,0.14)"
                    afterColor="#FFFFFF"
                    className="nd-display-lg text-white mb-4"
                  />
                </div>
                <p className="text-sm text-white/55 max-w-xs leading-relaxed">
                  Eight years of steady work, teamwork, and UI students helping
                  each other succeed.
                </p>
              </div>

              <div>
                {/* Outlined opening quote glyph matching frame_001.png */}
                <svg width="26" height="20" viewBox="0 0 28 22" fill="none" aria-hidden="true" className="mb-2 text-white/15">
                  <path
                    d="M11 2L5 10h5v10H2V10L8 2h3zm14 0l-6 8h5v10h-8V10l6-8h3z"
                    stroke="currentColor"
                    strokeWidth="1.4"
                  />
                </svg>
                <p className="text-sm sm:text-base font-medium text-white leading-snug max-w-xs indent-9 mb-6">
                  We don&apos;t make things complicated. We build simple tools
                  and programs that genuinely help IPE students grow.
                </p>
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-black nd-label">
                    UI
                  </span>
                  <div className="text-xs leading-tight">
                    <p className="font-semibold text-white">IESA Executive Council</p>
                    <p className="text-white/45 mt-0.5">
                      Department of IPE · <strong className="text-white/80">IESA®</strong>
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Column 2: Sticky Compact Chamfered Photo Plate aligned on 1/3 hairline (frame_001.png) */}
            <div className="lg:sticky lg:top-28 lg:pr-12">
              <div className="relative aspect-[4/3] w-full max-w-[330px] overflow-hidden bg-[#1e1e1e] nd-chamfer-tl">
                {TIMELINE_MILESTONES.map((m, idx) => (
                  <div
                    key={m.period}
                    className={`absolute inset-0 transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      activeIdx === idx
                        ? "opacity-100 scale-100 blur-0"
                        : "opacity-0 scale-105 blur-[4px] pointer-events-none"
                    }`}
                  >
                    <Image
                      unoptimized
                      src={m.img}
                      alt={m.title}
                      fill
                      sizes="340px"
                      className="object-cover"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Column 3: Scroll-scrubbed Crimson Laser Beam flush on 2/3 Vertical Hairline (frame_001.png) */}
            <div className="relative pl-7 sm:pl-10 lg:pl-14">
              {/* Vertical crimson progress line ON exact left edge (x=0 of Col 3 = 2/3 gridline!) */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-0 bottom-0 left-0 w-[1.5px] bg-white/[0.08]"
              >
                <div
                  ref={beamRef}
                  className="relative w-full bg-[#F02B42]"
                  style={{ height: "6%" }}
                >
                  <span
                    className="absolute bottom-0 -left-[3px] h-2 w-2 rounded-full bg-[#F02B42]"
                    style={{
                      boxShadow:
                        "0 0 18px 4px rgba(240,43,66,0.75), 0 8px 28px 6px rgba(240,43,66,0.45)",
                    }}
                  />
                </div>
              </div>

              <div className="space-y-12 sm:space-y-16 lg:space-y-28">
                {TIMELINE_MILESTONES.map((m, idx) => {
                  const lit = idx <= activeIdx;
                  return (
                    <button
                      key={m.period}
                      type="button"
                      onClick={() => setActiveIdx(idx)}
                      onMouseEnter={() => setActiveIdx(idx)}
                      className="relative w-full text-left block group transition-opacity duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                      style={{ opacity: lit ? 1 : 0.25 }}
                    >
                      {/* Square anchor dot on the exact 2/3 vertical crimson line */}
                      <span
                        aria-hidden="true"
                        className={`absolute -left-[31px] sm:-left-[43px] lg:-left-[59px] top-1 h-1.5 w-1.5 transition-colors duration-500 ${
                          lit ? "bg-[#F02B42]" : "bg-white/25"
                        }`}
                      />
                      <span className="nd-label text-white/60 block mb-3">
                        {m.period}
                      </span>
                      <h3 className="text-xl sm:text-2xl font-semibold tracking-[-0.03em] text-white mb-2.5 group-hover:text-[#F02B42] transition-colors duration-500">
                        {m.title}
                      </h3>
                      <p className="text-sm text-white/60 leading-relaxed max-w-sm">
                        {m.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Full-Bleed Multi-Signal KPI Band (Crimson / Lime / Lavender) with Fast Odometer Numbers */}
      {showKpis && (
        <section className="relative overflow-x-clip border-t border-black/15">
          <div className="grid grid-cols-1 md:grid-cols-3">
            {[
              {
                num: "01.",
                label: "Active Students",
                value: "500+",
                bgCls: "bg-[#F02B42] text-white",
                subCls: "text-white/85",
              },
              {
                num: "02.",
                label: "Peer Resource Access",
                value: "100%",
                bgCls: "bg-[#84CC3D] text-[#070707]",
                subCls: "text-[#070707]/80",
              },
              {
                num: "03.",
                label: "Annual Workshops & Tours",
                value: "25+",
                bgCls: "bg-[#8E74D1] text-white",
                subCls: "text-white/85",
              },
            ].map((stat, i) => (
              <StaggerReveal
                key={stat.num}
                index={i}
                stepMs={90}
                className={`${stat.bgCls} px-6 sm:px-10 py-12 sm:py-16 flex flex-col justify-between min-h-[250px] border-b md:border-b-0 md:border-r last:border-r-0 border-black/15`}
              >
                <div className="flex items-start justify-between">
                  <span className={`nd-label ${stat.subCls}`}>{stat.num}</span>
                  <span className={`text-xs font-medium max-w-[140px] text-right leading-snug ${stat.subCls}`}>
                    {stat.label}
                  </span>
                </div>

                <div className="nd-font-sans font-semibold text-6xl sm:text-7xl tracking-[-0.06em] pt-10">
                  <OdometerNumber value={stat.value} />
                </div>
              </StaggerReveal>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

/* ─── 5. Behind IESA (Live DB Council Cards) + Crimson Belief Quote ─── */
interface LiveTeamCard {
  id: string;
  name: string;
  role: string;
  quote: string;
  img?: string | null;
  initials: string;
}

const POSITION_TITLE_MAP: Record<string, string> = {
  president: "President",
  vice_president: "Vice President",
  general_secretary: "General Secretary",
  assistant_general_secretary: "Asst. General Secretary",
  treasurer: "Treasurer",
  financial_secretary: "Financial Secretary",
  director_of_welfare: "Director of Welfare",
  social_director: "Social Director",
  sports_secretary: "Sports Secretary",
  assistant_sports_secretary: "Asst. Sports Secretary",
  pro: "Public Relations Officer",
};

const POSITION_QUOTE_MAP: Record<string, string> = {
  president: "Leading student representation, faculty collaboration, and initiatives that serve every UI IPE cohort.",
  vice_president: "Coordinating executive committees so departmental events and academic drives run smoothly all session.",
  general_secretary: "Keeping chapter records, notices, and communication clear and transparent across 100L–500L.",
  financial_secretary: "Maintaining clear dues records and instant verified receipts for every member.",
  treasurer: "Stewarding chapter funds responsibly across welfare, academic, and student programs.",
  pro: "Sharing stories, opportunities, and timely updates from the department with the whole UI community.",
  director_of_welfare: "Looking out for student well-being, campus support, and welcoming new cohorts.",
};

export function TeamAndBelief({ showBelief = true }: { showBelief?: boolean }) {
  const [cards, setCards] = useState<LiveTeamCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const loadLiveCouncil = React.useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setLoadError(false);
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    signal?.addEventListener("abort", onAbort);
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const apiBase = (
        process.env.NEXT_PUBLIC_API_URL ||
        process.env.NEXT_PUBLIC_BACKEND_URL ||
        "http://localhost:8000"
      ).replace(/\/$/, "");
      const [execRes, teamRes] = await Promise.all([
        fetch(`${apiBase}/api/v1/roles/public/executives`, { signal: controller.signal, cache: "no-store" }),
        fetch(`${apiBase}/api/v1/roles/public/teams-leads`, { signal: controller.signal, cache: "no-store" }),
      ]);
      if (!execRes.ok && !teamRes.ok) {
        setLoadError(true);
        setCards([]);
        return;
      }
      const execs = execRes.ok ? await execRes.json() : [];
      const teams = teamRes.ok ? await teamRes.json() : [];
      const built: LiveTeamCard[] = [];
      const seen = new Set<string>();

      const makeInitials = (first: string, last: string) =>
        `${first?.[0] || ""}${last?.[0] || ""}`.toUpperCase() || "IE";

      const pickImg = (first: string, last: string, pic?: string | null) => {
        if (pic && pic.trim()) return pic;
        if (`${first} ${last}`.toLowerCase().includes("alexander adetayo")) {
          return "/images/landing/alexander-adetayo.jpg";
        }
        return null;
      };

      if (Array.isArray(execs)) {
        for (const e of execs) {
          if (built.length >= 4) break;
          const u = e?.user;
          if (!u) continue;
          const full = `${u.firstName || ""} ${u.lastName || ""}`.trim();
          if (!full || seen.has(full.toLowerCase())) continue;
          seen.add(full.toLowerCase());
          const pos = String(e.position || "");
          built.push({
            id: `exec-${pos}-${full}`,
            name: full,
            role: POSITION_TITLE_MAP[pos] || pos.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
            quote: POSITION_QUOTE_MAP[pos] || "Serving Industrial & Production Engineering students for the active academic session.",
            img: pickImg(u.firstName || "", u.lastName || "", u.profilePicture),
            initials: makeInitials(u.firstName || "", u.lastName || ""),
          });
        }
      }

      if (built.length < 4 && Array.isArray(teams)) {
        for (const t of teams) {
          if (built.length >= 4) break;
          const u = t?.lead;
          if (!u) continue;
          const full = `${u.firstName || ""} ${u.lastName || ""}`.trim();
          if (!full || seen.has(full.toLowerCase())) continue;
          seen.add(full.toLowerCase());
          built.push({
            id: `team-${t.team}-${full}`,
            name: full,
            role: `${t.teamLabel || t.team} Lead`,
            quote: `Coordinating ${t.teamLabel || "departmental"} activities, student support, and collaboration this session.`,
            img: pickImg(u.firstName || "", u.lastName || "", u.profilePicture),
            initials: makeInitials(u.firstName || "", u.lastName || ""),
          });
        }
      }

      setCards(built);
    } catch {
      if (!signal?.aborted) setLoadError(true);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadLiveCouncil(controller.signal);
    return () => controller.abort();
  }, [loadLiveCouncil]);

  return (
    <>
      {/* Behind IESA — 4-Column Portrait Cards with Blur-to-Quote Hover */}
      <section className="relative bg-[#F2F2F2] text-black py-20 sm:py-28 border-t border-black/[0.08] overflow-hidden">
        <LinedGrid />

        <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-6 lg:gap-0 items-end pb-12">
            <div className="lg:pr-6">
              <ChevronEyebrow tag="THE TEAM" sub="EXECUTIVES" />
              <p className="mt-4 text-sm text-black/60 max-w-xs leading-relaxed">
                The student leaders, organizers, and builders driving IESA
                forward.
              </p>
            </div>
            <div className="lg:col-span-2 overflow-hidden">
              <div className="nd-marquee-track items-baseline gap-12">
                {[
                  "Behind IESA.",
                  "Built Together.",
                  "Behind IESA.",
                  "Built Together.",
                ].map((label, idx) => (
                  <span
                    key={idx}
                    className="nd-display-xl text-black whitespace-nowrap"
                  >
                    {label}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-t border-l border-black/[0.08] bg-white">
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="border-r border-b border-black/[0.08] animate-pulse">
                  <div className="aspect-[3/4] bg-black/[0.06]" />
                  <div className="p-5 space-y-2 border-t border-black/[0.06]">
                    <div className="h-4 w-32 bg-black/[0.08]" />
                    <div className="h-3 w-24 bg-black/[0.05]" />
                  </div>
                </div>
              ))}
            </div>
          ) : cards.length === 0 ? (
            <div className="border border-black/[0.1] bg-white p-8 sm:p-10 text-center space-y-3">
              <p className="font-display font-semibold text-lg text-black">
                {loadError ? "Could not load the active council right now" : "Council roles for the active session are being updated"}
              </p>
              <p className="text-sm text-black/55 max-w-md mx-auto">
                {loadError
                  ? "Try reloading the roster or view the full leadership directory."
                  : "Check the leadership directory for executives, class reps, and unit leads."}
              </p>
              <div className="flex items-center justify-center gap-3 pt-1">
                {loadError && (
                  <button
                    type="button"
                    onClick={() => void loadLiveCouncil()}
                    className="nd-tactile nd-tactile-dark px-5 py-2.5 nd-label cursor-pointer"
                  >
                    RETRY
                  </button>
                )}
                <Link href="/team" className="nd-tactile nd-tactile-ghost px-5 py-2.5 nd-label">
                  VIEW DIRECTORY
                </Link>
              </div>
            </div>
          ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-t border-l border-black/[0.08] bg-white">
            {cards.map((member, idx) => (
              <StaggerReveal
                key={member.id}
                index={idx}
                stepMs={80}
                className="border-r border-b border-black/[0.08]"
              >
                <Link
                  href="/team"
                  data-cursor="quote"
                  className="group relative overflow-hidden flex flex-col justify-between h-full"
                >
                <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#111111] nd-chamfer-tl">
                  {member.img ? (
                    <Image unoptimized
                      src={member.img}
                      alt={member.name}
                      fill
                      sizes="(max-width: 768px) 100vw, 340px"
                      className="object-cover transition-all duration-500 group-hover:scale-105 group-hover:blur-md group-hover:brightness-50"
                    />
                  ) : (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#111111] text-white transition-all duration-500 group-hover:scale-105 group-hover:brightness-75">
                      <span className="font-display font-bold text-6xl tracking-[-0.04em] text-white/90">
                        {member.initials}
                      </span>
                      <span className="mt-3 nd-label text-[10px] text-[#F02B42]">
                        UI · IPE
                      </span>
                    </div>
                  )}

                  {/* Hover-revealed dark quote + sharp top-right rectangular portrait inset */}
                  <div className="absolute inset-0 p-6 flex flex-col justify-between opacity-0 group-hover:opacity-100 transition-all duration-300 bg-black/55 text-white">
                    <div className="flex justify-end">
                      <div className="relative h-[88px] w-[72px] overflow-hidden border border-white/25 shadow-xl translate-y-2 group-hover:translate-y-0 transition-transform duration-300 bg-[#070707] flex items-center justify-center">
                        {member.img ? (
                          <Image unoptimized
                            src={member.img}
                            alt=""
                            fill
                            sizes="72px"
                            className="object-cover"
                          />
                        ) : (
                          <span className="font-display font-bold text-xl text-white">
                            {member.initials}
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="text-sm leading-relaxed text-white/95 font-medium translate-y-2 group-hover:translate-y-0 transition-transform duration-300">
                      &ldquo;{member.quote}&rdquo;
                    </p>
                  </div>
                </div>

                <div className="p-5 bg-white border-t border-black/[0.06] flex items-center justify-between">
                  <div>
                    <p className="text-sm font-bold text-black group-hover:text-[#F02B42] transition-colors">
                      {member.name}
                    </p>
                    <p className="text-xs text-black/50 mt-0.5">{member.role}</p>
                  </div>
                  <span className="nd-label text-black/30 group-hover:text-[#F02B42] transition-colors">
                    ↗
                  </span>
                </div>
                </Link>
              </StaggerReveal>
            ))}
          </div>
          )}

          <div className="mt-6 flex items-center justify-between">
            <span className="nd-label text-black/45">EST. 2018</span>
            <Link
              href="/team"
              className="nd-roll-trigger nd-label text-black hover:text-[#F02B42] transition-colors"
            >
              MEET FULL EXECUTIVE TEAM
            </Link>
          </div>
        </div>
      </section>

      {/* What We Believe — Crisp Double Comma Mark Silhouette matching Neiden belief_reveal.png */}
      {showBelief && (
      <section className="relative bg-[#111111] text-white py-24 sm:py-32 overflow-hidden">
        <FilmGrainOverlay opacity={0.52} />
        <LinedGrid dark />

        {/* Hidden reusable SVG clipPath: widened, tighter vertically inverted double quotes framing the face */}
        <svg width="0" height="0" className="absolute" aria-hidden="true">
          <defs>
            <clipPath id="iesa-quote-portrait-mask" clipPathUnits="objectBoundingBox">
              {/* Primary left quote glyph (w=0.465, wide top over face, sweeping tail below) */}
              <path d="M0.415,0.94 C0.145,0.72 0.015,0.42 0.015,0.11 Q0.015,0.05 0.080,0.05 L0.426,0.05 Q0.480,0.05 0.480,0.11 L0.480,0.45 Q0.480,0.51 0.415,0.51 L0.253,0.51 C0.253,0.66 0.329,0.80 0.469,0.89 Z" />
              {/* Matched right companion quote glyph (0.04 gap, exact silhouette shifted +0.505x) */}
              <path d="M0.920,0.94 C0.650,0.72 0.520,0.42 0.520,0.11 Q0.520,0.05 0.585,0.05 L0.931,0.05 Q0.985,0.05 0.985,0.11 L0.985,0.45 Q0.985,0.51 0.920,0.51 L0.758,0.51 C0.758,0.66 0.834,0.80 0.974,0.89 Z" />
            </clipPath>
          </defs>
        </svg>

        <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
          <div className="relative grid grid-cols-1 lg:grid-cols-3 gap-y-8 lg:gap-0 items-center">
            {/* Crimson-lit portrait inside intact curved double quotation mask (Col 1) */}
            <div className="relative flex justify-center lg:justify-start lg:pr-6">
              <ParallaxPlate speed={24} className="w-full max-w-[205px] sm:max-w-[270px] lg:max-w-[400px]">
                <div className="relative aspect-[4/5] w-full">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-6 left-1/2 -translate-x-1/2 h-28 w-44 rounded-full bg-[#F02B42]/45 blur-[36px]"
                  />
                  <div
                    className="relative h-full w-full overflow-hidden bg-[#1a0508]"
                    style={{ clipPath: "url(#iesa-quote-portrait-mask)" }}
                  >
                    <Image
                      unoptimized
                      src="/images/landing/avatar-male-2.jpg"
                      alt="Engineering leadership"
                      fill
                      sizes="400px"
                      className="object-cover object-top grayscale contrast-125 opacity-90"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-[#F02B42]/68 mix-blend-multiply"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#111111]/85 via-transparent to-transparent"
                    />
                  </div>
                </div>
              </ParallaxPlate>
            </div>

            {/* Eyebrow & Attribution on Col 2 gridline, Statement overlapping Col 1 shoulder into Col 2..3 (Image 4 exact layout) */}
            <div className="lg:col-span-2 relative z-10">
              <div className="mb-8">
                <ChevronEyebrow tag="WHAT WE BELIEVE" sub="FAC. OF TECH" dark />
              </div>

              <ScrollWordReveal
                baseOpacity={0.18}
                text="Good engineering starts with understanding. Before tools, before plans, before action — we focus on what truly helps students learn and cut out everything that gets in the way."
                className="lg:-ml-[20%] lg:indent-[10%] max-w-[960px] text-2xl sm:text-3xl lg:text-[42px] font-semibold tracking-[-0.045em] leading-[1.12] text-white mb-12"
              />

              <div className="pt-4 max-w-sm">
                <p className="text-sm text-white/55 leading-relaxed mb-6">
                  Strong student chapters grow from clear thinking, steady
                  mentorship, and teammates who show up for one another.
                </p>
                <p className="text-sm font-bold text-white">IESA UI Ibadan</p>
                <p className="text-xs text-white/45 mt-0.5">
                  Department of Industrial &amp; Production Engineering
                </p>
                <p className="nd-font-script text-2xl text-[#F02B42] mt-3">
                  less noise. clearer work.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
      )}
    </>
  );
}
