"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { toast } from "sonner";
import {
  createApplication,
  getMyApplications,
  fetchTeamRegistry,
  api,
} from "@/lib/api";
import type {
  TeamApplication,
  TeamRegistryEntry,
  CreateApplicationData,
} from "@/lib/api";
import { Modal } from "@/components/ui/Modal";
import { GearSpinner } from "@/components/ui/GearSpinner";
import {
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
} from "@/components/landing/MotionPrimitives";
import { TextReveal } from "@/components/landing/TextReveal";
import { StickyPortalTabs } from "@/components/student/StickyPortalTabs";
import {
  TACTILE_DARK,
  TACTILE_LIGHT,
  TACTILE_LIME,
} from "@/components/student/StudentPrimitives";

/* ─── Signal Palette & Constants ─────────────────────────── */

const SIGNAL = {
  crimson: "#F02B42",
  teal: "#3EA898",
  lavender: "#8E74D1",
  sunny: "#E0B434",
  lime: "#84CC3D",
  obsidian: "#070707",
} as const;

type Tab = "teams" | "mine";

const INPUT_CLS =
  "w-full bg-white border-2 border-[#070707] px-3.5 py-2.5 text-sm font-medium text-[#070707] placeholder:text-black/40 focus:outline-none focus:border-[#F02B42] transition-colors resize-none";

function teamAccentHex(colorKey: string): string {
  switch (colorKey) {
    case "lavender":
      return SIGNAL.lavender;
    case "coral":
      return SIGNAL.crimson;
    case "teal":
      return SIGNAL.teal;
    case "sunny":
      return SIGNAL.sunny;
    case "lime":
      return SIGNAL.lime;
    default:
      return SIGNAL.obsidian;
  }
}

function teamInkHex(colorKey: string): string {
  const hex = teamAccentHex(colorKey);
  return hex === SIGNAL.lavender || hex === SIGNAL.crimson || hex === SIGNAL.obsidian
    ? "#FFFFFF"
    : SIGNAL.obsidian;
}

function statusBadgeStyle(status: string): { bg: string; color: string; label: string } {
  switch (status) {
    case "accepted":
      return { bg: SIGNAL.teal, color: "#FFFFFF", label: "Accepted" };
    case "rejected":
      return { bg: SIGNAL.crimson, color: "#FFFFFF", label: "Rejected" };
    case "revoked":
      return { bg: "#E4E4E7", color: SIGNAL.obsidian, label: "Revoked" };
    default:
      return { bg: SIGNAL.sunny, color: SIGNAL.obsidian, label: "Pending" };
  }
}

function matchesTeamRole(position: string, slug: string): boolean {
  const pos = position.toLowerCase();
  const key = slug.toLowerCase();
  if (pos === key) return true;
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|_)${escaped}(_|$)`).test(pos);
}

/* ─── Team Icon ──────────────────────────────────────────── */

function TeamIcon({ colorKey, className = "w-5 h-5" }: { colorKey: string; className?: string }) {
  switch (colorKey) {
    case "lavender":
      return (
        <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="currentColor">
          <path fillRule="evenodd" d="M4.125 3C3.089 3 2.25 3.84 2.25 4.875V18a3 3 0 0 0 3 3h15a3 3 0 0 1-3-3V4.875C17.25 3.839 16.41 3 15.375 3H4.125ZM12 9.75a.75.75 0 0 0 0 1.5h1.5a.75.75 0 0 0 0-1.5H12Zm-.75-2.25a.75.75 0 0 1 .75-.75h1.5a.75.75 0 0 1 0 1.5H12a.75.75 0 0 1-.75-.75ZM6 12.75a.75.75 0 0 0 0 1.5h7.5a.75.75 0 0 0 0-1.5H6Zm-.75 3.75a.75.75 0 0 1 .75-.75h7.5a.75.75 0 0 1 0 1.5H6a.75.75 0 0 1-.75-.75ZM6 6.75a.75.75 0 0 0-.75.75v3c0 .414.336.75.75.75h3a.75.75 0 0 0 .75-.75v-3A.75.75 0 0 0 9 6.75H6Z" clipRule="evenodd" />
          <path d="M18.75 6.75h1.875c.621 0 1.125.504 1.125 1.125V18a1.5 1.5 0 0 1-3 0V6.75Z" />
        </svg>
      );
    case "coral":
      return (
        <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="currentColor">
          <path fillRule="evenodd" d="M20.599 1.5c-.376 0-.743.111-1.055.32l-5.08 3.385a18.747 18.747 0 0 0-3.471 2.987 10.04 10.04 0 0 1 4.815 4.815 18.748 18.748 0 0 0 2.987-3.472l3.386-5.079A1.902 1.902 0 0 0 20.599 1.5Zm-8.3 6.7a18.79 18.79 0 0 0-3.949 5.049 15.04 15.04 0 0 1-2.4-2.418A18.792 18.792 0 0 0 .96 14.834 18.05 18.05 0 0 0 5.07 19.13a18.05 18.05 0 0 0 4.297 4.11 18.792 18.792 0 0 0 4.503-5.35 15.04 15.04 0 0 1-2.418-2.4 18.79 18.79 0 0 0 5.049-3.949 10.04 10.04 0 0 0-4.202-3.341Z" clipRule="evenodd" />
        </svg>
      );
    case "teal":
      return (
        <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="currentColor">
          <path d="M19.006 3.705a.75.75 0 1 0-.512-1.41L6 6.838V3a.75.75 0 0 0-.75-.75h-1.5A.75.75 0 0 0 3 3v4.93l-1.006.365a.75.75 0 0 0 .512 1.41l16.5-6Z" />
          <path fillRule="evenodd" d="M3.019 11.114 18 5.667V9.56l4.228 1.691a.75.75 0 0 1 .458.693v8.306a.75.75 0 0 1-.75.75h-6a.75.75 0 0 1-.75-.75V17.5a.75.75 0 0 0-.75-.75h-3a.75.75 0 0 0-.75.75v2.75a.75.75 0 0 1-.75.75H3.75a.75.75 0 0 1-.75-.75v-9.136h.019Z" clipRule="evenodd" />
        </svg>
      );
    case "sunny":
      return (
        <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="currentColor">
          <path d="M16.881 4.345A23.112 23.112 0 0 1 8.25 6H7.5a5.25 5.25 0 0 0-.88 10.427 21.593 21.593 0 0 0 1.378 3.94c.464 1.004 1.674 1.32 2.582.796l.657-.379c.88-.508 1.165-1.593.772-2.468a17.116 17.116 0 0 1-.628-1.607c1.918.258 3.76.75 5.5 1.446A21.727 21.727 0 0 0 18 11.25c0-2.414-.393-4.735-1.119-6.905Z" />
        </svg>
      );
    case "lime":
      return (
        <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="currentColor">
          <path fillRule="evenodd" d="M9 4.5a.75.75 0 0 1 .721.544l.813 2.846a3.75 3.75 0 0 0 2.576 2.576l2.846.813a.75.75 0 0 1 0 1.442l-2.846.813a3.75 3.75 0 0 0-2.576 2.576l-.813 2.846a.75.75 0 0 1-1.442 0l-.813-2.846a3.75 3.75 0 0 0-2.576-2.576l-2.846-.813a.75.75 0 0 1 0-1.442l2.846-.813A3.75 3.75 0 0 0 8.466 7.89l.813-2.846A.75.75 0 0 1 9 4.5Z" clipRule="evenodd" />
        </svg>
      );
    default:
      return (
        <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="currentColor">
          <path fillRule="evenodd" d="M8.25 6.75a3.75 3.75 0 1 1 7.5 0 3.75 3.75 0 0 1-7.5 0ZM15.75 9.75a3 3 0 1 1 6 0 3 3 0 0 1-6 0ZM2.25 9.75a3 3 0 1 1 6 0 3 3 0 0 1-6 0ZM6.31 15.117A6.745 6.745 0 0 1 12 12a6.745 6.745 0 0 1 6.709 7.498.75.75 0 0 1-.372.568A12.696 12.696 0 0 1 12 21.75c-2.305 0-4.47-.612-6.337-1.684a.75.75 0 0 1-.372-.568 6.787 6.787 0 0 1 1.019-4.38Z" clipRule="evenodd" />
        </svg>
      );
  }
}

/* ─── Page Component ─────────────────────────────────────── */

export default function ApplicationsPage() {
  const [activeTab, setActiveTab] = useState<Tab>("teams");
  const [teams, setTeams] = useState<TeamRegistryEntry[]>([]);
  const [applications, setApplications] = useState<TeamApplication[]>([]);
  const [memberRoles, setMemberRoles] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Modal state
  const [selectedTeam, setSelectedTeam] = useState<TeamRegistryEntry | null>(null);
  const [motivation, setMotivation] = useState("");
  const [skills, setSkills] = useState("");
  const [subTeam, setSubTeam] = useState("");
  const [customAnswers, setCustomAnswers] = useState<Record<string, string>>({});

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchData = useCallback(async () => {
    try {
      const [teamsData, appsData] = await Promise.all([
        fetchTeamRegistry(),
        getMyApplications(),
      ]);
      if (!mountedRef.current) return;
      setTeams(teamsData);
      setApplications(appsData);
    } catch {
      // Handled by api client toast.
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  const fetchMyRoles = useCallback(async () => {
    try {
      const me = await api.get<{ _id?: string; id?: string }>("/api/v1/users/me");
      const userId = me.id || me._id || "";
      if (!userId || !mountedRef.current) return;
      const roles = await api.get<{ position: string; isActive: boolean }[]>(
        `/api/v1/roles?user_id=${userId}`,
      );
      if (!mountedRef.current) return;
      setMemberRoles(new Set(roles.filter((r) => r.isActive).map((r) => r.position)));
    } catch {
      // Non-critical role lookup.
    }
  }, []);

  useEffect(() => {
    void fetchData();
    void fetchMyRoles();
  }, [fetchData, fetchMyRoles]);

  const appliedTeams = useMemo(
    () =>
      new Set(
        applications
          .filter((a) => a.status === "pending" || a.status === "accepted")
          .map((a) => a.team),
      ),
    [applications],
  );

  const pendingCount = useMemo(
    () => applications.filter((a) => a.status === "pending").length,
    [applications],
  );
  const acceptedCount = useMemo(
    () => applications.filter((a) => a.status === "accepted").length,
    [applications],
  );
  const pastCount = useMemo(
    () => applications.filter((a) => a.status === "rejected" || a.status === "revoked").length,
    [applications],
  );

  const tabs = useMemo(
    () => [
      { key: "teams" as Tab, label: `Teams (${teams.length})` },
      { key: "mine" as Tab, label: `My Applications (${applications.length})` },
    ],
    [teams.length, applications.length],
  );

  const openApplyModal = (team: TeamRegistryEntry) => {
    setSelectedTeam(team);
    setMotivation("");
    setSkills("");
    setSubTeam("");
    setCustomAnswers({});
  };

  const isFormValid = useMemo(() => {
    if (!selectedTeam) return false;
    if (motivation.trim().length < 20) return false;
    if (selectedTeam.requiresSkills && !skills.trim()) return false;
    if (selectedTeam.subTeams && selectedTeam.subTeams.length > 0 && !subTeam) return false;
    if (selectedTeam.customQuestions && selectedTeam.customQuestions.length > 0) {
      const missingCustom = selectedTeam.customQuestions.some(
        (q) => !(customAnswers[q.key] || "").trim(),
      );
      if (missingCustom) return false;
    }
    return true;
  }, [selectedTeam, motivation, skills, subTeam, customAnswers]);

  const handleSubmit = async () => {
    if (!selectedTeam || !isFormValid || submitting) return;

    setSubmitting(true);
    try {
      const data: CreateApplicationData = {
        team: selectedTeam.slug,
        motivation: motivation.trim(),
      };
      if (skills.trim()) data.skills = skills.trim();
      if (subTeam) data.subTeam = subTeam;
      if (selectedTeam.customQuestions && selectedTeam.customQuestions.length > 0) {
        const trimmedAnswers: Record<string, string> = {};
        for (const q of selectedTeam.customQuestions) {
          trimmedAnswers[q.key] = (customAnswers[q.key] || "").trim();
        }
        data.customAnswers = trimmedAnswers;
      }

      await createApplication(data);
      if (!mountedRef.current) return;
      toast.success(`Application submitted to ${selectedTeam.label}`);
      setSelectedTeam(null);
      setActiveTab("mine");
      await fetchData();
    } catch {
      // Handled by api client toast.
    } finally {
      if (mountedRef.current) setSubmitting(false);
    }
  };

  const getTeamStatus = (teamSlug: string) => {
    const existingApp = applications.find(
      (a) => a.team === teamSlug && (a.status === "pending" || a.status === "accepted"),
    );
    const matchingRoles = Array.from(memberRoles).filter((pos) =>
      matchesTeamRole(pos, teamSlug),
    );
    const isHeadViaRole = matchingRoles.some(
      (pos) => pos.includes("head") || pos.includes("lead"),
    );
    const isMemberViaRole = matchingRoles.length > 0;
    return {
      existingApp,
      isHeadViaRole,
      isMemberViaRole,
      hasApplied: appliedTeams.has(teamSlug),
    };
  };

  if (loading) {
    return (
      <main id="main-content" className="min-h-screen bg-[#F2F2F2] flex flex-col items-center justify-center gap-4 p-6">
        <GearSpinner size={68} className="text-[#070707]" accentColor={SIGNAL.lavender} label="Loading applications" />
        <span className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-black/60">
          Loading Applications…
        </span>
      </main>
    );
  }

  return (
    <main id="main-content" className="min-h-screen bg-[#F2F2F2] text-[#070707]">
      {/* ═══ FULL-VIEWPORT HERO + 4-TILE SIGNAL STRIP ═══ */}
      <div className="flex flex-col min-h-[calc(100svh-44px)]">
        <section className="relative flex-1 flex flex-col justify-center bg-[#070707] text-white border-b border-white/[0.12] overflow-x-clip">
          <HeroToroidalVortexCanvas variant="hero" />
          <FilmGrainOverlay opacity={0.48} />
          <LinedGrid dark withTicks />

          <div className="relative z-10 mx-auto w-full min-w-0 max-w-[1440px] px-4 sm:px-8 lg:px-10 py-14 sm:py-20 overflow-hidden">
            <div className="w-full min-w-0 max-w-3xl mx-auto flex flex-col items-center text-center space-y-4">
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/45">
                IESA Teams · Recruitment
              </span>

              <TextReveal
                as="h1"
                trigger="onAppear"
                duration={140}
                pause={0}
                delay={0}
                text="Join a Team."
                revealColor={SIGNAL.lavender}
                revealColor2="#FFFFFF"
                beforeColor="rgba(255,255,255,0.14)"
                afterColor="#FFFFFF"
                className="font-display font-normal tracking-[-0.035em] text-4xl sm:text-5xl lg:text-6xl leading-[1.02] text-white"
              />

              <p className="text-sm sm:text-base text-white/65 max-w-lg leading-relaxed">
                Apply to contribute across departmental units. Applications go directly to each team head for review.
              </p>

              <StickyPortalTabs
                tabs={tabs}
                activeTab={activeTab}
                onChange={setActiveTab}
                accentColor={SIGNAL.lavender}
              />
            </div>
          </div>
        </section>

        {/* Full-width 4-tile signal strip */}
        <div className="w-full grid grid-cols-2 lg:grid-cols-4 border-b-2 border-[#070707]">
          <button
            type="button"
            onClick={() => setActiveTab("teams")}
            style={{ backgroundColor: SIGNAL.lime, color: SIGNAL.obsidian }}
            className="text-left px-5 sm:px-7 py-5 sm:py-6 border-r border-b lg:border-b-0 border-[#070707]/25 hover:brightness-95 transition-all"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-75">
              Open Teams
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {teams.length}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("mine")}
            style={{ backgroundColor: SIGNAL.sunny, color: SIGNAL.obsidian }}
            className="text-left px-5 sm:px-7 py-5 sm:py-6 lg:border-r border-b lg:border-b-0 border-[#070707]/25 hover:brightness-95 transition-all"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-75">
              Pending Review
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {pendingCount}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("mine")}
            style={{ backgroundColor: SIGNAL.teal, color: "#FFFFFF" }}
            className="text-left px-5 sm:px-7 py-5 sm:py-6 border-r border-[#070707]/25 hover:brightness-95 transition-all"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-85">
              Accepted
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {acceptedCount}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("mine")}
            style={{ backgroundColor: SIGNAL.lavender, color: "#FFFFFF" }}
            className="text-left px-5 sm:px-7 py-5 sm:py-6 hover:brightness-95 transition-all"
          >
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-85">
              Past / Closed
            </p>
            <p className="font-display font-bold text-3xl sm:text-4xl mt-1 leading-none">
              {pastCount}
            </p>
          </button>
        </div>
      </div>

      {/* ═══ MAIN WORKSPACE ═══ */}
      <div className="mx-auto w-full max-w-6xl min-h-[75vh] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
        {activeTab === "teams" && (
          <>
            {teams.length === 0 ? (
              <div className="bg-white border-2 border-[#070707] p-12 text-center space-y-1">
                <p className="font-display font-semibold text-base text-[#070707]">
                  No teams are currently open for applications
                </p>
                <p className="text-sm text-black/55">Check back later this session.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {teams.map((team) => {
                  const accent = teamAccentHex(team.colorKey);
                  const ink = teamInkHex(team.colorKey);
                  const { existingApp, isHeadViaRole, isMemberViaRole, hasApplied } =
                    getTeamStatus(team.slug);
                  const isJoined = hasApplied || isMemberViaRole;

                  const badge = isHeadViaRole
                    ? { bg: SIGNAL.lime, color: SIGNAL.obsidian, label: "Team Lead" }
                    : isMemberViaRole || existingApp?.status === "accepted"
                      ? { bg: SIGNAL.teal, color: "#FFFFFF", label: "Member" }
                      : existingApp
                        ? statusBadgeStyle(existingApp.status)
                        : null;

                  return (
                    <article
                      key={team.slug}
                      className="bg-white border-2 border-[#070707] flex flex-col justify-between"
                      style={{ borderTopWidth: 4, borderTopColor: accent }}
                    >
                      <div className="p-6 space-y-4">
                        <div className="flex items-start justify-between gap-3">
                          <div
                            className="w-11 h-11 shrink-0 border-2 border-[#070707] flex items-center justify-center"
                            style={{ backgroundColor: accent, color: ink }}
                          >
                            <TeamIcon colorKey={team.colorKey} className="w-5 h-5" />
                          </div>
                          {badge && (
                            <span
                              className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] px-2.5 py-1 border border-[#070707]"
                              style={{ backgroundColor: badge.bg, color: badge.color }}
                            >
                              {badge.label}
                            </span>
                          )}
                        </div>

                        <div className="space-y-2">
                          <h2 className="font-display font-bold text-xl text-[#070707] leading-snug">
                            {team.label}
                          </h2>
                          <p className="text-sm text-black/65 leading-relaxed">
                            {team.description}
                          </p>
                        </div>

                        {team.subTeams && team.subTeams.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {team.subTeams.map((st) => (
                              <span
                                key={st}
                                className="font-mono text-[10px] font-bold uppercase tracking-[0.06em] px-2 py-0.5 bg-[#f4f4f1] border border-[#070707]/20 text-black/65"
                              >
                                {st}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="px-6 pb-6 pt-3 border-t border-black/10">
                        {isJoined ? (
                          <p className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#1e665b]">
                            {isHeadViaRole
                              ? "You lead this team"
                              : existingApp?.status === "pending"
                                ? "Application under review"
                                : "Active team member"}
                          </p>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openApplyModal(team)}
                            className={`${TACTILE_DARK} w-full justify-center px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.1em]`}
                          >
                            Apply Now
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}

        {activeTab === "mine" && (
          <div className="space-y-4">
            {applications.length === 0 ? (
              <div className="bg-white border-2 border-[#070707] p-12 text-center space-y-4">
                <div>
                  <p className="font-display font-semibold text-lg text-[#070707]">
                    No applications yet
                  </p>
                  <p className="text-sm text-black/55 mt-1">
                    Browse open teams to submit your first application.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab("teams")}
                  className={`${TACTILE_DARK} px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.1em]`}
                >
                  Browse Teams
                </button>
              </div>
            ) : (
              applications.map((app) => {
                const matchedTeam = teams.find((t) => t.slug === app.team);
                const accent = teamAccentHex(matchedTeam?.colorKey || "obsidian");
                const ink = teamInkHex(matchedTeam?.colorKey || "obsidian");
                const badge = statusBadgeStyle(app.status);

                return (
                  <article
                    key={app.id}
                    className="bg-white border-2 border-[#070707] p-5 sm:p-6 space-y-4"
                    style={{ borderTopWidth: 4, borderTopColor: badge.bg }}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="flex items-start gap-3.5 min-w-0">
                        <div
                          className="w-10 h-10 shrink-0 border-2 border-[#070707] flex items-center justify-center"
                          style={{ backgroundColor: accent, color: ink }}
                        >
                          <TeamIcon
                            colorKey={matchedTeam?.colorKey || "obsidian"}
                            className="w-5 h-5"
                          />
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-display font-bold text-lg text-[#070707]">
                            {app.teamLabel}
                          </h3>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-black/50 mt-0.5">
                            {app.subTeam && (
                              <span style={{ color: SIGNAL.lavender }} className="font-bold">
                                {app.subTeam}
                              </span>
                            )}
                            <span>
                              Applied{" "}
                              {new Date(app.createdAt).toLocaleDateString("en-NG", {
                                day: "numeric",
                                month: "short",
                                year: "numeric",
                              })}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] px-2.5 py-1 border border-[#070707]"
                          style={{ backgroundColor: badge.bg, color: badge.color }}
                        >
                          {badge.label}
                        </span>
                        {(app.status === "rejected" || app.status === "revoked") && matchedTeam && (
                          <button
                            type="button"
                            onClick={() => openApplyModal(matchedTeam)}
                            className={`${TACTILE_LIME} px-3.5 py-1.5 font-mono text-[10px] font-bold uppercase`}
                          >
                            Re-apply
                          </button>
                        )}
                      </div>
                    </div>

                    <details className="bg-[#f4f4f1] border border-[#070707]/15 p-3.5">
                      <summary className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] cursor-pointer text-black/65">
                        View Submitted Motivation
                      </summary>
                      <p className="text-sm text-[#070707] mt-2 leading-relaxed whitespace-pre-wrap">
                        {app.motivation}
                      </p>
                    </details>

                    {app.feedback && (
                      <div
                        className="border-l-4 p-3.5 bg-[#f4f4f1] space-y-1"
                        style={{
                          borderLeftColor:
                            app.status === "rejected" ? SIGNAL.crimson : SIGNAL.teal,
                        }}
                      >
                        <div className="flex items-center gap-2">
                          <p className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-black/50">
                            Reviewer Note
                          </p>
                          {app.rejectionTag && app.status === "rejected" && (
                            <span
                              className="font-mono text-[9px] font-bold uppercase px-1.5 py-0.5 text-white"
                              style={{ backgroundColor: SIGNAL.crimson }}
                            >
                              {app.rejectionTag.replace(/_/g, " ")}
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-[#070707] italic">
                          &ldquo;{app.feedback}&rdquo;
                        </p>
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* ═══ APPLICATION MODAL (SHARED SCROLL-LOCKED MODAL) ═══ */}
      <Modal
        isOpen={Boolean(selectedTeam)}
        onClose={() => {
          if (!submitting) setSelectedTeam(null);
        }}
        title={selectedTeam ? `Apply to ${selectedTeam.label}` : ""}
        size="lg"
        footer={
          <div className="flex items-stretch">
            <button
              type="button"
              onClick={() => setSelectedTeam(null)}
              disabled={submitting}
              className={`${TACTILE_LIGHT} nd-tactile-join-left px-5 py-2.5 font-mono text-[11px] font-bold uppercase disabled:opacity-45`}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleSubmit()}
              disabled={submitting || !isFormValid}
              className={`${TACTILE_LIME} nd-tactile-join-right px-6 py-2.5 font-mono text-[11px] font-bold uppercase disabled:opacity-45`}
            >
              {submitting ? "Submitting…" : "Submit Application"}
            </button>
          </div>
        }
      >
        {selectedTeam && (
          <div className="space-y-5">
            <p className="text-sm text-black/65 border-l-2 pl-3" style={{ borderColor: teamAccentHex(selectedTeam.colorKey) }}>
              {selectedTeam.description}
            </p>

            {/* Sub-team selection */}
            {selectedTeam.subTeams && selectedTeam.subTeams.length > 0 && (
              <div className="space-y-2">
                <label className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-black/65 block">
                  Select Sub-team <span style={{ color: SIGNAL.crimson }}>*</span>
                </label>
                <div className="grid sm:grid-cols-2 gap-2">
                  {selectedTeam.subTeams.map((st) => {
                    const selected = subTeam === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setSubTeam(st)}
                        className="text-left px-3.5 py-2.5 border-2 text-xs font-semibold transition-colors"
                        style={
                          selected
                            ? {
                                backgroundColor: SIGNAL.obsidian,
                                borderColor: SIGNAL.obsidian,
                                color: "#FFFFFF",
                              }
                            : {
                                backgroundColor: "#FFFFFF",
                                borderColor: "rgba(7,7,7,0.25)",
                                color: SIGNAL.obsidian,
                              }
                        }
                      >
                        {st}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Motivation */}
            <div className="space-y-1.5">
              <label className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-black/65 block">
                Why do you want to join? <span style={{ color: SIGNAL.crimson }}>*</span>
              </label>
              <textarea
                value={motivation}
                onChange={(e) => setMotivation(e.target.value)}
                placeholder="Share what excites you about this team and how you hope to contribute..."
                rows={5}
                maxLength={1000}
                className={INPUT_CLS}
              />
              <div className="flex justify-between font-mono text-[10px]">
                <span
                  style={{
                    color:
                      motivation.length > 0 && motivation.trim().length < 20
                        ? SIGNAL.crimson
                        : "rgba(7,7,7,0.45)",
                  }}
                >
                  {motivation.length > 0 && motivation.trim().length < 20
                    ? `Minimum 20 characters (${motivation.trim().length}/20)`
                    : "Min 20 characters"}
                </span>
                <span className="text-black/45">{motivation.length}/1000</span>
              </div>
            </div>

            {/* Skills */}
            <div className="space-y-1.5">
              <label className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-black/65 block">
                Relevant Skills{" "}
                {selectedTeam.requiresSkills ? (
                  <span style={{ color: SIGNAL.crimson }}>*</span>
                ) : (
                  <span className="text-black/40 font-normal">(optional)</span>
                )}
              </label>
              <textarea
                value={skills}
                onChange={(e) => setSkills(e.target.value)}
                placeholder="e.g., writing, graphic design, video editing, event logistics..."
                rows={3}
                maxLength={500}
                className={INPUT_CLS}
              />
              <p className="font-mono text-[10px] text-black/45 text-right">
                {skills.length}/500
              </p>
            </div>

            {/* Custom questions (now strictly validated!) */}
            {selectedTeam.customQuestions && selectedTeam.customQuestions.length > 0 && (
              <div className="space-y-4 pt-2 border-t border-black/10">
                {selectedTeam.customQuestions.map((q) => (
                  <div key={q.key} className="space-y-1.5">
                    <label className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-black/65 block">
                      {q.label} <span style={{ color: SIGNAL.crimson }}>*</span>
                    </label>
                    <textarea
                      value={customAnswers[q.key] || ""}
                      onChange={(e) =>
                        setCustomAnswers((prev) => ({
                          ...prev,
                          [q.key]: e.target.value,
                        }))
                      }
                      placeholder={`Answer: ${q.label}`}
                      rows={3}
                      maxLength={500}
                      className={INPUT_CLS}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>
    </main>
  );
}
