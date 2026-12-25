"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { withAuth } from "@/lib/withAuth";
import { useAuth } from "@/context/AuthContext";
import { usePermissions } from "@/context/PermissionsContext";
import { getApiUrl } from "@/lib/api";
import { toast } from "sonner";
import { useRouter, useSearchParams } from "next/navigation";
import { GearSpinner } from "@/components/ui/GearSpinner";
import {
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
} from "@/components/landing/MotionPrimitives";
import { TextReveal } from "@/components/landing/TextReveal";
import { TACTILE_DARK } from "@/components/student/StudentPrimitives";

type Tab = "overview" | "deadlines" | "polls" | "updates";

interface CohortOverview {
  level: string;
  totalCohortCount: number;
  eligibleMemberCount: number;
  activeDeadlines: number;
  activePolls: number;
  updates: number;
}

interface Deadline {
  id: string;
  title: string;
  course: string;
  description: string;
  dueDate: string | null;
  createdByName: string;
  createdAt: string;
}

interface PollOption {
  text: string;
  voteCount: number;
}

interface Poll {
  id: string;
  question: string;
  options: PollOption[];
  totalVotes: number;
  eligibleMembers: number;
  memberVotes: number;
  turnoutPercentage: number;
  userVote: number | null;
  isActive: boolean;
  createdByName: string;
  createdAt: string;
}

interface UpdatePost {
  id: string;
  title: string;
  content: string;
  course: string;
  lecturerName: string;
  attachmentUrl?: string;
  isPinned: boolean;
  createdByName: string;
  createdAt: string;
}

function formatDate(d: string | Date | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" });
}

function timeAgo(d: string | Date | null | undefined): string {
  if (!d) return "";
  const then = typeof d === "string" ? new Date(d).getTime() : d.getTime();
  const diff = Date.now() - then;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function CohortPortalInner() {
  const { getAccessToken } = useAuth();
  const { hasPermission } = usePermissions();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [tab, setTab] = useState<Tab>("overview");
  const [level, setLevel] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = searchParams.get("tab");
    if (t === "notes") setTab("updates");
    else if (t === "overview" || t === "deadlines" || t === "polls" || t === "updates") setTab(t);
  }, [searchParams]);

  const [overview, setOverview] = useState<CohortOverview | null>(null);
  const [deadlines, setDeadlines] = useState<Deadline[]>([]);
  const [polls, setPolls] = useState<Poll[]>([]);
  const [updates, setUpdates] = useState<UpdatePost[]>([]);
  const isClassRepOrAssistant = hasPermission("class_rep:view_cohort") && !hasPermission("freshers:manage");

  useEffect(() => {
    if (!isClassRepOrAssistant) return;
    router.replace("/dashboard");
  }, [isClassRepOrAssistant, router]);

  const apiFetch = useCallback(
    async (path: string, options?: RequestInit) => {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/class-rep/member${path}`), {
        ...options,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...(options?.headers || {}),
        },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || `API error ${res.status}`);
      }
      return res.json();
    },
    [getAccessToken],
  );

  const loadOverview = useCallback(async () => {
    const data = await apiFetch("/overview");
    setOverview(data);
    setLevel(data.level || "");
  }, [apiFetch]);

  const loadDeadlines = useCallback(async () => {
    const data = await apiFetch("/deadlines");
    setDeadlines(data.deadlines || []);
    setLevel(data.level || "");
  }, [apiFetch]);

  const loadPolls = useCallback(async () => {
    const data = await apiFetch("/polls");
    setPolls(data.polls || []);
    setLevel(data.level || "");
  }, [apiFetch]);

  const loadUpdates = useCallback(async () => {
    const data = await apiFetch("/updates");
    setUpdates(data.updates || []);
    setLevel(data.level || "");
  }, [apiFetch]);

  useEffect(() => {
    if (isClassRepOrAssistant) return;
    async function init() {
      setLoading(true);
      setError(null);
      try {
        await Promise.all([loadOverview(), loadDeadlines(), loadPolls(), loadUpdates()]);
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : "Failed to load cohort portal");
      } finally {
        setLoading(false);
      }
    }
    init();
  }, [isClassRepOrAssistant, loadOverview, loadDeadlines, loadPolls, loadUpdates]);

  useEffect(() => {
    if (isClassRepOrAssistant || loading || tab !== "polls") return;
    const interval = window.setInterval(() => {
      loadPolls().catch(() => {});
    }, 20000);
    return () => window.clearInterval(interval);
  }, [isClassRepOrAssistant, loading, tab, loadPolls]);

  const votePoll = useCallback(
    async (pollId: string, optionIndex: number) => {
      if (isClassRepOrAssistant) return;
      try {
        await apiFetch(`/polls/${pollId}/vote`, {
          method: "POST",
          body: JSON.stringify({ optionIndex }),
        });
        await loadPolls();
        toast.success("Vote recorded.");
      } catch {
        toast.error("Failed to cast vote.");
      }
    },
    [apiFetch, isClassRepOrAssistant, loadPolls],
  );

  if (isClassRepOrAssistant) return null;

  if (loading) {
    return (
      <main id="main-content" className="min-h-screen bg-[#F2F2F2] flex items-center justify-center p-6">
        <div className="bg-white border-2 border-[#070707] p-8 flex items-center gap-3">
          <GearSpinner size={22} className="text-[#070707]" label="Loading cohort portal" />
          <p className="font-mono text-xs font-bold uppercase text-[#070707]">Loading cohort portal…</p>
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main id="main-content" className="min-h-screen bg-[#F2F2F2] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border-2 border-[#F02B42] p-8 space-y-2">
          <span className="px-2 py-0.5 bg-[#F02B42] text-white font-mono text-[10px] font-bold uppercase">Error</span>
          <h2 className="font-display font-bold text-xl text-[#070707]">Unable to load Cohort Portal</h2>
          <p className="text-sm text-black/65">{error}</p>
        </div>
      </main>
    );
  }

  return (
    <main id="main-content" className="min-h-screen bg-[#F2F2F2] text-[#070707]">
      {/* ══════════════════════ FULL-VIEWPORT INITIAL FOLD: CENTERED HERO + 4-TILE STRIP ══════════════════════ */}
      <div className="flex flex-col min-h-[calc(100svh-44px)]">
        <section className="relative flex-1 flex flex-col justify-center bg-[#070707] text-white border-b border-white/[0.12] overflow-x-clip">
          <HeroToroidalVortexCanvas variant="hero" />
          <FilmGrainOverlay opacity={0.48} />
          <LinedGrid dark withTicks />

          <div className="relative z-10 mx-auto w-full max-w-[1440px] px-4 sm:px-8 lg:px-10 py-14 sm:py-20">
            <div className="max-w-3xl mx-auto flex flex-col items-center text-center space-y-4">
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/45">
                Cohort Portal · Class Updates
              </span>

              <TextReveal
                as="h1"
                trigger="onAppear"
                duration={140}
                pause={0}
                delay={0}
                text={`${level || "Your Cohort"}.`}
                revealColor="#3EA898"
                revealColor2="#FFFFFF"
                beforeColor="rgba(255,255,255,0.14)"
                afterColor="#FFFFFF"
                className="font-display font-normal tracking-[-0.035em] text-4xl sm:text-5xl lg:text-6xl leading-[1.02] text-white"
              />

              <p className="text-sm sm:text-base text-white/65 max-w-lg leading-relaxed">
                Track class deadlines, vote in live polls, and read notes shared by your rep.
              </p>

              {/* Labeled view switch */}
              <div className="flex flex-col items-center gap-1.5 pt-4 w-full">
                <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-white/45">
                  Switch View
                </span>
                <div
                  role="tablist"
                  aria-label="Cohort sections"
                  className="grid grid-cols-2 sm:inline-flex max-w-full border border-white/20 bg-white/[0.04] p-0.5"
                >
                  {[
                    { key: "overview" as const, label: "Overview", bg: "#FFFFFF", ink: "#070707" },
                    { key: "deadlines" as const, label: `Deadlines (${deadlines.length})`, bg: "#E0B434", ink: "#070707" },
                    { key: "polls" as const, label: `Polls (${polls.length})`, bg: "#F02B42", ink: "#FFFFFF" },
                    { key: "updates" as const, label: `Updates (${updates.length})`, bg: "#3EA898", ink: "#070707" },
                  ].map((item) => {
                    const active = tab === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setTab(item.key)}
                        className="px-3 sm:px-4 py-2 text-[11px] sm:text-xs font-bold whitespace-nowrap transition-colors"
                        style={{
                          backgroundColor: active ? item.bg : "transparent",
                          color: active ? item.ink : "rgba(255,255,255,0.75)",
                        }}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Full-width 4-tile signal strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-[#070707]">
          {[
            { label: "Cohort Size", value: String(overview?.totalCohortCount ?? 0), bg: "#3EA898", ink: "#070707" },
            { label: "Eligible Members", value: String(overview?.eligibleMemberCount ?? 0), bg: "#8E74D1", ink: "#FFFFFF" },
            { label: "Deadlines", value: String(overview?.activeDeadlines ?? deadlines.length), bg: "#E0B434", ink: "#070707" },
            { label: "Open Polls", value: String(overview?.activePolls ?? 0), bg: "#F02B42", ink: "#FFFFFF" },
          ].map((tile) => (
            <div
              key={tile.label}
              className="px-4 sm:px-7 py-4 sm:py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-3 border-black/15 border-r [&:nth-child(2n)]:border-r-0 lg:[&:nth-child(2n)]:border-r lg:last:border-r-0 border-b lg:border-b-0 [&:nth-last-child(-n+2)]:border-b-0 min-w-0"
              style={{ backgroundColor: tile.bg, color: tile.ink }}
            >
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-85">
                {tile.label}
              </span>
              <span className="font-display font-bold text-lg sm:text-2xl leading-none truncate">
                {tile.value}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* ── Main Content Canvas ── */}
      <section className="relative overflow-x-clip">
        <LinedGrid withTicks />
        <div className="relative z-10 max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-10 py-8 sm:py-12 space-y-6">
          {/* OVERVIEW */}
          {tab === "overview" && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <button
                type="button"
                onClick={() => setTab("deadlines")}
                className="text-left bg-white border-2 border-[#070707] border-t-4 border-t-[#E0B434] p-6 space-y-2 hover:bg-[#FAFAFA] transition-colors"
              >
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#6E5409]">Upcoming</span>
                <p className="font-display font-bold text-3xl text-[#070707]">{deadlines.length}</p>
                <p className="text-xs text-black/60">Class deadlines posted for your set →</p>
              </button>
              <button
                type="button"
                onClick={() => setTab("polls")}
                className="text-left bg-white border-2 border-[#070707] border-t-4 border-t-[#F02B42] p-6 space-y-2 hover:bg-[#FAFAFA] transition-colors"
              >
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#B8192C]">Live Voting</span>
                <p className="font-display font-bold text-3xl text-[#070707]">{polls.filter((p) => p.isActive).length}</p>
                <p className="text-xs text-black/60">Open polls awaiting your vote →</p>
              </button>
              <button
                type="button"
                onClick={() => setTab("updates")}
                className="text-left bg-white border-2 border-[#070707] border-t-4 border-t-[#3EA898] p-6 space-y-2 hover:bg-[#FAFAFA] transition-colors"
              >
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#15574D]">Class Notes</span>
                <p className="font-display font-bold text-3xl text-[#070707]">{updates.length}</p>
                <p className="text-xs text-black/60">Updates &amp; attachments from your rep →</p>
              </button>
            </div>
          )}

          {/* DEADLINES */}
          {tab === "deadlines" && (
            <div className="space-y-4">
              {deadlines.length === 0 ? (
                <div className="bg-[#0B0B0B] text-white border-2 border-[#070707] p-10 text-center space-y-2">
                  <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#84CC3D]">All Clear</span>
                  <p className="font-display font-bold text-xl">No deadlines posted yet</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {deadlines.map((d) => (
                    <article
                      key={d.id}
                      className="bg-white border-2 border-[#070707] border-t-4 border-t-[#E0B434] p-5 sm:p-6 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-2 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {d.course ? (
                            <span className="px-2 py-0.5 bg-[#0B0B0B] text-white font-mono text-[9px] font-bold uppercase">
                              {d.course}
                            </span>
                          ) : (
                            <span />
                          )}
                          {d.dueDate && (
                            <span className="px-2 py-0.5 bg-[#F02B42] text-white font-mono text-[9px] font-bold uppercase">
                              Due {formatDate(d.dueDate)}
                            </span>
                          )}
                        </div>
                        <h3 className="font-display font-bold text-xl text-[#070707] break-words">{d.title}</h3>
                        {d.description && <p className="text-xs sm:text-sm text-black/70 leading-relaxed break-words">{d.description}</p>}
                      </div>
                      <p className="font-mono text-[10px] text-black/45 uppercase pt-3 border-t border-black/10">
                        {d.createdByName} · {timeAgo(d.createdAt)}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* POLLS */}
          {tab === "polls" && (
            <div className="space-y-4">
              {polls.length === 0 ? (
                <div className="bg-[#0B0B0B] text-white border-2 border-[#070707] p-10 text-center space-y-2">
                  <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#F02B42]">No Polls</span>
                  <p className="font-display font-bold text-xl">No class polls right now</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  {polls.map((poll) => (
                    <article
                      key={poll.id}
                      className={`border-2 border-[#070707] border-t-4 p-5 sm:p-6 space-y-4 ${
                        poll.isActive ? "bg-white border-t-[#F02B42]" : "bg-[#FAFAFA] border-t-black/30"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="font-display font-bold text-lg sm:text-xl text-[#070707] break-words">
                          {poll.question}
                        </h3>
                        <span
                          className={`px-2 py-0.5 font-mono text-[9px] font-bold uppercase shrink-0 ${
                            poll.isActive ? "bg-[#84CC3D] text-[#070707]" : "bg-black/15 text-black/60"
                          }`}
                        >
                          {poll.isActive ? "Open" : "Closed"}
                        </span>
                      </div>

                      <div className="space-y-2">
                        {poll.options.map((option, idx) => {
                          const pct = poll.totalVotes > 0 ? Math.round((option.voteCount / poll.totalVotes) * 100) : 0;
                          const isSelected = poll.userVote === idx;
                          return (
                            <button
                              key={`${poll.id}-${idx}`}
                              type="button"
                              onClick={() => poll.isActive && votePoll(poll.id, idx)}
                              disabled={!poll.isActive}
                              className={`relative w-full overflow-hidden border-2 px-4 py-2.5 text-left text-xs sm:text-sm font-bold transition-colors ${
                                isSelected ? "border-[#070707]" : "border-black/20 hover:border-[#070707]"
                              } ${poll.isActive ? "cursor-pointer" : "cursor-default"}`}
                            >
                              <span
                                className="absolute inset-y-0 left-0 transition-all duration-300"
                                style={{
                                  width: `${pct}%`,
                                  backgroundColor: isSelected ? "rgba(132, 204, 61, 0.35)" : "rgba(7, 7, 7, 0.06)",
                                }}
                              />
                              <span className="relative flex items-center justify-between gap-3">
                                <span className="break-words">{isSelected ? "✓ " : ""}{option.text}</span>
                                <span className="font-mono text-[11px] text-black/65 shrink-0">
                                  {pct}% ({option.voteCount})
                                </span>
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      <p className="font-mono text-[10px] text-black/50 uppercase pt-2 border-t border-black/10">
                        {poll.totalVotes} {poll.totalVotes === 1 ? "vote" : "votes"} · Turnout {poll.memberVotes}/{poll.eligibleMembers} ({poll.turnoutPercentage}%) · {timeAgo(poll.createdAt)}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* UPDATES */}
          {tab === "updates" && (
            <div className="space-y-4">
              {updates.length === 0 ? (
                <div className="bg-[#0B0B0B] text-white border-2 border-[#070707] p-10 text-center space-y-2">
                  <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#3EA898]">No Updates</span>
                  <p className="font-display font-bold text-xl">No class updates yet</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4">
                  {updates.map((u) => (
                    <article
                      key={u.id}
                      className={`bg-white border-2 border-[#070707] border-t-4 p-5 sm:p-6 space-y-3 ${
                        u.isPinned ? "border-t-[#E0B434]" : "border-t-[#3EA898]"
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        {u.isPinned && (
                          <span className="px-2 py-0.5 bg-[#E0B434] text-[#070707] font-mono text-[9px] font-bold uppercase">
                            Pinned
                          </span>
                        )}
                        <h3 className="font-display font-bold text-xl text-[#070707] break-words">{u.title}</h3>
                      </div>
                      {(u.course || u.lecturerName) && (
                        <p className="font-mono text-[10px] font-bold uppercase text-[#15574D]">
                          {[u.course, u.lecturerName].filter(Boolean).join(" · ")}
                        </p>
                      )}
                      <p className="text-sm text-black/80 whitespace-pre-wrap break-words leading-relaxed">{u.content}</p>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-black/10">
                        <span className="font-mono text-[10px] text-black/50 uppercase">
                          By {u.createdByName} · {timeAgo(u.createdAt)}
                        </span>
                        {u.attachmentUrl && (
                          <a
                            href={u.attachmentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`${TACTILE_DARK} px-4 py-2 text-[11px] font-bold`}
                          >
                            View Attachment ↗
                          </a>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}

function CohortPortalPage() {
  return (
    <Suspense
      fallback={
        <main id="main-content" className="min-h-screen bg-[#F2F2F2] flex items-center justify-center p-6">
          <div className="bg-white border-2 border-[#070707] p-8 flex items-center gap-3">
            <GearSpinner size={22} className="text-[#070707]" label="Loading cohort portal" />
            <p className="font-mono text-xs font-bold uppercase text-[#070707]">Loading cohort portal…</p>
          </div>
        </main>
      }
    >
      <CohortPortalInner />
    </Suspense>
  );
}

export default withAuth(CohortPortalPage);
