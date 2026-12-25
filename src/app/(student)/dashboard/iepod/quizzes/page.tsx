"use client";

import { useState, useEffect, useCallback, useRef, useMemo, useLayoutEffect } from "react";
import { useAuth } from "@/context/AuthContext";
import Link from "next/link";
import { toast } from "sonner";
import {
  listQuizzes,
  getQuiz,
  submitQuizAnswers,
  getQuizSystemLeaderboard,
  getWsUrl,
  joinLiveQuiz,
  setLiveQuizReadyState,
  getLiveQuizState,
  getLiveQuizLeaderboard,
  submitLiveQuizAnswer,
  QUIZ_TYPE_LABELS,
  PHASE_LABELS,
} from "@/lib/api";
import type {
  IepodQuiz,
  QuizQuestionPublic,
  QuizResult,
  QuizAnswer,
  QuizSystemLeaderboardEntry,
  LiveQuizState,
  LiveQuizWsPacket,
  LiveLeaderboardItem,
} from "@/lib/api";
import { GearSpinner } from "@/components/ui/GearSpinner";
import {
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
} from "@/components/landing/MotionPrimitives";
import { TextReveal } from "@/components/landing/TextReveal";
import {
  TACTILE_CRIMSON,
  TACTILE_DARK,
  TACTILE_LIGHT,
  TACTILE_LIME,
  TACTILE_SNOW,
  TACTILE_TEAL,
  TACTILE_SUNNY,
} from "@/components/student/StudentPrimitives";

const SIGNAL = {
  crimson: "#F02B42",
  teal: "#3EA898",
  lavender: "#8E74D1",
  sunny: "#E0B434",
  lime: "#84CC3D",
  obsidian: "#070707",
} as const;

type View = "list" | "quiz" | "result" | "leaderboard" | "live";

interface LiveSoundSettings {
  muted: boolean;
}

function resolveConfettiModule(mod: unknown): ((options: Record<string, unknown>) => void) | null {
  const candidate = mod as { default?: unknown };
  if (typeof candidate?.default === "function") {
    return candidate.default as (options: Record<string, unknown>) => void;
  }
  if (typeof mod === "function") {
    return mod as (options: Record<string, unknown>) => void;
  }
  return null;
}

function OptionGlyph({ index, className }: { index: number; className?: string }) {
  const shared = className || "w-4 h-4";
  if (index % 4 === 0) {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" className={shared} fill="currentColor">
        <circle cx="10" cy="10" r="7" />
      </svg>
    );
  }
  if (index % 4 === 1) {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" className={shared} fill="currentColor">
        <path d="M10 3L17 16H3L10 3Z" />
      </svg>
    );
  }
  if (index % 4 === 2) {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" className={shared} fill="currentColor">
        <rect x="4" y="4" width="12" height="12" />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className={shared} fill="currentColor">
      <path d="M10 2L17 10L10 18L3 10L10 2Z" />
    </svg>
  );
}

function optionMarkerStyle(index: number): { backgroundColor: string; color: string; borderColor: string } {
  if (index % 4 === 0) return { backgroundColor: SIGNAL.crimson, color: "#FFFFFF", borderColor: SIGNAL.obsidian };
  if (index % 4 === 1) return { backgroundColor: SIGNAL.lime, color: SIGNAL.obsidian, borderColor: SIGNAL.obsidian };
  if (index % 4 === 2) return { backgroundColor: SIGNAL.lavender, color: "#FFFFFF", borderColor: SIGNAL.obsidian };
  return { backgroundColor: SIGNAL.sunny, color: SIGNAL.obsidian, borderColor: SIGNAL.obsidian };
}

export default function QuizzesPage() {
  const { user, getAccessToken } = useAuth();
  const [view, setView] = useState<View>("list");
  const [quizzes, setQuizzes] = useState<IepodQuiz[]>([]);
  const [leaderboard, setLeaderboard] = useState<QuizSystemLeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  // Active quiz state
  const [activeQuiz, setActiveQuiz] = useState<IepodQuiz | null>(null);
  const [questions, setQuestions] = useState<QuizQuestionPublic[]>([]);
  const [currentQ, setCurrentQ] = useState(0);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [answerResponseMs, setAnswerResponseMs] = useState<Record<number, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [timeLeft, setTimeLeft] = useState<number | null>(null); // seconds remaining
  const submitRef = useRef<() => void>(() => {});
  const questionStartedAtRef = useRef<number>(Date.now());

  // Result state
  const [result, setResult] = useState<QuizResult | null>(null);
  const [liveJoinCode, setLiveJoinCode] = useState("");
  const [liveState, setLiveState] = useState<LiveQuizState | null>(null);
  const [liveLeaderboard, setLiveLeaderboard] = useState<LiveLeaderboardItem[]>([]);
  const [liveRankMovementByUser, setLiveRankMovementByUser] = useState<Record<string, number>>({});
  const [liveMovementRoundIndex, setLiveMovementRoundIndex] = useState<number>(-1);
  const [liveAnswerResultByQuestion, setLiveAnswerResultByQuestion] = useState<Record<number, { selectedOption: number; isCorrect: boolean; pointsAwarded: number }>>({});
  const [liveSelectedOptionByQuestion, setLiveSelectedOptionByQuestion] = useState<Record<number, number>>({});
  const [liveAnsweredQuestionIndex, setLiveAnsweredQuestionIndex] = useState<number | null>(null);
  const [liveJoining, setLiveJoining] = useState(false);
  const [liveReadyMarked, setLiveReadyMarked] = useState(false);
  const [liveReadySubmitting, setLiveReadySubmitting] = useState(false);
  const [liveSubmitting, setLiveSubmitting] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [liveRemainingSeconds, setLiveRemainingSeconds] = useState(0);
  const [showFinalPodium, setShowFinalPodium] = useState(false);
  const [joinPopups, setJoinPopups] = useState<Array<{ id: string; label: string; x: number; y: number; tone: "teal" | "coral" | "lavender" | "sunny" }>>([]);
  const [liveParticipantsCount, setLiveParticipantsCount] = useState(0);
  const [lateJoinCatchup, setLateJoinCatchup] = useState<{ questionIndex: number; dismissible: boolean } | null>(null);
  const [livePhasePulse, setLivePhasePulse] = useState(false);
  const [livePhaseSplash, setLivePhaseSplash] = useState<{ title: string; subtitle: string } | null>(null);
  const [liveDisplayPhase, setLiveDisplayPhase] = useState<string>("waiting");
  const [liveLeaderboardTransitionTick, setLiveLeaderboardTransitionTick] = useState(0);
  const [liveWsStatus, setLiveWsStatus] = useState<"connecting" | "open" | "closed">("closed");
  const liveWsRef = useRef<WebSocket | null>(null);
  const liveReconnectRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const liveHeartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const liveCancelledRef = useRef(false);
  const liveQuestionIndexRef = useRef(-1);
  const liveResumeAttemptedRef = useRef(false);
  const livePhaseRef = useRef<string>("waiting");
  const liveStateVersionRef = useRef(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const previousRanksRef = useRef<Record<string, number>>({});
  const previousScoreRef = useRef<Record<string, number>>({});
  const [liveDisplayedScoreByUser, setLiveDisplayedScoreByUser] = useState<Record<string, number>>({});
  const leaderboardRowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const previousRowTopRef = useRef<Record<string, number>>({});
  const [liveSoundSettings, setLiveSoundSettings] = useState<LiveSoundSettings>({
    muted: false,
  });

  const LIVE_JOIN_CODE_STORAGE_KEY = "iepod_live_join_code";
  const livePhaseEnteredAtRef = useRef<number>(Date.now());
  const liveSeenParticipantIdsRef = useRef<Set<string>>(new Set());
  const liveLastSplashKeyRef = useRef<string>("");
  const liveScoreAnimSignatureRef = useRef<string>("");
  const revealSeenByQuestionRef = useRef<Set<number>>(new Set());
  const [preRevealQuestionIndex, setPreRevealQuestionIndex] = useState<number | null>(null);
  const liveIntermissionSecondsRef = useRef<number>(8);
  const liveSplashHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const confettiBurstKeyRef = useRef<string>("");
  const confettiRef = useRef<((options: Record<string, unknown>) => void) | null>(null);
  const [confettiReady, setConfettiReady] = useState(false);

  useEffect(() => {
    let mounted = true;
    void import("canvas-confetti")
      .then((mod) => {
        if (mounted) {
          const resolved = resolveConfettiModule(mod);
          confettiRef.current = resolved;
          setConfettiReady(Boolean(resolved));
        }
      })
      .catch(() => {
        confettiRef.current = null;
        setConfettiReady(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    liveIntermissionSecondsRef.current = liveState?.intermissionSeconds ?? 8;
  }, [liveState?.intermissionSeconds]);

  const liveTopTen = useMemo(() => {
    const stateWithLeaderboard = liveState as (LiveQuizState & { leaderboard?: LiveLeaderboardItem[] }) | null;
    const source = liveLeaderboard.length > 0 ? liveLeaderboard : (stateWithLeaderboard?.leaderboard || []);
    return source.slice(0, 10);
  }, [liveLeaderboard, liveState]);

  const deriveLiveServerPhase = useCallback((state: LiveQuizState | null): "waiting" | "question_intro" | "question_answering" | "answer_reveal" | "leaderboard_reveal" | "ended" => {
    if (!state) return "waiting";
    if (state.phase) return state.phase;
    if (state.questionPhase === "reveal") return "answer_reveal";
    if (state.questionPhase === "leaderboard") return "leaderboard_reveal";
    if (state.questionPhase === "question") return "question_answering";
    if (state.questionPhase === "ended" || state.status === "ended") return "ended";
    if (state.questionPhase === "waiting" || state.status === "waiting") return "waiting";
    return "waiting";
  }, []);

  const deriveLivePhase = useCallback((state: LiveQuizState | null): string => {
    const phase = deriveLiveServerPhase(state);
    if (phase === "question_intro" || phase === "question_answering") return "question";
    if (phase === "answer_reveal") return "reveal";
    if (phase === "leaderboard_reveal") return "leaderboard";
    if (phase === "ended") return "ended";
    return "waiting";
  }, [deriveLiveServerPhase]);

  const getPhaseRemainingSeconds = useCallback((state: LiveQuizState | null): number => {
    if (!state) return 0;
    if (state.phaseEndsAt) {
      const endsAtMs = new Date(state.phaseEndsAt).getTime();
      if (Number.isFinite(endsAtMs)) {
        return Math.max(0, Math.floor((endsAtMs - Date.now()) / 1000));
      }
    }
    return Math.max(0, state.phaseRemainingSeconds ?? state.remainingSeconds ?? 0);
  }, []);

  const applyIncomingLiveState = useCallback((nextState: LiveQuizState) => {
    const nextVersion = Number(nextState.stateVersion ?? 0);
    if (nextVersion > 0) {
      if (nextVersion < liveStateVersionRef.current) return false;
      liveStateVersionRef.current = nextVersion;
    }
    setLiveState(nextState);
    return true;
  }, []);

  const currentUserLiveRank = useMemo(() => {
    const fullName = `${user?.firstName || ""} ${user?.lastName || ""}`.trim().toLowerCase();
    const candidates = [
      user?.id,
      (user as unknown as { _id?: string } | null)?._id,
      (user as unknown as { uid?: string } | null)?.uid,
    ].filter((value): value is string => Boolean(value));
    const mine = liveTopTen.find((entry) => candidates.includes(entry.userId))
      || liveTopTen.find((entry) => fullName.length > 0 && entry.userName.trim().toLowerCase() === fullName);
    return mine?.rank ?? null;
  }, [user, liveTopTen]);

  useEffect(() => {
    if (view !== "live" || !liveState) return;
    if (liveState.status !== "ended" || !showFinalPodium) return;

    const burstKey = `${liveState.joinCode}:${liveState.currentQuestionIndex}:podium`;
    if (confettiBurstKeyRef.current === burstKey) return;
    confettiBurstKeyRef.current = burstKey;

    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    const endAt = Date.now() + 1600;
    const colors = ["#F5D547", "#E07A5F", "#7A5AF8", "#17B890", "#0F0F2D"];

    const runBurst = () => {
      if (!confettiRef.current) return;
      const fire = () => {
        confettiRef.current?.({
          particleCount: 90,
          spread: 90,
          startVelocity: 38,
          origin: { x: 0.2 + Math.random() * 0.6, y: 0.2 + Math.random() * 0.2 },
          colors,
        });
      };

      fire();
      timer = setInterval(() => {
        if (Date.now() >= endAt) {
          if (timer) clearInterval(timer);
          timer = null;
          return;
        }
        fire();
      }, 320);
    };

    const ensureAndBurst = async () => {
      if (!confettiRef.current) {
        try {
          const mod = await import("canvas-confetti");
          const resolved = resolveConfettiModule(mod);
          confettiRef.current = resolved;
          setConfettiReady(Boolean(resolved));
        } catch {
          confettiRef.current = null;
          setConfettiReady(false);
        }
      }

      if (!cancelled) runBurst();
    };

    void ensureAndBurst();

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
    };
  }, [view, liveState, showFinalPodium, confettiReady]);

  useEffect(() => {
    if (view !== "result" || !result) return;
    if (result.percentage < 70) return;

    const fire = confettiRef.current;
    if (!fire) return;
    fire({
      particleCount: 70,
      spread: 80,
      startVelocity: 35,
      origin: { x: 0.5, y: 0.35 },
      colors: ["#F5D547", "#17B890", "#7A5AF8", "#E07A5F", "#0F0F2D"],
    });
  }, [view, result]);

  const applyLeaderboardSnapshot = useCallback((items: LiveLeaderboardItem[]) => {
    const previous = previousRanksRef.current;
    const movement: Record<string, number> = {};
    items.forEach((item) => {
      const priorRank = previous[item.userId];
      if (typeof priorRank === "number") {
        movement[item.userId] = priorRank - item.rank;
      }
    });
    previousRanksRef.current = items.reduce<Record<string, number>>((acc, item) => {
      acc[item.userId] = item.rank;
      return acc;
    }, {});
    setLiveRankMovementByUser(movement);
    setLiveLeaderboard(items);
  }, []);

  useEffect(() => {
    if (view !== "live") {
      setLiveRankMovementByUser({});
      return;
    }
    const phase = deriveLivePhase(liveState);
    if (phase !== "leaderboard") {
      setLiveRankMovementByUser({});
      return;
    }
    if ((liveState?.currentQuestionIndex ?? -1) !== liveMovementRoundIndex) {
      setLiveMovementRoundIndex(liveState?.currentQuestionIndex ?? -1);
      setLiveRankMovementByUser({});
    }
  }, [view, liveState, liveMovementRoundIndex, deriveLivePhase]);

  useEffect(() => {
    if (liveLeaderboard.length === 0) return;
    const nextByUser = liveLeaderboard.reduce<Record<string, number>>((acc, row) => {
      acc[row.userId] = row.totalScore;
      return acc;
    }, {});
    const signature = liveLeaderboard.map((row) => `${row.userId}:${row.totalScore}`).join("|");
    if (signature === liveScoreAnimSignatureRef.current) return;
    liveScoreAnimSignatureRef.current = signature;

    const startByUser = { ...previousScoreRef.current };
    const start = Date.now();
    const durationMs = 550;
    const timer = setInterval(() => {
      const elapsed = Date.now() - start;
      const p = Math.min(1, elapsed / durationMs);
      setLiveDisplayedScoreByUser(() => {
        const frame: Record<string, number> = {};
        Object.keys(nextByUser).forEach((userId) => {
          const from = startByUser[userId] ?? nextByUser[userId];
          const to = nextByUser[userId];
          frame[userId] = Math.round(from + (to - from) * p);
        });
        return frame;
      });
      if (p >= 1) {
        clearInterval(timer);
        previousScoreRef.current = nextByUser;
      }
    }, 16);
    return () => clearInterval(timer);
  }, [liveLeaderboard]);

  useLayoutEffect(() => {
    if (view !== "live" || liveTopTen.length === 0) return;

    const currentPositions: Record<string, number> = {};
    liveTopTen.forEach((item) => {
      const el = leaderboardRowRefs.current[item.userId];
      if (!el) return;
      const rect = el.getBoundingClientRect();
      currentPositions[item.userId] = rect.top;
      const previousTop = previousRowTopRef.current[item.userId];
      if (typeof previousTop === "number") {
        const deltaY = previousTop - rect.top;
        if (Math.abs(deltaY) > 1) {
          el.style.transition = "transform 0s";
          el.style.transform = `translateY(${deltaY}px)`;
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              el.style.transition = "transform 520ms cubic-bezier(0.22, 1, 0.36, 1)";
              el.style.transform = "translateY(0)";
            });
          });
        }
      }
    });

    previousRowTopRef.current = currentPositions;
  }, [view, liveTopTen, liveState?.currentQuestionIndex, liveState?.questionPhase, liveDisplayPhase]);

  useEffect(() => {
    const visible = new Set(liveTopTen.map((row) => row.userId));
    Object.keys(leaderboardRowRefs.current).forEach((userId) => {
      if (!visible.has(userId)) {
        delete leaderboardRowRefs.current[userId];
        delete previousRowTopRef.current[userId];
      }
    });
  }, [liveTopTen]);

  useEffect(() => {
    if (!liveState?.status || view !== "live") return;
    const nextPhase = deriveLivePhase(liveState);

    livePhaseEnteredAtRef.current = Date.now();
    setLiveDisplayPhase((prev) => {
      if (prev === nextPhase) return prev;
      if (nextPhase === "leaderboard") {
        setLiveLeaderboardTransitionTick((tick) => tick + 1);
      }
      return nextPhase;
    });
  }, [view, liveState, liveDisplayPhase, deriveLivePhase]);

  useEffect(() => {
    if (view !== "live" || !liveState || liveState.status !== "live") {
      setPreRevealQuestionIndex(null);
      return;
    }

    const qIndex = liveState.currentQuestionIndex;
    const phase = deriveLivePhase(liveState);

    if (phase === "reveal") {
      revealSeenByQuestionRef.current.add(qIndex);
      setPreRevealQuestionIndex((prev) => (prev === qIndex ? null : prev));
      return;
    }

    const shouldPrimeReveal = phase === "leaderboard" && !revealSeenByQuestionRef.current.has(qIndex);
    if (!shouldPrimeReveal) {
      setPreRevealQuestionIndex((prev) => (prev === qIndex ? null : prev));
      return;
    }

    setPreRevealQuestionIndex(qIndex);
  }, [view, liveState, deriveLivePhase]);

  useEffect(() => {
    if (view !== "live") {
      revealSeenByQuestionRef.current = new Set();
      setPreRevealQuestionIndex(null);
      return;
    }

    const joinCode = liveState?.joinCode || "";
    const currentQuestionIndex = liveState?.currentQuestionIndex ?? -1;
    const status = liveState?.status;
    if (!joinCode || status === "waiting" || currentQuestionIndex < 0) {
      revealSeenByQuestionRef.current = new Set();
      setPreRevealQuestionIndex(null);
    }
  }, [view, liveState?.joinCode, liveState?.status, liveState?.currentQuestionIndex]);

  // Keep submitRef current so timer callback always calls latest handleSubmitQuiz
  useEffect(() => { submitRef.current = () => handleSubmitQuiz(true); });

  // ── Quiz Countdown Timer ──
  useEffect(() => {
    if (view !== "quiz" || !activeQuiz?.timeLimitMinutes) { setTimeLeft(null); return; }
    setTimeLeft(activeQuiz.timeLimitMinutes * 60);
    const interval = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev === null || prev <= 1) {
          clearInterval(interval);
          toast.error("Time's up! Submitting your answers.");
          submitRef.current();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [view, activeQuiz]);

  // ── Beforeunload guard during quiz ──
  useEffect(() => {
    if (view !== "quiz") return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [view]);

  useEffect(() => {
    liveQuestionIndexRef.current = liveState?.currentQuestionIndex ?? -1;
    const phase = deriveLivePhase(liveState);
    const nextRemaining = getPhaseRemainingSeconds(liveState);
    setLiveRemainingSeconds(nextRemaining);
    livePhaseRef.current = phase;
  }, [liveState, deriveLivePhase, getPhaseRemainingSeconds]);

  useEffect(() => {
    if (liveState?.status !== "ended") {
      setShowFinalPodium(false);
      return;
    }
    // Final podium should be host-triggered from admin after session end.
    const stateWithPodium = liveState as (LiveQuizState & { finalPodiumRevealed?: boolean }) | null;
    setShowFinalPodium(Boolean(stateWithPodium?.finalPodiumRevealed || deriveLivePhase(liveState) === "reveal"));
  }, [liveState, deriveLivePhase]);

  useEffect(() => {
    if (view !== "live" || !liveState) return;
    const nextCount = liveState.participantsCount || 0;
    const prevCount = liveParticipantsCount;
    if (nextCount <= prevCount) {
      setLiveParticipantsCount(nextCount);
      return;
    }

    const addCount = Math.min(4, nextCount - prevCount);
    const tones: Array<"teal" | "coral" | "lavender" | "sunny"> = ["teal", "coral", "lavender", "sunny"];
    const popups = Array.from({ length: addCount }).map((_, idx) => {
      const number = nextCount - idx;
      return {
        id: `${Date.now()}-${number}-${idx}`,
        label: `P${number}`,
        x: 8 + Math.random() * 78,
        y: 30 + Math.random() * 48,
        tone: tones[(number + idx) % tones.length],
      };
    });

    setJoinPopups((existing) => [...existing, ...popups]);
    popups.forEach((popup) => {
      setTimeout(() => {
        setJoinPopups((existing) => existing.filter((item) => item.id !== popup.id));
      }, 3600);
    });
    setLiveParticipantsCount(nextCount);
  }, [view, liveState, liveParticipantsCount]);

  useEffect(() => {
    const phase = deriveLivePhase(liveState);
    if (livePhaseRef.current !== phase) {
      livePhaseRef.current = phase;
      setLivePhasePulse(true);
      const timer = setTimeout(() => setLivePhasePulse(false), 700);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [liveState, deriveLivePhase]);

  useEffect(() => {
    if (!liveState || view !== "live") return;
    if (liveDisplayPhase !== "reveal") return;
    const questionIndex = liveState.currentQuestionIndex;
    const selectedOption = liveSelectedOptionByQuestion[questionIndex];
    if (selectedOption === undefined) return;
    const existing = liveAnswerResultByQuestion[questionIndex];
    if (existing?.isCorrect !== undefined) return;
    if (typeof liveState.question?.correctIndex !== "number") return;

    const inferredCorrect = selectedOption === liveState.question.correctIndex;
    setLiveAnswerResultByQuestion((prev) => ({
      ...prev,
      [questionIndex]: {
        selectedOption,
        isCorrect: inferredCorrect,
        pointsAwarded: prev[questionIndex]?.pointsAwarded ?? 0,
      },
    }));
  }, [view, liveDisplayPhase, liveState, liveSelectedOptionByQuestion, liveAnswerResultByQuestion]);

  useEffect(() => {
    if (view !== "live" || !liveState) {
      liveLastSplashKeyRef.current = "";
      setLivePhaseSplash(null);
      if (liveSplashHideTimerRef.current) {
        clearTimeout(liveSplashHideTimerRef.current);
        liveSplashHideTimerRef.current = null;
      }
      return;
    }

    const effectivePhase = liveDisplayPhase || deriveLivePhase(liveState);
    const questionNumber = Math.max(0, liveState.currentQuestionIndex + 1);
    let title = "";
    let subtitle = "";
    let cue = "";

    if (effectivePhase === "question") {
      title = `Question ${questionNumber}`;
      subtitle = "Answer window is opening";
      cue = "question_intro";
    } else if (effectivePhase === "leaderboard") {
      title = "Leaderboard";
      subtitle = "Scores are settling";
      cue = "leaderboard_break";
    } else if (effectivePhase === "reveal") {
      title = "Reveal";
      subtitle = "Let us break this one down";
      cue = "reveal";
    } else {
      return;
    }

    const splashKey = `${effectivePhase}:${liveState.currentQuestionIndex}`;
    if (liveLastSplashKeyRef.current === splashKey) {
      return;
    }
    liveLastSplashKeyRef.current = splashKey;

    setLivePhaseSplash({ title, subtitle });
    if (liveSplashHideTimerRef.current) {
      clearTimeout(liveSplashHideTimerRef.current);
    }
    liveSplashHideTimerRef.current = setTimeout(() => {
      setLivePhaseSplash(null);
      liveSplashHideTimerRef.current = null;
    }, 950);

    const triggerCue = () => {
      window.dispatchEvent(new CustomEvent("iepod-live-cue", { detail: { cue, phase: effectivePhase, questionIndex: liveState.currentQuestionIndex } }));
      if (liveSoundSettings.muted) return;
      try {
        const Ctx = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return;
        if (!audioCtxRef.current) audioCtxRef.current = new Ctx();
        const ctx = audioCtxRef.current;
        if (ctx.state === "suspended") {
          void ctx.resume();
        }
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = effectivePhase === "reveal" ? "triangle" : "sine";
        osc.frequency.value = effectivePhase === "question"
          ? 740
          : effectivePhase === "leaderboard"
            ? 560
            : 920;
        gain.gain.value = 0.0001;
        osc.connect(gain);
        gain.connect(ctx.destination);
        const now = ctx.currentTime;
        const peak = 0.06;
        gain.gain.exponentialRampToValueAtTime(peak, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
        osc.start(now);
        osc.stop(now + 0.2);
      } catch {
        // Audio cues are optional and should never disrupt gameplay.
      }
    };

    triggerCue();

  }, [view, liveState, liveDisplayPhase, liveSoundSettings.muted, deriveLivePhase]);

  useEffect(() => {
    return () => {
      if (liveSplashHideTimerRef.current) {
        clearTimeout(liveSplashHideTimerRef.current);
        liveSplashHideTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (view !== "live" || !liveState?.joinCode) {
      setLiveWsStatus("closed");
      return;
    }

    liveCancelledRef.current = false;

    const connectWS = async (retryToken?: string) => {
      if (liveCancelledRef.current) return;
      const token = retryToken ?? (await getAccessToken());
      if (!token || liveCancelledRef.current) return;

      const wsUrl = getWsUrl(
        `/api/v1/iepod/quizzes/live/${encodeURIComponent(liveState.joinCode)}/ws?token=${encodeURIComponent(token)}`,
      );
      const ws = new WebSocket(wsUrl);
      liveWsRef.current = ws;
      setLiveWsStatus("connecting");

      ws.onopen = () => {
        setLiveWsStatus("open");
        if (liveHeartbeatRef.current) clearInterval(liveHeartbeatRef.current);
        liveHeartbeatRef.current = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "ping" }));
          }
        }, 30000);
      };

      ws.onmessage = (event) => {
        try {
          const packet = JSON.parse(event.data) as LiveQuizWsPacket;
          if (packet.type !== "live_state" || !packet.data) return;
          if (!applyIncomingLiveState(packet.data)) return;

          if (packet.data.currentQuestionIndex !== liveQuestionIndexRef.current) {
            if (packet.data.currentQuestionIndex > -1) {
              setLiveAnsweredQuestionIndex(null);
            }
          }

          if (Array.isArray(packet.data.leaderboard)) {
            applyLeaderboardSnapshot(packet.data.leaderboard);
          }
        } catch {
          // Ignore malformed packets to keep gameplay uninterrupted.
        }
      };

      ws.onclose = () => {
        setLiveWsStatus("closed");
        if (liveHeartbeatRef.current) {
          clearInterval(liveHeartbeatRef.current);
          liveHeartbeatRef.current = null;
        }
        if (!liveCancelledRef.current) {
          liveReconnectRef.current = setTimeout(() => {
            void connectWS();
          }, 3000);
        }
      };

      ws.onerror = () => ws.close();
    };

    void connectWS();

    return () => {
      liveCancelledRef.current = true;
      if (liveReconnectRef.current) clearTimeout(liveReconnectRef.current);
      if (liveHeartbeatRef.current) clearInterval(liveHeartbeatRef.current);
      if (liveWsRef.current) {
        liveWsRef.current.onclose = null;
        liveWsRef.current.close();
        liveWsRef.current = null;
      }
    };
  }, [view, liveState?.joinCode, getAccessToken, applyLeaderboardSnapshot, applyIncomingLiveState]);

  useEffect(() => {
    if (view !== "live" || !liveState?.joinCode) return;
    if (liveWsStatus === "open") return;

    let cancelled = false;
    const hydrateLiveState = async () => {
      try {
        const state = await getLiveQuizState(liveState.joinCode, { showErrorToast: false, timeout: 12000 });
        if (!cancelled) {
          applyIncomingLiveState(state);
          if (Array.isArray((state as LiveQuizState & { leaderboard?: LiveLeaderboardItem[] }).leaderboard)) {
            applyLeaderboardSnapshot(((state as LiveQuizState & { leaderboard?: LiveLeaderboardItem[] }).leaderboard || []));
          }
        }
      } catch {
        // Ignore transient polling failures; websocket updates remain active.
      }
    };

    void hydrateLiveState();
    const timer = setInterval(() => {
      void hydrateLiveState();
    }, 1000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [view, liveState?.joinCode, liveWsStatus, applyLeaderboardSnapshot, applyIncomingLiveState]);

  useEffect(() => {
    if (view !== "live" || liveState?.status !== "live") return;
    const timer = setInterval(() => {
      setLiveRemainingSeconds(getPhaseRemainingSeconds(liveState));
    }, 1000);
    return () => clearInterval(timer);
  }, [view, liveState, getPhaseRemainingSeconds]);

  useEffect(() => {
    const snapshotLeaderboard = (liveState as (LiveQuizState & { leaderboard?: LiveLeaderboardItem[] }) | null)?.leaderboard;
    if (!Array.isArray(snapshotLeaderboard) || snapshotLeaderboard.length === 0) return;
    applyLeaderboardSnapshot(snapshotLeaderboard);
  }, [liveState, applyLeaderboardSnapshot]);

  useEffect(() => {
    if (view !== "live" || !liveState?.joinCode) return;
    if (liveWsStatus === "open") return;

    let cancelled = false;
    const hydrateLeaderboard = async () => {
      try {
        const lb = await getLiveQuizLeaderboard(liveState.joinCode, 20, { showErrorToast: false, timeout: 12000 });
        if (!cancelled) applyLeaderboardSnapshot(lb.items || []);
      } catch {
        // Keep UI non-blocking if leaderboard refresh fails temporarily.
      }
    };

    void hydrateLeaderboard();
    const interval = setInterval(() => {
      void hydrateLeaderboard();
    }, 2000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [view, liveState?.joinCode, liveWsStatus, liveState?.questionPhase, liveState?.status, liveState?.currentQuestionIndex, applyLeaderboardSnapshot]);

  useEffect(() => {
    const onFullscreenChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  useEffect(() => {
    if (!user || liveResumeAttemptedRef.current) return;
    liveResumeAttemptedRef.current = true;
    const storedJoinCode = window.localStorage.getItem(LIVE_JOIN_CODE_STORAGE_KEY);
    if (!storedJoinCode) return;

    let cancelled = false;
    const resumeLiveArena = async () => {
      try {
        const state = await getLiveQuizState(storedJoinCode, { showErrorToast: false, timeout: 12000 });
        if (cancelled) return;
        if (state.status === "ended") {
          window.localStorage.removeItem(LIVE_JOIN_CODE_STORAGE_KEY);
          return;
        }
        setLiveJoinCode(storedJoinCode);
        applyIncomingLiveState(state);
        setLiveDisplayPhase(deriveLivePhase(state));
        setLiveLeaderboard([]);
        previousRanksRef.current = {};
        setLiveRemainingSeconds(getPhaseRemainingSeconds(state));
        setLiveAnsweredQuestionIndex(null);
        setLiveSelectedOptionByQuestion({});
        setLiveAnswerResultByQuestion({});
        setLiveReadyMarked(false);
        setLiveParticipantsCount(state.participantsCount || 0);
        liveSeenParticipantIdsRef.current = new Set();
        setView("live");
        setLiveWsStatus("connecting");
      } catch {
        window.localStorage.removeItem(LIVE_JOIN_CODE_STORAGE_KEY);
      }
    };

    void resumeLiveArena();
    return () => {
      cancelled = true;
    };
  }, [user, deriveLivePhase, applyIncomingLiveState, getPhaseRemainingSeconds]);

  const fetchData = useCallback(async () => {
    try {
      const [quizzesRes, lbRes] = await Promise.allSettled([
        listQuizzes(undefined, { showErrorToast: false, timeout: 12000 }),
        getQuizSystemLeaderboard(50, { showErrorToast: false, timeout: 12000 }),
      ]);

      if (quizzesRes.status === "fulfilled") {
        setQuizzes(Array.isArray(quizzesRes.value) ? quizzesRes.value : []);
      }
      if (lbRes.status === "fulfilled") {
        setLeaderboard(Array.isArray(lbRes.value) ? lbRes.value : []);
      }

      if (quizzesRes.status === "rejected" && lbRes.status === "rejected") {
        toast.error("Could not refresh quiz data right now. Please retry shortly.");
      }
    } catch {
      toast.error("Failed to load quizzes");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) fetchData();
  }, [user, fetchData]);

  const liveQuizzes = useMemo(
    () => quizzes.filter((q) => q.activeLiveJoinCode || q.quizType === "live"),
    [quizzes],
  );

  const practiceQuizzes = useMemo(
    () => quizzes.filter((q) => q.quizType !== "live"),
    [quizzes],
  );

  async function handleStartQuiz(quizId: string) {
    try {
      const data = await getQuiz(quizId);

      // Check if already taken
      if ("alreadyTaken" in data && data.alreadyTaken) {
        setResult(data.result);
        setView("result");
        return;
      }

      // Quiz with questions
      if ("questions" in data && Array.isArray(data.questions)) {
        setActiveQuiz(data as IepodQuiz);
        setQuestions(data.questions as QuizQuestionPublic[]);
        setCurrentQ(0);
        setAnswers({});
        setAnswerResponseMs({});
        questionStartedAtRef.current = Date.now();
        setView("quiz");
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to load quiz");
    }
  }

  async function handleSubmitQuiz(force = false) {
    if (!activeQuiz) return;

    const quizId = activeQuiz._id || activeQuiz.id;
    if (!quizId) return;

    // Build answers array
    const answersList: QuizAnswer[] = questions.map((q, i) => ({
      questionIndex: q.index ?? i,
      selectedOption: answers[i] ?? -1,
      responseMs: answerResponseMs[i],
    }));

    const unanswered = answersList.filter((a) => a.selectedOption === -1).length;
    if (!force && unanswered > 0) {
      toast.error(`${unanswered} question${unanswered > 1 ? "s" : ""} unanswered. Please answer all questions.`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitQuizAnswers(quizId, answersList);
      setResult(res);
      try {
        const latest = await getQuizSystemLeaderboard(50);
        setLeaderboard(latest);
      } catch {
        // Keep result flow non-blocking if leaderboard refresh fails.
      }
      setView("result");
      toast.success(`Quiz completed! Score: ${res.score}/${res.maxScore}`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to submit quiz");
    } finally {
      setSubmitting(false);
    }
  }

  function selectAnswer(questionIdx: number, optionIdx: number) {
    setAnswers({ ...answers, [questionIdx]: optionIdx });
    setAnswerResponseMs((prev) => {
      if (typeof prev[questionIdx] === "number") return prev;
      return {
        ...prev,
        [questionIdx]: Math.max(0, Date.now() - questionStartedAtRef.current),
      };
    });
  }

  function moveToQuestion(nextIndex: number) {
    setCurrentQ(nextIndex);
    questionStartedAtRef.current = Date.now();
  }

  async function handleJoinLiveArena() {
    if (liveJoining) return;
    if (!liveJoinCode.trim()) {
      toast.error("Enter a join code");
      return;
    }
    setLiveJoining(true);
    try {
      const joined = await joinLiveQuiz(liveJoinCode.trim().toUpperCase());
      const state = await getLiveQuizState(joined.joinCode, { showErrorToast: false, timeout: 12000 });
      window.localStorage.setItem(LIVE_JOIN_CODE_STORAGE_KEY, joined.joinCode);
      applyIncomingLiveState(state);
      setLiveDisplayPhase(deriveLivePhase(state));
      setLiveLeaderboard([]);
      previousRanksRef.current = {};
      setLiveRemainingSeconds(getPhaseRemainingSeconds(state));
      setLiveAnsweredQuestionIndex(null);
      setLiveSelectedOptionByQuestion({});
      setLiveAnswerResultByQuestion({});
      setLiveReadyMarked(Boolean(joined.participantReady));
      setLiveParticipantsCount(state.participantsCount || 0);
      liveSeenParticipantIdsRef.current = new Set();
      setView("live");
      setLiveWsStatus("connecting");
      const phaseGuess = deriveLivePhase(state);
      const likelyLateJoin =
        state.status === "live"
        && phaseGuess === "question"
        && (state.currentQuestionIndex ?? -1) >= 0
        && (state.remainingSeconds ?? 0) > 0
        && (state.question?.timeLimitSeconds ?? state.questionWindowSeconds ?? 0) - (state.remainingSeconds ?? 0) >= 5;
      setLateJoinCatchup(likelyLateJoin ? { questionIndex: state.currentQuestionIndex, dismissible: true } : null);
      toast.success(`Joined live session ${joined.joinCode}`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not join live session");
    } finally {
      setLiveJoining(false);
    }
  }

  async function handleToggleLiveReady() {
    if (!liveState?.joinCode || liveReadySubmitting) return;
    setLiveReadySubmitting(true);
    try {
      const nextReady = !liveReadyMarked;
      const res = await setLiveQuizReadyState(liveState.joinCode, nextReady);
      setLiveReadyMarked(res.ready);
      toast.success(res.ready ? "You are marked ready" : "You are marked not ready");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not update ready status");
    } finally {
      setLiveReadySubmitting(false);
    }
  }

  async function handleLiveAnswer(optionIndex: number) {
    if (!liveState?.question || liveSubmitting || liveAnsweredQuestionIndex === liveState.currentQuestionIndex) return;
    const questionIndex = liveState.currentQuestionIndex;
    setLiveSelectedOptionByQuestion((prev) => ({ ...prev, [questionIndex]: optionIndex }));
    setLiveAnsweredQuestionIndex(questionIndex);
    toast.success("Answer locked in");
    setLiveSubmitting(true);
    try {
      const res = await submitLiveQuizAnswer(liveState.joinCode, {
        questionIndex,
        selectedOption: optionIndex,
      });
      setLiveAnswerResultByQuestion((prev) => ({
        ...prev,
        [questionIndex]: {
          selectedOption: optionIndex,
          isCorrect: Boolean(res.isCorrect),
          pointsAwarded: Number(res.pointsAwarded || 0),
        },
      }));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to submit answer";
      const lowered = msg.toLowerCase();
      if (lowered.includes("window has closed") || lowered.includes("not the active question") || lowered.includes("not active")) {
        setLiveAnsweredQuestionIndex(null);
        setLiveSelectedOptionByQuestion((prev) => {
          const next = { ...prev };
          delete next[questionIndex];
          return next;
        });
        toast.info("Answer window closed. Waiting for the next question.");
      } else if (lowered.includes("already answered")) {
        toast.info("Answer already locked in.");
      } else {
        setLiveAnsweredQuestionIndex(null);
        setLiveSelectedOptionByQuestion((prev) => {
          const next = { ...prev };
          delete next[questionIndex];
          return next;
        });
        toast.error(msg);
      }
    } finally {
      setLiveSubmitting(false);
    }
  }

  useEffect(() => {
    if (view !== "live" || !liveState) return;
    const phase = deriveLivePhase(liveState);
    if (phase !== "question") {
      setLateJoinCatchup(null);
      return;
    }
    if (!lateJoinCatchup) return;
    if (lateJoinCatchup.questionIndex !== liveState.currentQuestionIndex) {
      setLateJoinCatchup(null);
    }
  }, [view, liveState, lateJoinCatchup, deriveLivePhase]);

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      toast.error("Fullscreen is not available in this browser context");
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#070707] text-white flex flex-col items-center justify-center gap-5 relative overflow-hidden">
        <div className="absolute inset-0 pointer-events-none opacity-65">
          <HeroToroidalVortexCanvas variant="hero" />
        </div>
        <FilmGrainOverlay opacity={0.38} />
        <div className="relative z-10 flex flex-col items-center gap-4">
          <GearSpinner size={68} accentColor={SIGNAL.crimson} />
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-white/60">
            Loading quizzes...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f4f4f1] text-[#070707]">
      {/* ── Obsidian Hero Header (list / leaderboard / result / quiz) ── */}
      {view !== "live" && (
        <section className="relative overflow-hidden bg-[#070707] text-white border-b-2 border-[#070707]">
          <HeroToroidalVortexCanvas variant="hero" />
          <FilmGrainOverlay opacity={0.48} />
          <LinedGrid dark withTicks />

          <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-6">
              <div className="min-w-0 max-w-2xl">
                <div className="flex items-center gap-2.5 mb-3">
                  <Link
                    href="/dashboard/iepod"
                    className="font-mono text-[11px] uppercase tracking-[0.16em] text-white/60 hover:text-white transition-colors"
                  >
                    &larr; IEPOD Hub
                  </Link>
                  <span className="text-white/25">/</span>
                  <span className="font-mono text-[11px] uppercase tracking-[0.16em]" style={{ color: SIGNAL.crimson }}>
                    Quizzes &amp; Arena
                  </span>
                </div>
                <TextReveal
                  text={
                    view === "leaderboard"
                      ? "Quiz Standings."
                      : view === "quiz"
                      ? activeQuiz?.title || "Active Quiz."
                      : view === "result"
                      ? "Quiz Summary."
                      : "Quizzes & Live Arena."
                  }
                  as="h1"
                  trigger="onAppear"
                  duration={140}
                  pause={0}
                  delay={0}
                  revealColor={SIGNAL.crimson}
                  revealColor2="#FFFFFF"
                  beforeColor="rgba(255,255,255,0.14)"
                  afterColor="#FFFFFF"
                  className="font-display text-3xl sm:text-5xl font-semibold tracking-tight leading-[1.02] text-white"
                />
                <p className="mt-3 text-sm sm:text-base text-white/65 max-w-xl leading-relaxed">
                  {view === "leaderboard"
                    ? "Cumulative rankings across completed practice quizzes and challenges."
                    : view === "quiz"
                    ? `Question ${currentQ + 1} of ${questions.length} — answer carefully before submitting.`
                    : view === "result"
                    ? "Your attempt is recorded and reflected in overall standings."
                    : "Practice at your own pace or enter a live session code for real-time rounds."}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-0 shrink-0">
                {view !== "list" && (
                  <button
                    type="button"
                    onClick={() => {
                      setView("list");
                      setActiveQuiz(null);
                      setResult(null);
                      setAnswerResponseMs({});
                    }}
                    className={`${TACTILE_SNOW} ${view === "leaderboard" ? "nd-tactile-join-left" : ""} px-4 py-2.5 text-[11px] whitespace-nowrap`}
                  >
                    All Quizzes
                  </button>
                )}
                {view === "list" && (
                  <>
                    <button
                      type="button"
                      onClick={() => setView("leaderboard")}
                      className={`${TACTILE_TEAL} nd-tactile-join-left px-4 py-2.5 text-[11px] whitespace-nowrap`}
                    >
                      Leaderboard
                    </button>
                    <Link
                      href="/dashboard/iepod/spectate"
                      className={`${TACTILE_SNOW} nd-tactile-join-right px-4 py-2.5 text-[11px] whitespace-nowrap`}
                    >
                      Watch-Only
                    </Link>
                  </>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ── Main Workspace ───────────────────────────────────── */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 min-h-[75vh]">
        {/* ── Quiz List ──────────────────────────────────────── */}
        {view === "list" && (
          <div className="space-y-8">
            {/* Live Arena Join Strip */}
            <div className="bg-white border-2 border-[#070707] p-6 sm:p-7">
              <div className="grid lg:grid-cols-[1.25fr_0.9fr] gap-6 items-end">
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2" style={{ backgroundColor: SIGNAL.crimson }} />
                    <p className="font-mono text-[10px] uppercase tracking-[0.18em] font-bold text-[#070707]/60">
                      Live Arena
                    </p>
                  </div>
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#070707] leading-tight">
                    Join with your host code
                  </h2>
                  <p className="text-sm text-[#070707]/65 max-w-lg">
                    Jump straight into live rounds, timed reveals, and real-time standings from your device.
                  </p>
                  <div className="flex flex-col sm:flex-row sm:items-stretch pt-2 max-w-md">
                    <input
                      value={liveJoinCode}
                      onChange={(e) => setLiveJoinCode(e.target.value.toUpperCase())}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && liveJoinCode.trim() && !liveJoining) {
                          void handleJoinLiveArena();
                        }
                      }}
                      placeholder="LIVE CODE"
                      disabled={liveJoining}
                      maxLength={8}
                      aria-label="Live session join code"
                      className="nd-tactile nd-tactile-light nd-tactile-static sm:nd-tactile-join-left w-full sm:flex-1 px-4 py-2.5 font-mono text-sm font-bold tracking-[0.2em] uppercase text-[#070707] placeholder:text-[#070707]/35 placeholder:font-normal placeholder:tracking-[0.14em] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleJoinLiveArena}
                      disabled={liveJoining || !liveJoinCode.trim()}
                      className={`${TACTILE_CRIMSON} sm:nd-tactile-join-right px-5 py-2.5 text-[11px] whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed`}
                    >
                      {liveJoining ? "Entering..." : "Enter Live Arena"}
                    </button>
                  </div>
                </div>

                <div className="border-t-2 lg:border-t-0 lg:border-l-2 border-[#070707]/12 pt-5 lg:pt-0 lg:pl-6 space-y-3">
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] font-bold text-[#070707]/55">
                    Standings &amp; Display
                  </p>
                  <div className="flex flex-col sm:flex-row sm:items-stretch">
                    <button
                      type="button"
                      onClick={() => setView("leaderboard")}
                      className={`${TACTILE_LIME} sm:nd-tactile-join-left flex-1 px-4 py-2.5 text-[11px] whitespace-nowrap`}
                    >
                      Quiz Leaderboard
                    </button>
                    <Link
                      href="/dashboard/iepod/spectate"
                      className={`${TACTILE_LIGHT} sm:nd-tactile-join-right flex-1 px-4 py-2.5 text-[11px] whitespace-nowrap text-center`}
                    >
                      Watch-Only View
                    </Link>
                  </div>
                </div>
              </div>
            </div>

            {/* Live Quizzes Available Now */}
            {liveQuizzes.length > 0 && (
              <div className="bg-[#070707] text-white border-2 border-[#070707] p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 animate-pulse" style={{ backgroundColor: SIGNAL.lime }} />
                    <p className="font-mono text-[10px] uppercase tracking-[0.18em] font-bold text-white/75">
                      Live Sessions Open Now
                    </p>
                  </div>
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/50">
                    {liveQuizzes.length} Active
                  </span>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  {liveQuizzes.map((q) => (
                    <div
                      key={q._id || q.id}
                      className="bg-white/6 border border-white/15 px-4 py-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-display font-semibold text-sm text-white truncate">{q.title}</p>
                        <p className="font-mono text-[11px] text-white/60 mt-1">
                          {q.activeLiveJoinCode
                            ? `CODE: ${q.activeLiveJoinCode}`
                            : "Enter the host code above to join."}
                        </p>
                      </div>
                      {q.activeLiveJoinCode && (
                        <button
                          type="button"
                          onClick={() => setLiveJoinCode(q.activeLiveJoinCode || "")}
                          className={`${TACTILE_LIME} px-3 py-1.5 text-[10px] shrink-0`}
                        >
                          Use Code
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Practice Quizzes */}
            <div className="bg-white border-2 border-[#070707] overflow-hidden">
              <div className="px-5 sm:px-6 py-4 border-b-2 border-[#070707] flex flex-wrap items-center justify-between gap-2 bg-[#fafaf8]">
                <div>
                  <h2 className="font-display font-semibold text-lg text-[#070707]">Practice Quizzes</h2>
                  <p className="text-xs text-[#070707]/60 mt-0.5">
                    Pick a deck and build your cumulative score.
                  </p>
                </div>
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] font-bold px-2.5 py-1 border border-[#070707]/20 text-[#070707]/70">
                  {practiceQuizzes.length} {practiceQuizzes.length === 1 ? "Deck" : "Decks"}
                </span>
              </div>
              <div className="divide-y-2 divide-[#070707]/10">
                {practiceQuizzes.map((q) => {
                  const qId = q._id || q.id || "";
                  return (
                    <div
                      key={qId}
                      className="px-5 sm:px-6 py-5 flex flex-col sm:flex-row sm:items-center gap-4 hover:bg-[#fafaf8] transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display font-semibold text-base text-[#070707] truncate">
                            {q.title}
                          </h3>
                          <span
                            className="font-mono font-bold text-[10px] uppercase tracking-[0.1em] px-2 py-0.5 border border-[#070707] whitespace-nowrap"
                            style={{ backgroundColor: SIGNAL.lavender, color: "#FFFFFF" }}
                          >
                            {QUIZ_TYPE_LABELS[q.quizType]}
                          </span>
                        </div>
                        {q.description && (
                          <p className="text-[#070707]/65 text-sm mt-1.5 line-clamp-2">{q.description}</p>
                        )}
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-[#070707]/55 mt-2.5">
                          <span>{q.questionCount ?? q.questions?.length ?? 0} questions</span>
                          {q.timeLimitMinutes && <span>{q.timeLimitMinutes} min limit</span>}
                          {q.phase && <span>{PHASE_LABELS[q.phase]}</span>}
                        </div>
                      </div>
                      <div className="sm:shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStartQuiz(qId)}
                          className={`${TACTILE_DARK} w-full sm:w-auto px-5 py-2.5 text-[11px] whitespace-nowrap`}
                        >
                          Start Quiz
                        </button>
                      </div>
                    </div>
                  );
                })}
                {practiceQuizzes.length === 0 && (
                  <div className="text-center py-14 px-6">
                    <p className="font-display font-semibold text-base text-[#070707]">
                      No practice quizzes available right now
                    </p>
                    <p className="text-sm text-[#070707]/55 mt-1">
                      Check back later for new challenges.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ── Active Quiz ────────────────────────────────────── */}
        {view === "quiz" && activeQuiz && questions.length > 0 && (
          <div className="max-w-2xl mx-auto space-y-5">
            {/* Progress Header Bar */}
            <div className="bg-[#070707] text-white border-2 border-[#070707] p-5">
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setView("list");
                    setActiveQuiz(null);
                    setAnswerResponseMs({});
                  }}
                  className="font-mono text-[11px] uppercase tracking-[0.14em] px-3 py-1.5 border border-white/25 text-white/80 hover:bg-white hover:text-[#070707] transition-colors"
                  aria-label="Back to quiz list"
                >
                  &larr; Exit
                </button>
                <p className="font-mono text-xs uppercase tracking-[0.16em] font-bold text-white">
                  {String(currentQ + 1).padStart(2, "0")} / {String(questions.length).padStart(2, "0")}
                </p>
                {timeLeft !== null ? (
                  <span
                    className="font-mono font-bold text-xs px-3 py-1.5 border border-[#070707]"
                    style={{
                      backgroundColor: timeLeft <= 30 ? SIGNAL.crimson : SIGNAL.sunny,
                      color: timeLeft <= 30 ? "#FFFFFF" : SIGNAL.obsidian,
                    }}
                  >
                    {Math.floor(timeLeft / 60)}:{String(timeLeft % 60).padStart(2, "0")}
                  </span>
                ) : (
                  <span className="w-16" />
                )}
              </div>
              <p className="font-mono text-[11px] text-white/55 mt-3 truncate">{activeQuiz.title}</p>
              <div className="mt-3 h-1.5 bg-white/15 overflow-hidden">
                <div
                  className="h-full transition-all duration-300"
                  style={{
                    width: `${((currentQ + 1) / questions.length) * 100}%`,
                    backgroundColor: SIGNAL.teal,
                  }}
                />
              </div>
            </div>

            {/* Question Card */}
            <div className="bg-white border-2 border-[#070707] p-6 sm:p-8 space-y-6">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.18em] font-bold text-[#070707]/50">
                  Question {currentQ + 1}
                </span>
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#070707]/45">
                  {Object.keys(answers).length} / {questions.length} answered
                </span>
              </div>

              <h2 className="font-display font-semibold text-xl sm:text-2xl text-[#070707] leading-snug">
                {questions[currentQ].question}
              </h2>

              <div className="space-y-2.5">
                {questions[currentQ].options.map((opt, oi) => {
                  const selected = answers[currentQ] === oi;
                  const marker = optionMarkerStyle(oi);
                  return (
                    <button
                      key={oi}
                      type="button"
                      onClick={() => selectAnswer(currentQ, oi)}
                      className={`w-full text-left flex items-center gap-3.5 px-4 py-3.5 border-2 transition-colors ${
                        selected
                          ? "bg-[#070707] border-[#070707] text-white"
                          : "bg-[#fafaf8] border-[#070707]/20 hover:border-[#070707] text-[#070707]"
                      }`}
                    >
                      <span
                        className="w-8 h-8 shrink-0 flex items-center justify-center border"
                        style={
                          selected
                            ? { backgroundColor: SIGNAL.crimson, color: "#FFFFFF", borderColor: "#FFFFFF" }
                            : marker
                        }
                      >
                        <OptionGlyph index={oi} className="w-3.5 h-3.5" />
                      </span>
                      <span className="text-sm font-medium leading-snug">{opt}</span>
                    </button>
                  );
                })}
              </div>

              {/* Navigation Rail */}
              <div className="pt-4 border-t-2 border-[#070707]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-1.5">
                  {questions.map((_, qi) => {
                    const isCurrent = qi === currentQ;
                    const isAnswered = answers[qi] !== undefined;
                    return (
                      <button
                        key={qi}
                        type="button"
                        onClick={() => moveToQuestion(qi)}
                        aria-label={`Go to question ${qi + 1}`}
                        className="w-3.5 h-3.5 border border-[#070707] transition-colors"
                        style={{
                          backgroundColor: isCurrent
                            ? SIGNAL.crimson
                            : isAnswered
                            ? SIGNAL.teal
                            : "#FFFFFF",
                        }}
                      />
                    );
                  })}
                </div>

                <div className="flex items-stretch shrink-0">
                  <button
                    type="button"
                    onClick={() => moveToQuestion(Math.max(0, currentQ - 1))}
                    disabled={currentQ === 0}
                    className={`${TACTILE_LIGHT} nd-tactile-join-left px-5 py-2.5 text-[11px] disabled:opacity-40`}
                  >
                    Previous
                  </button>
                  {currentQ < questions.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => moveToQuestion(currentQ + 1)}
                      className={`${TACTILE_DARK} nd-tactile-join-right px-6 py-2.5 text-[11px]`}
                    >
                      Next Question
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleSubmitQuiz()}
                      disabled={submitting}
                      className={`${TACTILE_LIME} nd-tactile-join-right px-6 py-2.5 text-[11px] disabled:opacity-50`}
                    >
                      {submitting ? "Submitting..." : "Finish & Submit"}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── Result ─────────────────────────────────────────── */}
        {view === "result" && result && (
          <div className="max-w-xl mx-auto space-y-5">
            <div className="bg-white border-2 border-[#070707] overflow-hidden">
              <div className="bg-[#070707] text-white px-6 py-5 flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/60">
                  Attempt Recorded
                </span>
                <span
                  className="font-mono text-[11px] font-bold px-2.5 py-0.5"
                  style={{
                    backgroundColor: result.percentage >= 70 ? SIGNAL.lime : SIGNAL.sunny,
                    color: SIGNAL.obsidian,
                  }}
                >
                  {result.percentage}%
                </span>
              </div>
              <div className="p-7 text-center space-y-4">
                <div
                  className="w-14 h-14 mx-auto border-2 border-[#070707] flex items-center justify-center"
                  style={{ backgroundColor: SIGNAL.sunny, color: SIGNAL.obsidian }}
                >
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="w-7 h-7" fill="currentColor">
                    <path d="M7 2h10v2h3v3a5 5 0 0 1-5 5h-1.1a4 4 0 0 1-1.9 2.6V17h3v2H9v-2h3v-2.4A4 4 0 0 1 10.1 12H9A5 5 0 0 1 4 7V4h3V2Zm10 4v1a3 3 0 0 1-3 3h1a3 3 0 0 0 3-3V6h-1ZM6 6v1a3 3 0 0 0 3 3H8A3 3 0 0 1 5 7V6h1Z" />
                  </svg>
                </div>
                <div>
                  <h2 className="font-display font-semibold text-2xl sm:text-3xl text-[#070707]">
                    {result.percentage >= 80
                      ? "Excellent Finish"
                      : result.percentage >= 50
                      ? "Solid Effort"
                      : "Keep Practicing"}
                  </h2>
                  <p className="text-sm text-[#070707]/65 mt-1">
                    You scored{" "}
                    <span className="font-mono font-bold text-[#070707]">{result.score}</span> out of{" "}
                    <span className="font-mono font-bold text-[#070707]">{result.maxScore}</span>.
                  </p>
                </div>
                <div className="grid grid-cols-3 border-2 border-[#070707] divide-x-2 divide-[#070707] text-center">
                  <div className="py-3.5 bg-[#fafaf8]">
                    <p className="font-mono font-bold text-xl text-[#070707]">{questions.length}</p>
                    <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#070707]/55">Questions</p>
                  </div>
                  <div className="py-3.5" style={{ backgroundColor: SIGNAL.teal, color: "#FFFFFF" }}>
                    <p className="font-mono font-bold text-xl">{result.score}</p>
                    <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-white/85">Scored</p>
                  </div>
                  <div className="py-3.5 bg-[#fafaf8]">
                    <p className="font-mono font-bold text-xl text-[#070707]">{result.percentage}%</p>
                    <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#070707]/55">Accuracy</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap justify-center items-stretch">
              <button
                type="button"
                onClick={() => {
                  setView("list");
                  setResult(null);
                }}
                className={`${TACTILE_LIGHT} nd-tactile-join-left px-6 py-2.5 text-[11px]`}
              >
                Back to Quizzes
              </button>
              <button
                type="button"
                onClick={() => setView("leaderboard")}
                className={`${TACTILE_DARK} nd-tactile-join-right px-6 py-2.5 text-[11px]`}
              >
                View Leaderboard
              </button>
            </div>
          </div>
        )}

        {/* ── Leaderboard ────────────────────────────────────── */}
        {view === "leaderboard" && (
          <div className="max-w-2xl mx-auto">
            <div className="bg-white border-2 border-[#070707] overflow-hidden">
              <div className="grid grid-cols-[64px_1fr_auto] items-center bg-[#070707] text-white font-mono text-[10px] uppercase tracking-[0.16em] px-5 py-3">
                <span>Rank</span>
                <span>Player</span>
                <span className="text-right">Points</span>
              </div>
              <div className="divide-y divide-[#070707]/12">
                {leaderboard.map((entry) => {
                  const isMe = entry.userId === user?.id;
                  const initials = entry.userName
                    .split(" ")
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((part) => part[0]?.toUpperCase() || "")
                    .join("");
                  const rankBg =
                    entry.rank === 1
                      ? SIGNAL.sunny
                      : entry.rank === 2
                      ? "#D4D4D8"
                      : entry.rank === 3
                      ? "#D98A6C"
                      : undefined;
                  return (
                    <div
                      key={entry.userId}
                      className={`grid grid-cols-[64px_1fr_auto] items-center gap-3 px-5 py-3.5 transition-colors ${
                        isMe ? "bg-[#84CC3D]/18" : "bg-white hover:bg-[#fafaf8]"
                      }`}
                    >
                      <span
                        className="font-mono font-bold text-xs px-2 py-1 text-center border border-[#070707]/25"
                        style={rankBg ? { backgroundColor: rankBg, color: SIGNAL.obsidian, borderColor: SIGNAL.obsidian } : undefined}
                      >
                        #{entry.rank}
                      </span>
                      <div className="min-w-0 flex items-center gap-3">
                        <span
                          className="w-9 h-9 shrink-0 border border-[#070707] flex items-center justify-center font-mono font-bold text-[11px]"
                          style={{
                            backgroundColor: isMe ? SIGNAL.teal : "#070707",
                            color: "#FFFFFF",
                          }}
                        >
                          {initials || "PL"}
                        </span>
                        <p className="font-medium text-sm truncate text-[#070707]">
                          {entry.userName}
                          {isMe && (
                            <span className="ml-2 font-mono text-[10px] uppercase tracking-[0.12em] px-1.5 py-0.5 bg-[#070707] text-white">
                              You
                            </span>
                          )}
                        </p>
                      </div>
                      <span className="font-mono font-bold text-base text-[#070707] text-right">
                        {entry.totalPoints}
                      </span>
                    </div>
                  );
                })}
                {leaderboard.length === 0 && (
                  <p className="text-[#070707]/55 text-sm text-center py-12">
                    No rankings yet. Complete a quiz to appear here.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ── Live Arena Fullscreen Overlay ──────────────────── */}
        {view === "live" && liveState && (
          <div className="fixed inset-0 z-[120] overflow-y-auto overflow-x-hidden bg-[#070707] text-white">
            <div className="fixed inset-0 pointer-events-none opacity-65">
              <HeroToroidalVortexCanvas variant="hero" />
            </div>
            <FilmGrainOverlay opacity={0.38} />
            <LinedGrid dark />

            {livePhaseSplash && (
              <div className="fixed inset-0 z-[140] pointer-events-none flex items-center justify-center px-4">
                <div className="bg-white border-2 border-[#070707] px-8 py-6 text-center animate-scale-in shadow-[6px_6px_0_0_#F02B42]">
                  <p className="font-display font-semibold text-3xl text-[#070707] leading-none">
                    {livePhaseSplash.title}
                  </p>
                  <p className="font-mono text-[#070707]/65 text-xs mt-2 uppercase tracking-[0.16em] font-bold">
                    {livePhaseSplash.subtitle}
                  </p>
                </div>
              </div>
            )}

            <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5">
              {(() => {
                const serverPhase = deriveLiveServerPhase(liveState);
                const liveQuestionPhase = serverPhase;
                const preRevealActive =
                  serverPhase === "leaderboard_reveal" &&
                  preRevealQuestionIndex === liveState.currentQuestionIndex;
                const questionAnswered = liveAnsweredQuestionIndex === liveState.currentQuestionIndex;
                const inQuestionIntroPhase = liveQuestionPhase === "question_intro";
                const inQuestionAnsweringPhase = liveQuestionPhase === "question_answering";
                const inQuestionPhase = inQuestionIntroPhase || inQuestionAnsweringPhase;
                const inLeaderboardPhase = liveQuestionPhase === "leaderboard_reveal" && !preRevealActive;
                const inRevealPhase = liveQuestionPhase === "answer_reveal" || preRevealActive;
                const inWaitingRoom =
                  liveQuestionPhase === "waiting" && !liveState.question && liveState.status !== "ended";
                const inFinalPodium = liveState.status === "ended" && showFinalPodium;
                const optionsVisible = inQuestionAnsweringPhase;
                const phaseTitle = inQuestionIntroPhase
                  ? "Ready Check"
                  : inQuestionAnsweringPhase
                  ? "Answer Now"
                  : inRevealPhase
                  ? "Answer Reveal"
                  : inLeaderboardPhase
                  ? "Leaderboard Moment"
                  : liveState.status === "ended" && !inFinalPodium
                  ? "Round Complete"
                  : inFinalPodium
                  ? "Final Podium"
                  : "Get Ready";
                const phaseAnimationClass = inQuestionPhase
                  ? "animate-fade-in-up"
                  : inRevealPhase
                  ? "animate-slide-left"
                  : inLeaderboardPhase
                  ? "animate-scale-in"
                  : "animate-fade-in";
                const liveLeaderboardSource =
                  liveLeaderboard.length > 0
                    ? liveLeaderboard
                    : ((liveState as (LiveQuizState & { leaderboard?: LiveLeaderboardItem[] }) | null)
                        ?.leaderboard || []);
                const myStanding = currentUserLiveRank
                  ? liveLeaderboardSource.find((entry) => entry.rank === currentUserLiveRank) || null
                  : null;
                const viewerResultLabel = myStanding
                  ? myStanding.rank <= 3
                    ? `You finished #${myStanding.rank} on the podium`
                    : `You finished #${myStanding.rank} overall`
                  : "Final standings";

                return (
                  <div className="min-h-[calc(100dvh-2.5rem)] grid lg:grid-cols-[1fr_290px] gap-5 items-start pb-6">
                    <section className="space-y-4 w-full max-w-2xl mx-auto lg:mx-0">
                      {/* Session Header Bar */}
                      <div className="bg-white/6 backdrop-blur-sm border border-white/20 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span
                                className="w-2 h-2"
                                style={{
                                  backgroundColor:
                                    liveWsStatus === "open"
                                      ? SIGNAL.lime
                                      : liveWsStatus === "connecting"
                                      ? SIGNAL.sunny
                                      : SIGNAL.crimson,
                                }}
                              />
                              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/65">
                                {liveWsStatus === "open"
                                  ? "Live"
                                  : liveWsStatus === "connecting"
                                  ? "Connecting"
                                  : "Reconnecting"}
                              </p>
                            </div>
                            <h2 className="font-display font-semibold text-xl sm:text-2xl text-white leading-tight mt-1 truncate">
                              {liveState.quizTitle}
                            </h2>
                            <p className="font-mono text-[11px] text-white/60 mt-1">
                              CODE {liveState.joinCode} &bull; {liveState.participantsCount} players
                            </p>
                          </div>
                          <div className="flex items-stretch shrink-0">
                            <button
                              type="button"
                              onClick={toggleFullscreen}
                              className={`${TACTILE_SNOW} nd-tactile-join-left px-3 py-2 text-[10px]`}
                            >
                              {isFullscreen ? "Exit" : "Fullscreen"}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setLiveSoundSettings((prev) => ({ ...prev, muted: !prev.muted }))
                              }
                              className={`${TACTILE_SNOW} nd-tactile-join-mid px-3 py-2 text-[10px]`}
                            >
                              {liveSoundSettings.muted ? "Unmute" : "Mute"}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                window.localStorage.removeItem(LIVE_JOIN_CODE_STORAGE_KEY);
                                setLiveReadyMarked(false);
                                setView("list");
                              }}
                              className={`${TACTILE_CRIMSON} nd-tactile-join-right px-3 py-2 text-[10px]`}
                            >
                              Leave
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Stage Card */}
                      <div className="bg-white text-[#070707] border-2 border-[#070707] p-5 sm:p-6 relative overflow-visible">
                        <div className="flex items-center justify-between gap-3 mb-2">
                          <span className="font-mono text-[10px] uppercase tracking-[0.16em] font-bold text-[#070707]/60">
                            {inFinalPodium || liveState.status === "ended"
                              ? "Session Complete"
                              : liveState.currentQuestionIndex < 0
                              ? "Waiting Room"
                              : `Question ${liveState.currentQuestionIndex + 1} of ${liveState.totalQuestions}`}
                          </span>
                          {inQuestionAnsweringPhase && (
                            <span
                              className="px-3 py-1 font-mono font-bold text-xs border border-[#070707]"
                              style={{
                                backgroundColor:
                                  liveRemainingSeconds <= 5 ? SIGNAL.crimson : SIGNAL.lime,
                                color: liveRemainingSeconds <= 5 ? "#FFFFFF" : SIGNAL.obsidian,
                              }}
                            >
                              {liveRemainingSeconds}s
                            </span>
                          )}
                        </div>

                        <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#070707]/50 mb-4 pb-3 border-b border-[#070707]/12">
                          {phaseTitle}
                        </p>

                        <div
                          className={`relative space-y-4 ${phaseAnimationClass} ${
                            livePhasePulse ? "animate-pulse-soft" : ""
                          }`}
                        >
                          {joinPopups.map((popup) => {
                            const popupBg =
                              popup.tone === "teal"
                                ? SIGNAL.teal
                                : popup.tone === "coral"
                                ? SIGNAL.crimson
                                : popup.tone === "sunny"
                                ? SIGNAL.sunny
                                : SIGNAL.lavender;
                            return (
                              <div
                                key={popup.id}
                                className="absolute z-20 pointer-events-none animate-rank-enter"
                                style={{ left: `${popup.x}%`, top: `${popup.y}%` }}
                              >
                                <div
                                  className="w-10 h-10 border-2 border-[#070707] flex items-center justify-center font-mono font-bold text-[11px] animate-waitroom-bounce"
                                  style={{
                                    backgroundColor: popupBg,
                                    color: popup.tone === "sunny" ? SIGNAL.obsidian : "#FFFFFF",
                                  }}
                                >
                                  {popup.label}
                                </div>
                              </div>
                            );
                          })}

                          {inWaitingRoom && (
                            <div className="bg-[#fafaf8] border border-[#070707]/15 p-6 text-center space-y-4">
                              <h3 className="font-display font-semibold text-2xl text-[#070707]">
                                You are in the lobby
                              </h3>
                              <p className="text-sm text-[#070707]/65 max-w-md mx-auto">
                                Waiting for the host to start the next round. Mark yourself ready when set.
                              </p>
                              <div className="inline-flex items-center gap-2 border border-[#070707]/25 bg-white px-3.5 py-1.5">
                                <span
                                  className="w-2 h-2 animate-pulse"
                                  style={{ backgroundColor: SIGNAL.teal }}
                                />
                                <span className="font-mono font-bold text-[11px] text-[#070707] uppercase tracking-[0.12em]">
                                  {liveState.participantsCount} connected
                                </span>
                              </div>
                              <div>
                                <button
                                  type="button"
                                  onClick={handleToggleLiveReady}
                                  disabled={liveReadySubmitting}
                                  className={`${
                                    liveReadyMarked ? TACTILE_TEAL : TACTILE_SUNNY
                                  } px-6 py-2.5 text-[11px] disabled:opacity-50`}
                                >
                                  {liveReadySubmitting
                                    ? "Updating..."
                                    : liveReadyMarked
                                    ? "Ready Confirmed"
                                    : "I'm Ready"}
                                </button>
                                <p className="font-mono text-[11px] text-[#070707]/60 mt-2.5">
                                  Ready: <span className="font-bold text-[#070707]">{liveState.readyParticipantsCount ?? 0}</span>
                                </p>
                              </div>
                            </div>
                          )}

                          {liveState.status === "ended" && (
                            <div className="bg-[#fafaf8] border border-[#070707]/15 p-5 text-center">
                              <p className="font-display font-semibold text-xl text-[#070707]">
                                Round complete. Well played.
                              </p>
                              <p className="text-sm text-[#070707]/60 mt-1">
                                {showFinalPodium
                                  ? viewerResultLabel
                                  : "Final podium spotlight is coming up shortly."}
                              </p>
                            </div>
                          )}

                          {inQuestionPhase && liveState.question && (
                            <div key={`question-${liveState.currentQuestionIndex}`} className="space-y-4">
                              <h3 className="font-display font-semibold text-xl sm:text-2xl text-[#070707] leading-snug">
                                {liveState.question.question}
                              </h3>

                              {lateJoinCatchup &&
                                lateJoinCatchup.questionIndex === liveState.currentQuestionIndex && (
                                  <div
                                    className="border-2 border-[#070707] px-4 py-3 flex items-center justify-between gap-3"
                                    style={{ backgroundColor: SIGNAL.sunny, color: SIGNAL.obsidian }}
                                  >
                                    <p className="font-mono text-[11px] font-bold">
                                      Round in progress. Next question in {liveRemainingSeconds}s.
                                    </p>
                                    {lateJoinCatchup.dismissible && (
                                      <button
                                        type="button"
                                        onClick={() => setLateJoinCatchup(null)}
                                        className="bg-white border border-[#070707] px-2 py-1 font-mono text-[10px] font-bold uppercase"
                                      >
                                        Dismiss
                                      </button>
                                    )}
                                  </div>
                                )}

                              {inQuestionIntroPhase && (
                                <div
                                  className="border-2 border-[#070707] px-4 py-3 text-center"
                                  style={{ backgroundColor: SIGNAL.sunny, color: SIGNAL.obsidian }}
                                >
                                  <p className="font-mono font-bold text-xs uppercase tracking-[0.12em]">
                                    Get ready &mdash; answering opens in {liveRemainingSeconds}s
                                  </p>
                                </div>
                              )}

                              {optionsVisible && (
                                <div className="grid sm:grid-cols-2 gap-3">
                                  {liveState.question.options.map((opt, idx) => {
                                    const selectedForCurrentQuestion =
                                      liveSelectedOptionByQuestion[liveState.currentQuestionIndex];
                                    const isSelected = selectedForCurrentQuestion === idx;
                                    const marker = optionMarkerStyle(idx);
                                    return (
                                      <button
                                        key={`${liveState.currentQuestionIndex}-${idx}`}
                                        type="button"
                                        onClick={() => handleLiveAnswer(idx)}
                                        disabled={
                                          questionAnswered || liveSubmitting || liveRemainingSeconds <= 0
                                        }
                                        className={`text-left border-2 p-4 transition-colors disabled:opacity-60 ${
                                          isSelected
                                            ? "bg-[#070707] border-[#070707] text-white"
                                            : "bg-[#fafaf8] border-[#070707]/25 hover:border-[#070707] text-[#070707]"
                                        }`}
                                      >
                                        <div className="flex items-center gap-2.5 mb-1.5">
                                          <span
                                            className="w-7 h-7 shrink-0 border flex items-center justify-center"
                                            style={
                                              isSelected
                                                ? {
                                                    backgroundColor: SIGNAL.crimson,
                                                    color: "#FFFFFF",
                                                    borderColor: "#FFFFFF",
                                                  }
                                                : marker
                                            }
                                          >
                                            <OptionGlyph index={idx} className="w-3.5 h-3.5" />
                                          </span>
                                          <span
                                            className={`font-mono text-[10px] uppercase tracking-[0.14em] font-bold ${
                                              isSelected ? "text-white/70" : "text-[#070707]/50"
                                            }`}
                                          >
                                            Option {String.fromCharCode(65 + idx)}
                                          </span>
                                        </div>
                                        <p className="font-medium text-sm pl-9 leading-snug">{opt}</p>
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}

                          {inRevealPhase && (
                            <div
                              key={`reveal-${liveState.currentQuestionIndex}`}
                              className="space-y-5 animate-scale-in"
                            >
                              {(() => {
                                const revealCorrectIndex = liveState.question?.correctIndex;
                                const revealCorrectLetter =
                                  typeof revealCorrectIndex === "number"
                                    ? String.fromCharCode(65 + revealCorrectIndex)
                                    : null;
                                const revealCorrectOption = liveState.question?.correctOption || null;
                                return (
                                  <div
                                    className="border-2 border-[#070707] px-4 py-3 text-center"
                                    style={{ backgroundColor: SIGNAL.teal, color: "#FFFFFF" }}
                                  >
                                    <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white/85">
                                      Correct Answer
                                    </p>
                                    <p className="font-display font-semibold text-lg mt-0.5">
                                      {revealCorrectLetter || "—"}
                                      {revealCorrectOption ? `: ${revealCorrectOption}` : ""}
                                    </p>
                                  </div>
                                );
                              })()}

                              <div className="text-center space-y-1">
                                <h3 className="font-display font-semibold text-2xl text-[#070707]">
                                  Answer Breakdown
                                </h3>
                                {(() => {
                                  if (preRevealActive) {
                                    return (
                                      <p className="text-sm text-[#070707]/60">
                                        Reveal starting momentarily...
                                      </p>
                                    );
                                  }
                                  const feedback =
                                    liveAnswerResultByQuestion[liveState.currentQuestionIndex];
                                  if (!feedback) {
                                    return (
                                      <p className="text-sm text-[#070707]/60">
                                        No locked answer recorded from this device.
                                      </p>
                                    );
                                  }
                                  return (
                                    <p
                                      className="font-mono text-xs font-bold uppercase tracking-[0.1em]"
                                      style={{
                                        color: feedback.isCorrect ? SIGNAL.teal : SIGNAL.crimson,
                                      }}
                                    >
                                      {feedback.isCorrect
                                        ? `Correct!${feedback.pointsAwarded > 0 ? ` +${feedback.pointsAwarded} pts` : ""}`
                                        : "Not this round — bounce back next."}
                                    </p>
                                  );
                                })()}
                              </div>

                              <div className="bg-[#fafaf8] border border-[#070707]/15 p-4 sm:p-5">
                                <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-[#070707]/55 mb-4">
                                  <span>Answer Spread</span>
                                  <span>Vote Share</span>
                                </div>
                                {preRevealActive ? (
                                  <div className="min-h-[14rem] flex items-center justify-center">
                                    <GearSpinner size={48} accentColor={SIGNAL.teal} />
                                  </div>
                                ) : (
                                  (() => {
                                    const sourceDistribution =
                                      liveState.question?.optionDistribution || [];
                                    const usingFallback = sourceDistribution.length === 0;
                                    const distribution = usingFallback
                                      ? (liveState.question?.options || []).map(
                                          (option, optionIndex) => ({
                                            optionIndex,
                                            option,
                                            count: 0,
                                            percent: 0,
                                          })
                                        )
                                      : sourceDistribution;
                                    return (
                                      <div className="grid grid-cols-4 gap-2.5 sm:gap-4 items-end min-h-[16rem]">
                                        {distribution.map((opt, distIdx) => {
                                          const isCorrect =
                                            liveState.question?.correctIndex === opt.optionIndex;
                                          const isMyChoice =
                                            liveAnswerResultByQuestion[
                                              liveState.currentQuestionIndex
                                            ]?.selectedOption === opt.optionIndex;
                                          const marker = optionMarkerStyle(opt.optionIndex);
                                          return (
                                            <div
                                              key={`dist-${opt.optionIndex}`}
                                              className="flex flex-col items-center justify-end gap-2 animate-elastic-rise"
                                              style={{
                                                animationDelay: `${distIdx * 100}ms`,
                                                animationFillMode: "both",
                                              }}
                                            >
                                              <span className="font-mono font-bold text-xs text-[#070707]">
                                                {opt.percent}%
                                              </span>
                                              <div
                                                className="w-full h-36 sm:h-44 bg-[#e4e4e0] border-2 relative overflow-hidden"
                                                style={{
                                                  borderColor: isCorrect
                                                    ? SIGNAL.teal
                                                    : isMyChoice
                                                    ? SIGNAL.lavender
                                                    : "rgba(7,7,7,0.2)",
                                                }}
                                              >
                                                <div
                                                  className="absolute bottom-0 left-0 right-0 transition-all duration-700"
                                                  style={{
                                                    height: `${Math.max(8, opt.percent)}%`,
                                                    backgroundColor: usingFallback
                                                      ? "#c7c7c2"
                                                      : isCorrect
                                                      ? SIGNAL.teal
                                                      : isMyChoice
                                                      ? SIGNAL.lavender
                                                      : "#070707",
                                                    transitionDelay: `${distIdx * 120}ms`,
                                                  }}
                                                />
                                              </div>
                                              <div className="flex items-center gap-1.5">
                                                <span
                                                  className="w-6 h-6 border flex items-center justify-center"
                                                  style={marker}
                                                >
                                                  <OptionGlyph
                                                    index={opt.optionIndex}
                                                    className="w-3 h-3"
                                                  />
                                                </span>
                                                <span className="font-mono text-xs font-bold text-[#070707]">
                                                  {opt.count}
                                                </span>
                                              </div>
                                              <p className="text-[11px] font-medium text-[#070707]/65 text-center leading-tight line-clamp-2 min-h-8">
                                                {opt.option}
                                              </p>
                                              <div className="min-h-4 flex flex-wrap justify-center gap-1">
                                                {isCorrect && (
                                                  <span
                                                    className="px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-white"
                                                    style={{ backgroundColor: SIGNAL.teal }}
                                                  >
                                                    Correct
                                                  </span>
                                                )}
                                                {isMyChoice && (
                                                  <span
                                                    className="px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-white"
                                                    style={{ backgroundColor: SIGNAL.lavender }}
                                                  >
                                                    Yours
                                                  </span>
                                                )}
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    );
                                  })()
                                )}
                              </div>
                            </div>
                          )}

                          {inLeaderboardPhase && (
                            <div
                              key={`leaderboard-${liveState.currentQuestionIndex}-${liveLeaderboardTransitionTick}`}
                              className="space-y-4"
                            >
                              <div className="text-center">
                                <h3 className="font-display font-semibold text-2xl text-[#070707]">
                                  Scoreboard Reveal
                                </h3>
                                <p className="text-xs text-[#070707]/60 mt-1">
                                  Top performers updating in real time.
                                </p>
                                {liveRemainingSeconds <= 2 && (
                                  <p className="font-mono text-[11px] font-bold text-[#F02B42] mt-2 animate-pulse">
                                    Next question starting...
                                  </p>
                                )}
                              </div>
                              <div className="border-2 border-[#070707] divide-y divide-[#070707]/15">
                                {liveTopTen.map((item) => {
                                  const movement = liveRankMovementByUser[item.userId] || 0;
                                  return (
                                    <div
                                      key={item.userId}
                                      ref={(el) => {
                                        leaderboardRowRefs.current[item.userId] = el;
                                      }}
                                      className="flex items-center justify-between px-4 py-3 will-change-transform animate-rank-enter"
                                      style={{
                                        backgroundColor:
                                          movement > 0
                                            ? "rgba(62,168,152,0.14)"
                                            : movement < 0
                                            ? "rgba(240,43,66,0.10)"
                                            : "#FFFFFF",
                                      }}
                                    >
                                      <div className="flex items-center gap-3 min-w-0">
                                        <span className="font-mono font-bold text-sm text-[#070707] w-7">
                                          #{item.rank}
                                        </span>
                                        <p className="font-medium text-sm text-[#070707] truncate">
                                          {item.userName}
                                        </p>
                                        {movement > 0 && (
                                          <span
                                            className="font-mono text-[10px] font-bold"
                                            style={{ color: SIGNAL.teal }}
                                          >
                                            +{movement}
                                          </span>
                                        )}
                                        {movement < 0 && (
                                          <span
                                            className="font-mono text-[10px] font-bold"
                                            style={{ color: SIGNAL.crimson }}
                                          >
                                            {movement}
                                          </span>
                                        )}
                                      </div>
                                      <span className="font-mono font-bold text-lg text-[#070707]">
                                        {liveDisplayedScoreByUser[item.userId] ?? item.totalScore}
                                      </span>
                                    </div>
                                  );
                                })}
                                {liveLeaderboard.length === 0 && (
                                  <p className="text-[#070707]/50 text-sm text-center py-6">
                                    Waiting for score updates...
                                  </p>
                                )}
                              </div>
                            </div>
                          )}

                          {liveState.status === "ended" && !showFinalPodium && (
                            <div className="bg-[#fafaf8] border border-[#070707]/15 p-6 text-center">
                              <p className="font-display font-semibold text-base text-[#070707]">
                                Preparing Final Top 3 podium...
                              </p>
                            </div>
                          )}

                          {liveState.status === "ended" && showFinalPodium && (
                            <div className="space-y-4 animate-scale-in">
                              <div className="text-center">
                                <h3 className="font-display font-semibold text-2xl text-[#070707]">
                                  Final Top 3
                                </h3>
                                <p className="font-mono text-[11px] text-[#070707]/60 uppercase tracking-[0.14em] mt-1">
                                  {viewerResultLabel}
                                </p>
                              </div>
                              <div className="grid sm:grid-cols-3 gap-3 items-end">
                                {[3, 2, 1].map((rankLabel, index) => {
                                  const podiumItem = liveTopTen.find((item) => item.rank === rankLabel);
                                  if (!podiumItem) return null;
                                  const heights = ["min-h-[120px]", "min-h-[144px]", "min-h-[168px]"];
                                  const initials = podiumItem.userName
                                    .split(" ")
                                    .filter(Boolean)
                                    .slice(0, 2)
                                    .map((part) => part[0]?.toUpperCase() || "")
                                    .join("");
                                  const bg =
                                    podiumItem.rank === 1
                                      ? SIGNAL.sunny
                                      : podiumItem.rank === 2
                                      ? "#E4E4E7"
                                      : "#D98A6C";
                                  return (
                                    <div
                                      key={podiumItem.userId}
                                      className={`border-2 border-[#070707] p-4 text-center flex flex-col justify-end animate-flip-reveal ${heights[index]}`}
                                      style={{
                                        backgroundColor: bg,
                                        color: SIGNAL.obsidian,
                                        animationDelay: `${index * 420}ms`,
                                        animationFillMode: "both",
                                      }}
                                    >
                                      <div className="w-10 h-10 bg-white border-2 border-[#070707] mx-auto mb-2 flex items-center justify-center font-mono font-bold text-xs">
                                        {initials || "PL"}
                                      </div>
                                      <span className="mx-auto px-2 py-0.5 bg-[#070707] text-white font-mono text-[10px] font-bold uppercase mb-1">
                                        #{podiumItem.rank}
                                      </span>
                                      <p className="font-display font-semibold text-sm truncate">
                                        {podiumItem.userName}
                                      </p>
                                      <p className="font-mono font-bold text-lg mt-0.5">
                                        {podiumItem.totalScore}
                                      </p>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </section>

                    <aside className="hidden lg:block space-y-3 sticky top-5">
                      <div className="bg-white/6 backdrop-blur-sm border border-white/20 p-4">
                        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/55">
                          Current #1
                        </p>
                        {liveTopTen[0] ? (
                          <>
                            <p className="font-display font-semibold text-lg text-white mt-1 truncate">
                              {liveTopTen[0].userName}
                            </p>
                            <p
                              className="font-mono font-bold text-3xl leading-none mt-1.5"
                              style={{ color: SIGNAL.lime }}
                            >
                              {liveDisplayedScoreByUser[liveTopTen[0].userId] ??
                                liveTopTen[0].totalScore}
                            </p>
                          </>
                        ) : (
                          <p className="text-sm text-white/50 mt-2">No rank yet</p>
                        )}
                      </div>

                      <div className="bg-white/6 backdrop-blur-sm border border-white/20 p-4">
                        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/55">
                          Session Tip
                        </p>
                        <p className="text-sm text-white/80 mt-1.5 leading-relaxed">
                          {inQuestionPhase
                            ? "Trust your first instinct and lock in before the timer runs out."
                            : inRevealPhase
                            ? "Review the vote spread to spot patterns for upcoming rounds."
                            : inLeaderboardPhase
                            ? "One quick round can jump you several places on the board."
                            : "Tap ready when you are set for the host to launch."}
                        </p>
                      </div>
                    </aside>
                  </div>
                );
              })()}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
