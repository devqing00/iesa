"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "@/context/AuthContext";
import Link from "next/link";
import { toast } from "sonner";
import {
  listTeams,
  getTeam,
  createTeam,
  joinTeam,
  leaveTeam,
  createSubmission,
  listTeamSubmissions,
  submitIteration,
  getMyIepodProfile,
  PHASE_LABELS,
  TEAM_STATUS_STYLES,
} from "@/lib/api";
import type {
  IepodTeam,
  IepodSubmission,
  MyIepodProfile,
  IepodTeamStatus,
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
  TACTILE_TEAL,
  TACTILE_CRIMSON,
} from "@/components/student/StudentPrimitives";

type Tab = "browse" | "my-team" | "submissions";

const SIGNAL = {
  crimson: "#F02B42",
  teal: "#3EA898",
  lavender: "#8E74D1",
  sunny: "#E0B434",
  lime: "#84CC3D",
  obsidian: "#070707",
} as const;

const INPUT_CLS =
  "w-full bg-white border-2 border-[#070707] px-3.5 py-2.5 text-sm font-medium text-[#070707] placeholder:text-black/40 focus:outline-none focus:border-[#F02B42] transition-colors";

const SUB_BADGE: Record<string, { label: string; bg: string; color: string }> = {
  draft: { label: "Draft", bg: "#E5E5E5", color: SIGNAL.obsidian },
  submitted: { label: "Submitted", bg: SIGNAL.sunny, color: SIGNAL.obsidian },
  reviewed: { label: "Reviewed", bg: SIGNAL.teal, color: SIGNAL.obsidian },
  approved: { label: "Approved", bg: SIGNAL.lime, color: SIGNAL.obsidian },
  rejected: { label: "Needs Revision", bg: SIGNAL.crimson, color: "#FFFFFF" },
};

const TABS: { key: Tab; label: string }[] = [
  { key: "browse", label: "Browse Teams" },
  { key: "my-team", label: "My Team" },
  { key: "submissions", label: "Submissions" },
];

export default function TeamPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>("browse");
  const [profile, setProfile] = useState<MyIepodProfile | null>(null);
  const [teams, setTeams] = useState<IepodTeam[]>([]);
  const [myTeam, setMyTeam] = useState<IepodTeam | null>(null);
  const [submissions, setSubmissions] = useState<IepodSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [teamName, setTeamName] = useState("");
  const [problemStatement, setProblemStatement] = useState("");
  const [maxMembers, setMaxMembers] = useState(5);
  const [creatingTeam, setCreatingTeam] = useState(false);

  const [showSubForm, setShowSubForm] = useState(false);
  const [subTitle, setSubTitle] = useState("");
  const [subDescription, setSubDescription] = useState("");
  const [subProcessLog, setSubProcessLog] = useState("");
  const [submittingSub, setSubmittingSub] = useState(false);

  const [joiningTeamId, setJoiningTeamId] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const teamUnlocked = profile?.registration?.phase === "pitch";

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchData = useCallback(async () => {
    try {
      const profileData = await getMyIepodProfile();
      if (!mountedRef.current) return;
      setProfile(profileData);

      const unlocked = profileData?.registration?.phase === "pitch";
      if (!unlocked) {
        setTeams([]);
        setMyTeam(null);
        setSubmissions([]);
        setTab("browse");
        return;
      }

      const teamsRes = await listTeams({
        status: statusFilter || undefined,
        search: debouncedSearch || undefined,
      });
      if (!mountedRef.current) return;
      setTeams(teamsRes.teams);

      if (profileData.team) {
        setMyTeam(profileData.team);
        setTab((prev) => (prev === "browse" ? "my-team" : prev));
        try {
          const subs = await listTeamSubmissions(profileData.team._id);
          if (mountedRef.current) setSubmissions(subs);
        } catch {
          if (mountedRef.current) setSubmissions([]);
        }
      }
    } catch {
      if (mountedRef.current) toast.error("Failed to load team data");
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [statusFilter, debouncedSearch]);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => setDebouncedSearch(searchTerm), 350);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [searchTerm]);

  useEffect(() => {
    if (user) void fetchData();
  }, [user, fetchData]);

  const isCreateValid = teamName.trim().length > 0 && problemStatement.trim().length > 0;
  const isSubValid =
    subTitle.trim().length > 0 &&
    subDescription.trim().length > 0 &&
    subProcessLog.trim().length > 0;

  async function handleCreateTeam(e: React.FormEvent) {
    e.preventDefault();
    if (!isCreateValid || creatingTeam) return;
    setCreatingTeam(true);
    try {
      const team = await createTeam({
        name: teamName.trim(),
        problemStatement: problemStatement.trim(),
        maxMembers,
      });
      setMyTeam(team);
      setShowCreateForm(false);
      setTeamName("");
      setProblemStatement("");
      setMaxMembers(5);
      toast.success("Team created! +15 points");
      setTab("my-team");
      await fetchData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to create team");
    } finally {
      setCreatingTeam(false);
    }
  }

  async function handleJoinTeam(teamId: string) {
    setJoiningTeamId(teamId);
    try {
      const res = await joinTeam(teamId);
      toast.success(res.message);
      const team = await getTeam(teamId);
      setMyTeam(team);
      setTab("my-team");
      await fetchData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to join team");
    } finally {
      setJoiningTeamId(null);
    }
  }

  async function handleLeaveTeam() {
    if (!myTeam || leaving) return;
    setLeaving(true);
    try {
      const res = await leaveTeam(myTeam._id);
      toast.success(res.message);
      setMyTeam(null);
      setConfirmLeave(false);
      setTab("browse");
      await fetchData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to leave team");
    } finally {
      setLeaving(false);
    }
  }

  async function handleCreateSubmission(e: React.FormEvent) {
    e.preventDefault();
    if (!myTeam || !isSubValid || submittingSub) return;
    setSubmittingSub(true);
    try {
      const sub = await createSubmission(myTeam._id, {
        title: subTitle.trim(),
        description: subDescription.trim(),
        processLog: subProcessLog.trim(),
        iterationNumber: submissions.length + 1,
      });
      setSubmissions([sub, ...submissions]);
      setShowSubForm(false);
      setSubTitle("");
      setSubDescription("");
      setSubProcessLog("");
      toast.success("Submission draft created");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to create submission");
    } finally {
      setSubmittingSub(false);
    }
  }

  async function handleSubmitIteration(subId: string) {
    try {
      const res = await submitIteration(subId);
      toast.success(res.message);
      if (myTeam) {
        const subs = await listTeamSubmissions(myTeam._id);
        setSubmissions(subs);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to submit");
    }
  }

  const hasTeam = Boolean(myTeam);
  const isLeader = myTeam?.leaderId === user?.id;

  if (loading) {
    return (
      <main id="main-content" className="min-h-screen bg-[#F2F2F2] flex flex-col items-center justify-center gap-4 p-6">
        <GearSpinner size={68} className="text-[#070707]" accentColor={SIGNAL.crimson} label="Loading teams" />
        <span className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-black/60">
          Loading Hackathon Teams…
        </span>
      </main>
    );
  }

  return (
    <main id="main-content" className="min-h-screen bg-[#F2F2F2] text-[#070707]">
      {/* Hero */}
      <section className="relative bg-[#070707] text-white border-b-2 border-[#070707] overflow-x-clip">
        <HeroToroidalVortexCanvas variant="hero" />
        <FilmGrainOverlay opacity={0.48} />
        <LinedGrid dark withTicks />

        <div className="relative z-10 mx-auto w-full min-w-0 max-w-6xl px-4 sm:px-6 lg:px-8 py-12 sm:py-16 overflow-hidden">
          <Link
            href="/dashboard/iepod"
            className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-white/65 hover:text-white mb-5 transition-colors"
          >
            ← Back to IEPOD
          </Link>
          <div className="w-full min-w-0 flex flex-col items-center text-center space-y-3">
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/45">
              IEPOD · Phase 3 · Pitch Your Process
            </span>
            <TextReveal
              as="h1"
              trigger="onAppear"
              duration={140}
              pause={0}
              delay={0}
              text="Hackathon Teams."
              revealColor={SIGNAL.crimson}
              revealColor2="#FFFFFF"
              beforeColor="rgba(255,255,255,0.14)"
              afterColor="#FFFFFF"
              className="font-display font-normal tracking-[-0.035em] text-3xl sm:text-5xl leading-[1.05] text-white max-w-full break-words"
            />
            <p className="text-sm sm:text-base text-white/65 max-w-xl">
              Form or join a squad, collaborate on your pitch, and submit iteration logs.
            </p>
            {teamUnlocked && (
              <StickyPortalTabs
                tabs={TABS}
                activeTab={tab}
                onChange={(next) => {
                  if (!hasTeam && next !== "browse") {
                    toast.info("Join or create a team first");
                    return;
                  }
                  setTab(next);
                }}
                accentColor={SIGNAL.crimson}
              />
            )}
          </div>
        </div>
      </section>

      <div className="mx-auto w-full max-w-6xl min-h-[70vh] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
        {!teamUnlocked && (
          <section className="bg-white border-2 border-[#070707] border-t-4 border-t-[#E0B434] p-8 text-center space-y-3">
            <span
              className="inline-block font-mono text-[10px] font-bold uppercase px-2.5 py-0.5"
              style={{ backgroundColor: SIGNAL.sunny, color: SIGNAL.obsidian }}
            >
              Locked
            </span>
            <h2 className="font-display font-bold text-2xl">Opens in Phase 3</h2>
            <p className="text-sm text-black/65 max-w-md mx-auto">
              Team formation and submissions unlock in Pitch Your Process. Current phase:{" "}
              <strong>{PHASE_LABELS[(profile?.registration?.phase || "stimulate") as "stimulate" | "carve" | "pitch"]}</strong>.
            </p>
            <div className="pt-2">
              <Link href="/dashboard/iepod" className={`${TACTILE_DARK} px-5 py-2.5 font-mono text-xs font-bold uppercase`}>
                Back to IEPOD Hub
              </Link>
            </div>
          </section>
        )}

        {teamUnlocked && tab === "browse" && (
          <div className="space-y-5">
            {/* Unified tactile toolbar rail */}
            <div className="flex flex-col sm:flex-row sm:items-stretch gap-2 sm:gap-0">
              <div className="nd-tactile nd-tactile-light nd-tactile-static nd-tactile-join-left flex-1 flex items-center px-3.5 py-2 focus-within:border-[#F02B42]">
                <input
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search teams…"
                  className="w-full bg-transparent text-sm font-medium text-[#070707] placeholder:text-black/40 focus:outline-none"
                />
              </div>
              <div className={`nd-tactile nd-tactile-light nd-tactile-static ${!hasTeam ? "nd-tactile-join-mid" : "nd-tactile-join-right"} flex items-center px-2`}>
                <select
                  aria-label="Filter teams by status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="bg-transparent text-xs font-mono font-bold uppercase text-[#070707] px-2 py-2 focus:outline-none"
                >
                  <option value="">All Status</option>
                  {(Object.keys(TEAM_STATUS_STYLES) as IepodTeamStatus[]).map((s) => (
                    <option key={s} value={s}>
                      {TEAM_STATUS_STYLES[s].label}
                    </option>
                  ))}
                </select>
              </div>
              {!hasTeam && (
                <button
                  onClick={() => setShowCreateForm((v) => !v)}
                  className={`${showCreateForm ? TACTILE_LIGHT : TACTILE_LIME} nd-tactile-join-right px-5 py-2 font-mono text-xs font-bold uppercase whitespace-nowrap`}
                >
                  {showCreateForm ? "Cancel" : "+ Create Team"}
                </button>
              )}
            </div>

            {showCreateForm && (
              <form
                onSubmit={handleCreateTeam}
                className="bg-white border-2 border-[#070707] border-t-4 border-t-[#84CC3D] p-6 space-y-4"
              >
                <h3 className="font-display font-bold text-xl">Create a Team</h3>
                <div className="grid sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2 space-y-1">
                    <label className="font-mono text-[10px] font-bold uppercase text-black/55 block">
                      Team Name *
                    </label>
                    <input
                      value={teamName}
                      onChange={(e) => setTeamName(e.target.value)}
                      maxLength={100}
                      placeholder="e.g., Circuit Breakers"
                      className={INPUT_CLS}
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="team-max-members" className="font-mono text-[10px] font-bold uppercase text-black/55 block">
                      Max Members (2–8)
                    </label>
                    <input
                      id="team-max-members"
                      type="number"
                      min={2}
                      max={8}
                      value={maxMembers}
                      onChange={(e) => setMaxMembers(Number(e.target.value))}
                      className={INPUT_CLS}
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="font-mono text-[10px] font-bold uppercase text-black/55 block">
                    Problem Statement *
                  </label>
                  <textarea
                    value={problemStatement}
                    onChange={(e) => setProblemStatement(e.target.value)}
                    rows={3}
                    maxLength={2000}
                    placeholder="What problem will your team tackle?"
                    className={`${INPUT_CLS} resize-none`}
                  />
                </div>
                <button
                  type="submit"
                  disabled={!isCreateValid || creatingTeam}
                  className={`${TACTILE_DARK} px-6 py-2.5 font-mono text-xs font-bold uppercase disabled:opacity-40`}
                >
                  {creatingTeam ? "Creating…" : "Create Team"}
                </button>
              </form>
            )}

            <div className="grid md:grid-cols-2 gap-4">
              {teams.map((t) => {
                const isFull = t.members.length >= t.maxMembers;
                return (
                  <article
                    key={t._id}
                    className="bg-white border-2 border-[#070707] border-t-4 border-t-[#3EA898] p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="font-display font-bold text-lg">{t.name}</h4>
                        <span
                          className="font-mono text-[10px] font-bold uppercase px-2 py-0.5 shrink-0"
                          style={{
                            backgroundColor: t.status === "forming" ? SIGNAL.lime : SIGNAL.sunny,
                            color: SIGNAL.obsidian,
                          }}
                        >
                          {TEAM_STATUS_STYLES[t.status].label}
                        </span>
                      </div>
                      <p className="text-sm text-black/65 line-clamp-2">{t.problemStatement}</p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-3 border-t border-black/10">
                      <div className="flex items-center gap-2 font-mono text-[10px] uppercase text-black/55">
                        <span>{t.members.length}/{t.maxMembers} members</span>
                        {t.mentorName && (
                          <span
                            className="px-2 py-0.5 font-bold text-white"
                            style={{ backgroundColor: SIGNAL.lavender }}
                          >
                            Mentored
                          </span>
                        )}
                      </div>
                      {!hasTeam && t.status === "forming" && !isFull ? (
                        <button
                          onClick={() => void handleJoinTeam(t._id)}
                          disabled={joiningTeamId !== null}
                          className={`${TACTILE_TEAL} px-4 py-1.5 font-mono text-[11px] font-bold uppercase disabled:opacity-40`}
                        >
                          {joiningTeamId === t._id ? "Joining…" : "Join"}
                        </button>
                      ) : isFull && !hasTeam ? (
                        <span className="font-mono text-[10px] uppercase text-black/45">Full</span>
                      ) : null}
                    </div>
                  </article>
                );
              })}
              {teams.length === 0 && (
                <div className="md:col-span-2 bg-white border-2 border-[#070707] p-10 text-center text-sm text-black/55">
                  No teams found. Create the first one above.
                </div>
              )}
            </div>
          </div>
        )}

        {teamUnlocked && tab === "my-team" && myTeam && (
          <div className="space-y-5">
            <section
              className="border-2 border-[#070707] p-6 space-y-3 text-white"
              style={{ backgroundColor: SIGNAL.crimson }}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span className="inline-block font-mono text-[10px] font-bold uppercase px-2 py-0.5 bg-white text-[#070707] mb-2">
                    {TEAM_STATUS_STYLES[myTeam.status].label}
                  </span>
                  <h2 className="font-display font-bold text-2xl sm:text-3xl">{myTeam.name}</h2>
                </div>
                {!isLeader && (
                  <button
                    onClick={() => setConfirmLeave(true)}
                    className={`${TACTILE_LIGHT} px-4 py-2 font-mono text-[11px] font-bold uppercase`}
                  >
                    Leave Team
                  </button>
                )}
              </div>
              <p className="text-sm text-white/85 leading-relaxed">{myTeam.problemStatement}</p>
            </section>

            <section className="bg-white border-2 border-[#070707] border-t-4 border-t-[#3EA898] p-6 space-y-4">
              <h3 className="font-display font-bold text-lg">
                Members ({myTeam.members.length}/{myTeam.maxMembers})
              </h3>
              <div className="grid sm:grid-cols-2 gap-2.5">
                {myTeam.members.map((m) => (
                  <div
                    key={m.userId}
                    className="flex items-center justify-between gap-3 bg-[#F2F2F2] border border-[#070707]/15 px-4 py-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-8 h-8 flex items-center justify-center font-mono text-xs font-bold shrink-0"
                        style={{
                          backgroundColor: m.role === "leader" ? SIGNAL.lime : SIGNAL.lavender,
                          color: m.role === "leader" ? SIGNAL.obsidian : "#FFFFFF",
                        }}
                      >
                        {m.userName.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="font-bold text-sm truncate">{m.userName}</p>
                        <p className="font-mono text-[10px] uppercase text-black/50">{m.role}</p>
                      </div>
                    </div>
                    {m.userId === user?.id && (
                      <span className="font-mono text-[10px] font-bold uppercase text-black/50">You</span>
                    )}
                  </div>
                ))}
              </div>
              {myTeam.mentorName && (
                <div className="pt-3 border-t border-black/10">
                  <p className="font-mono text-[10px] font-bold uppercase text-black/45">Assigned Mentor</p>
                  <p className="font-display font-bold text-base mt-0.5">{myTeam.mentorName}</p>
                </div>
              )}
            </section>
          </div>
        )}

        {teamUnlocked && tab === "submissions" && myTeam && (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display font-bold text-xl">Submissions</h2>
              <button
                onClick={() => setShowSubForm((v) => !v)}
                className={`${showSubForm ? TACTILE_LIGHT : TACTILE_LIME} px-5 py-2 font-mono text-xs font-bold uppercase`}
              >
                {showSubForm ? "Cancel" : "+ New Iteration"}
              </button>
            </div>

            {showSubForm && (
              <form
                onSubmit={handleCreateSubmission}
                className="bg-white border-2 border-[#070707] border-t-4 border-t-[#3EA898] p-6 space-y-4"
              >
                <h3 className="font-display font-bold text-lg">New Iteration Draft</h3>
                <input
                  value={subTitle}
                  onChange={(e) => setSubTitle(e.target.value)}
                  maxLength={200}
                  placeholder="Title (e.g., Iteration 1: Research & Feasibility) *"
                  className={INPUT_CLS}
                />
                <textarea
                  value={subDescription}
                  onChange={(e) => setSubDescription(e.target.value)}
                  rows={3}
                  maxLength={3000}
                  placeholder="Describe what this iteration covers *"
                  className={`${INPUT_CLS} resize-none`}
                />
                <textarea
                  value={subProcessLog}
                  onChange={(e) => setSubProcessLog(e.target.value)}
                  rows={4}
                  maxLength={5000}
                  placeholder="Document your decisions, tests, pivots, and lessons learned *"
                  className={`${INPUT_CLS} resize-none`}
                />
                <button
                  type="submit"
                  disabled={!isSubValid || submittingSub}
                  className={`${TACTILE_DARK} px-6 py-2.5 font-mono text-xs font-bold uppercase disabled:opacity-40`}
                >
                  {submittingSub ? "Saving…" : "Save Draft"}
                </button>
              </form>
            )}

            <div className="space-y-4">
              {submissions.map((sub) => {
                const badge = SUB_BADGE[sub.status] ?? { label: sub.status, bg: "#E5E5E5", color: SIGNAL.obsidian };
                return (
                  <article
                    key={sub._id}
                    className="bg-white border-2 border-[#070707] p-6 space-y-3"
                    style={{ borderTopWidth: 4, borderTopColor: badge.bg }}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h4 className="font-display font-bold text-lg">{sub.title}</h4>
                        <p className="font-mono text-[10px] uppercase text-black/50 mt-0.5">
                          Iteration #{sub.iterationNumber} · {new Date(sub.submittedAt).toLocaleDateString()}
                        </p>
                      </div>
                      <span
                        className="font-mono text-[10px] font-bold uppercase px-2 py-0.5"
                        style={{ backgroundColor: badge.bg, color: badge.color }}
                      >
                        {badge.label}
                      </span>
                    </div>
                    <p className="text-sm text-black/75">{sub.description}</p>
                    <details className="bg-[#F2F2F2] border border-[#070707]/15 p-3">
                      <summary className="font-mono text-[11px] font-bold uppercase cursor-pointer">
                        View Process Log
                      </summary>
                      <p className="text-sm text-black/80 mt-2 whitespace-pre-wrap">{sub.processLog}</p>
                    </details>
                    {sub.feedback && (
                      <div className="bg-[#F2F2F2] border-l-4 border-[#3EA898] p-3 text-sm space-y-1">
                        <p className="font-mono text-[10px] font-bold uppercase text-black/50">
                          Reviewer Feedback
                        </p>
                        <p>{sub.feedback}</p>
                        {sub.score !== null && sub.score !== undefined && (
                          <p className="font-mono font-bold text-xs">Score: {sub.score}/100</p>
                        )}
                      </div>
                    )}
                    {sub.status === "draft" && (
                      <button
                        onClick={() => void handleSubmitIteration(sub._id)}
                        className={`${TACTILE_DARK} px-5 py-2 font-mono text-xs font-bold uppercase`}
                      >
                        Submit for Review
                      </button>
                    )}
                  </article>
                );
              })}
              {submissions.length === 0 && (
                <div className="bg-white border-2 border-[#070707] p-10 text-center text-sm text-black/55">
                  No submissions yet. Create your first iteration above.
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Leave team confirmation modal */}
      <Modal
        isOpen={confirmLeave}
        onClose={() => setConfirmLeave(false)}
        title="Leave Team?"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-black/70">
            Are you sure you want to leave <strong>{myTeam?.name}</strong>? You can join another open team afterward.
          </p>
          <div className="flex gap-0">
            <button
              onClick={() => setConfirmLeave(false)}
              className={`${TACTILE_LIGHT} nd-tactile-join-left flex-1 py-2 font-mono text-xs font-bold uppercase`}
            >
              Cancel
            </button>
            <button
              onClick={() => void handleLeaveTeam()}
              disabled={leaving}
              className={`${TACTILE_CRIMSON} nd-tactile-join-right flex-1 py-2 font-mono text-xs font-bold uppercase disabled:opacity-40`}
            >
              {leaving ? "Leaving…" : "Leave Team"}
            </button>
          </div>
        </div>
      </Modal>
    </main>
  );
}
