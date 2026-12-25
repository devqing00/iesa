"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { getPortalDestination, isAlumni } from "@/lib/studentAccess";
import { getApiUrl } from "@/lib/api";
import {
  CURATED_PRESS_ARTICLES,
  type ArticlePublic,
} from "@/lib/pressFallback";
import { getArticleCategorySignal } from "@/lib/publicPalette";
import { LandingHeader } from "./LandingHeader";
import { LandingFooter } from "./LandingFooter";
import {
  CopyEmailLink,
  PUBLIC_CONTACT_PHONE,
  PUBLIC_CONTACT_PHONE_HREF,
} from "./CopyEmailLink";
import { TextReveal } from "./TextReveal";
import {
  BrandSocialIcon,
  ChevronEyebrow,
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
  NeidenButton,
  NeidenCursor,
  OdometerNumber,
  ParallaxPlate,
  ParticleWaveCanvas,
  PreloaderCurtain,
  ProgressiveBottomBlur,
  RollingText,
  ScriptTagline,
  ScrollEdgeProgressAndTopBtn,
  ScrollFocusReveal,
  ScrollWordReveal,
  SmoothScrollController,
  StaggerReveal,
} from "./MotionPrimitives";
import {
  FeaturesBento,
  HighlightsBento,
  InitiativesShowcase,
  JourneyTimelineAndKPIs,
  PathwayProcessSection,
  TeamAndBelief,
  TrueStoriesAndVoices,
} from "./LandingSections";

const HERO_MARQUEE = [
  { label: "WORKSHOPS", color: "bg-[#84CC3D]" },
  { label: "IEPOD SUMMIT", color: "bg-[#F02B42]" },
  { label: "TIMP MENTORSHIP", color: "bg-[#3EA898]" },
  { label: "QUALITY TOOLS", color: "bg-[#8E74D1]" },
  { label: "SUPPLY CHAIN", color: "bg-[#E0B434]" },
  { label: "STUDY DRIVE", color: "bg-[#D96846]" },
  { label: "PLANT TOURS", color: "bg-[#3EA898]" },
  { label: "SYSTEMS THINKING", color: "bg-[#84CC3D]" },
];

const OFFERINGS = [
  {
    num: "01.",
    title: "Workshops & Labs",
    desc: "Practical classes in data analysis, Python, Lean tools, and CAD so you learn by doing, not just from lecture notes.",
    tags: ["Data Skills", "Six Sigma", "Python", "CAD"],
    cadence: "EVERY TWO WEEKS",
    imgA: "/images/landing/lecture-seminar.jpg",
    imgB: "/images/landing/robotics-hardware.jpg",
    href: "/events",
    badgeCls: "bg-[#84CC3D] text-[#070707]",
    accentBar: "bg-[#84CC3D]",
    numText: "text-[#375B10]",
    hoverText: "group-hover:text-[#375B10]",
    tagCls: "border-[#84CC3D]/45 bg-[#F2F7EB] text-[#2D4B0C]",
  },
  {
    num: "02.",
    title: "Factory & Industry Visits",
    desc: "Guided factory tours and engineering talks that show you how real production and logistics teams work in Nigeria.",
    tags: ["Factory Tours", "Plant Talks", "Careers", "Logistics"],
    cadence: "EVERY SEMESTER",
    imgA: "/images/landing/community-gathering.jpg",
    imgB: "/images/landing/engineering-lab.jpg",
    href: "/iepod",
    badgeCls: "bg-[#3EA898] text-[#070707]",
    accentBar: "bg-[#3EA898]",
    numText: "text-[#15574D]",
    hoverText: "group-hover:text-[#15574D]",
    tagCls: "border-[#3EA898]/45 bg-[#ECF6F4] text-[#114A42]",
  },
  {
    num: "03.",
    title: "Shared Study Drive",
    desc: "Past exam questions, lecture notes, class timetables, and peer study groups organized cleanly for every level.",
    tags: ["Past Questions", "Class Notes", "Timetables", "Study Groups"],
    cadence: "24/7 ONLINE",
    imgA: "/images/landing/students-discussion.jpg",
    imgB: "/images/landing/workshop-session.jpg",
    href: "/dashboard/resources",
    badgeCls: "bg-[#8E74D1] text-white",
    accentBar: "bg-[#8E74D1]",
    numText: "text-[#4B3682]",
    hoverText: "group-hover:text-[#4B3682]",
    tagCls: "border-[#8E74D1]/40 bg-[#F4F1FA] text-[#3F2D70]",
  },
  {
    num: "04.",
    title: "TIMP Mentorship",
    desc: "Get paired with experienced 200L–500L IPE students who guide you on courses, study habits, and campus life.",
    tags: ["200L–500L Mentors", "Course Advice", "Study Habits", "1-on-1"],
    cadence: "LEVEL MATCHING",
    imgA: "/images/landing/design-sprint.jpg",
    imgB: "/images/landing/study-group.jpg",
    href: "/dashboard/timp",
    badgeCls: "bg-[#E0B434] text-[#070707]",
    accentBar: "bg-[#E0B434]",
    numText: "text-[#6F5300]",
    hoverText: "group-hover:text-[#6F5300]",
    tagCls: "border-[#E0B434]/55 bg-[#FBF7EA] text-[#5C4400]",
  },
];

const FAQS = [
  {
    num: "01.",
    q: "WHO CAN JOIN THE IESA PLATFORM?",
    a: "Every undergraduate and postgraduate student in UI's Department of Industrial & Production Engineering can sign up and verify their account.",
    imgLeft: "/images/landing/robotics-hardware.jpg",
    imgRight: "/images/landing/engineering-lab.jpg",
  },
  {
    num: "02.",
    q: "WHAT DO I GET INSIDE THE STUDENT PORTAL?",
    a: "You get fast access to 100L–500L past questions, course notes, weekly class timetables, event QR tickets, dues receipts, and TIMP mentors.",
    imgLeft: "/images/landing/workshop-session.jpg",
    imgRight: "/images/landing/lecture-seminar.jpg",
  },
  {
    num: "03.",
    q: "WHAT IS IEPOD AND HOW DO I TAKE PART?",
    a: "IEPOD is our yearly Industrial Engineering Open Day. Students meet company leaders, tour showcases, and team up on real factory case challenges.",
    imgLeft: "/images/landing/innovation-team.jpg",
    imgRight: "/images/landing/community-gathering.jpg",
  },
  {
    num: "04.",
    q: "HOW DOES TIMP MENTORSHIP WORK?",
    a: "We pair 100L and junior students with experienced 200L–500L UI IPE student mentors for help with courses, study tips, and settling in.",
    imgLeft: "/images/landing/design-sprint.jpg",
    imgRight: "/images/landing/study-group.jpg",
  },
  {
    num: "05.",
    q: "HOW CAN I JOIN A COMMITTEE OR UNIT?",
    a: "Check our open academic, press, event, and media units on the Leadership page or apply straight from your student portal.",
    imgLeft: "/images/landing/students-discussion.jpg",
    imgRight: "/images/landing/lecture-seminar.jpg",
  },
];

const FAQ_ACTIVE_COLORS = [
  "bg-[#F02B42] text-white",
  "bg-[#84CC3D] text-[#070707]",
  "bg-[#3EA898] text-[#070707]",
  "bg-[#8E74D1] text-white",
  "bg-[#E0B434] text-[#070707]",
];

export function LandingPage() {
  const { user } = useAuth();
  const portal = user ? getPortalDestination(user) : null;
  const userIsAlumni = isAlumni(user?.currentLevel);
  const [openFaq, setOpenFaq] = useState<number>(0);
  const [homeArticles, setHomeArticles] = useState<ArticlePublic[]>(() =>
    CURATED_PRESS_ARTICLES.slice(0, 3),
  );
  const [subscribeEmail, setSubscribeEmail] = useState<string>("");
  const [subscribeSent, setSubscribeSent] = useState<boolean>(false);
  const [subscribing, setSubscribing] = useState<boolean>(false);
  const [contactName, setContactName] = useState<string>("");
  const [contactPhone, setContactPhone] = useState<string>("");
  const [contactEmail, setContactEmail] = useState<string>("");
  const [contactMessage, setContactMessage] = useState<string>("");
  const [contactSent, setContactSent] = useState<boolean>(false);
  const [contactSubmitting, setContactSubmitting] = useState<boolean>(false);
  const [ibadanTime, setIbadanTime] = useState<string>("—");

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = subscribeEmail.trim();
    if (!email) return;
    setSubscribing(true);
    try {
      const res = await fetch(getApiUrl("/api/v1/contact"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Newsletter Subscriber",
          email,
          subject: "Newsletter Signup",
          message: `Please add ${email} to the IESA UI weekly updates and event notices list.`,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.detail || "Could not subscribe right now.");
      }
      setSubscribeSent(true);
      setSubscribeEmail("");
      toast.success("You're on the list.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Subscription failed.");
    } finally {
      setSubscribing(false);
    }
  };

  const handleHomeContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactName.trim() || !contactEmail.trim()) return;
    if (contactMessage.trim().length < 10) {
      toast.error("Please write at least 10 characters in your message.");
      return;
    }
    setContactSubmitting(true);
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
          subject: "Homepage Inquiry",
          message: bodyMsg,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.detail || "Failed to send message.");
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
      setContactSubmitting(false);
    }
  };

  useEffect(() => {
    const updateClock = () => {
      try {
        const formatted = new Intl.DateTimeFormat("en-NG", {
          timeZone: "Africa/Lagos",
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }).format(new Date());
        setIbadanTime(formatted.toUpperCase());
      } catch {
        setIbadanTime("WAT");
      }
    };
    updateClock();
    const id = window.setInterval(updateClock, 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    fetch(getApiUrl("/api/v1/press/published"), { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data) && data.length > 0) {
          setHomeArticles(data.slice(0, 3));
        }
      })
      .catch(() => {
        /* keep curated press articles fallback */
      })
      .finally(() => window.clearTimeout(timer));
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, []);

  return (
    <div className="nd-root min-h-screen overflow-x-clip">
      <PreloaderCurtain />
      <SmoothScrollController />
      <NeidenCursor />
      <ScrollEdgeProgressAndTopBtn />
      <ProgressiveBottomBlur />
      <LandingHeader />

      <main id="main-content" className="pt-11">
        {/* ═══════════════════════════════════════════════════
            1. HERO — 3D Toroidal Spiral Shader + Monumental Cal Sans + Col-2 Aligned Mahadeva TextReveal
        ═══════════════════════════════════════════════════ */}
        <section className="relative bg-[#070707] text-white overflow-hidden lg:h-[calc(100vh-2.75rem)] min-h-[calc(100svh-2.75rem)] flex flex-col justify-between">
          <HeroToroidalVortexCanvas />
          <FilmGrainOverlay opacity={0.62} />
          <LinedGrid dark />

          <div className="relative z-10 mx-auto w-full max-w-[1440px] px-5 sm:px-8 lg:px-10 pt-4 sm:pt-6 pb-4 flex-1 flex flex-col justify-between gap-4 sm:gap-6 lg:gap-0">
            {/* Top Metadata Bar */}
            <div>
              <div className="flex items-center justify-between gap-2 lg:grid lg:grid-cols-3 pb-3 border-b border-white/[0.08]">
                <span className="nd-label text-[10px] sm:text-xs text-white/85 whitespace-nowrap">2018–26©</span>
                <span className="hidden lg:block" />
                <div className="flex items-center justify-end gap-2.5 sm:gap-3 whitespace-nowrap">
                  <span className="nd-label text-[10px] sm:text-xs text-white/90">
                    SESSION <span className="text-white/45">2025/26</span>
                  </span>
                  <div className="hidden sm:flex items-center gap-[3px]" aria-hidden="true">
                    {["bg-[#F02B42]", "bg-[#84CC3D]", "bg-[#3EA898]", "bg-[#8E74D1]", "bg-[#E0B434]", "bg-white/25"].map((color, bar) => (
                      <span key={bar} className={`h-3 w-[3px] ${color}`} />
                    ))}
                  </div>
                  <span className="nd-label text-[10px] sm:text-xs text-white/90 inline-flex items-baseline gap-1">
                    <OdometerNumber value="500+" delayMs={1050} />
                    <span>ACTIVE</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Monumental Full-Width Corner-Ticked Cal Sans Centerpiece (iesaui) + Patung Script Overlay */}
            <div className="relative border border-white/[0.1] px-2 sm:px-5 py-7 sm:py-8 lg:py-4 my-2 sm:my-4 lg:my-auto">
              <span className="absolute -top-1 -left-1 h-1.5 w-1.5 bg-white" />
              <span className="absolute -top-1 -right-1 h-1.5 w-1.5 bg-white" />
              <span className="absolute -bottom-1 -left-1 h-1.5 w-1.5 bg-white" />
              <span className="absolute -bottom-1 -right-1 h-1.5 w-1.5 bg-white" />

              <div className="relative select-none flex flex-col items-center justify-center">
                <div
                  data-text="iesaui"
                  className="nd-glitch-hover nd-font-cal font-normal lowercase text-[#EFEFEF] flex items-center justify-center w-full text-center"
                  style={{
                    fontSize: "clamp(4.6rem, 23vw, 22.5rem)",
                    lineHeight: 0.74,
                    letterSpacing: "-0.06em",
                  }}
                >
                  <span>iesaui</span>
                </div>

                {/* Delayed left-to-right blur-typing crimson signature tagline */}
                <ScriptTagline
                  text="built around systems."
                  trigger="afterLoad"
                  delayMs={1050}
                  charStepMs={34}
                  className="text-[clamp(1.75rem,5.6vw,5.6rem)] text-[#F02B42] leading-[0.86] -mt-1.5 sm:-mt-4 lg:-mt-8 sm:self-start sm:ml-[18%] lg:ml-[33.33%] whitespace-nowrap relative z-10"
                />
              </div>
            </div>

            {/* Col-2 Aligned Editorial Statement + Full-Column Dark Glass CTA + Col-3 Avatar Proof */}
            <div className="space-y-4 pb-2 sm:pb-3">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 lg:gap-0 items-start">
                <div className="hidden lg:block" />
                <div className="lg:col-start-2 lg:pr-6">
                  <TextReveal
                    as="h1"
                    text={[
                      "The student home for Industrial & Production Engineering at UI. Study together, visit real plants, and grow fast.",
                    ]}
                    trigger="onAppear"
                    duration={200}
                    delay={40}
                    pause={10}
                    revealColor="#F02B42"
                    revealColor2="#1A1A1A"
                    beforeColor="rgba(255,255,255,0.16)"
                    afterColor="#FFFFFF"
                    className="nd-font-sans text-[17px] sm:text-[18px] font-medium tracking-[-0.04em] leading-[1.35] text-white"
                  />
                </div>
                <div className="hidden lg:block" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 lg:gap-0 items-center">
                <div className="hidden lg:block" />
                <div className="lg:col-start-2 lg:pr-6">
                  <NeidenButton
                    href={portal ? portal.href : "/register"}
                    label={portal ? portal.actionLabel : "JOIN IESA"}
                    variant="dark"
                    icon="plus"
                    className="w-full bg-[#090909]/85 backdrop-blur-md border border-white/15 hover:border-[#F02B42]"
                  />
                </div>

                <div className="flex items-center gap-4 lg:justify-start">
                  <div className="flex -space-x-3">
                    {[
                      "/images/landing/avatar-female-1.jpg",
                      "/images/landing/avatar-male-2.jpg",
                      "/images/landing/avatar-male-1.jpg",
                      "/images/landing/team-mentor.jpg",
                    ].map((src, i) => (
                      <div
                        key={i}
                        data-cursor="avatar"
                        className="relative h-10 w-10 sm:h-11 sm:w-11 rounded-full overflow-hidden border-2 border-[#0B0B0B] grayscale hover:grayscale-0 hover:scale-110 hover:-translate-y-0.5 hover:z-20 transition-all duration-300"
                      >
                        <Image
                          unoptimized
                          src={src}
                          alt="IESA member"
                          fill
                          loading="eager"
                          fetchPriority="high"
                          sizes="44px"
                          className="object-cover"
                        />
                      </div>
                    ))}
                    <div className="relative z-10 flex h-10 sm:h-11 min-w-10 sm:min-w-11 px-2.5 items-center justify-center rounded-full border-2 border-[#0B0B0B] bg-[#1C1C1C] text-[10px] font-bold text-white">
                      <OdometerNumber value="500+" delayMs={1050} />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center gap-1.5 mb-1">
                      <span className="flex items-center gap-1">
                        {[0, 1, 2, 3, 4].map((dot) => (
                          <span
                            key={dot}
                            className="h-2 w-2 rounded-full bg-[#F02B42]"
                          />
                        ))}
                      </span>
                      <span className="nd-label text-white ml-1">UI · IPE</span>
                    </div>
                    <p className="nd-label text-white/50">
                      EST. <span className="text-white">2018 CHAPTER</span>
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Hero Bar — Fits cleanly inside first fold, flush to Col 2..3 gridlines */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-4 lg:gap-0 items-center border-t border-white/[0.08] pt-3 pb-1">
              <div className="flex items-center gap-4 lg:pr-6">
                <div className="flex items-center gap-3.5 text-white/75">
                  <a
                    href="https://twitter.com/iesa_ui"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="IESA on X"
                    data-cursor="link"
                    className="inline-flex h-5 w-5 items-center justify-center hover:text-[#F02B42] transition-colors"
                  >
                    <BrandSocialIcon name="x" size={14} />
                  </a>
                  <a
                    href="https://instagram.com/iesa_ui"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="IESA on Instagram"
                    data-cursor="link"
                    className="inline-flex h-5 w-5 items-center justify-center hover:text-[#F02B42] transition-colors"
                  >
                    <BrandSocialIcon name="instagram" size={14} />
                  </a>
                  <a
                    href="https://linkedin.com/company/iesa-ui"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="IESA on LinkedIn"
                    data-cursor="link"
                    className="inline-flex h-5 w-5 items-center justify-center hover:text-[#F02B42] transition-colors"
                  >
                    <BrandSocialIcon name="linkedin" size={14} />
                  </a>
                  <a
                    href="https://ui.edu.ng"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="University of Ibadan"
                    data-cursor="link"
                    className="inline-flex h-5 w-5 items-center justify-center hover:text-[#F02B42] transition-colors"
                  >
                    <BrandSocialIcon name="globe" size={14} />
                  </a>
                </div>
                <span className="nd-label text-white/45 leading-tight border-l border-white/15 pl-3.5">
                  STAY
                  <br />
                  <span className="text-white">CONNECTED</span>
                </span>
              </div>

              <div className="lg:col-span-2 overflow-hidden nd-marquee-pause border-t border-white/[0.06] pt-3 lg:border-t-0 lg:pt-0">
                <div className="nd-marquee-track items-center gap-10">
                  {[...HERO_MARQUEE, ...HERO_MARQUEE].map((item, idx) => (
                    <span
                      key={idx}
                      className="nd-label text-white/45 hover:text-white transition-colors whitespace-nowrap flex items-center gap-3"
                    >
                      <span className={`h-1.5 w-1.5 ${item.color}`} />
                      {item.label}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ═══════════════════════════════════════════════════
            2. WHO WE ARE — Dual-Card Scroll Parallax + Word Reveal (sheet_01 00:25-00:35)
        ═══════════════════════════════════════════════════ */}
        <section id="about" className="relative bg-white text-black py-20 sm:py-28">
          <LinedGrid />

          <div className="relative mx-auto max-w-[1440px] px-5 sm:px-10 bg-white">
            <div className="relative z-10 flex items-center justify-between mb-10 sm:mb-14">
              <span className="nd-label text-black/45">
                FACULTY OF TECHNOLOGY
              </span>
              <span className="nd-label text-black inline-flex items-baseline gap-1">
                <OdometerNumber value="500+" />
                <span>STUDENTS</span>
              </span>
            </div>

            <div className="relative z-10 flex justify-center mb-8 sm:mb-10">
              <ChevronEyebrow tag="WHO WE ARE" sub="UI · IPE" />
            </div>

            {/* Isolated white blending canvas so mix-blend-difference turns white text pure black over #fff & crisp negative over photos */}
            <div className="relative bg-white py-4 lg:py-10">
              <div className="grid grid-cols-2 gap-3 mb-6 lg:mb-0 lg:block">
                {/* Left parallax monochrome plate (Col 1 top) */}
                <ParallaxPlate
                  speed={42}
                  className="lg:absolute lg:left-0 lg:top-0 lg:w-[270px] z-0 pointer-events-none"
                >
                  <div
                    data-cursor="case"
                    className="relative aspect-[4/5] w-full overflow-hidden bg-[#f2f2f2] nd-chamfer-tl border border-black/[0.08]"
                  >
                    <Image
                      unoptimized
                      src="/images/landing/study-group.jpg"
                      alt="IESA student community collaborating"
                      fill
                      sizes="(max-width: 1024px) 45vw, 270px"
                      className="object-cover grayscale contrast-110"
                    />
                    <div className="hidden lg:block absolute bottom-3 left-3 bg-white/90 px-2.5 py-1 backdrop-blur-sm">
                      <span className="nd-label text-black text-[10px]">
                        UI · SYSTEMS
                      </span>
                    </div>
                  </div>
                </ParallaxPlate>

                {/* Right full-color counter-parallax plate (Col 3 top, clean contrast for difference blend) */}
                <ParallaxPlate
                  speed={-42}
                  className="lg:absolute lg:right-0 lg:top-0 lg:w-[270px] z-0 pointer-events-none"
                >
                  <div
                    data-cursor="case"
                    className="relative aspect-[4/5] w-full overflow-hidden bg-[#141414] border border-black/10"
                  >
                    <Image
                      unoptimized
                      src="/images/landing/robotics-hardware.jpg"
                      alt="Systems engineering hardware"
                      fill
                      sizes="(max-width: 1024px) 45vw, 270px"
                      className="object-cover saturate-125 contrast-110"
                    />
                  </div>
                </ParallaxPlate>
              </div>

              {/* Full-width ScrollWordReveal with exact Neiden mix-blend-difference photo inversion */}
              <div className="relative z-10 mx-auto max-w-[1100px] text-center py-6 lg:py-16 mix-blend-difference">
                <ScrollWordReveal
                  baseOpacity={0.18}
                  text="We are a UI student chapter helping future industrial engineers learn faster, solve real plant problems, and lead together."
                  className="nd-display-statement text-white"
                />
              </div>
            </div>

            {/* Editorial Mission & UI Badge aligned cleanly in Col 2 flush to 1/3 hairline (matching s02_whoweare) */}
            <div className="relative z-10 mt-8 lg:mt-10 grid grid-cols-1 lg:grid-cols-3 gap-y-8 lg:gap-0">
              <div className="hidden lg:block" />
              <div className="space-y-6 lg:pr-6">
                <ScrollFocusReveal maxShift={14}>
                  <p className="text-sm sm:text-base text-black/70 leading-relaxed">
                    From 100L orientation to final-year projects, we give every
                    IPE student shared study packs, plant visits, and alumni
                    guidance.
                  </p>
                </ScrollFocusReveal>

                <div className="inline-flex items-center gap-3 pt-1">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-black text-white nd-label">
                    UI
                  </div>
                  <div className="text-left text-xs leading-snug">
                    <p className="font-bold text-black">University of Ibadan</p>
                    <p className="text-black/50">
                      Industrial &amp; Production Engineering ·{" "}
                      <span className="text-black font-semibold">IESA®</span>
                    </p>
                  </div>
                </div>
              </div>
              <div className="hidden lg:block" />
            </div>

            <div className="mt-16 pt-6 border-t border-black/[0.08] flex items-center justify-between">
              <span className="nd-label text-black">EST. 2018</span>
              <Link
                href="/about"
                className="nd-roll-trigger inline-flex items-center gap-1.5 nd-label text-black hover:text-[#F02B42] transition-colors"
              >
                <RollingText text="READ CHAPTER STORY" />
                <svg
                  width="11"
                  height="11"
                  viewBox="0 0 12 12"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  aria-hidden="true"
                >
                  <path d="M2 10L10 2M10 2H4M10 2v6" />
                </svg>
              </Link>
            </div>
          </div>
        </section>

        {/* ═══════════════════════════════════════════════════
            3. WHAT WE OFFER — Sticky Left Rail + 4 Full-Width 2-Image Discipline Rows (sheet_01/02)
        ═══════════════════════════════════════════════════ */}
        <section
          id="activities"
          className="relative bg-[#F2F2F2] text-black py-20 sm:py-28 border-t border-black/[0.08]"
        >
          <LinedGrid />

          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
            <div className="flex justify-end mb-8">
              <span className="nd-label text-black/45">
                NOW OPEN <span className="text-black ml-1">2025/26</span>
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-10 lg:gap-0">
              {/* Left sticky rail (1/3) */}
              <div className="lg:sticky lg:top-24 lg:self-start flex flex-col justify-between gap-12 lg:pr-8">
                <div>
                  <div className="mb-6">
                    <ChevronEyebrow tag="OFFERINGS" sub="100L–500L" />
                  </div>

                  <TextReveal
                    as="h2"
                    text={["What", "We Offer"]}
                    revealColor="#F02B42"
                    revealColor2="#111111"
                    beforeColor="rgba(0,0,0,0.12)"
                    afterColor="#000000"
                    className="nd-display-lg text-black mb-5"
                  />

                  <p className="max-w-sm text-sm sm:text-base text-black/65 leading-relaxed">
                    Four practical pillars built to support every Industrial &amp;
                    Production Engineering student at UI.
                  </p>
                </div>

                <div className="pt-8 border-t border-black/[0.08]">
                  <p className="nd-label text-black mb-1">
                    MORE THAN LECTURE SLIDES
                  </p>
                  <p className="text-sm text-black/55 mb-5">
                    Real skills. Real mentors.
                  </p>
                  <NeidenButton
                    href={portal ? portal.href : "/register"}
                    label={portal ? portal.actionLabel : "BECOME A MEMBER"}
                    variant="dark"
                    icon="plus"
                    className="w-full sm:w-auto min-w-[250px]"
                  />
                </div>
              </div>

              {/* Right 2 columns: 4 full-width Neiden discipline rows with ScrollFocusReveal */}
              <div className="lg:col-span-2 divide-y divide-black/[0.08] border-y border-black/[0.08]">
                {OFFERINGS.map((item) => (
                  <ScrollFocusReveal
                    key={item.num}
                    maxBlur={10}
                    maxShift={24}
                    className="py-12 sm:py-16 group"
                  >
                    <div className="mb-6">
                      <div className="flex items-center gap-3 mb-2.5">
                        <span className={`inline-flex items-center px-2 py-0.5 nd-label ${item.badgeCls}`}>
                          {item.num}
                        </span>
                        <span className={`h-[2px] w-8 ${item.accentBar}`} aria-hidden="true" />
                        <span className="nd-label text-black/45">
                          {item.cadence}
                        </span>
                      </div>
                      <h3 className={`nd-pillar-title text-black ${item.hoverText} transition-colors`}>
                        {item.title}
                      </h3>
                    </div>

                    {/* Two side-by-side editorial images (top-left chamfer on first) */}
                    <div
                      data-cursor="case"
                      className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6"
                    >
                      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#e5e5e5] nd-chamfer-tl">
                        <Image
                          unoptimized
                          src={item.imgA}
                          alt={item.title}
                          fill
                          sizes="(max-width: 768px) 100vw, 440px"
                          className="object-cover grayscale group-hover:grayscale-0 group-hover:scale-[1.04] transition-all duration-500"
                        />
                      </div>
                      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#e5e5e5]">
                        <Image
                          unoptimized
                          src={item.imgB}
                          alt={`${item.title} showcase`}
                          fill
                          sizes="(max-width: 768px) 100vw, 440px"
                          className="object-cover group-hover:scale-[1.04] transition-transform duration-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
                      <div>
                        <p className="text-sm text-black/65 leading-relaxed mb-4">
                          {item.desc}
                        </p>
                        <div className="flex flex-wrap items-center gap-4 pt-1">
                          <span className="nd-label text-black/55">
                            CADENCE{" "}
                            <span className="text-black ml-1">{item.cadence}</span>
                          </span>
                          <Link
                            href={
                              item.href.startsWith("/dashboard")
                                ? user
                                  ? userIsAlumni
                                    ? item.href === "/dashboard/timp"
                                      ? "/alumni/mentorship"
                                      : "/alumni/opportunities"
                                    : item.href
                                  : `/login?next=${encodeURIComponent(item.href)}`
                                : item.href
                            }
                            data-cursor="link"
                            className="inline-flex items-center gap-1.5 nd-label text-black hover:text-[#F02B42] transition-colors"
                          >
                            <span>EXPLORE PILLAR</span>
                            <svg
                              width="11"
                              height="11"
                              viewBox="0 0 12 12"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              aria-hidden="true"
                            >
                              <path d="M2 10L10 2M10 2H4M10 2v6" />
                            </svg>
                          </Link>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 md:justify-end">
                        {item.tags.map((tag) => (
                          <span
                            key={tag}
                            className={`border px-3 py-1.5 text-xs font-medium ${item.tagCls}`}
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  </ScrollFocusReveal>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 4. Initiatives Showcase + Interactive Hover-Thumbnail More Programs List */}
        <InitiativesShowcase />

        {/* 5. Scroll-Assembling 3×3 Highlights Bento + Opposing Wordmark Ticker */}
        <HighlightsBento />

        {/* 6. From Entry to Impact — Sticky 2×2 High-Contrast Pathway Grid */}
        <PathwayProcessSection />

        {/* 7. True Stories — Student & Alumni Voices + More Reviews */}
        <TrueStoriesAndVoices />

        {/* 8. How We Work / Interactive Features Bento */}
        <FeaturesBento />

        {/* 7. Sticky Crimson Progress Timeline + Rolling Odometer KPI Band */}
        <JourneyTimelineAndKPIs />

        {/* 8. Behind IESA Team Hover-Quote Cards + Crimson Silhouette Belief */}
        <TeamAndBelief />

        {/* ═══════════════════════════════════════════════════
            9. FAQ ACCORDION — White #FFFFFF + Dynamic Image Switch (sheet_07 05:37-05:40)
        ═══════════════════════════════════════════════════ */}
        <section className="relative bg-white text-black py-20 sm:py-28">
          <LinedGrid />

          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-10 lg:gap-0">
              <div className="flex flex-col justify-between gap-12 lg:pr-8">
                <div>
                  <div className="mb-6">
                    <ChevronEyebrow tag="FAQ" sub="HELP DESK" />
                  </div>

                  <TextReveal
                    as="h2"
                    text={["Quick", "answers."]}
                    revealColor="#F02B42"
                    revealColor2="#111111"
                    beforeColor="rgba(0,0,0,0.12)"
                    afterColor="#000000"
                    className="nd-display-lg text-black mb-5"
                  />

                  <p className="max-w-xs text-sm sm:text-base text-black/60 leading-relaxed">
                    Simple answers to what UI IPE students ask most.
                  </p>
                </div>

                <div>
                  <p className="nd-label text-black mb-1">
                    STILL HAVE QUESTIONS?
                  </p>
                  <p className="text-sm text-black/55 mb-5">
                    Reach out and our team will help you sort it out.
                  </p>
                  <NeidenButton
                    href="/contact"
                    label="LET'S CLEAR IT UP"
                    variant="dark"
                    icon="plus"
                    className="w-full sm:w-auto min-w-[240px]"
                  />
                </div>
              </div>

              <div className="lg:col-span-2">
                <div className="border-t border-black/[0.08]">
                  {FAQS.map((item, idx) => {
                    const isOpen = openFaq === idx;
                    return (
                      <StaggerReveal
                        key={item.num}
                        index={idx}
                        stepMs={55}
                        y={14}
                        className="border-b border-black/[0.08] bg-white"
                      >
                        <button
                          type="button"
                          onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                          aria-expanded={isOpen}
                          data-cursor="button"
                          className="w-full py-6 px-2 sm:px-4 flex items-center justify-between gap-4 text-left hover:bg-[#FAFAFA] transition-colors"
                        >
                          <div className="flex items-center gap-4">
                            <span
                              className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md nd-label transition-colors ${
                                isOpen
                                  ? FAQ_ACTIVE_COLORS[idx % FAQ_ACTIVE_COLORS.length]
                                  : "bg-[#F2F2F2] text-black/75"
                              }`}
                            >
                              {item.num}
                            </span>
                            <span className="nd-label text-black text-[12px] sm:text-[13px]">
                              {item.q}
                            </span>
                          </div>
                          <span
                            className={`text-lg font-light text-black/70 transition-transform duration-300 ${
                              isOpen ? "rotate-45 text-[#F02B42]" : ""
                            }`}
                          >
                            +
                          </span>
                        </button>

                        <div
                          data-open={isOpen ? "true" : "false"}
                          className="nd-accordion-panel"
                        >
                          <div className="nd-accordion-inner">
                            <div className="px-2 sm:px-4 pb-8 pt-1 space-y-5">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" data-cursor="case">
                                <div className="relative aspect-[16/10] bg-[#f2f2f2] nd-chamfer-tl overflow-hidden">
                                  <Image
                                    unoptimized
                                    src={item.imgLeft}
                                    alt={`${item.q} preview`}
                                    fill
                                    sizes="(max-width: 768px) 100vw, 420px"
                                    className="object-cover grayscale contrast-110"
                                  />
                                </div>
                                <div className="relative aspect-[16/10] bg-[#161616] overflow-hidden">
                                  <Image
                                    unoptimized
                                    src={item.imgRight}
                                    alt={`${item.q} showcase`}
                                    fill
                                    sizes="(max-width: 768px) 100vw, 420px"
                                    className="object-cover opacity-90"
                                  />
                                </div>
                              </div>
                              <p className="text-sm text-black/68 leading-relaxed max-w-2xl">
                                {item.a}
                              </p>
                            </div>
                          </div>
                        </div>
                      </StaggerReveal>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ═══════════════════════════════════════════════════
            10. DISPATCH / STORIES — #F2F2F2 + Hover Excerpt Reveal (sheet_08)
        ═══════════════════════════════════════════════════ */}
        <section className="relative bg-[#F2F2F2] text-black py-20 sm:py-28 border-t border-black/[0.08]">
          <LinedGrid />

          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-6 lg:gap-0 items-end pb-12">
              <div className="lg:pr-8">
                <ChevronEyebrow tag="BLOG" sub="IESA PRESS" />
                <p className="mt-4 text-sm text-black/60 max-w-xs leading-relaxed">
                  Stories, event recaps, and study guides written by UI IPE
                  students.
                </p>
              </div>
              <div className="lg:col-span-2">
                <TextReveal
                  as="h2"
                  text="Articles."
                  revealColor="#F02B42"
                  revealColor2="#111111"
                  beforeColor="rgba(0,0,0,0.12)"
                  afterColor="#000000"
                  className="nd-display-xl text-black"
                />
              </div>
            </div>

            {/* 3-Col Article Grid with Neiden Image-Collapse & Touch-Friendly Excerpt/Author Layout */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-0 border-t border-l border-black/[0.08] bg-white">
              {homeArticles.map((post, idx) => {
                const signal = getArticleCategorySignal(post.category);
                const categoryLabel = post.category
                  .replace(/_/g, " ")
                  .toUpperCase();
                return (
                  <StaggerReveal
                    key={post._id || post.slug}
                    index={idx}
                    stepMs={90}
                    className={`border-r border-b border-black/[0.08] bg-white ${
                      idx === 2 ? "sm:col-span-2 lg:col-span-1" : ""
                    }`}
                  >
                    <Link
                      href={`/blog/${post.slug}`}
                      data-cursor="case"
                      className="group relative min-h-[380px] lg:h-[440px] flex flex-col justify-between overflow-hidden transition-colors duration-500 hover:bg-[#FAFAFA]"
                    >
                      <span
                        aria-hidden="true"
                        className={`relative z-10 h-[2px] w-full shrink-0 ${signal.barCls}`}
                      />
                      <div
                        className={`relative w-full h-[210px] sm:h-[220px] lg:h-[275px] lg:group-hover:h-[175px] shrink-0 overflow-hidden bg-[#eaeaea] transition-[height] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          idx === 0 ? "nd-chamfer-tl" : ""
                        }`}
                      >
                        <Image
                          unoptimized
                          src={
                            post.coverImageUrl ||
                            "/images/landing/innovation-team.jpg"
                          }
                          alt={post.title}
                          fill
                          sizes="(max-width: 768px) 100vw, 450px"
                          className="object-cover grayscale group-hover:grayscale-0 group-hover:scale-[1.04] transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
                        />
                      </div>

                      <div className="flex-1 p-6 sm:p-7 flex flex-col justify-between overflow-hidden">
                        <div>
                          <p className="mb-3 lg:max-h-7 lg:opacity-100 lg:group-hover:max-h-0 lg:group-hover:opacity-0 lg:group-hover:mb-0 overflow-hidden transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]">
                            <span
                              className={`inline-block px-2 py-0.5 nd-label ${signal.badgeCls}`}
                            >
                              {categoryLabel}
                            </span>
                          </p>
                          <h3
                            className={`nd-card-title text-black ${signal.hoverTextLightCls} transition-colors duration-500`}
                          >
                            {post.title}
                          </h3>
                          {post.excerpt && (
                            <div className="grid grid-rows-[1fr] opacity-100 mt-3 lg:mt-0 lg:grid-rows-[0fr] lg:opacity-0 lg:group-hover:grid-rows-[1fr] lg:group-hover:opacity-100 lg:group-hover:mt-3 transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]">
                              <p className="overflow-hidden text-xs text-black/60 leading-relaxed">
                                {post.excerpt}
                              </p>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-3 pt-4 opacity-100 translate-y-0 lg:opacity-0 lg:translate-y-3 lg:group-hover:opacity-100 lg:group-hover:translate-y-0 transition-all duration-700 delay-75 ease-[cubic-bezier(0.22,1,0.36,1)]">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="relative h-8 w-8 rounded-full overflow-hidden grayscale border border-black/10 shrink-0">
                              <Image
                                unoptimized
                                src={
                                  post.authorProfilePicture ||
                                  "/images/landing/avatar-male-1.jpg"
                                }
                                alt={post.authorName}
                                fill
                                sizes="32px"
                                className="object-cover"
                              />
                            </div>
                            <div className="text-[11px] leading-tight truncate">
                              <p className="text-black/45">Article by</p>
                              <p className="font-semibold text-black truncate">
                                {post.authorName}
                              </p>
                            </div>
                          </div>
                          <span
                            aria-hidden="true"
                            className={`nd-label ${signal.textLightCls} shrink-0`}
                          >
                            ↗
                          </span>
                        </div>
                      </div>
                    </Link>
                  </StaggerReveal>
                );
              })}
            </div>

            {/* Bottom Button spanning 100% Column 2 Flush on 1/3 & 2/3 Vertical Hairlines */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-0 mt-0">
              <div className="hidden sm:block" />
              <div className="flex flex-col items-center">
                <NeidenButton
                  href="/blog"
                  label="READ ALL POSTS"
                  variant="dark"
                  icon="plus"
                  className="w-full"
                />
                <span className="nd-label text-black/45 mt-5">
                  UPDATED <span className="text-black">WEEKLY</span>
                </span>
              </div>
              <div className="hidden sm:block" />
            </div>
          </div>
        </section>

        {/* ═══════════════════════════════════════════════════
            10B. SUBSCRIBE — White Full-Width Newsletter Bar (Neiden Audit s11)
        ═══════════════════════════════════════════════════ */}
        <section className="relative bg-white text-black py-14 sm:py-18 border-t border-black/[0.08]">
          <LinedGrid />
          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-8 lg:gap-0 items-center">
              <div className="lg:pr-8">
                <ChevronEyebrow tag="NEWSLETTER" sub="CHAPTER NOTES" />
                <h2 className="nd-display-lg text-black mt-3">Subscribe</h2>
              </div>

              <div className="lg:col-span-2">
                <form
                  onSubmit={handleSubscribe}
                  className="flex flex-col sm:flex-row gap-3 items-stretch"
                >
                  <div className="nd-corner-tri flex-1 bg-[#F2F2F2] border border-black/[0.12] focus-within:border-[#F02B42] transition-colors">
                    <label htmlFor="iesa-subscribe-email" className="sr-only">
                      Student or alumnus email
                    </label>
                    <input
                      id="iesa-subscribe-email"
                      type="email"
                      required
                      value={subscribeEmail}
                      onChange={(e) => {
                        setSubscribeEmail(e.target.value);
                        if (subscribeSent) setSubscribeSent(false);
                      }}
                      placeholder="YOUR UNIVERSITY OR PERSONAL EMAIL"
                      className="w-full h-full min-h-[56px] bg-transparent px-6 py-4 text-xs font-semibold uppercase tracking-[0.06em] text-black placeholder:text-black/40 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={subscribing || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(subscribeEmail.trim())}
                    data-cursor="button"
                    className={`nd-tactile ${
                      subscribeSent ? "nd-tactile-lime" : "nd-tactile-dark"
                    } inline-flex items-center justify-between gap-4 px-7 py-4 min-h-[56px] sm:min-w-[210px]`}
                  >
                    <span className="nd-label">
                      {subscribing
                        ? "SAVING..."
                        : subscribeSent
                          ? "SUBSCRIBED"
                          : "SUBSCRIBE"}
                    </span>
                    <span aria-hidden="true" className="text-sm leading-none">
                      {subscribeSent ? "✓" : "→"}
                    </span>
                  </button>
                </form>
                <p className="nd-label text-black/45 mt-3">
                  {subscribeSent
                    ? "YOU ARE ON THE LIST · WEEKLY UPDATES & IEPOD DATES"
                    : "NO SPAM · JUST EVENT DATES, BLOG NOTES & PAST QUESTIONS"}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ═══════════════════════════════════════════════════
            11. READY TO JOIN / LET'S BUILD — Dark #111111 + Crimson Focus/Hover Borders
        ═══════════════════════════════════════════════════ */}
        <section className="relative bg-[#111111] text-white py-20 sm:py-24 border-t border-white/[0.08] overflow-hidden">
          <ParticleWaveCanvas />
          <FilmGrainOverlay opacity={0.52} />
          <LinedGrid dark />

          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-10 lg:gap-0 pb-14 border-b border-white/[0.08] items-end">
              <div className="lg:pr-8">
                <ChevronEyebrow tag="JOIN IESA" sub="DEPT. DESK" dark />
                <p className="mt-4 text-sm text-white/55 max-w-xs leading-relaxed">
                  Join 500+ Industrial Engineering students learning and growing
                  together at UI.
                </p>
              </div>

              <div className="lg:col-span-2 flex flex-col sm:flex-row sm:items-end justify-between gap-6">
                <TextReveal
                  as="h2"
                  text={["Let's Build", "Together"]}
                  revealColor="#F02B42"
                  revealColor2="#FFFFFF"
                  beforeColor="rgba(255,255,255,0.14)"
                  afterColor="#FFFFFF"
                  className="nd-display-lg text-white"
                />

                <div className="flex items-center gap-3">
                  <span className="nd-label text-white/90">
                    MEMBERSHIP <span className="text-white/45">OPEN</span>
                  </span>
                <div className="flex items-center gap-[3px]" aria-hidden="true">
                  {["bg-[#F02B42]", "bg-[#84CC3D]", "bg-[#3EA898]", "bg-[#8E74D1]", "bg-[#E0B434]", "bg-white/25"].map((color, bar) => (
                    <span key={bar} className={`h-3 w-[3px] ${color}`} />
                  ))}
                </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-10 lg:gap-0 pt-12">
              <div className="flex flex-col justify-between gap-10 lg:pr-8">
                <div className="space-y-8">
                  <div>
                    <p className="nd-label text-white/35 mb-4">CHAPTER DESK</p>
                    <p className="text-xl sm:text-2xl font-medium tracking-[-0.03em] text-white">
                      Department of IPE
                    </p>
                    <div className="mt-2 space-y-1.5">
                      <div>
                        <CopyEmailLink dark className="text-base sm:text-lg" />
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
                      Faculty of Technology, University of Ibadan, Oyo State,
                      Nigeria
                    </p>
                  </div>

                  <div>
                    <p className="nd-label text-white/35 mb-3">SOCIALS</p>
                    <div className="flex items-center gap-4 text-white/75">
                      <a
                        href="https://twitter.com/iesa_ui"
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="IESA on X"
                        data-cursor="link"
                        className="inline-flex h-7 w-7 items-center justify-center hover:text-[#F02B42] transition-colors"
                      >
                        <BrandSocialIcon name="x" size={14} />
                      </a>
                      <a
                        href="https://instagram.com/iesa_ui"
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="IESA on Instagram"
                        data-cursor="link"
                        className="inline-flex h-7 w-7 items-center justify-center hover:text-[#F02B42] transition-colors"
                      >
                        <BrandSocialIcon name="instagram" size={14} />
                      </a>
                      <a
                        href="https://linkedin.com/company/iesa-ui"
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="IESA on LinkedIn"
                        data-cursor="link"
                        className="inline-flex h-7 w-7 items-center justify-center hover:text-[#F02B42] transition-colors"
                      >
                        <BrandSocialIcon name="linkedin" size={14} />
                      </a>
                      <a
                        href="https://ui.edu.ng"
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="University of Ibadan"
                        data-cursor="link"
                        className="inline-flex h-7 w-7 items-center justify-center hover:text-[#F02B42] transition-colors"
                      >
                        <BrandSocialIcon name="globe" size={14} />
                      </a>
                    </div>
                  </div>
                </div>

                <div className="text-[11px] uppercase tracking-[-0.02em] text-white/40">
                  LOCAL TIME:{" "}
                  <span className="text-white font-semibold ml-1">
                    {ibadanTime}
                  </span>
                </div>
              </div>

              <form
                onSubmit={handleHomeContact}
                className="lg:col-span-2 space-y-5"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="iesa-contact-name"
                      className="block text-right nd-label text-white/55 mb-1.5"
                    >
                      NAME
                    </label>
                    <div className="nd-corner-tri border border-white/[0.12] bg-white/[0.03] focus-within:border-[#F02B42] transition-colors">
                      <input
                        id="iesa-contact-name"
                        type="text"
                        required
                        value={contactName}
                        onChange={(e) => {
                          setContactName(e.target.value);
                          if (contactSent) setContactSent(false);
                        }}
                        placeholder="Adebayo Adeola"
                        className="w-full h-12 bg-transparent px-4 text-xs text-white placeholder:text-white/30 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="iesa-contact-phone"
                      className="block text-right nd-label text-white/55 mb-1.5"
                    >
                      MATRIC / PHONE
                    </label>
                    <div className="nd-corner-tri border border-white/[0.12] bg-white/[0.03] focus-within:border-[#F02B42] transition-colors">
                      <input
                        id="iesa-contact-phone"
                        type="text"
                        value={contactPhone}
                        onChange={(e) => {
                          setContactPhone(e.target.value);
                          if (contactSent) setContactSent(false);
                        }}
                        placeholder={PUBLIC_CONTACT_PHONE}
                        className="w-full h-12 bg-transparent px-4 text-xs text-white placeholder:text-white/30 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="iesa-contact-email"
                    className="block text-right nd-label text-white/55 mb-1.5"
                  >
                    EMAIL
                  </label>
                  <div className="nd-corner-tri border border-white/[0.12] bg-white/[0.03] focus-within:border-[#F02B42] transition-colors">
                    <input
                      id="iesa-contact-email"
                      type="email"
                      required
                      value={contactEmail}
                      onChange={(e) => {
                        setContactEmail(e.target.value);
                        if (contactSent) setContactSent(false);
                      }}
                      placeholder="student@ui.edu.ng"
                      className="w-full h-12 bg-transparent px-4 text-xs text-white placeholder:text-white/30 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="iesa-contact-msg"
                    className="block text-right nd-label text-white/55 mb-1.5"
                  >
                    MESSAGE
                  </label>
                  <div className="nd-corner-tri border border-white/[0.14] bg-white/[0.03] focus-within:border-[#F02B42] transition-colors">
                    <textarea
                      id="iesa-contact-msg"
                      rows={4}
                      required
                      minLength={10}
                      value={contactMessage}
                      onChange={(e) => {
                        setContactMessage(e.target.value);
                        if (contactSent) setContactSent(false);
                      }}
                      placeholder="Your inquiry, IEPOD sponsorship note, or portal help request"
                      className="w-full bg-transparent px-4 py-3 text-xs text-white placeholder:text-white/30 focus:outline-none resize-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-center pt-1">
                  <div>
                    <button
                      type="submit"
                      disabled={
                        contactSubmitting ||
                        !contactName.trim() ||
                        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim()) ||
                        contactMessage.trim().length < 10
                      }
                      data-cursor="button"
                      className="nd-tactile nd-tactile-snow nd-roll-trigger group relative flex w-full items-center justify-between px-7 py-4"
                    >
                      <span className="w-4" aria-hidden="true" />
                      <RollingText
                        text={
                          contactSubmitting
                            ? "SENDING..."
                            : contactSent
                              ? "MESSAGE RECEIVED"
                              : "START CONVERSATION"
                        }
                        className="nd-label"
                      />
                      <span className="text-sm font-medium leading-none" aria-hidden="true">
                        {contactSent ? "✓" : "+"}
                      </span>
                    </button>
                    <p className="text-[11px] text-white/40 mt-2.5">
                      {contactSent ? (
                        <span className="text-[#F02B42] font-medium">
                          Sent to the IESA Executive Chapter Desk.
                        </span>
                      ) : portal ? (
                        <>
                          Signed in as active member.{" "}
                          <Link
                            href={portal.href}
                            data-cursor="link"
                            className="text-white/80 hover:text-[#F02B42] underline underline-offset-4"
                          >
                            {portal.actionLabel}
                          </Link>
                          .
                        </>
                      ) : (
                        <>
                          Prefer self-service?{" "}
                          <Link
                            href="/register"
                            data-cursor="link"
                            className="text-white/80 hover:text-[#F02B42] underline underline-offset-4"
                          >
                            Create Student Account
                          </Link>{" "}
                          or{" "}
                          <Link
                            href="/login"
                            data-cursor="link"
                            className="text-white/80 hover:text-[#F02B42] underline underline-offset-4"
                          >
                            Portal Login
                          </Link>
                          .
                        </>
                      )}
                    </p>
                  </div>

                  <div className="text-[11px] uppercase tracking-[-0.02em] space-y-1">
                    <p className="text-white/35">OFFICE HOURS</p>
                    <p className="text-white font-semibold">
                      <span className="text-white/45 font-normal mr-1">MON–FRI:</span>{" "}
                      09:00 – 17:00 WAT
                    </p>
                  </div>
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
