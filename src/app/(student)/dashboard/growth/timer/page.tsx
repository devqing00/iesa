"use client";

import { useGrowthData } from "@/hooks/useGrowthData";
import Link from "next/link";
import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
} from "@/components/landing/MotionPrimitives";
import { TextReveal } from "@/components/landing/TextReveal";
import { TACTILE_CRIMSON, TACTILE_DARK, TACTILE_LIGHT } from "@/components/student/StudentPrimitives";

/* ─── Types ─── */
type TimerMode = "focus" | "shortBreak" | "longBreak";

interface SessionRecord {
  id: string;
  mode: TimerMode;
  duration: number;
  completedAt?: string;
  timestamp?: string;
  date: string;
  label?: string;
}

interface TimerSettings {
  focusDuration: number;
  shortBreakDuration: number;
  longBreakDuration: number;
  autoStartBreaks: boolean;
  soundEnabled: boolean;
  dailyGoalMinutes?: number;
}

/* ─── Constants ─── */
const DEFAULT_SETTINGS: TimerSettings = {
  focusDuration: 25,
  shortBreakDuration: 5,
  longBreakDuration: 15,
  autoStartBreaks: false,
  soundEnabled: true,
  dailyGoalMinutes: 120,
};

const MODE_CONFIG: Record<
  TimerMode,
  { label: string; color: string; ink: string; darkText: string }
> = {
  focus: { label: "Focus", color: "#F02B42", ink: "#FFFFFF", darkText: "#B8192C" },
  shortBreak: { label: "Short Break", color: "#3EA898", ink: "#070707", darkText: "#15574D" },
  longBreak: { label: "Long Break", color: "#E0B434", ink: "#070707", darkText: "#6E5409" },
};

const PRESETS: { id: string; label: string; focus: number; shortBreak: number; longBreak: number; note: string }[] = [
  { id: "sprint", label: "15 / 3", focus: 15, shortBreak: 3, longBreak: 10, note: "Quick warm-up" },
  { id: "classic", label: "25 / 5", focus: 25, shortBreak: 5, longBreak: 15, note: "Classic Pomodoro" },
  { id: "deep", label: "50 / 10", focus: 50, shortBreak: 10, longBreak: 20, note: "Deep reading" },
  { id: "exam", label: "90 / 20", focus: 90, shortBreak: 20, longBreak: 30, note: "Exam block" },
];

/* ─── Soft brown noise generator ─── */
function createBrownNoise(ctx: AudioContext): { source: AudioBufferSourceNode } {
  const bufferSize = ctx.sampleRate * 3;
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const output = buffer.getChannelData(0);
  let lastOut = 0;
  for (let i = 0; i < bufferSize; i++) {
    const white = Math.random() * 2 - 1;
    output[i] = (lastOut + 0.02 * white) / 1.02;
    lastOut = output[i];
    output[i] *= 2.2;
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;

  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 420;

  const gain = ctx.createGain();
  gain.gain.value = 0.06;

  source.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  source.start();
  return { source };
}

function playChime(completedMode: TimerMode, ctx?: AudioContext | null) {
  try {
    const AudioCtx = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    const context = ctx && ctx.state !== "closed" ? ctx : AudioCtx ? new AudioCtx() : null;
    if (!context) return;
    if (context.state === "suspended") context.resume().catch(() => undefined);
    const master = context.createGain();
    master.connect(context.destination);
    const start = context.currentTime + 0.02;
    master.gain.setValueAtTime(0.0001, start);
    master.gain.exponentialRampToValueAtTime(0.24, start + 0.04);
    master.gain.exponentialRampToValueAtTime(0.0001, start + 2.2);

    const notes = completedMode === "focus" ? [523.25, 659.25, 783.99, 1046.5] : [659.25, 587.33, 659.25];
    notes.forEach((freq, i) => {
      const osc = context.createOscillator();
      const g = context.createGain();
      osc.type = "triangle";
      osc.frequency.value = freq;
      osc.connect(g);
      g.connect(master);
      const t0 = start + i * 0.24;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.9, t0 + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
      osc.start(t0);
      osc.stop(t0 + 0.25);
    });
  } catch {
    // audio unsupported
  }
}

export default function StudyTimerPage() {
  const [settings, setSettings] = useGrowthData<TimerSettings>("timer-settings", "iesa-timer-settings", DEFAULT_SETTINGS);
  const [history, setHistory] = useGrowthData<SessionRecord[]>("timer-history", "iesa-timer-history", []);

  const [mode, setMode] = useState<TimerMode>("focus");
  const [timeLeft, setTimeLeft] = useState(() => (settings.focusDuration || 25) * 60);
  const [isRunning, setIsRunning] = useState(false);
  const [sessionsThisRun, setSessionsThisRun] = useState(0);
  const [taskLabel, setTaskLabel] = useState("");
  const [ambientOn, setAmbientOn] = useState(false);
  const [panelTab, setPanelTab] = useState<"history" | "settings">("history");

  const [draftDurations, setDraftDurations] = useState<{
    focus: string | null;
    shortBreak: string | null;
    longBreak: string | null;
    dailyGoal: string | null;
  }>({
    focus: null,
    shortBreak: null,
    longBreak: null,
    dailyGoal: null,
  });

  const endTimeRef = useRef<number | null>(null);
  const activeMinutesRef = useRef<number>(settings.focusDuration || 25);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const ambientRef = useRef<{ ctx: AudioContext; source: AudioBufferSourceNode } | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const ensureAudioUnlocked = useCallback(() => {
    try {
      const AudioCtx = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
        audioCtxRef.current = new AudioCtx();
      }
      if (audioCtxRef.current.state === "suspended") {
        audioCtxRef.current.resume().catch(() => undefined);
      }
      return audioCtxRef.current;
    } catch {
      return null;
    }
  }, []);

  const getDuration = useCallback(
    (m: TimerMode) => {
      if (m === "focus") return (settings.focusDuration || 25) * 60;
      if (m === "shortBreak") return (settings.shortBreakDuration || 5) * 60;
      return (settings.longBreakDuration || 15) * 60;
    },
    [settings.focusDuration, settings.shortBreakDuration, settings.longBreakDuration],
  );

  // Derived remaining seconds when idle so settings updates show immediately without an effect
  const effectiveTimeLeft = isRunning ? timeLeft : timeLeft > 0 && timeLeft !== getDuration(mode) ? timeLeft : getDuration(mode);

  // Ambient brown noise
  useEffect(() => {
    if (ambientOn && isRunning) {
      try {
        const AudioCtx = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const { source } = createBrownNoise(ctx);
        ambientRef.current = { ctx, source };
      } catch {}
    }
    return () => {
      if (ambientRef.current) {
        try {
          ambientRef.current.source.stop();
          ambientRef.current.ctx.close().catch(() => undefined);
        } catch {}
        ambientRef.current = null;
      }
    };
  }, [ambientOn, isRunning]);

  // Stats & 7-day chart computed via useMemo
  const { todayMinutes, todaySessions, streak, last7Days, totalMinutes } = useMemo(() => {
    const todayStr = new Date().toDateString();
    const focusRecords = history.filter((r) => r.mode === "focus");
    const todayFocus = focusRecords.filter((r) => r.date === todayStr);
    const todayMinutes = todayFocus.reduce((s, r) => s + (Number(r.duration) || 0), 0);
    const totalMinutes = focusRecords.reduce((s, r) => s + (Number(r.duration) || 0), 0);

    const uniqueDates = new Set(focusRecords.map((r) => r.date));
    let streak = 0;
    const cursor = new Date();
    for (let i = 0; i < 365; i++) {
      const ds = cursor.toDateString();
      if (uniqueDates.has(ds)) {
        streak++;
      } else if (i > 0) {
        break;
      }
      cursor.setDate(cursor.getDate() - 1);
    }

    const last7Days: { label: string; minutes: number; isToday: boolean }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const ds = d.toDateString();
      const mins = focusRecords
        .filter((r) => r.date === ds)
        .reduce((s, r) => s + (Number(r.duration) || 0), 0);
      last7Days.push({
        label: d.toLocaleDateString("en-US", { weekday: "short" }),
        minutes: mins,
        isToday: i === 0,
      });
    }

    return { todayMinutes, todaySessions: todayFocus.length, streak, last7Days, totalMinutes };
  }, [history]);

  const maxBar = Math.max(30, ...last7Days.map((d) => d.minutes));
  const dailyGoal = Math.max(15, settings.dailyGoalMinutes || 120);
  const goalPct = Math.min(100, Math.round((todayMinutes / dailyGoal) * 100));

  const completePhase = useCallback(
    (completedMode: TimerMode, countAsDone: boolean) => {
      endTimeRef.current = null;
      setIsRunning(false);
      if (settings.soundEnabled) playChime(completedMode, audioCtxRef.current);

      if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted" && document.hidden) {
        new Notification(
          completedMode === "focus" ? "Focus session complete" : "Break over — ready for focus?",
          { body: taskLabel.trim() || "Session logged to your Growth Hub." },
        );
      }

      if (completedMode === "focus" && countAsDone) {
        const iso = new Date().toISOString();
        const record: SessionRecord = {
          id: `${Date.now()}`,
          mode: "focus",
          duration: activeMinutesRef.current,
          completedAt: iso,
          timestamp: iso,
          date: new Date().toDateString(),
          label: taskLabel.trim() || undefined,
        };
        setHistory((prev) => [record, ...prev].slice(0, 200));

        const nextCount = sessionsThisRun + 1;
        setSessionsThisRun(nextCount);
        const nextMode: TimerMode = nextCount % 4 === 0 ? "longBreak" : "shortBreak";
        setMode(nextMode);
        setTimeLeft(getDuration(nextMode));
        activeMinutesRef.current = Math.round(getDuration(nextMode) / 60);

        if (settings.autoStartBreaks) {
          endTimeRef.current = Date.now() + getDuration(nextMode) * 1000;
          setIsRunning(true);
        }
      } else if (completedMode === "focus") {
        setMode("shortBreak");
        setTimeLeft(getDuration("shortBreak"));
        activeMinutesRef.current = settings.shortBreakDuration || 5;
      } else {
        setMode("focus");
        setTimeLeft(getDuration("focus"));
        activeMinutesRef.current = settings.focusDuration || 25;
      }
    },
    [settings, taskLabel, setHistory, sessionsThisRun, getDuration],
  );

  // Drift-free timer loop
  useEffect(() => {
    if (!isRunning) {
      if (intervalRef.current) clearInterval(intervalRef.current);
      return;
    }
    if (!endTimeRef.current) {
      endTimeRef.current = Date.now() + timeLeft * 1000;
    }
    intervalRef.current = setInterval(() => {
      if (!endTimeRef.current) return;
      const rem = Math.max(0, Math.ceil((endTimeRef.current - Date.now()) / 1000));
      setTimeLeft(rem);
      if (rem <= 0) {
        if (intervalRef.current) clearInterval(intervalRef.current);
        completePhase(mode, true);
      }
    }, 250);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [isRunning, mode, completePhase, timeLeft]);

  // Update browser tab title while running
  useEffect(() => {
    if (!isRunning) return;
    const prev = document.title;
    const mm = String(Math.floor(timeLeft / 60)).padStart(2, "0");
    const ss = String(timeLeft % 60).padStart(2, "0");
    document.title = `${mm}:${ss} · ${MODE_CONFIG[mode].label} — iesaui®`;
    return () => {
      document.title = prev;
    };
  }, [isRunning, timeLeft, mode]);

  const toggleRun = useCallback(() => {
    if (isRunning) {
      endTimeRef.current = null;
      setIsRunning(false);
    } else {
      ensureAudioUnlocked();
      if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "default") {
        Notification.requestPermission().catch(() => undefined);
      }
      const secs = timeLeft > 0 ? timeLeft : getDuration(mode);
      setTimeLeft(secs);
      endTimeRef.current = Date.now() + secs * 1000;
      activeMinutesRef.current = Math.max(1, Math.round(getDuration(mode) / 60));
      setIsRunning(true);
    }
  }, [isRunning, timeLeft, getDuration, mode, ensureAudioUnlocked]);

  // Keyboard shortcut: Space toggles start/pause when not typing
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON") return;
      e.preventDefault();
      toggleRun();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleRun]);

  const switchMode = (m: TimerMode) => {
    endTimeRef.current = null;
    setIsRunning(false);
    setMode(m);
    const secs = getDuration(m);
    setTimeLeft(secs);
    activeMinutesRef.current = Math.round(secs / 60);
  };

  const resetTimer = () => {
    endTimeRef.current = null;
    setIsRunning(false);
    const secs = getDuration(mode);
    setTimeLeft(secs);
    activeMinutesRef.current = Math.round(secs / 60);
  };

  const extendFive = () => {
    const add = 5 * 60;
    setTimeLeft((prev) => prev + add);
    if (endTimeRef.current) endTimeRef.current += add * 1000;
    if (mode === "focus") activeMinutesRef.current += 5;
  };

  const applyPreset = (p: (typeof PRESETS)[number]) => {
    endTimeRef.current = null;
    setIsRunning(false);
    const next: TimerSettings = {
      ...settings,
      focusDuration: p.focus,
      shortBreakDuration: p.shortBreak,
      longBreakDuration: p.longBreak,
    };
    setSettings(next);
    setDraftDurations({ focus: null, shortBreak: null, longBreak: null, dailyGoal: null });
    const target = mode === "focus" ? p.focus : mode === "shortBreak" ? p.shortBreak : p.longBreak;
    setTimeLeft(target * 60);
    activeMinutesRef.current = target;
  };

  const updateDraft = (key: keyof typeof draftDurations, field: keyof TimerSettings, limits: [number, number], value: string) => {
    setDraftDurations((prev) => ({ ...prev, [key]: value }));
    const n = parseInt(value, 10);
    if (!Number.isNaN(n) && n >= limits[0] && n <= limits[1]) {
      if (field === "focusDuration") {
        const autoShort = Math.max(1, Math.min(30, Math.round(n / 5)));
        const autoLong = Math.max(autoShort + 1, Math.min(60, Math.round(n * 0.6)));
        setSettings({ ...settings, focusDuration: n, shortBreakDuration: autoShort, longBreakDuration: autoLong });
        setDraftDurations((prev) => ({
          ...prev,
          focus: value,
          shortBreak: String(autoShort),
          longBreak: String(autoLong),
        }));
        if (!isRunning) {
          setTimeLeft((mode === "focus" ? n : mode === "shortBreak" ? autoShort : autoLong) * 60);
        }
        return;
      }
      setSettings({ ...settings, [field]: n });
      if (!isRunning) {
        if ((field === "shortBreakDuration" && mode === "shortBreak") || (field === "longBreakDuration" && mode === "longBreak")) {
          setTimeLeft(n * 60);
        }
      }
    }
  };

  const deleteHistoryItem = (id: string) => {
    setHistory((prev) => prev.filter((r) => r.id !== id));
  };

  const totalSecs = Math.max(getDuration(mode), effectiveTimeLeft, 1);
  const progress = Math.min(1, Math.max(0, (totalSecs - effectiveTimeLeft) / totalSecs));
  const circumference = 2 * Math.PI * 116;
  const mins = Math.floor(effectiveTimeLeft / 60);
  const secs = effectiveTimeLeft % 60;
  const cfg = MODE_CONFIG[mode];

  return (
    <div className="min-h-screen bg-[#F2F2F2] text-[#070707]">
      {/* Compact Dark Hero */}
      <section className="relative bg-[#070707] text-white border-b border-white/[0.12] overflow-x-clip">
        <HeroToroidalVortexCanvas variant="hero" />
        <FilmGrainOverlay opacity={0.48} />
        <LinedGrid dark withTicks />

        <div className="relative z-10 mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-10 py-10 sm:py-12">
          <div className="flex flex-col items-center text-center space-y-3">
            <Link
              href="/dashboard/growth"
              className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/50 hover:text-white transition-colors"
            >
              ← Growth Hub
            </Link>
            <TextReveal
              as="h1"
              trigger="onAppear"
              duration={140}
              pause={0}
              delay={0}
              text="Study Timer."
              revealColor="#F02B42"
              revealColor2="#FFFFFF"
              beforeColor="rgba(255,255,255,0.14)"
              afterColor="#FFFFFF"
              className="font-display font-normal tracking-[-0.035em] text-4xl sm:text-5xl leading-[1.02] text-white"
            />
            <p className="text-sm text-white/65 max-w-md">
              Drift-free Pomodoro timer with focus noise, daily goals, and synced session logs.
            </p>
          </div>
        </div>
      </section>

      {/* Full-width 4-tile signal strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-[#070707]">
        {[
          { label: "Today", value: `${todayMinutes}m`, bg: "#F02B42", ink: "#FFFFFF" },
          { label: "Sessions", value: String(todaySessions), bg: "#3EA898", ink: "#070707" },
          { label: "Streak", value: `${streak}d`, bg: "#E0B434", ink: "#070707" },
          { label: "All Time", value: `${Math.round(totalMinutes / 60)}h ${totalMinutes % 60}m`, bg: "#8E74D1", ink: "#FFFFFF" },
        ].map((tile) => (
          <div
            key={tile.label}
            className="px-4 sm:px-7 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-3 border-black/15 border-r [&:nth-child(2n)]:border-r-0 lg:[&:nth-child(2n)]:border-r lg:last:border-r-0 border-b lg:border-b-0 [&:nth-last-child(-n+2)]:border-b-0 min-w-0"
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

      {/* Main Workspace */}
      <section className="relative overflow-x-clip">
        <LinedGrid withTicks />
        <div className="relative z-10 mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-10 py-8 sm:py-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Main Timer Card */}
            <div
              className="lg:col-span-7 bg-white border-2 border-[#070707] border-t-4 p-5 sm:p-8 space-y-6"
              style={{ borderTopColor: cfg.color }}
            >
              {/* Mode selector */}
              <div className="grid grid-cols-3 border-2 border-[#070707]" role="tablist" aria-label="Timer mode">
                {(Object.keys(MODE_CONFIG) as TimerMode[]).map((m, idx) => {
                  const active = mode === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => switchMode(m)}
                      className={`py-2.5 font-mono text-[11px] font-bold uppercase tracking-wider transition-colors ${
                        idx > 0 ? "border-l-2 border-[#070707]" : ""
                      }`}
                      style={{
                        backgroundColor: active ? MODE_CONFIG[m].color : "#FFFFFF",
                        color: active ? MODE_CONFIG[m].ink : "rgba(7,7,7,0.65)",
                      }}
                    >
                      {MODE_CONFIG[m].label}
                    </button>
                  );
                })}
              </div>

              {/* Focus task input */}
              <div className="space-y-1">
                <label className="font-mono text-[9px] font-bold uppercase tracking-[0.16em] text-black/45">
                  Current Focus Task
                </label>
                <input
                  type="text"
                  value={taskLabel}
                  onChange={(e) => setTaskLabel(e.target.value)}
                  placeholder="e.g. TIE 412 Operations Research — Ch. 3"
                  maxLength={80}
                  className="w-full bg-[#FAFAFA] border border-black/25 px-3.5 py-2.5 text-sm text-[#070707] placeholder:text-black/40 focus:border-[#070707] focus:bg-white focus:outline-none transition-colors"
                />
              </div>

              {/* Big countdown ring */}
              <div className="flex flex-col items-center py-2">
                <div className="relative w-56 h-56 sm:w-72 sm:h-72">
                  <svg className="w-full h-full -rotate-90" viewBox="0 0 260 260">
                    <circle cx="130" cy="130" r="116" strokeWidth="10" fill="none" stroke="rgba(7,7,7,0.08)" />
                    <circle
                      cx="130"
                      cy="130"
                      r="116"
                      strokeWidth="10"
                      fill="none"
                      stroke={cfg.color}
                      strokeLinecap="butt"
                      strokeDasharray={circumference}
                      strokeDashoffset={circumference * (1 - progress)}
                      className="transition-[stroke-dashoffset] duration-200 ease-linear"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span
                      className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] mb-2"
                      style={{ color: cfg.darkText }}
                    >
                      {isRunning ? "In Progress" : cfg.label}
                    </span>
                    <span className="font-display font-bold text-4xl sm:text-6xl text-[#070707] tabular-nums tracking-[-0.04em] leading-none">
                      {String(mins).padStart(2, "0")}:{String(secs).padStart(2, "0")}
                    </span>
                    <span className="font-mono text-[10px] text-black/40 uppercase tracking-wider mt-3">
                      Space to {isRunning ? "pause" : "start"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Primary controls */}
              <div className="grid grid-cols-[auto_1fr_auto_auto] gap-2.5">
                <button
                  type="button"
                  onClick={resetTimer}
                  title="Reset timer"
                  aria-label="Reset timer"
                  className={`${TACTILE_LIGHT} w-12 h-12 justify-center`}
                >
                  <svg aria-hidden="true" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2.2} viewBox="0 0 24 24">
                    <path strokeLinecap="square" d="M4 4v6h6M20 20v-6h-6M20 9A8 8 0 0 0 6.3 5.3L4 10m16 4-2.3 4.7A8 8 0 0 1 4 15" />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={toggleRun}
                  className={`${isRunning ? TACTILE_DARK : TACTILE_CRIMSON} h-12 px-2 justify-center text-xs sm:text-sm font-bold whitespace-nowrap`}
                >
                  {isRunning ? "Pause" : "Start"}
                </button>
                <button
                  type="button"
                  onClick={extendFive}
                  className={`${TACTILE_LIGHT} h-12 px-4 font-mono text-xs font-bold`}
                  title="Add 5 minutes"
                >
                  +5m
                </button>
                <button
                  type="button"
                  onClick={() => completePhase(mode, false)}
                  title="Skip to next phase"
                  aria-label="Skip phase"
                  className={`${TACTILE_LIGHT} w-12 h-12 justify-center`}
                >
                  <svg aria-hidden="true" className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M5 5.5v13l9-6.5-9-6.5ZM16 5.5h3v13h-3v-13Z" />
                  </svg>
                </button>
              </div>

              {/* Presets + Ambient noise */}
              <div className="pt-4 border-t border-black/10 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-black/50">
                    Quick Presets
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAmbientOn((p) => !p)}
                      className={`px-2.5 py-1 border-2 font-mono text-[10px] font-bold uppercase transition-colors ${
                        ambientOn
                          ? "border-[#070707] bg-[#3EA898] text-[#070707]"
                          : "border-black/20 bg-white text-black/60 hover:border-[#070707]"
                      }`}
                    >
                      {ambientOn ? "Focus Noise: On" : "Focus Noise: Off"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSettings({ ...settings, soundEnabled: !settings.soundEnabled })}
                      className={`px-2.5 py-1 border-2 font-mono text-[10px] font-bold uppercase transition-colors ${
                        settings.soundEnabled
                          ? "border-[#070707] bg-[#0B0B0B] text-white"
                          : "border-[#F02B42] bg-[#FFF1F2] text-[#F02B42]"
                      }`}
                    >
                      {settings.soundEnabled ? "Chime: On" : "Chime: Muted"}
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {PRESETS.map((p) => {
                    const active = settings.focusDuration === p.focus && settings.shortBreakDuration === p.shortBreak;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => applyPreset(p)}
                        className={`p-2.5 border-2 text-left transition-colors ${
                          active
                            ? "border-[#070707] bg-[#0B0B0B] text-white"
                            : "border-black/20 bg-[#FAFAFA] text-[#070707] hover:border-[#070707]"
                        }`}
                      >
                        <span className="font-mono text-xs font-bold block">{p.label}</span>
                        <span className={`text-[10px] block mt-0.5 ${active ? "text-white/65" : "text-black/50"}`}>
                          {p.note}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right: Daily Goal, 7-day chart, History & Settings */}
            <div className="lg:col-span-5 space-y-5">
              {/* Daily Goal */}
              <div className="bg-white border-2 border-[#070707] border-t-4 border-t-[#84CC3D] p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-black/55">
                    Daily Focus Goal
                  </span>
                  <span className="font-mono text-xs font-bold text-[#356112]">
                    {todayMinutes} / {dailyGoal} min ({goalPct}%)
                  </span>
                </div>
                <div className="h-3 bg-black/10 border border-[#070707] overflow-hidden">
                  <div
                    className="h-full bg-[#84CC3D] transition-all duration-300"
                    style={{ width: `${goalPct}%` }}
                  />
                </div>
                <div className="grid grid-cols-7 gap-1.5 pt-2 items-end h-24">
                  {last7Days.map((d) => {
                    const pct = Math.round((d.minutes / maxBar) * 100);
                    return (
                      <div key={d.label} className="flex flex-col items-center gap-1 h-full justify-end">
                        <div className="w-full flex-1 flex items-end bg-black/[0.04]">
                          <div
                            className="w-full transition-all duration-300"
                            style={{
                              height: `${Math.max(d.minutes > 0 ? 8 : 0, pct)}%`,
                              backgroundColor: d.isToday ? "#F02B42" : "#0B0B0B",
                            }}
                            title={`${d.label}: ${d.minutes} min`}
                          />
                        </div>
                        <span className={`font-mono text-[9px] uppercase ${d.isToday ? "font-bold text-[#F02B42]" : "text-black/45"}`}>
                          {d.label.slice(0, 2)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Tabs: History / Settings */}
              <div className="bg-white border-2 border-[#070707]">
                <div className="grid grid-cols-2 border-b-2 border-[#070707]" role="tablist">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={panelTab === "history"}
                    onClick={() => setPanelTab("history")}
                    className={`py-2.5 font-mono text-[10px] font-bold uppercase tracking-wider transition-colors ${
                      panelTab === "history" ? "bg-[#0B0B0B] text-white" : "bg-white text-black/60 hover:bg-black/5"
                    }`}
                  >
                    Recent Sessions ({history.filter((r) => r.mode === "focus").length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={panelTab === "settings"}
                    onClick={() => setPanelTab("settings")}
                    className={`py-2.5 font-mono text-[10px] font-bold uppercase tracking-wider border-l-2 border-[#070707] transition-colors ${
                      panelTab === "settings" ? "bg-[#0B0B0B] text-white" : "bg-white text-black/60 hover:bg-black/5"
                    }`}
                  >
                    Settings
                  </button>
                </div>

                {panelTab === "history" ? (
                  <div className="max-h-72 overflow-y-auto divide-y divide-black/10">
                    {history.filter((r) => r.mode === "focus").length === 0 ? (
                      <div className="p-8 text-center">
                        <p className="font-mono text-xs text-black/50">No completed focus sessions yet.</p>
                      </div>
                    ) : (
                      history
                        .filter((r) => r.mode === "focus")
                        .slice(0, 20)
                        .map((rec) => (
                          <div key={rec.id} className="px-4 py-3 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-[#070707] truncate">
                                {rec.label || "Focus Session"}
                              </p>
                              <p className="font-mono text-[10px] text-black/45">
                                {rec.date} · {rec.duration} min
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => deleteHistoryItem(rec.id)}
                              className="px-2 py-1 text-[10px] font-mono text-black/40 hover:text-[#F02B42] transition-colors shrink-0"
                              aria-label="Delete session"
                            >
                              ×
                            </button>
                          </div>
                        ))
                    )}
                  </div>
                ) : (
                  <div className="p-5 space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                      <label className="space-y-1">
                        <span className="font-mono text-[9px] font-bold uppercase text-black/55 block">Focus (min)</span>
                        <input
                          type="number"
                          min={1}
                          max={120}
                          value={draftDurations.focus ?? String(settings.focusDuration || 25)}
                          onChange={(e) => updateDraft("focus", "focusDuration", [1, 120], e.target.value)}
                          className="w-full border border-black/25 px-3 py-2 font-mono text-sm focus:border-[#070707] focus:outline-none"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="font-mono text-[9px] font-bold uppercase text-black/55 block">Short Break</span>
                        <input
                          type="number"
                          min={1}
                          max={30}
                          value={draftDurations.shortBreak ?? String(settings.shortBreakDuration || 5)}
                          onChange={(e) => updateDraft("shortBreak", "shortBreakDuration", [1, 30], e.target.value)}
                          className="w-full border border-black/25 px-3 py-2 font-mono text-sm focus:border-[#070707] focus:outline-none"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="font-mono text-[9px] font-bold uppercase text-black/55 block">Long Break</span>
                        <input
                          type="number"
                          min={1}
                          max={60}
                          value={draftDurations.longBreak ?? String(settings.longBreakDuration || 15)}
                          onChange={(e) => updateDraft("longBreak", "longBreakDuration", [1, 60], e.target.value)}
                          className="w-full border border-black/25 px-3 py-2 font-mono text-sm focus:border-[#070707] focus:outline-none"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="font-mono text-[9px] font-bold uppercase text-black/55 block">Daily Goal (min)</span>
                        <input
                          type="number"
                          min={15}
                          max={600}
                          value={draftDurations.dailyGoal ?? String(settings.dailyGoalMinutes || 120)}
                          onChange={(e) => updateDraft("dailyGoal", "dailyGoalMinutes", [15, 600], e.target.value)}
                          className="w-full border border-black/25 px-3 py-2 font-mono text-sm focus:border-[#070707] focus:outline-none"
                        />
                      </label>
                    </div>
                    <label className="flex items-center justify-between gap-3 pt-2 border-t border-black/10 cursor-pointer">
                      <span className="text-xs font-bold text-[#070707]">Auto-start breaks</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={settings.autoStartBreaks}
                        onClick={() => setSettings({ ...settings, autoStartBreaks: !settings.autoStartBreaks })}
                        className={`relative w-11 h-6 border-2 border-[#070707] transition-colors ${
                          settings.autoStartBreaks ? "bg-[#84CC3D]" : "bg-black/10"
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 w-4 h-4 bg-[#070707] transition-transform ${
                            settings.autoStartBreaks ? "translate-x-5" : "translate-x-0.5"
                          }`}
                        />
                      </button>
                    </label>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
