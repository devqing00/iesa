"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { TextReveal } from "@/components/landing/TextReveal";
import { Alumni3DIcon } from "@/components/alumni/AlumniPrimitives";
import {
  ChevronEyebrow,
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
  NeidenCursor,
  ProgressiveBottomBlur,
  RollingText,
  ScriptTagline,
  ScrollEdgeProgressAndTopBtn,
  SmoothScrollController,
} from "@/components/landing/MotionPrimitives";
import { getApiUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { getPortalDestination, isAlumni } from "@/lib/studentAccess";
import { getSignalByIndex } from "@/lib/publicPalette";
import "@/styles/neiden.css";

interface SpotlightData {
  metrics: {
    topIndustries: { name: string; count: number }[];
    topLocations: { name: string; count: number }[];
    gradYears?: number[];
  };
  spotlightProfiles: {
    id: string;
    firstName: string;
    lastName: string;
    graduationYear?: number | null;
    currentCompany?: string | null;
    currentRole?: string | null;
    industry?: string | null;
    location?: string | null;
    linkedinUrl?: string | null;
    portfolioUrl?: string | null;
    openToMentorship?: boolean;
    openToReferrals?: boolean;
    mentorshipBio?: string | null;
  }[];
  publicOpportunities: {
    id: string;
    title: string;
    company: string;
    opportunityType: string;
    location: string;
    workMode: string;
    description?: string | null;
    applyUrl?: string | null;
    deadline?: string | null;
    postedByGradYear?: number | null;
    referralAvailable: boolean;
  }[];
}

const DEFAULT_MARQUEE = [
  "OPERATIONS STRATEGY",
  "SUPPLY CHAIN",
  "FINTECH",
  "ENERGY & MANUFACTURING",
  "LAGOS · IBADAN · LONDON",
  "DATA & SYSTEMS",
  "PRODUCT MANAGEMENT",
  "SIWES PIPELINE",
];

export default function PublicAlumniNetworkPage() {
  const { user } = useAuth();
  const portal = user ? getPortalDestination(user) : null;
  const userIsAlumni = isAlumni(user?.currentLevel);
  const [data, setData] = useState<SpotlightData | null>(null);
  const [loading, setLoading] = useState(true);
  const [sectorFilter, setSectorFilter] = useState("ALL");
  const [yearFilter, setYearFilter] = useState("ALL");
  const [expandedOppId, setExpandedOppId] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [organization, setOrganization] = useState("");
  const [email, setEmail] = useState("");
  const [inquiryType, setInquiryType] = useState<
    "Hire UI IPE Graduates" | "SIWES / Internship Slots" | "Sponsor Cohort or Event" | "Alumni Re-connection"
  >("Hire UI IPE Graduates");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(getApiUrl("/api/v1/alumni/public-spotlight"))
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!cancelled && json) setData(json);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      const res = await fetch(getApiUrl("/api/v1/alumni/external-inquiry"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, organization, email, inquiryType, message }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.detail || "Failed to submit inquiry");
      toast.success(json?.message || "Your note reached the UI IPE secretariat.");
      setName("");
      setOrganization("");
      setEmail("");
      setMessage("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send message");
    } finally {
      setSending(false);
    }
  };

  const metrics = data?.metrics;
  const profiles = data?.spotlightProfiles || [];
  const opps = data?.publicOpportunities || [];

  const marqueeWords =
    metrics?.topIndustries?.length || metrics?.topLocations?.length
      ? [
          ...(metrics?.topIndustries || []).map((i) => i.name.toUpperCase()),
          ...(metrics?.topLocations || []).map((l) => l.name.toUpperCase()),
          "INDUSTRIAL & PRODUCTION ENGINEERING · UI",
        ]
      : DEFAULT_MARQUEE;

  return (
    <div className="nd-root nd-font-sans relative min-h-screen bg-[#FFFFFF] text-[#111111] selection:bg-[#F02B42] selection:text-white overflow-x-clip">
      <SmoothScrollController />
      <NeidenCursor />
      <ProgressiveBottomBlur />
      <ScrollEdgeProgressAndTopBtn />
      <LandingHeader />

      {/* ── Architectural Hero (#070707) + Kinetic Industry Marquee ─ */}
      <section className="relative bg-[#070707] text-white pt-28 sm:pt-36 border-b border-white/[0.08] overflow-hidden flex flex-col justify-between min-h-[78svh]">
        <HeroToroidalVortexCanvas variant="hero" />
        <FilmGrainOverlay opacity={0.58} />
        <LinedGrid dark />

        <div
          aria-hidden="true"
          className="pointer-events-none select-none absolute -bottom-10 right-2 nd-font-cal text-[7rem] sm:text-[13rem] lowercase leading-none tracking-[-0.06em] text-white/[0.025] z-[1]"
        >
          graduates
        </div>

        <div className="relative z-10 mx-auto w-full max-w-[1440px] px-5 sm:px-10 pb-14">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-4 mb-10">
            <ChevronEyebrow tag="ALUMNI NETWORK" sub="PUBLIC" dark />
            <span className="nd-label text-[10px] text-white/40">UI IBADAN · EST. 2018</span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-end">
            <div className="lg:col-span-8">
              <TextReveal
                as="h1"
                text={["Trained at UI.", "Working Everywhere."]}
                trigger="onAppear"
                afterColor="#FFFFFF"
                revealColor="#3EA898"
                revealColor2="#1A1A1A"
                className="font-display font-semibold tracking-[-0.045em] leading-[0.94]"
                lineClassName="text-[clamp(2.6rem,6vw,5.4rem)]"
              />
              <ScriptTagline
                text="built around systems."
                trigger="afterLoad"
                delayMs={650}
                charStepMs={34}
                className="text-[clamp(1.65rem,3.6vw,3rem)] text-[#F02B42] leading-none mt-2"
              />
            </div>

            <div className="lg:col-span-4 lg:border-l border-white/[0.08] lg:pl-8 space-y-6">
              <p className="text-sm text-white/65 leading-relaxed">
                Industrial &amp; Production Engineering graduates leading teams across operations, finance, manufacturing, and tech, still connected back to open doors for UI students.
              </p>

              <div className="flex flex-col gap-3 border-t border-white/[0.08] pt-5">
                <a
                  href="#partner"
                  className="nd-tactile nd-tactile-snow nd-roll-trigger flex items-center justify-between px-5 py-3.5"
                >
                  <RollingText text="HIRE OR PARTNER WITH US" className="nd-label text-[11px]" />
                  <span aria-hidden="true">→</span>
                </a>
                {portal ? (
                  <>
                    <Link
                      href={userIsAlumni ? "/alumni/dashboard" : "/dashboard/alumni"}
                      className="nd-tactile nd-tactile-crimson flex items-center justify-between px-5 py-3 text-[11px] font-mono uppercase tracking-[0.12em]"
                    >
                      {userIsAlumni ? "OPEN ALUMNI DESK" : "OPEN STUDENT ALUMNI DESK"}{" "}
                      <span aria-hidden="true">→</span>
                    </Link>
                    <Link
                      href={userIsAlumni ? "/alumni/directory" : portal.href}
                      className="nd-tactile nd-tactile-ghost flex items-center justify-between px-5 py-3 text-[11px] font-mono uppercase tracking-[0.12em]"
                    >
                      {userIsAlumni ? "BROWSE DIRECTORY" : portal.actionLabel}{" "}
                      <span aria-hidden="true">↗</span>
                    </Link>
                  </>
                ) : (
                  <>
                    <Link
                      href="/login?next=/alumni/dashboard"
                      className="nd-tactile nd-tactile-ghost flex items-center justify-between px-5 py-3 text-[11px] font-mono uppercase tracking-[0.12em]"
                    >
                      ALUMNI SIGN IN <span aria-hidden="true">↗</span>
                    </Link>
                    <Link
                      href="/register?track=alumni"
                      className="nd-tactile nd-tactile-crimson flex items-center justify-between px-5 py-3 text-[11px] font-mono uppercase tracking-[0.12em]"
                    >
                      PAST GRADUATE? REGISTER HERE <span aria-hidden="true">+</span>
                    </Link>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Continuous Marquee Footer Strip (replaces KPI boxes cleanly) */}
        <div className="relative z-10 border-t border-white/[0.08] py-3.5 overflow-hidden bg-black/40 backdrop-blur-sm">
          <div className="nd-marquee-track items-center gap-10">
            {[0, 1].map((dup) => (
              <div key={dup} className="flex items-center gap-10 pr-10">
                {marqueeWords.map((word, wIdx) => (
                  <span key={`${dup}-${word}`} className="flex items-center gap-10">
                    <span className="nd-label text-[11px] text-white/75 tracking-[0.1em]">
                      {word}
                    </span>
                    <span className={`h-1.5 w-1.5 ${getSignalByIndex(wIdx).barCls}`} />
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Asymmetric Editorial Spotlight (#FFFFFF) ──────────────── */}
      <section className="relative bg-white border-b border-black/[0.08]">
        <LinedGrid />
        <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10 py-16 sm:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          {/* Left Sticky Sector Index */}
          <div className="lg:col-span-4 lg:sticky lg:top-20 space-y-6">
            <div>
              <p className="nd-label text-[10px] text-[#15574D] mb-2">WHERE THEY BUILD</p>
              <h2 className="font-display font-medium text-3xl sm:text-4xl tracking-[-0.035em] text-black leading-[1.02]">
                Global Sectors &amp; Voices.
              </h2>
              <p className="text-sm text-black/55 mt-3 leading-relaxed">
                Graduates who opt into the public showcase share their industry track and LinkedIn below so companies and incoming students can see real UI IPE outcomes.
              </p>
            </div>

            {metrics?.topIndustries && metrics.topIndustries.length > 0 && (
              <div className="border-t border-black/[0.12] divide-y divide-black/[0.08]">
                {metrics.topIndustries.map((ind, idx) => (
                  <div key={ind.name} className="py-3 flex items-center justify-between text-xs font-mono uppercase">
                    <span className="inline-flex items-center gap-2.5 text-black/80">
                      <span
                        aria-hidden="true"
                        className={`h-1.5 w-1.5 ${getSignalByIndex(idx).barCls}`}
                      />
                      {ind.name}
                    </span>
                    <span className="text-black/40">{ind.count}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right Open Ruled Alumni Spread */}
          <div className="lg:col-span-8 space-y-5">
            {profiles.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-b border-black/[0.08] pb-4">
                <button
                  type="button"
                  onClick={() => {
                    setSectorFilter("ALL");
                    setYearFilter("ALL");
                  }}
                  className={`px-3 py-1.5 text-[11px] font-mono uppercase border ${
                    sectorFilter === "ALL" && yearFilter === "ALL"
                      ? "bg-black text-white border-black"
                      : "bg-white text-black/70 border-black/15 hover:border-black"
                  }`}
                >
                  All ({profiles.length})
                </button>
                {(metrics?.topIndustries || []).slice(0, 4).map((ind) => (
                  <button
                    key={ind.name}
                    type="button"
                    onClick={() =>
                      setSectorFilter((prev) => (prev === ind.name ? "ALL" : ind.name))
                    }
                    className={`px-3 py-1.5 text-[11px] font-mono uppercase border ${
                      sectorFilter === ind.name
                        ? "bg-[#3EA898] text-[#070707] border-[#3EA898]"
                        : "bg-white text-black/70 border-black/15 hover:border-black"
                    }`}
                  >
                    {ind.name}
                  </button>
                ))}
                {(metrics?.gradYears || []).slice(0, 4).map((yr) => (
                  <button
                    key={yr}
                    type="button"
                    onClick={() =>
                      setYearFilter((prev) => (prev === String(yr) ? "ALL" : String(yr)))
                    }
                    className={`px-3 py-1.5 text-[11px] font-mono uppercase border ${
                      yearFilter === String(yr)
                        ? "bg-[#E0B434] text-[#070707] border-[#E0B434]"
                        : "bg-white text-black/70 border-black/15 hover:border-black"
                    }`}
                  >
                    Class &apos;{String(yr).slice(-2)}
                  </button>
                ))}
              </div>
            )}

            {loading ? (
              <div className="h-56 bg-[#F5F5F5] animate-pulse" />
            ) : profiles.length === 0 ? (
              <div className="border border-dashed border-black/20 p-12 text-center space-y-4">
                <p className="font-display font-medium text-2xl text-black">
                  Opted-in UI IPE Alumni will appear right here.
                </p>
                <Link
                  href="/register?track=alumni"
                  className="inline-block font-mono text-xs uppercase tracking-[0.12em] text-[#F02B42] underline"
                >
                  Join as UI IPE Alumnus or sign in to publish your showcase card →
                </Link>
              </div>
            ) : (
              <div className="border-t border-black/[0.12] divide-y divide-black/[0.08]">
                {profiles
                  .filter(
                    (p) =>
                      (sectorFilter === "ALL" ||
                        (p.industry || "").toLowerCase() === sectorFilter.toLowerCase()) &&
                      (yearFilter === "ALL" || String(p.graduationYear || "") === yearFilter)
                  )
                  .map((p, idx) => (
                  <div key={p.id} className="py-8 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
                      <div className="flex items-baseline gap-4">
                        <span className="font-mono text-xs text-black/35">
                          {String(idx + 1).padStart(2, "0")}.
                        </span>
                        <h3 className="font-display font-medium text-2xl sm:text-3xl tracking-[-0.03em] text-black">
                          {p.firstName} {p.lastName}
                        </h3>
                      </div>
                      <span className="font-mono text-xs uppercase tracking-[0.1em] text-black/45">
                        {p.graduationYear ? `Class of ${p.graduationYear}` : "Verified Alumnus"}
                        {p.location ? ` · ${p.location}` : ""}
                      </span>
                    </div>

                    <p className="pl-0 sm:pl-9 text-sm font-medium text-black/75">
                      {p.currentRole || "Industrial Engineer"}
                      {p.currentCompany ? ` — ${p.currentCompany}` : ""}
                    </p>

                    {p.mentorshipBio && (
                      <p className="pl-0 sm:pl-9 text-sm text-black/60 max-w-2xl leading-relaxed">
                        {p.mentorshipBio}
                      </p>
                    )}

                    <div className="pl-0 sm:pl-9 pt-1 flex flex-wrap items-center gap-6 text-[11px] font-mono uppercase tracking-[0.1em]">
                      {(p.openToMentorship || p.openToReferrals) && (
                        <span
                          className={`px-2 py-0.5 ${
                            p.openToMentorship && p.openToReferrals
                              ? "bg-[#F02B42] text-white"
                              : p.openToMentorship
                                ? "bg-[#3EA898] text-[#070707]"
                                : "bg-[#84CC3D] text-[#070707]"
                          }`}
                        >
                          {p.openToMentorship && p.openToReferrals
                            ? "Mentor & Referral Open"
                            : p.openToMentorship
                            ? "Mentor Open"
                            : "Referral Open"}
                        </span>
                      )}
                      {p.linkedinUrl && (
                        <a
                          href={p.linkedinUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-black hover:text-[#F02B42] underline"
                        >
                          LinkedIn ↗
                        </a>
                      )}
                      {p.portfolioUrl && (
                        <a
                          href={p.portfolioUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-black/60 hover:text-black underline"
                        >
                          Portfolio ↗
                        </a>
                      )}
                      <Link
                        href={
                          user
                            ? userIsAlumni
                              ? "/alumni/directory"
                              : "/dashboard/alumni"
                            : "/login?next=/dashboard/alumni"
                        }
                        className="text-black/65 hover:text-[#F02B42]"
                      >
                        {userIsAlumni ? "View in Directory →" : "Ask for Advice →"}
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ── Alumni-Backed Student Openings (#F5F5F5) ────────────── */}
      {opps.length > 0 && (
        <section className="bg-[#F5F5F5] border-b border-black/[0.08]">
          <div className="mx-auto max-w-[1440px] px-5 sm:px-10 py-16">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-black/[0.12] pb-5 mb-6">
              <div>
                <p className="nd-label text-[10px] text-[#15574D] mb-1">OPENING DOORS</p>
                <h2 className="font-display font-medium text-2xl sm:text-3xl tracking-[-0.03em] text-black">
                  Current Student Roles &amp; SIWES Leads.
                </h2>
              </div>
              <Link
                href={
                  user
                    ? userIsAlumni
                      ? "/alumni/opportunities"
                      : "/dashboard/alumni"
                    : "/login?next=/dashboard/alumni"
                }
                className="font-mono text-xs uppercase tracking-[0.12em] text-black hover:text-[#F02B42]"
              >
                {user
                  ? userIsAlumni
                    ? "MANAGE OPENINGS IN ALUMNI PORTAL →"
                    : "OPEN IN STUDENT PORTAL →"
                  : "SIGN IN TO EXPRESS INTEREST →"}
              </Link>
            </div>

            <div className="divide-y divide-black/[0.08]">
              {opps.map((o) => {
                const isExpanded = expandedOppId === o.id;
                return (
                  <div key={o.id} className="py-5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
                      <div>
                        <h3 className="font-display font-medium text-xl text-black">
                          {o.title} — <span className="text-black/60">{o.company}</span>
                        </h3>
                        <p className="text-xs text-black/55 mt-0.5">
                          {o.opportunityType} · {o.workMode} · {o.location}
                          {o.deadline ? ` · Closes ${o.deadline}` : ""}
                          {o.postedByGradYear ? ` · Posted by Class of ${o.postedByGradYear}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-4 shrink-0">
                        {o.referralAvailable && (
                          <span className="font-mono text-[10px] uppercase tracking-[0.1em] bg-[#84CC3D] text-[#070707] px-2 py-0.5">
                            Referral Available
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => setExpandedOppId(isExpanded ? null : o.id)}
                          data-cursor="button"
                          className="nd-tactile nd-tactile-light nd-tactile-sm font-mono text-[10px] uppercase tracking-[0.12em] px-3 py-1.5"
                        >
                          {isExpanded ? "Hide Details" : "Role Preview"}
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="bg-white border border-black/15 p-5 space-y-3">
                        {o.description && (
                          <p className="text-sm text-black/75 leading-relaxed">{o.description}</p>
                        )}
                        <div className="flex flex-wrap gap-4 text-xs font-mono uppercase">
                          {o.applyUrl && (
                            <a
                              href={o.applyUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#F02B42] underline"
                            >
                              External Role Link ↗
                            </a>
                          )}
                          <Link
                            href={
                              user
                                ? userIsAlumni
                                  ? "/alumni/opportunities"
                                  : "/dashboard/alumni"
                                : "/login?next=/dashboard/alumni"
                            }
                            className="text-black underline"
                          >
                            {user
                              ? userIsAlumni
                                ? "Manage on Alumni Jobs Board →"
                                : "Express Interest in Student Portal →"
                              : "Student Sign In to Express Interest →"}
                          </Link>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* ── External Partner / Industry Form (#070707) ─────────── */}
      <section id="partner" className="relative bg-[#070707] text-white overflow-hidden">
        <FilmGrainOverlay opacity={0.55} />
        <LinedGrid dark />

        <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10 py-16 sm:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-5 space-y-5">
            <p className="nd-label text-[10px] text-[#3EA898]">FOR COMPANIES &amp; ALUMNI</p>
            <h2 className="font-display font-medium text-3xl sm:text-4xl tracking-[-0.035em] leading-[1.02]">
              Recruit UI IPE Engineers or Reconnect With Your Class.
            </h2>
            <p className="text-sm text-white/60 leading-relaxed">
              Hiring for SIWES internships, graduate trainee cohorts, technical workshops, or returning from earlier graduating classes? Write directly to the department alumni &amp; industry desk.
            </p>
            <div className="pt-3 hidden sm:block">
              <Alumni3DIcon kind="network" size={96} highlight="crimson" />
            </div>
          </div>

          <form
            onSubmit={handleInquiry}
            className="lg:col-span-7 nd-depth nd-depth-teal bg-white/[0.03] p-6 sm:p-9 space-y-6"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div className="nd-corner-tri nd-focus-line border-b border-white/25">
                <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-white/45 mb-1">
                  YOUR NAME
                </label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-transparent py-2.5 text-sm text-white outline-none"
                />
              </div>
              <div className="nd-corner-tri nd-focus-line border-b border-white/25">
                <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-white/45 mb-1">
                  ORGANIZATION OR CLASS YEAR
                </label>
                <input
                  required
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  className="w-full bg-transparent py-2.5 text-sm text-white outline-none"
                />
              </div>
              <div className="nd-corner-tri nd-focus-line border-b border-white/25">
                <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-white/45 mb-1">
                  EMAIL ADDRESS
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-transparent py-2.5 text-sm text-white outline-none"
                />
              </div>
              <div className="nd-focus-line border-b border-white/25">
                <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-white/45 mb-1">
                  INQUIRY TRACK
                </label>
                <select
                  value={inquiryType}
                  onChange={(e) => setInquiryType(e.target.value as typeof inquiryType)}
                  className="w-full bg-[#070707] py-2.5 text-sm text-white outline-none"
                >
                  <option value="Hire UI IPE Graduates">Hire UI IPE Graduates</option>
                  <option value="SIWES / Internship Slots">SIWES / Internship Slots</option>
                  <option value="Sponsor Cohort or Event">Sponsor Cohort or Event</option>
                  <option value="Alumni Re-connection">Alumni Re-connection</option>
                </select>
              </div>
            </div>

            <div className="nd-focus-line border-b border-white/25">
              <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-white/45 mb-1.5">
                BRIEF MESSAGE
              </label>
              <textarea
                required
                rows={4}
                minLength={15}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Tell us about roles, SIWES slots, sponsorship, or your graduation class..."
                className="w-full bg-transparent py-2 text-sm text-white outline-none resize-none"
              />
            </div>

            <button
              type="submit"
              disabled={
                sending ||
                name.trim().length < 2 ||
                organization.trim().length < 2 ||
                !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
                message.trim().length < 15
              }
              data-cursor="button"
              className="nd-tactile nd-tactile-teal nd-roll-trigger inline-flex items-center justify-between gap-6 px-7 py-4"
            >
              <RollingText
                text={sending ? "SENDING..." : "SEND TO SECRETARIAT"}
                className="nd-label text-[11px]"
              />
              <span aria-hidden="true">→</span>
            </button>
          </form>
        </div>
      </section>

      <LandingFooter />
    </div>
  );
}
