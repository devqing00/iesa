"use client";

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import { FilmGrainOverlay } from "@/components/landing/MotionPrimitives";
import { resolveProfileImageUrl } from "@/lib/profileImage";
import type { BirthdayCelebrant } from "@/hooks/useData";

interface BirthdaySpotlightStageProps {
  birthdays: BirthdayCelebrant[];
  isMyBirthday: boolean;
  userFirstName?: string;
  onWish: (celebrant: BirthdayCelebrant) => void;
}

/* Smooth quintic easing — C2 continuous, zero velocity kinks */
function easeOutQuint(t: number): number {
  const u = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - u, 5);
}

function easeInQuint(t: number): number {
  const u = Math.max(0, Math.min(1, t));
  return u * u * u * u * u;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function subscribeReducedMotion(cb: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

function getReducedMotionSnapshot(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Deterministic 1..366 day-of-year so each calendar day gets its own intro & outro */
function getDaySeed(): number {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 0);
  const diff = now.getTime() - start.getTime();
  const dayOfYear = Math.floor(diff / 86_400_000);
  return now.getFullYear() * 366 + dayOfYear;
}

interface WordToken {
  text: string;
  accent: boolean;
}

function buildDailyIntroWords(
  count: number,
  isMyBirthday: boolean,
  userFirstName: string | undefined,
  daySeed: number,
): WordToken[] {
  const single = count === 1;
  const n = String(count);

  if (isMyBirthday && single) {
    const name = `${userFirstName || "you"}.`;
    const soloTemplates: Array<WordToken[]> = [
      [
        { text: "A", accent: false },
        { text: "golden", accent: true },
        { text: "toast", accent: false },
        { text: "to", accent: false },
        { text: "your", accent: false },
        { text: "day,", accent: false },
        { text: name, accent: true },
      ],
      [
        { text: "Spotlight", accent: true },
        { text: "on", accent: false },
        { text: "a", accent: false },
        { text: "brand-new", accent: false },
        { text: "year", accent: false },
        { text: "for", accent: false },
        { text: name, accent: true },
      ],
      [
        { text: "All", accent: false },
        { text: "cheers", accent: true },
        { text: "belong", accent: false },
        { text: "to", accent: false },
        { text: name, accent: true },
      ],
    ];
    return soloTemplates[daySeed % soloTemplates.length];
  }

  const groupTemplates: Array<(cnt: string, isOne: boolean) => WordToken[]> = [
    (cnt, isOne) => [
      { text: "A", accent: false },
      { text: "golden", accent: true },
      { text: "toast", accent: false },
      { text: "to", accent: false },
      { text: cnt, accent: true },
      { text: "bright", accent: true },
      { text: isOne ? "soul" : "souls", accent: true },
      { text: "born", accent: false },
      { text: "today.", accent: false },
    ],
    (cnt, isOne) => [
      { text: "Spotlight", accent: true },
      { text: "on", accent: false },
      { text: cnt, accent: true },
      { text: "remarkable", accent: false },
      { text: isOne ? "member" : "members", accent: true },
      { text: "turning", accent: false },
      { text: "a", accent: false },
      { text: "new", accent: false },
      { text: "page.", accent: false },
    ],
    (cnt, isOne) => [
      { text: "Raise", accent: false },
      { text: "a", accent: false },
      { text: "glass", accent: true },
      { text: "for", accent: false },
      { text: cnt, accent: true },
      { text: "cherished", accent: false },
      { text: isOne ? "star" : "stars", accent: true },
      { text: "in", accent: false },
      { text: "IPE", accent: false },
      { text: "today.", accent: false },
    ],
    (cnt, isOne) => [
      { text: "Honoring", accent: false },
      { text: cnt, accent: true },
      { text: "brilliant", accent: true },
      { text: isOne ? "mind" : "minds", accent: true },
      { text: "marking", accent: false },
      { text: "another", accent: false },
      { text: "year.", accent: false },
    ],
    (cnt, isOne) => [
      { text: "Warm", accent: false },
      { text: "cheers", accent: true },
      { text: "for", accent: false },
      { text: cnt, accent: true },
      { text: "wonderful", accent: false },
      { text: isOne ? "voice" : "voices", accent: true },
      { text: "among", accent: false },
      { text: "us", accent: false },
      { text: "today.", accent: false },
    ],
    (cnt, isOne) => [
      { text: "Today", accent: false },
      { text: "belongs", accent: false },
      { text: "to", accent: false },
      { text: cnt, accent: true },
      { text: "extraordinary", accent: true },
      { text: isOne ? "person" : "people", accent: true },
      { text: "in", accent: false },
      { text: "UI", accent: false },
      { text: "IPE.", accent: false },
    ],
    (cnt, isOne) => [
      { text: "Here’s", accent: false },
      { text: "to", accent: false },
      { text: cnt, accent: true },
      { text: "shining", accent: true },
      { text: isOne ? "celebrant" : "celebrants", accent: true },
      { text: "stepping", accent: false },
      { text: "into", accent: false },
      { text: "more", accent: false },
      { text: "grace.", accent: false },
    ],
    (cnt, isOne) => [
      { text: "Cheers", accent: true },
      { text: "to", accent: false },
      { text: "a", accent: false },
      { text: "new", accent: false },
      { text: "chapter", accent: false },
      { text: "for", accent: false },
      { text: cnt, accent: true },
      { text: "beloved", accent: true },
      { text: isOne ? "friend." : "friends.", accent: true },
    ],
    (cnt, isOne) => [
      { text: "Making", accent: false },
      { text: "room", accent: false },
      { text: "for", accent: false },
      { text: cnt, accent: true },
      { text: "unforgettable", accent: true },
      { text: isOne ? "birthday" : "birthdays", accent: true },
      { text: "on", accent: false },
      { text: "this", accent: false },
      { text: "day.", accent: false },
    ],
    (cnt, isOne) => [
      { text: "Joyful", accent: true },
      { text: "salutes", accent: false },
      { text: "to", accent: false },
      { text: cnt, accent: true },
      { text: "standout", accent: false },
      { text: isOne ? "engineer" : "engineers", accent: true },
      { text: "born", accent: false },
      { text: "today.", accent: false },
    ],
    (cnt, isOne) => [
      { text: "Marking", accent: false },
      { text: "a", accent: false },
      { text: "bright", accent: true },
      { text: "milestone", accent: false },
      { text: "with", accent: false },
      { text: cnt, accent: true },
      { text: "amazing", accent: true },
      { text: isOne ? "soul." : "souls.", accent: true },
    ],
    (cnt, isOne) => [
      { text: "All", accent: false },
      { text: "eyes", accent: false },
      { text: "on", accent: false },
      { text: cnt, accent: true },
      { text: "radiant", accent: true },
      { text: isOne ? "celebrant" : "celebrants", accent: true },
      { text: "this", accent: false },
      { text: "day.", accent: false },
    ],
  ];

  // Rotate deterministically by daySeed
  const idx = daySeed % groupTemplates.length;
  return groupTemplates[idx](n, single);
}

function buildDailyOutroWords(count: number, daySeed: number): WordToken[] {
  const single = count === 1;
  const pronObj = single ? "them" : "them";
  const pronPos = single ? "their" : "their";
  void pronObj;

  const outroTemplates: Array<WordToken[]> = [
    [
      { text: "May", accent: false },
      { text: "this", accent: false },
      { text: "new", accent: false },
      { text: "year", accent: false },
      { text: "bring", accent: false },
      { text: "calm", accent: true },
      { text: "grace,", accent: true },
      { text: "bold", accent: false },
      { text: "wins,", accent: false },
      { text: "and", accent: false },
      { text: "lasting", accent: true },
      { text: "joy.", accent: true },
    ],
    [
      { text: "Praying", accent: false },
      { text: "for", accent: false },
      { text: "open", accent: true },
      { text: "doors,", accent: true },
      { text: "steady", accent: false },
      { text: "strength,", accent: false },
      { text: "and", accent: false },
      { text: "abundant", accent: true },
      { text: "peace.", accent: true },
    ],
    [
      { text: "May", accent: false },
      { text: "every", accent: false },
      { text: "step", accent: false },
      { text: "ahead", accent: false },
      { text: "be", accent: false },
      { text: "crowned", accent: true },
      { text: "with", accent: false },
      { text: "favor", accent: true },
      { text: "and", accent: false },
      { text: "good", accent: false },
      { text: "health.", accent: true },
    ],
    [
      { text: "Wishing", accent: false },
      { text: "a", accent: false },
      { text: "year", accent: false },
      { text: "filled", accent: false },
      { text: "with", accent: false },
      { text: "clarity,", accent: true },
      { text: "laughter,", accent: true },
      { text: "and", accent: false },
      { text: "answered", accent: true },
      { text: "prayers.", accent: true },
    ],
    [
      { text: "May", accent: false },
      { text: "light", accent: true },
      { text: "guide", accent: false },
      { text: pronPos, accent: false },
      { text: "path", accent: false },
      { text: "and", accent: false },
      { text: "reward", accent: false },
      { text: "every", accent: false },
      { text: "quiet", accent: true },
      { text: "effort.", accent: true },
    ],
    [
      { text: "Here’s", accent: false },
      { text: "to", accent: false },
      { text: "sound", accent: true },
      { text: "health,", accent: true },
      { text: "deep", accent: false },
      { text: "fulfillment,", accent: false },
      { text: "and", accent: false },
      { text: "brighter", accent: true },
      { text: "days", accent: true },
      { text: "ahead.", accent: false },
    ],
    [
      { text: "May", accent: false },
      { text: "joy", accent: true },
      { text: "linger", accent: false },
      { text: "long", accent: false },
      { text: "after", accent: false },
      { text: "today", accent: false },
      { text: "and", accent: false },
      { text: "bless", accent: true },
      { text: "every", accent: false },
      { text: "season.", accent: true },
    ],
    [
      { text: "Praying", accent: false },
      { text: "for", accent: false },
      { text: "fresh", accent: true },
      { text: "wisdom,", accent: true },
      { text: "kind", accent: false },
      { text: "company,", accent: false },
      { text: "and", accent: false },
      { text: "soaring", accent: true },
      { text: "milestones.", accent: true },
    ],
    [
      { text: "May", accent: false },
      { text: pronPos, accent: false },
      { text: "new", accent: false },
      { text: "chapter", accent: false },
      { text: "overflow", accent: true },
      { text: "with", accent: false },
      { text: "peace,", accent: true },
      { text: "purpose,", accent: false },
      { text: "and", accent: false },
      { text: "delight.", accent: true },
    ],
    [
      { text: "Wishing", accent: false },
      { text: "ease", accent: true },
      { text: "in", accent: false },
      { text: "every", accent: false },
      { text: "pursuit", accent: false },
      { text: "and", accent: false },
      { text: "endless", accent: true },
      { text: "reasons", accent: false },
      { text: "to", accent: false },
      { text: "smile.", accent: true },
    ],
    [
      { text: "May", accent: false },
      { text: "grace", accent: true },
      { text: "go", accent: false },
      { text: "ahead", accent: false },
      { text: "of", accent: false },
      { text: "them", accent: false },
      { text: "into", accent: false },
      { text: "everything", accent: false },
      { text: "they", accent: false },
      { text: "build.", accent: true },
    ],
    [
      { text: "Sending", accent: false },
      { text: "warmth,", accent: true },
      { text: "protection,", accent: false },
      { text: "and", accent: false },
      { text: "a", accent: false },
      { text: "truly", accent: false },
      { text: "unforgettable", accent: true },
      { text: "year", accent: false },
      { text: "ahead.", accent: true },
    ],
  ];

  // Offset by +5 so intro and outro never share the same modulus rhythm
  const idx = (daySeed + 5) % outroTemplates.length;
  return outroTemplates[idx];
}

const CARD_ENTER_S = 1.35;
const CARD_FLOAT_S = 3.2;
const CARD_EXIT_S = 1.25;
const CARD_TOTAL_S = CARD_ENTER_S + CARD_FLOAT_S + CARD_EXIT_S;

export default function BirthdaySpotlightStage({
  birthdays,
  isMyBirthday,
  userFirstName,
  onWish,
}: BirthdaySpotlightStageProps) {
  const stageRef = useRef<HTMLElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const [inView, setInView] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    () => false,
  );

  // step: 0 = intro, 1..N = celebrants, N+1 = outro prayer/wish
  const [step, setStep] = useState(0);
  const [cycle, setCycle] = useState(0);
  const [textPhase, setTextPhase] = useState<"in" | "out">("in");

  // Hover state on the golden card (keeps card gently swerving in place during float; ignored once exit starts)
  const hoveredRef = useRef(false);

  const outroStep = birthdays.length + 1;
  const totalSteps = birthdays.length + 2;
  const isActive = inView && tabVisible;
  const isTextStep = step === 0 || step === outroStep;

  const daySeed = useMemo(() => getDaySeed(), []);

  const introWords = useMemo(
    () => buildDailyIntroWords(birthdays.length, isMyBirthday, userFirstName, daySeed),
    [birthdays.length, isMyBirthday, userFirstName, daySeed],
  );

  const outroWords = useMemo(
    () => buildDailyOutroWords(birthdays.length, daySeed),
    [birthdays.length, daySeed],
  );

  /* ── Pause offscreen ── */
  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => setInView(Boolean(entries[0]?.isIntersecting)),
      { threshold: 0.12 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  /* ── Pause when tab is hidden ── */
  useEffect(() => {
    const onVis = () => setTabVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  /* ── Intro (step 0) & Outro (step N+1) Per-Word Timeline ── */
  useEffect(() => {
    if (birthdays.length === 0 || !isTextStep || !isActive) return;

    const wordsCount = step === 0 ? introWords.length : outroWords.length;
    const enterTotalMs = wordsCount * 75 + 720;
    const holdMs = step === 0 ? 2900 : 3600;
    const exitTotalMs = wordsCount * 45 + 580;
    // Calm breathing interval after outro exits before intro restarts
    const postOutroPauseMs = step === 0 ? 0 : 1800;

    const outTimer = window.setTimeout(() => {
      setTextPhase("out");
    }, enterTotalMs + holdMs);

    const nextTimer = window.setTimeout(() => {
      setTextPhase("in");
      if (step === 0) {
        setStep(1);
      } else {
        setCycle((c) => c + 1);
        setStep(0);
      }
    }, enterTotalMs + holdMs + exitTotalMs + postOutroPauseMs);

    return () => {
      window.clearTimeout(outTimer);
      window.clearTimeout(nextTimer);
    };
  }, [birthdays.length, isTextStep, step, cycle, isActive, introWords.length, outroWords.length]);

  /* ── Celebrant Cards (steps 1..N): Continuous 60/120fps rAF Wind Physics ── */
  useEffect(() => {
    if (birthdays.length === 0 || isTextStep || !isActive) return;

    const el = cardRef.current;
    if (!el) return;

    if (reducedMotion) {
      el.style.transform = "translate3d(0, 0, 0)";
      el.style.opacity = "1";
      const t = window.setTimeout(() => {
        setTextPhase("in");
        setStep((prev) => (prev + 1 >= totalSteps ? 0 : prev + 1));
      }, 4500);
      return () => window.clearTimeout(t);
    }

    let rafId = 0;
    let flightTime = 0; // drives enter → float → exit progression
    let waveClock = 0; // ALWAYS runs so hovering keeps card gently swerving in place
    let exitCommitted = false; // once exit starts, hover CANNOT stop it
    let lastTs = performance.now();
    let finished = false;

    const stepFrame = (now: number) => {
      const rawDt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;

      waveClock += rawDt;

      // Determine whether flightTime should advance:
      // - Always advances during enter
      // - Pauses during float while hovered (card stays centered & keeps gently swerving via waveClock!)
      // - Once exit begins, exitCommitted = true and hover NEVER stops exit
      const inFloatZone =
        flightTime >= CARD_ENTER_S && flightTime < CARD_ENTER_S + CARD_FLOAT_S;

      if (flightTime >= CARD_ENTER_S + CARD_FLOAT_S) {
        exitCommitted = true;
      }

      if (exitCommitted || !inFloatZone || !hoveredRef.current) {
        flightTime += rawDt;
      }

      const stageW = stageRef.current?.clientWidth || 960;
      const offscreenX = Math.max(stageW * 0.62, 420);

      let x = 0;
      let y = 0;
      let rot = 0;
      let scale = 1;
      let opacity = 1;

      if (flightTime < CARD_ENTER_S) {
        const p = flightTime / CARD_ENTER_S;
        const eased = easeOutQuint(p);
        x = -offscreenX * (1 - eased);
        const waveAmp = 28 * (1 - smoothstep(0.15, 1, p)) + 6.5;
        const phase = p * Math.PI * 2.15;
        y = Math.sin(phase) * waveAmp;
        rot = -5.5 * Math.pow(1 - p, 2.2) + Math.cos(phase) * 2.5 * (1 - p * 0.75);
        scale = 0.91 + 0.09 * eased;
        opacity = smoothstep(0, 0.28, p);
      } else if (!exitCommitted && flightTime < CARD_ENTER_S + CARD_FLOAT_S) {
        // Gentle alive swerve-float in place using waveClock (never freezes on hover!)
        const ft = Math.max(0, waveClock - CARD_ENTER_S);
        const waveAngle = ft * 1.85 + Math.PI * 2.15;
        x = Math.sin(ft * 1.15) * 8;
        y = Math.sin(waveAngle) * 6.5;
        rot = Math.cos(waveAngle) * 0.85;
        scale = 1;
        opacity = 1;
      } else {
        exitCommitted = true;
        const ep = Math.min(1, (flightTime - CARD_ENTER_S - CARD_FLOAT_S) / CARD_EXIT_S);
        const eased = easeInQuint(ep);
        const ftAtExit = Math.max(0, waveClock - CARD_ENTER_S);
        const exitPhase = ftAtExit * 1.85 + Math.PI * 2.15;
        x = offscreenX * eased + Math.sin(ftAtExit * 1.15) * 8 * (1 - ep);
        const waveAmp = 6.5 + 26 * smoothstep(0, 0.85, ep);
        y = Math.sin(exitPhase) * waveAmp - 10 * ep;
        rot = 6.2 * Math.pow(ep, 1.8) + Math.cos(exitPhase) * 2.2 * ep;
        scale = 1 - 0.09 * eased;
        opacity = 1 - smoothstep(0.68, 1, ep);
      }

      el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotate(${rot.toFixed(3)}deg) scale(${scale.toFixed(4)})`;
      el.style.opacity = opacity.toFixed(3);

      if (flightTime >= CARD_TOTAL_S && !finished) {
        finished = true;
        hoveredRef.current = false;
        setTextPhase("in");
        setStep((prev) => prev + 1);
        return;
      }

      rafId = window.requestAnimationFrame(stepFrame);
    };

    rafId = window.requestAnimationFrame(stepFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [birthdays.length, isTextStep, step, cycle, isActive, reducedMotion, totalSteps]);

  if (birthdays.length === 0) return null;

  const activeCelebrant =
    step > 0 && step <= birthdays.length ? birthdays[step - 1] : null;
  const todayLabel = new Date().toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });

  const activeWords = step === 0 ? introWords : outroWords;

  return (
    <section
      ref={stageRef}
      aria-label="Birthday Celebrations"
      style={{ contain: "layout paint" }}
      className="pointer-events-none select-none relative overflow-hidden bg-[#0B0B0B] text-white border-2 border-[#070707] h-[450px] sm:h-[470px] flex items-center justify-center px-6 sm:px-10"
    >
      <FilmGrainOverlay opacity={0.4} />

      {/* Warm multi-tone celebratory mesh gradients */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-20 right-[8%] h-72 w-72 rounded-full bg-[#E0B434]/34 blur-[84px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 left-[6%] h-72 w-72 rounded-full bg-[#F02B42]/28 blur-[86px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-56 w-[440px] rounded-full bg-[#8E74D1]/18 blur-[96px]"
      />

      {/* Active Motion Stage */}
      <div className="relative z-10 w-full flex items-center justify-center">
        {isTextStep ? (
          <div key={`text-${step}-${cycle}`} className="text-center max-w-2xl px-2 space-y-3">
            <p
              className={`font-mono text-[10px] font-bold uppercase tracking-[0.24em] text-[#F5D576] ${
                textPhase === "in" ? "nd-word-swirl-in" : "nd-word-swirl-out"
              }`}
              style={{ ["--nd-delay" as string]: "0ms" }}
            >
              {step === 0 ? `${todayLabel} · IESA UI IPE` : "OUR WISH FOR YOU"}
            </p>

            <h3 className="font-display font-medium text-2xl sm:text-4xl lg:text-[42px] tracking-[-0.03em] leading-[1.14] text-white flex flex-wrap items-center justify-center gap-x-[0.28em] gap-y-1">
              {activeWords.map((w, idx) => (
                <span
                  key={`${step}-${cycle}-${idx}-${textPhase}`}
                  className={`${
                    textPhase === "in" ? "nd-word-swirl-in" : "nd-word-swirl-out"
                  } ${w.accent ? "text-[#F5D576]" : "text-white"}`}
                  style={{
                    ["--nd-delay" as string]: `${
                      textPhase === "in" ? 70 + idx * 75 : idx * 45
                    }ms`,
                  }}
                >
                  {w.text}
                </span>
              ))}
            </h3>
          </div>
        ) : activeCelebrant ? (
          (() => {
            const imgUrl = resolveProfileImageUrl(activeCelebrant);
            const cleanLevel = activeCelebrant.currentLevel
              ? `${String(activeCelebrant.currentLevel).replace(/L$/i, "")} Level`
              : null;
            const fullName = `${activeCelebrant.firstName} ${activeCelebrant.lastName}`.trim();

            return (
              <div
                ref={cardRef}
                key={`celebrant-${cycle}-${activeCelebrant._id}-${step}`}
                onMouseEnter={() => {
                  hoveredRef.current = true;
                }}
                onMouseLeave={() => {
                  hoveredRef.current = false;
                }}
                style={{
                  willChange: "transform, opacity",
                  // Pre-positioned offscreen & invisible on initial mount so the next card NEVER flashes in the center
                  opacity: reducedMotion ? 1 : 0,
                  transform: reducedMotion
                    ? "translate3d(0, 0, 0)"
                    : "translate3d(-120%, 24px, 0) rotate(-6deg) scale(0.92)",
                }}
                className="pointer-events-auto cursor-default w-full max-w-[270px] sm:max-w-[295px]"
              >
                {/* 360° Glowing Metallic 24k Gold Rim */}
                <div
                  className="relative p-[2.5px]"
                  style={{
                    background:
                      "linear-gradient(135deg, #FFF9D6 0%, #FFD65C 22%, #C98E14 48%, #FFE999 74%, #FFF6C8 100%)",
                    boxShadow:
                      "0 0 0 1px rgba(255, 246, 200, 0.95), 0 0 18px 2px rgba(255, 214, 92, 0.72), 0 0 48px 6px rgba(224, 175, 42, 0.42), 0 22px 44px -14px rgba(0, 0, 0, 0.8)",
                  }}
                >
                  {/* Stately Tall Brushed Liquid-Gold Portrait Surface */}
                  <div
                    className="relative overflow-hidden px-6 py-8 sm:px-7 sm:py-9 h-[330px] sm:h-[350px] flex flex-col items-center justify-between text-center"
                    style={{
                      background:
                        "linear-gradient(155deg, #6E4F0E 0%, #B88922 24%, #DFB243 46%, #9E7318 72%, #473207 100%)",
                      boxShadow:
                        "inset 0 0 24px rgba(255, 232, 148, 0.35), inset 0 1.5px 0 rgba(255, 250, 224, 0.85), inset 0 -1.5px 0 rgba(70, 48, 6, 0.7)",
                    }}
                  >
                    {/* Warm radial spotlight behind the portrait */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0"
                      style={{
                        background:
                          "radial-gradient(circle at 50% 34%, rgba(255, 246, 204, 0.32) 0%, rgba(28, 19, 3, 0.22) 56%, rgba(16, 11, 2, 0.56) 100%)",
                      }}
                    />

                    {/* Drifting metallic gold foil sheen */}
                    <div
                      aria-hidden="true"
                      className="nd-gold-sheen pointer-events-none absolute inset-y-0 left-0 w-1/3"
                      style={{
                        background:
                          "linear-gradient(90deg, transparent 0%, rgba(255, 250, 222, 0.42) 50%, transparent 100%)",
                      }}
                    />

                    {/* Top whisper date — zero grid lines or dividers */}
                    <span className="relative z-10 font-mono text-[9.5px] font-bold uppercase tracking-[0.26em] text-[#FFF5CC]/90">
                      {todayLabel}
                    </span>

                    {/* Centerpiece: Framed Portrait + Spotlight Typography */}
                    <div className="relative z-10 flex flex-col items-center gap-4 my-auto py-2">
                      <div
                        className="p-[2px]"
                        style={{
                          background:
                            "linear-gradient(135deg, #FFF9DB 0%, #FFD65C 50%, #B88212 100%)",
                          boxShadow:
                            "0 0 22px rgba(255, 224, 122, 0.55), 0 10px 24px rgba(0, 0, 0, 0.45)",
                        }}
                      >
                        {imgUrl ? (
                          <Image
                            src={imgUrl}
                            alt={fullName}
                            width={84}
                            height={84}
                            className="h-20 w-20 sm:h-[84px] sm:w-[84px] object-cover block"
                          />
                        ) : (
                          <div
                            className="h-20 w-20 sm:h-[84px] sm:w-[84px] flex items-center justify-center font-display text-2xl font-semibold tracking-[-0.03em] text-[#231803]"
                            style={{
                              background:
                                "linear-gradient(145deg, #FFF6C9 0%, #F0C44A 55%, #C4901A 100%)",
                            }}
                          >
                            {activeCelebrant.firstName?.[0]}
                            {activeCelebrant.lastName?.[0]}
                          </div>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <p className="font-mono text-[9.5px] font-bold uppercase tracking-[0.24em] text-[#FFF2BC]/90">
                          {activeCelebrant.isCurrentUser ? "Happy Birthday to You" : "Happy Birthday"}
                        </p>
                        <h4 className="font-display text-[22px] sm:text-2xl font-semibold tracking-[-0.025em] leading-[1.12] text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.45)] break-words">
                          {fullName}
                        </h4>
                        {cleanLevel && (
                          <p className="text-xs font-medium tracking-[0.04em] text-[#FFF1BC]/85">
                            {cleanLevel}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Single Clickable Action */}
                    <div className="relative z-10 pt-2">
                      {!activeCelebrant.isCurrentUser ? (
                        <button
                          type="button"
                          onClick={() => onWish(activeCelebrant)}
                          onFocus={() => {
                            hoveredRef.current = true;
                          }}
                          onBlur={() => {
                            hoveredRef.current = false;
                          }}
                          data-cursor="button"
                          className="pointer-events-auto font-mono text-[10px] font-bold uppercase tracking-[0.16em] px-5 py-2.5 bg-[#FFF6CE] text-[#1D1403] border border-[#FFFBE8] hover:bg-white shadow-[0_0_20px_rgba(255,235,155,0.55)] transition-colors cursor-pointer"
                        >
                          Wish {activeCelebrant.firstName} →
                        </button>
                      ) : (
                        <span className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#FFF4C4]/90">
                          Cheers to You
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()
        ) : null}
      </div>
    </section>
  );
}
