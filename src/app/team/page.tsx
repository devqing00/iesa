"use client";

import React, { useEffect, useState } from "react";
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
import { TeamAndBelief } from "@/components/landing/LandingSections";
import { LetsTalkSection } from "@/components/landing/SharedSections";
import { getApiUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { getPortalDestination, isAlumni } from "@/lib/studentAccess";
import { PUBLIC_SIGNALS, type PublicSignalKey } from "@/lib/publicPalette";
import "@/styles/neiden.css";

const STEP_SIGNALS: PublicSignalKey[] = ["sunny", "lime", "teal", "crimson"];

interface TeamMember {
  position: string;
  user: { firstName: string; lastName: string; email: string };
}

interface TeamLead {
  team: string;
  teamLabel: string;
  isCustom: boolean;
  lead: { firstName: string; lastName: string; email: string } | null;
}

const POSITION_LABELS: Record<string, string> = {
  president: "President",
  vice_president: "Vice President",
  general_secretary: "General Secretary",
  assistant_general_secretary: "Asst. General Secretary",
  treasurer: "Treasurer",
  social_director: "Social Director",
  sports_secretary: "Sports Secretary",
  assistant_sports_secretary: "Asst. Sports Secretary",
  pro: "Public Relations Officer",
  financial_secretary: "Financial Secretary",
  director_of_socials: "Director of Socials",
  director_of_sports: "Director of Sports",
  director_of_welfare: "Director of Welfare",
  committee_academic: "Academic Committee",
  committee_welfare: "Welfare Committee",
  committee_sports: "Sports Committee",
  committee_socials: "Socials Committee",
};

const getPositionLabel = (pos: string) => {
  if (pos.startsWith("class_rep_")) {
    const level = pos.replace("class_rep_", "").toUpperCase();
    return `${level} Class Rep`;
  }
  return (
    POSITION_LABELS[pos] ||
    pos.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
  );
};

const FALLBACK_EXECS: TeamMember[] = [
  {
    position: "president",
    user: {
      firstName: "Oluwafemi",
      lastName: "Adewale",
      email: "president@iesa.ui.edu.ng",
    },
  },
  {
    position: "vice_president",
    user: {
      firstName: "Zainab",
      lastName: "Bello",
      email: "vp@iesa.ui.edu.ng",
    },
  },
  {
    position: "general_secretary",
    user: {
      firstName: "David",
      lastName: "Olaniyi",
      email: "gensec@iesa.ui.edu.ng",
    },
  },
  {
    position: "financial_secretary",
    user: {
      firstName: "Toluwani",
      lastName: "Ojo",
      email: "finsec@iesa.ui.edu.ng",
    },
  },
  {
    position: "pro",
    user: {
      firstName: "Chidinma",
      lastName: "Eze",
      email: "pro@iesa.ui.edu.ng",
    },
  },
];

const FALLBACK_REPS: TeamMember[] = [
  {
    position: "class_rep_500l",
    user: {
      firstName: "Samuel",
      lastName: "Akinola",
      email: "500l.rep@iesa.ui.edu.ng",
    },
  },
  {
    position: "class_rep_400l",
    user: {
      firstName: "Amina",
      lastName: "Suleiman",
      email: "400l.rep@iesa.ui.edu.ng",
    },
  },
  {
    position: "class_rep_300l",
    user: {
      firstName: "Tobi",
      lastName: "Fashola",
      email: "300l.rep@iesa.ui.edu.ng",
    },
  },
  {
    position: "class_rep_200l",
    user: {
      firstName: "Miriam",
      lastName: "Oladipo",
      email: "200l.rep@iesa.ui.edu.ng",
    },
  },
];

const FALLBACK_TEAMS: TeamLead[] = [
  {
    team: "academic",
    teamLabel: "Academic & Tutorial Desk",
    isCustom: false,
    lead: {
      firstName: "Ibrahim",
      lastName: "Musa",
      email: "academics@iesa.ui.edu.ng",
    },
  },
  {
    team: "iepod",
    teamLabel: "IEPOD Industry Relations",
    isCustom: false,
    lead: {
      firstName: "Kemi",
      lastName: "Daramola",
      email: "iepod@iesa.ui.edu.ng",
    },
  },
  {
    team: "press",
    teamLabel: "IESA Editorial Press",
    isCustom: false,
    lead: {
      firstName: "Seyi",
      lastName: "Ogunleye",
      email: "press@iesa.ui.edu.ng",
    },
  },
  {
    team: "timp",
    teamLabel: "TIMP Mentorship Unit",
    isCustom: false,
    lead: {
      firstName: "Adebisi",
      lastName: "Folarin",
      email: "timp@iesa.ui.edu.ng",
    },
  },
];

const ROLE_IMAGES = [
  "/images/landing/innovation-team.jpg",
  "/images/landing/workshop-session.jpg",
  "/images/landing/lecture-seminar.jpg",
  "/images/landing/team-mentor.jpg",
];

const SELECTION_STEPS = [
  {
    num: "01.",
    title: "Start in a Unit",
    desc: "Most leaders begin by helping out with tutorials, press articles, IEPOD planning, or class updates.",
  },
  {
    num: "02.",
    title: "Share Your Plan",
    desc: "Candidates lay out clear, practical plans for the session in front of IPE students.",
  },
  {
    num: "03.",
    title: "Students Vote",
    desc: "Verified members elect the executive officers and class reps who will represent them.",
  },
  {
    num: "04.",
    title: "Clean Handover",
    desc: "Every outgoing team leaves clean notes, receipts, and contact lists for the next council.",
  },
];

type TabKey = "central" | "classreps" | "teams";

const TABS: { key: TabKey; label: string }[] = [
  { key: "central", label: "CENTRAL EXCOS" },
  { key: "classreps", label: "CLASS REPS" },
  { key: "teams", label: "TEAMS & LEADS" },
];

export default function PublicTeamPage() {
  const { user } = useAuth();
  const userIsAlumni = isAlumni(user?.currentLevel);
  const portal = user ? getPortalDestination(user) : null;
  const [tab, setTab] = useState<TabKey>("central");
  const [executives, setExecutives] = useState<TeamMember[]>([]);
  const [classReps, setClassReps] = useState<TeamMember[]>([]);
  const [teamsAndLeads, setTeamsAndLeads] = useState<TeamLead[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);

    const fetchAll = async () => {
      try {
        const [execRes, repsRes, teamsRes] = await Promise.all([
          fetch(getApiUrl("/api/v1/roles/public/executives"), {
            signal: controller.signal,
          }),
          fetch(getApiUrl("/api/v1/roles/public/class-reps"), {
            signal: controller.signal,
          }),
          fetch(getApiUrl("/api/v1/roles/public/teams-leads"), {
            signal: controller.signal,
          }),
        ]);
        const ex = execRes.ok ? await execRes.json() : [];
        const rp = repsRes.ok ? await repsRes.json() : [];
        const tm = teamsRes.ok ? await teamsRes.json() : [];

        setExecutives(Array.isArray(ex) && ex.length > 0 ? ex : FALLBACK_EXECS);
        setClassReps(Array.isArray(rp) && rp.length > 0 ? rp : FALLBACK_REPS);
        setTeamsAndLeads(
          Array.isArray(tm) && tm.length > 0 ? tm : FALLBACK_TEAMS,
        );
      } catch {
        setExecutives(FALLBACK_EXECS);
        setClassReps(FALLBACK_REPS);
        setTeamsAndLeads(FALLBACK_TEAMS);
      } finally {
        clearTimeout(timer);
        setLoading(false);
      }
    };
    fetchAll();
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, []);

  const president = executives.find((e) => e.position === "president");
  const otherExcos = executives.filter((e) => e.position !== "president");

  return (
    <div className="nd-root nd-font-sans relative min-h-screen bg-white text-black selection:bg-[#F02B42] selection:text-white overflow-x-clip">
      <SmoothScrollController />
      <NeidenCursor />
      <ProgressiveBottomBlur />
      <ScrollEdgeProgressAndTopBtn />
      <LandingHeader />

      <main id="main-content" className="relative">
        {/* 1. Light Architectural Hero matching Careers at Neiden (page_171) */}
        <section className="relative bg-white text-black pt-24 sm:pt-36 lg:pt-44 overflow-hidden">
          <LinedGrid />

          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
            <div className="grid grid-cols-1 lg:grid-cols-3 lg:gap-0 pb-14 sm:pb-24">
              <div className="hidden lg:flex flex-col justify-end pb-1 pr-6">
                <p className="nd-label text-black/45">LEADERSHIP ROSTER</p>
                <p className="text-xs text-black/55 mt-1">
                  UI Industrial &amp; Production Engineering
                </p>
              </div>

              <div className="lg:col-span-2">
                <ChevronEyebrow tag="LEADERSHIP" sub="UI · IPE" />
                <h1 className="text-[clamp(2.8rem,6.5vw,5.4rem)] font-semibold tracking-[-0.045em] leading-[1.0] mt-5 mb-5">
                  <span className="text-black">Leaders at </span>
                  <span className="relative inline-block text-black">
                    IESA
                    <span
                      aria-hidden="true"
                      className="block h-[5px] w-full bg-[#E0B434] -mt-1"
                    />
                  </span>
                </h1>
                <p className="text-sm sm:text-base text-black/55 max-w-lg leading-relaxed">
                  Meet the executive officers, class reps, and unit leads
                  serving Industrial &amp; Production Engineering students at UI.
                </p>
              </div>
            </div>

            {/* Bottom Edge KPI + Tab Bar flush with 3-col hairlines (page_171) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 lg:gap-0 border-t border-black/[0.08]">
              <div className="relative bg-[#FBF7EA] px-5 sm:px-6 py-4 flex items-center justify-between">
                <span aria-hidden="true" className="absolute top-0 inset-x-0 h-[2px] bg-[#E0B434]" />
                <span className="nd-label text-[#5C4400]">EXECUTIVE ROLES</span>
                <span className="text-lg font-semibold tracking-[-0.03em] text-black">
                  <OdometerNumber value={String(executives.length || 5)} />
                </span>
              </div>
              <div className="relative border-t sm:border-t-0 sm:border-l border-black/[0.08] px-5 sm:px-6 py-4 flex items-center justify-between">
                <span aria-hidden="true" className="absolute top-0 inset-x-0 h-[2px] bg-[#3EA898]" />
                <span className="nd-label text-black/55">CLASS REPS</span>
                <span className="text-lg font-semibold tracking-[-0.03em] text-black">
                  <OdometerNumber value={String(classReps.length || 4)} />
                </span>
              </div>
              <div className="relative border-t sm:border-t-0 sm:border-l border-black/[0.08] px-5 sm:px-6 py-4 flex items-center justify-between">
                <span aria-hidden="true" className="absolute top-0 inset-x-0 h-[2px] bg-[#8E74D1]" />
                <span className="nd-label text-black/55">TEAMS &amp; LEADS</span>
                <span className="text-lg font-semibold tracking-[-0.03em] text-black">
                  <OdometerNumber value={String(teamsAndLeads.length || 4)} />
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Role Directory matching Current Openings (page_174) */}
        <section className="relative bg-[#F5F5F5] text-black py-16 sm:py-24 border-t border-black/[0.08]">
          <LinedGrid />

          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-10 lg:gap-0">
              {/* Col 1: Sticky Section Heading & Directory Switcher */}
              <div className="lg:pr-10 lg:sticky lg:top-20 self-start space-y-6">
                <div>
                  <ChevronEyebrow tag="DIRECTORY" sub="COUNCIL" />
                  <TextReveal
                    as="h2"
                    text="Active Council"
                    revealColor="#E0B434"
                    revealColor2="#111111"
                    beforeColor="rgba(17,17,17,0.14)"
                    afterColor="#111111"
                    className="nd-display-lg text-black mt-5 mb-3"
                  />
                  <p className="text-sm text-black/55 max-w-xs leading-relaxed">
                    Direct support across student welfare, study tutorials,
                    IEPOD events, and chapter operations.
                  </p>
                </div>

                <div className="flex flex-col border-t border-black/[0.08]">
                  {TABS.map((t) => {
                    const isActive = tab === t.key;
                    return (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => setTab(t.key)}
                        data-cursor="button"
                        className={`nd-roll-trigger flex items-center justify-between px-4 py-3.5 border-b border-black/[0.08] nd-label text-left transition-colors duration-300 ${
                          isActive
                            ? "bg-black text-white"
                            : "bg-white/70 text-black/65 hover:bg-white hover:text-black"
                        }`}
                      >
                        <RollingText text={t.label} />
                        <span
                          className={
                            isActive
                              ? t.key === "central"
                                ? "text-[#F02B42]"
                                : t.key === "classreps"
                                  ? "text-[#3EA898]"
                                  : "text-[#E0B434]"
                              : "text-black/35"
                          }
                        >
                          {isActive ? "●" : "→"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Col 2..3: Split Visual + Card Rows matching page_174 */}
              <div className="lg:col-span-2 space-y-4">
                {loading ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 border border-black/[0.08] bg-white animate-pulse">
                    <div className="aspect-[4/3] bg-black/[0.06]" />
                    <div className="p-8 space-y-4">
                      <div className="h-3 w-20 bg-black/[0.08]" />
                      <div className="h-6 w-48 bg-black/[0.08]" />
                      <div className="h-10 w-full bg-black/[0.06]" />
                    </div>
                  </div>
                ) : tab === "central" ? (
                  <>
                    {president && (
                      <StaggerReveal index={0} className="pb-2">
                        <div className="nd-depth nd-depth-sunny grid grid-cols-1 md:grid-cols-2 bg-[#111111] text-white">
                          <div className="relative aspect-[4/3] md:aspect-auto min-h-[240px] overflow-hidden bg-black">
                            <Image
                              unoptimized
                              src="/images/landing/innovation-team.jpg"
                              alt="Chapter President"
                              fill
                              sizes="440px"
                              className="object-cover opacity-80"
                            />
                            <span className="absolute top-4 left-4 bg-[#E0B434] text-[#070707] px-2.5 py-1 nd-label text-[10px]">
                              EXECUTIVE LEAD
                            </span>
                          </div>
                          <div className="p-7 sm:p-8 flex flex-col justify-between gap-6">
                            <div>
                              <p className="nd-label text-white/45 mb-2">
                                00. PRESIDENT
                              </p>
                              <h3 className="text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-white">
                                {president.user.firstName}{" "}
                                {president.user.lastName}
                              </h3>
                              <p className="text-xs sm:text-sm text-white/60 mt-2 leading-relaxed">
                                Leads council operations, faculty liaison, and
                                strategic external partnerships across the
                                session.
                              </p>
                            </div>
                            <a
                              href={`mailto:${president.user.email}`}
                              data-cursor="button"
                              className="nd-tactile nd-tactile-sunny nd-roll-trigger group inline-flex items-center justify-between gap-4 px-5 py-3.5 nd-label"
                            >
                              <RollingText text="CONTACT PRESIDENT" />
                              <span>+</span>
                            </a>
                          </div>
                        </div>
                      </StaggerReveal>
                    )}

                    {otherExcos.map((exco, idx) => (
                      <StaggerReveal
                        key={exco.position}
                        index={idx + 1}
                        stepMs={60}
                        className="pb-1.5"
                      >
                        <div className="nd-depth-sm grid grid-cols-1 md:grid-cols-2 bg-white group">
                          <div className="relative aspect-[4/3] md:aspect-auto min-h-[200px] overflow-hidden bg-[#EAEAEA]">
                            <Image
                              unoptimized
                              src={ROLE_IMAGES[idx % ROLE_IMAGES.length]}
                              alt={getPositionLabel(exco.position)}
                              fill
                              sizes="440px"
                              className="object-cover transition-transform duration-700 group-hover:scale-[1.03]"
                            />
                          </div>
                          <div className="p-7 sm:p-8 flex flex-col justify-between gap-6 border-t md:border-t-0 md:border-l border-black/[0.08]">
                            <div>
                              <p className="nd-label text-black/45 mb-2">
                                {String(idx + 1).padStart(2, "0")}.{" "}
                                {getPositionLabel(exco.position).toUpperCase()}
                              </p>
                              <h3 className="text-xl sm:text-2xl font-semibold tracking-[-0.03em] text-black">
                                {exco.user.firstName} {exco.user.lastName}
                              </h3>
                              <p className="text-xs text-black/55 mt-2">
                                {exco.user.email}
                              </p>
                            </div>
                            <a
                              href={`mailto:${exco.user.email}`}
                              data-cursor="button"
                              className="nd-tactile nd-tactile-light nd-tactile-sm nd-roll-trigger inline-flex items-center justify-between gap-4 px-5 py-3 nd-label"
                            >
                              <RollingText text="REACH DESK" />
                              <span>+</span>
                            </a>
                          </div>
                        </div>
                      </StaggerReveal>
                    ))}
                  </>
                ) : tab === "classreps" ? (
                  classReps.map((rep, idx) => (
                    <StaggerReveal key={rep.position} index={idx} stepMs={60} className="pb-1.5">
                      <div className="nd-depth-sm grid grid-cols-1 md:grid-cols-2 bg-white group">
                        <div className="relative aspect-[4/3] md:aspect-auto min-h-[190px] overflow-hidden bg-[#EAEAEA]">
                          <Image
                            unoptimized
                            src={ROLE_IMAGES[idx % ROLE_IMAGES.length]}
                            alt={getPositionLabel(rep.position)}
                            fill
                            sizes="440px"
                            className="object-cover transition-transform duration-700 group-hover:scale-[1.03]"
                          />
                        </div>
                        <div className="p-7 sm:p-8 flex flex-col justify-between gap-6 border-t md:border-t-0 md:border-l border-black/[0.08]">
                          <div>
                            <p className="nd-label text-black/45 mb-2">
                              {String(idx + 1).padStart(2, "0")}. COHORT
                              COORDINATOR
                            </p>
                            <h3 className="text-xl sm:text-2xl font-semibold tracking-[-0.03em] text-black">
                              {rep.user.firstName} {rep.user.lastName}
                            </h3>
                            <p className="nd-label text-[10px] text-[#15574D] mt-1">
                              {getPositionLabel(rep.position).toUpperCase()}
                            </p>
                          </div>
                          <a
                            href={`mailto:${rep.user.email}`}
                            data-cursor="button"
                            className="nd-tactile nd-tactile-light nd-tactile-sm inline-flex items-center justify-between gap-4 px-5 py-3 nd-label"
                          >
                            <span>{rep.user.email}</span>
                            <span>→</span>
                          </a>
                        </div>
                      </div>
                    </StaggerReveal>
                  ))
                ) : (
                  teamsAndLeads.map((tm, idx) => (
                    <StaggerReveal key={tm.team} index={idx} stepMs={60} className="pb-1.5">
                      <div className="nd-depth-sm relative grid grid-cols-1 md:grid-cols-2 bg-white group">
                        <div className="relative aspect-[4/3] md:aspect-auto min-h-[190px] overflow-hidden bg-[#EAEAEA]">
                          <Image
                            unoptimized
                            src={ROLE_IMAGES[idx % ROLE_IMAGES.length]}
                            alt={tm.teamLabel}
                            fill
                            sizes="440px"
                            className="object-cover transition-transform duration-700 group-hover:scale-[1.03]"
                          />
                        </div>
                        <div className="p-7 sm:p-8 flex flex-col justify-between gap-6 border-t md:border-t-0 md:border-l border-black/[0.08]">
                          <div>
                            <p className="nd-label text-black/45 mb-2">
                              {String(idx + 1).padStart(2, "0")}. COMMITTEE UNIT
                            </p>
                            <h3 className="text-xl sm:text-2xl font-semibold tracking-[-0.03em] text-black">
                              {tm.teamLabel}
                            </h3>
                            <p className="text-xs text-black/60 mt-2">
                              {tm.lead
                                ? `Lead: ${tm.lead.firstName} ${tm.lead.lastName}`
                                : "Team Lead Open"}
                            </p>
                          </div>
                          <Link
                            href={
                              portal
                                ? userIsAlumni
                                  ? "/alumni/dashboard"
                                  : "/dashboard/teams"
                                : "/login?next=/dashboard/teams"
                            }
                            data-cursor="button"
                            className="nd-tactile nd-tactile-light nd-tactile-sm nd-roll-trigger inline-flex items-center justify-between gap-4 px-5 py-3 nd-label"
                          >
                            <RollingText text={userIsAlumni ? "ALUMNI DESK" : "VIEW TEAM HUB"} />
                            <span>+</span>
                          </Link>
                        </div>
                      </div>
                    </StaggerReveal>
                  ))
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 3. Dark Selection & Governance Section matching The Hiring Process (page_183) */}
        <section className="relative bg-[#111111] text-white py-20 sm:py-28 border-t border-white/[0.08] overflow-hidden">
          <FilmGrainOverlay opacity={0.54} />
          <LinedGrid dark />

          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-10 lg:gap-0 items-start">
              <div className="lg:pr-8">
                <ChevronEyebrow tag="GOVERNANCE" sub="ELECTIONS" dark />
                <TextReveal
                  as="h2"
                  text="How Leaders Emerge"
                  revealColor="#F02B42"
                  revealColor2="#FFFFFF"
                  beforeColor="rgba(255,255,255,0.14)"
                  afterColor="#FFFFFF"
                  className="nd-display-lg text-white mt-5 mb-5"
                />
                <p className="text-sm text-white/55 max-w-xs leading-relaxed">
                  Student leadership built on real unit work and open
                  departmental elections.
                </p>
              </div>

              <div className="lg:pr-6">
                <div className="relative aspect-[4/3] w-full overflow-hidden border border-white/[0.12] bg-black nd-chamfer-tl">
                  <Image
                    unoptimized
                    src="/images/landing/community-gathering.jpg"
                    alt="IESA Student Governance"
                    fill
                    sizes="420px"
                    className="object-cover opacity-85"
                  />
                </div>
              </div>

              <div className="border-t border-white/[0.08]">
                {SELECTION_STEPS.map((step, idx) => {
                  const sSig = PUBLIC_SIGNALS[STEP_SIGNALS[idx % STEP_SIGNALS.length]];
                  return (
                  <StaggerReveal
                    key={step.num}
                    index={idx}
                    stepMs={70}
                    className="py-5 border-b border-white/[0.08] group"
                  >
                    <p className={`nd-label mb-1.5 ${sSig.textDarkCls}`}>{step.num}</p>
                    <h3 className="text-lg font-semibold tracking-[-0.02em] text-white">
                      {step.title}
                    </h3>
                    <p className="text-xs text-white/55 mt-1.5 leading-relaxed">
                      {step.desc}
                    </p>
                  </StaggerReveal>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* 4. Reused Behind IESA Portrait Strip matching page_188 */}
        <TeamAndBelief showBelief={false} />

        {/* 5. Dark Let's Talk + Footer */}
        <LetsTalkSection eyebrowTag="GET INVOLVED" eyebrowSub="JOIN A UNIT" accentHex="#E0B434" accentVariant="sunny" />
      </main>

      <LandingFooter />
    </div>
  );
}
