"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { toast } from "sonner";
import { getLiveQuizLeaderboard, getLiveQuizState, getWsUrl } from "@/lib/api";
import type { LiveLeaderboardItem, LiveQuizState, LiveQuizWsPacket } from "@/lib/api";
import {
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
} from "@/components/landing/MotionPrimitives";
import { TextReveal } from "@/components/landing/TextReveal";
import {
  TACTILE_CRIMSON,
  TACTILE_LIME,
  TACTILE_TEAL,
} from "@/components/student/StudentPrimitives";

const SIGNAL = {
  crimson: "#F02B42",
  teal: "#3EA898",
  lavender: "#8E74D1",
  sunny: "#E0B434",
  lime: "#84CC3D",
  obsidian: "#070707",
} as const;

export default function SpectateLiveQuizPage() {
  const { getAccessToken } = useAuth();
  const initialCode =
    typeof window !== "undefined"
      ? (new URLSearchParams(window.location.search).get("code") || "").toUpperCase()
      : "";
  const [joinCode, setJoinCode] = useState(initialCode);
  const [activeCode, setActiveCode] = useState(initialCode);
  const [state, setState] = useState<LiveQuizState | null>(null);
  const [leaderboard, setLeaderboard] = useState<LiveLeaderboardItem[]>([]);
  const [remaining, setRemaining] = useState(0);
  const [wsStatus, setWsStatus] = useState<"connecting" | "open" | "closed">("closed");
  const [muted, setMuted] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const cancelledRef = useRef(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const previousPhaseRef = useRef<string>("waiting");
  const latestStateVersionRef = useRef(0);

  const derivePhase = useCallback((liveState: LiveQuizState | null): string => {
    if (!liveState) return "waiting";
    if (liveState.status === "ended" && liveState.finalPodiumRevealed) return "final-reveal";
    if (liveState.phase === "question_intro" || liveState.phase === "question_answering") return "question";
    if (liveState.phase === "answer_reveal") return "reveal";
    if (liveState.phase === "leaderboard_reveal") return "leaderboard";
    if (liveState.phase === "ended") return "ended";
    if (liveState.phase === "waiting") return "waiting";
    return liveState.questionPhase || liveState.status || "waiting";
  }, []);

  const getPhaseRemainingSeconds = useCallback((liveState: LiveQuizState | null): number => {
    if (!liveState) return 0;
    if (liveState.phaseEndsAt) {
      const endsAtMs = new Date(liveState.phaseEndsAt).getTime();
      if (Number.isFinite(endsAtMs)) {
        return Math.max(0, Math.floor((endsAtMs - Date.now()) / 1000));
      }
    }
    return Math.max(0, liveState.phaseRemainingSeconds ?? liveState.remainingSeconds ?? 0);
  }, []);

  const applyIncomingState = useCallback(
    (nextState: LiveQuizState) => {
      const nextVersion = Number(nextState.stateVersion ?? 0);
      if (nextVersion > 0) {
        if (nextVersion < latestStateVersionRef.current) return false;
        latestStateVersionRef.current = nextVersion;
      }
      setState(nextState);
      setRemaining(getPhaseRemainingSeconds(nextState));
      return true;
    },
    [getPhaseRemainingSeconds],
  );

  const hydrate = useCallback(
    async (code: string) => {
      const [stateRes, lbRes] = await Promise.allSettled([
        getLiveQuizState(code, { showErrorToast: false, timeout: 12000 }),
        getLiveQuizLeaderboard(code, 10, { showErrorToast: false, timeout: 12000 }),
      ]);
      if (stateRes.status === "fulfilled") applyIncomingState(stateRes.value);
      if (lbRes.status === "fulfilled") setLeaderboard(lbRes.value.items || []);
    },
    [applyIncomingState],
  );

  useEffect(() => {
    const timer = setInterval(() => {
      setRemaining(getPhaseRemainingSeconds(state));
    }, 1000);
    return () => clearInterval(timer);
  }, [state, getPhaseRemainingSeconds]);

  useEffect(() => {
    if (!activeCode || wsStatus === "open") return;
    const immediate = setTimeout(() => {
      void hydrate(activeCode);
    }, 0);
    const timer = setInterval(() => {
      void hydrate(activeCode);
    }, 2500);
    return () => {
      clearTimeout(immediate);
      clearInterval(timer);
    };
  }, [activeCode, hydrate, wsStatus]);

  useEffect(() => {
    if (!activeCode) return;
    cancelledRef.current = false;

    const connectWs = async () => {
      if (cancelledRef.current) return;
      const token = await getAccessToken();
      if (!token || cancelledRef.current) return;

      const wsUrl = getWsUrl(
        `/api/v1/iepod/quizzes/live/${encodeURIComponent(activeCode)}/ws?token=${encodeURIComponent(token)}&spectator=1`,
      );
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;
      setWsStatus("connecting");

      ws.onopen = () => {
        setWsStatus("open");
        if (heartbeatRef.current) clearInterval(heartbeatRef.current);
        heartbeatRef.current = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "ping" }));
        }, 30000);
      };

      ws.onmessage = (event) => {
        try {
          const packet = JSON.parse(event.data) as LiveQuizWsPacket;
          if (packet.type !== "live_state" || !packet.data) return;
          if (!applyIncomingState(packet.data)) return;
          if (Array.isArray(packet.data.leaderboard)) {
            setLeaderboard(packet.data.leaderboard.slice(0, 10));
          }
        } catch {
          // ignore malformed packets
        }
      };

      ws.onclose = () => {
        setWsStatus("closed");
        if (heartbeatRef.current) {
          clearInterval(heartbeatRef.current);
          heartbeatRef.current = null;
        }
        if (!cancelledRef.current) {
          reconnectRef.current = setTimeout(() => void connectWs(), 2500);
        }
      };

      ws.onerror = () => ws.close();
    };

    void connectWs();

    return () => {
      cancelledRef.current = true;
      if (reconnectRef.current) clearTimeout(reconnectRef.current);
      if (heartbeatRef.current) clearInterval(heartbeatRef.current);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
    };
  }, [activeCode, getAccessToken, applyIncomingState]);

  useEffect(() => {
    if (!state) return;
    const phase = derivePhase(state);
    if (previousPhaseRef.current === phase) return;
    previousPhaseRef.current = phase;
    if (muted) return;
    try {
      const Ctx =
        window.AudioContext ||
        (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtxRef.current) audioCtxRef.current = new Ctx();
      const ctx = audioCtxRef.current;
      if (ctx.state === "suspended") void ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = phase === "reveal" ? "triangle" : "sine";
      osc.frequency.value = phase === "question" ? 740 : phase === "leaderboard" ? 560 : 900;
      gain.gain.value = 0.0001;
      osc.connect(gain);
      gain.connect(ctx.destination);
      const now = ctx.currentTime;
      gain.gain.exponentialRampToValueAtTime(0.05, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      osc.start(now);
      osc.stop(now + 0.2);
    } catch {
      // non-blocking audio cue
    }
  }, [state, muted, derivePhase]);

  const handleWatch = async () => {
    const code = joinCode.trim().toUpperCase();
    if (!code) {
      toast.error("Enter a live code");
      return;
    }
    setActiveCode(code);
    try {
      await hydrate(code);
      toast.success(`Watching live room ${code}`);
    } catch {
      toast.error("Could not load this live room");
    }
  };

  const phase = useMemo(() => derivePhase(state), [state, derivePhase]);
  const phaseTitle =
    phase === "question"
      ? "Answer Window"
      : phase === "reveal"
        ? "Answer Breakdown"
        : phase === "leaderboard"
          ? "Leaderboard Reveal"
          : phase === "final-reveal"
            ? "Final Reveal"
            : phase;
  const topRows = useMemo(() => leaderboard.slice(0, 10), [leaderboard]);
  const podiumRows = useMemo(() => leaderboard.slice(0, 3), [leaderboard]);

  return (
    <main id="main-content" className="min-h-screen bg-[#070707] text-white relative overflow-x-clip">
      <HeroToroidalVortexCanvas variant="hero" />
      <FilmGrainOverlay opacity={0.48} />
      <LinedGrid dark withTicks />

      <div className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <Link
            href="/dashboard/iepod/quizzes"
            className="font-mono text-[11px] font-bold uppercase tracking-wider text-white/65 hover:text-white transition-colors"
          >
            ← Back to Quizzes
          </Link>
          <span
            className="font-mono text-[10px] font-bold uppercase px-2.5 py-1"
            style={{
              backgroundColor:
                wsStatus === "open" ? SIGNAL.teal : wsStatus === "connecting" ? SIGNAL.sunny : SIGNAL.crimson,
              color: wsStatus === "closed" ? "#FFFFFF" : SIGNAL.obsidian,
            }}
          >
            {wsStatus === "open" ? "Live" : wsStatus === "connecting" ? "Connecting" : "Offline"}
          </span>
        </div>

        <section className="bg-white text-[#070707] border-2 border-[#070707] border-t-4 border-t-[#8E74D1] p-5 sm:p-6 space-y-4">
          <div>
            <p className="font-mono text-[10px] font-bold uppercase text-black/45">
              Spectator Stage
            </p>
            <TextReveal
              as="h1"
              trigger="onAppear"
              duration={140}
              pause={0}
              delay={0}
              text="Watch Live Quiz."
              revealColor={SIGNAL.lavender}
              revealColor2="#070707"
              beforeColor="rgba(7,7,7,0.18)"
              afterColor="#070707"
              className="font-display font-bold tracking-[-0.03em] text-2xl sm:text-4xl leading-tight"
            />
            <p className="text-sm text-black/60 mt-1">
              Read-only audience view synced in real time.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-stretch gap-2 sm:gap-0 max-w-md">
            <div className="nd-tactile nd-tactile-light nd-tactile-static nd-tactile-join-left flex-1 flex items-center px-3.5 py-2">
              <input
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                onKeyDown={(e) => e.key === "Enter" && void handleWatch()}
                className="w-full bg-transparent text-sm font-mono font-bold tracking-[0.18em] text-[#070707] placeholder:text-black/40 uppercase focus:outline-none"
                maxLength={8}
                placeholder="LIVE CODE"
              />
            </div>
            <button
              onClick={() => void handleWatch()}
              disabled={!joinCode.trim()}
              className={`${TACTILE_LIME} nd-tactile-join-mid px-5 py-2 font-mono text-xs font-bold uppercase disabled:opacity-40`}
            >
              Watch
            </button>
            <button
              onClick={() => setMuted((prev) => !prev)}
              className={`${muted ? TACTILE_CRIMSON : TACTILE_TEAL} nd-tactile-join-right px-4 py-2 font-mono text-xs font-bold uppercase whitespace-nowrap`}
            >
              {muted ? "Muted" : "Sound On"}
            </button>
          </div>
        </section>

        {state && (
          <div className="grid lg:grid-cols-3 gap-5 items-start">
            <section className="lg:col-span-2 bg-white text-[#070707] border-2 border-[#070707] border-t-4 border-t-[#3EA898] p-5 sm:p-6 space-y-5">
              <div className="flex items-start justify-between gap-4 pb-4 border-b border-black/10">
                <div className="min-w-0">
                  <p className="font-mono text-[10px] font-bold uppercase text-black/45">
                    Code {state.joinCode} · {state.participantsCount} players
                  </p>
                  <h2 className="font-display font-bold text-2xl sm:text-3xl leading-tight mt-0.5">
                    {state.quizTitle}
                  </h2>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono text-[10px] uppercase text-black/50">{phaseTitle}</p>
                  <p className="font-mono font-bold text-4xl sm:text-5xl leading-none" style={{ color: SIGNAL.crimson }}>
                    {remaining}s
                  </p>
                </div>
              </div>

              {phase === "question" && state.question && (
                <div className="space-y-4">
                  <h3 className="font-display font-bold text-2xl sm:text-3xl leading-snug">
                    {state.question.question}
                  </h3>
                  <div className="grid sm:grid-cols-2 gap-3">
                    {state.question.options.map((option, idx) => (
                      <div
                        key={`spectate-opt-${idx}`}
                        className="bg-[#F2F2F2] border-2 border-[#070707] px-4 py-3.5 min-h-16 flex items-center"
                      >
                        <p className="font-display font-bold text-base">
                          <span className="font-mono mr-2 opacity-50">{String.fromCharCode(65 + idx)}.</span>
                          {option}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {phase === "reveal" && (
                <div className="space-y-4">
                  <h3 className="font-display font-bold text-2xl">Answer Breakdown</h3>
                  <p className="font-mono text-xs font-bold uppercase" style={{ color: SIGNAL.teal }}>
                    Correct: {state.question?.correctOption || "Syncing…"}
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end pt-4 bg-[#F2F2F2] border border-[#070707]/15 p-4">
                    {((state.question?.optionDistribution || []).length > 0
                      ? state.question!.optionDistribution!
                      : (state.question?.options || []).map((option, optionIndex) => ({
                          optionIndex,
                          option,
                          count: 0,
                          percent: 0,
                        }))
                    ).map((opt) => {
                      const isCorrect = state.question?.correctIndex === opt.optionIndex;
                      return (
                        <div key={`spectate-dist-${opt.optionIndex}`} className="flex flex-col items-center gap-2">
                          <span className="font-mono font-bold text-base">{opt.percent}%</span>
                          <div className="w-full h-36 bg-white border-2 border-[#070707] relative overflow-hidden">
                            <div
                              className="absolute bottom-0 left-0 right-0 transition-all duration-500"
                              style={{
                                height: `${Math.max(4, opt.percent)}%`,
                                backgroundColor: isCorrect ? SIGNAL.teal : SIGNAL.lavender,
                              }}
                            />
                          </div>
                          <span className="font-mono text-[10px] font-bold uppercase">{opt.count} picks</span>
                          <p className="text-xs text-center text-black/70 line-clamp-2">{opt.option}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {(phase === "leaderboard" || phase === "final-reveal") && (
                <div className="space-y-4">
                  <h3 className="font-display font-bold text-2xl">
                    {phase === "final-reveal" ? "Final Podium" : "Leaderboard Reveal"}
                  </h3>
                  <div className="grid sm:grid-cols-3 gap-3">
                    {podiumRows.map((row) => (
                      <div
                        key={`${phase}-${row.userId}`}
                        className="border-2 border-[#070707] p-4"
                        style={{
                          backgroundColor:
                            row.rank === 1 ? SIGNAL.sunny : row.rank === 2 ? "#E5E5E5" : SIGNAL.lavender,
                          color: row.rank === 3 ? "#FFFFFF" : SIGNAL.obsidian,
                        }}
                      >
                        <p className="font-mono text-[10px] font-bold uppercase opacity-75">#{row.rank}</p>
                        <p className="font-display font-bold text-lg truncate mt-1">{row.userName}</p>
                        <p className="font-mono font-bold text-2xl mt-2">{row.totalScore}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {state.status === "ended" && phase !== "reveal" && phase !== "final-reveal" && (
                <div className="bg-[#F2F2F2] border-2 border-[#070707] p-6 text-center space-y-1">
                  <p className="font-display font-bold text-2xl">Round Complete</p>
                  <p className="text-sm text-black/60">Thanks for watching.</p>
                </div>
              )}
            </section>

            <aside className="bg-white text-[#070707] border-2 border-[#070707] border-t-4 border-t-[#E0B434] p-4 sm:p-5 space-y-3 lg:sticky lg:top-16">
              <p className="font-mono text-[11px] font-bold uppercase text-black/55">Top 10 Standings</p>
              <div className="divide-y divide-black/10">
                {topRows.map((row) => (
                  <div key={row.userId} className="py-2.5 flex items-center justify-between gap-2">
                    <p className="font-bold text-sm truncate">
                      <span className="font-mono text-xs text-black/50 mr-2">#{row.rank}</span>
                      {row.userName}
                    </p>
                    <span className="font-mono font-bold text-sm">{row.totalScore}</span>
                  </div>
                ))}
                {topRows.length === 0 && (
                  <p className="py-4 text-xs text-black/50">Standings will appear shortly.</p>
                )}
              </div>
            </aside>
          </div>
        )}
      </div>
    </main>
  );
}
