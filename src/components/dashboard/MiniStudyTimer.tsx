"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { getGrowthData, saveGrowthData } from "@/lib/api/growth";

/* ─── Types & Config ─── */
export type TimerMode = "focus" | "shortBreak" | "longBreak";
type TimerDurations = Record<TimerMode, number>;

export interface MiniTimerStatus {
  mode: TimerMode;
  timeLeft: number;
  isRunning: boolean;
  label: string;
}

interface TimerHistoryRecord {
  id: string;
  mode: TimerMode;
  duration: number;
  date: string;
  timestamp: string;
  label?: string;
}

const MODE_CONFIG: Record<
  TimerMode,
  { label: string; short: string; color: string; ink: string; stroke: string }
> = {
  focus: { label: "Focus", short: "FOC", color: "#F02B42", ink: "#FFFFFF", stroke: "#F02B42" },
  shortBreak: { label: "Short Break", short: "BRK", color: "#3EA898", ink: "#070707", stroke: "#3EA898" },
  longBreak: { label: "Long Break", short: "LNG", color: "#E0B434", ink: "#070707", stroke: "#E0B434" },
};

const PRESETS: { id: string; label: string; durations: TimerDurations }[] = [
  { id: "sprint", label: "15/3", durations: { focus: 15, shortBreak: 3, longBreak: 10 } },
  { id: "classic", label: "25/5", durations: { focus: 25, shortBreak: 5, longBreak: 15 } },
  { id: "deep", label: "50/10", durations: { focus: 50, shortBreak: 10, longBreak: 20 } },
];

const SETTINGS_KEY = "iesa-mini-timer-settings";
const HISTORY_KEY = "iesa-timer-history";
const MUTE_KEY = "iesa-mini-timer-muted";
const DEFAULT_DURATIONS: TimerDurations = { focus: 25, shortBreak: 5, longBreak: 15 };
const DURATION_LIMITS: Record<TimerMode, [number, number]> = {
  focus: [1, 120],
  shortBreak: [1, 30],
  longBreak: [1, 60],
};

function loadDurationSettings(): TimerDurations {
  if (typeof window === "undefined") return DEFAULT_DURATIONS;
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_DURATIONS;
    const parsed = JSON.parse(raw) as Partial<TimerDurations>;
    return {
      focus: Number.isFinite(parsed.focus) && Number(parsed.focus) >= 1 ? Number(parsed.focus) : DEFAULT_DURATIONS.focus,
      shortBreak: Number.isFinite(parsed.shortBreak) && Number(parsed.shortBreak) >= 1 ? Number(parsed.shortBreak) : DEFAULT_DURATIONS.shortBreak,
      longBreak: Number.isFinite(parsed.longBreak) && Number(parsed.longBreak) >= 1 ? Number(parsed.longBreak) : DEFAULT_DURATIONS.longBreak,
    };
  } catch {
    return DEFAULT_DURATIONS;
  }
}

function loadTodayStats(): { sessions: number; minutes: number } {
  if (typeof window === "undefined") return { sessions: 0, minutes: 0 };
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return { sessions: 0, minutes: 0 };
    const list = JSON.parse(raw) as TimerHistoryRecord[];
    const today = new Date().toDateString();
    const todays = list.filter((r) => r.date === today && r.mode === "focus");
    return {
      sessions: todays.length,
      minutes: todays.reduce((s, r) => s + (Number(r.duration) || 0), 0),
    };
  } catch {
    return { sessions: 0, minutes: 0 };
  }
}

const CIRCUMFERENCE = 2 * Math.PI * 46;

/* ─── Soft brown-noise ambient generator (zero dependencies) ─── */
function createBrownNoiseNode(ctx: AudioContext): { source: AudioBufferSourceNode; gain: GainNode } {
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
  return { source, gain };
}

interface MiniStudyTimerProps {
  onStatusChange?: (status: MiniTimerStatus) => void;
}

export default function MiniStudyTimer({ onStatusChange }: MiniStudyTimerProps) {
  const [mode, setMode] = useState<TimerMode>("focus");
  const [durationSettings, setDurationSettings] = useState<TimerDurations>(() => loadDurationSettings());
  const [timeLeft, setTimeLeft] = useState(() => loadDurationSettings().focus * 60);
  const [isRunning, setIsRunning] = useState(false);
  const [taskLabel, setTaskLabel] = useState("");
  const [muted, setMuted] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem(MUTE_KEY) === "1";
  });
  const [ambientOn, setAmbientOn] = useState(false);
  const [todayStats, setTodayStats] = useState<{ sessions: number; minutes: number }>(() => loadTodayStats());
  const [showSettings, setShowSettings] = useState(false);
  const [draftDurations, setDraftDurations] = useState<Record<TimerMode, string>>(() => {
    const initial = loadDurationSettings();
    return {
      focus: String(initial.focus),
      shortBreak: String(initial.shortBreak),
      longBreak: String(initial.longBreak),
    };
  });

  // Drift-free end timestamp & unlocked AudioContext (created inside Start click gesture)
  const endTimeRef = useRef<number | null>(null);
  const activeSessionMinutesRef = useRef<number>(durationSettings.focus);
  const ambientRef = useRef<{ ctx: AudioContext; source: AudioBufferSourceNode } | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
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

  useEffect(() => {
    return () => {
      if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
        audioCtxRef.current.close().catch(() => undefined);
      }
    };
  }, []);

  const getDurationSeconds = useCallback(
    (timerMode: TimerMode) => (durationSettings[timerMode] || DEFAULT_DURATIONS[timerMode]) * 60,
    [durationSettings],
  );

  // Persist duration settings & mute state
  useEffect(() => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(durationSettings));
  }, [durationSettings]);

  useEffect(() => {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  }, [muted]);

  // Report live status to minimized floating pill
  useEffect(() => {
    onStatusChange?.({ mode, timeLeft, isRunning, label: taskLabel });
  }, [mode, timeLeft, isRunning, taskLabel, onStatusChange]);

  // Manage ambient brown noise
  useEffect(() => {
    if (ambientOn && isRunning) {
      try {
        const AudioCtx = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const { source } = createBrownNoiseNode(ctx);
        ambientRef.current = { ctx, source };
      } catch {
        // AudioContext blocked or unsupported
      }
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

  // Sync completed session into Growth Hub history (localStorage + MongoDB)
  const recordFocusSession = useCallback(async (minutesCompleted: number) => {
    if (minutesCompleted < 1) return;
    const record: TimerHistoryRecord = {
      id: `${Date.now()}`,
      mode: "focus",
      duration: minutesCompleted,
      date: new Date().toDateString(),
      timestamp: new Date().toISOString(),
      label: taskLabel.trim() || undefined,
    };

    let history: TimerHistoryRecord[] = [];
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      if (raw) history = JSON.parse(raw) as TimerHistoryRecord[];
    } catch {}

    const next = [record, ...history].slice(0, 200);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));

    const today = new Date().toDateString();
    const todays = next.filter((r) => r.date === today && r.mode === "focus");
    setTodayStats({
      sessions: todays.length,
      minutes: todays.reduce((s, r) => s + (Number(r.duration) || 0), 0),
    });

    try {
      const remote = await getGrowthData<TimerHistoryRecord[]>("timer-history");
      const base = Array.isArray(remote?.data) ? remote.data : [];
      const merged = [record, ...base.filter((r) => r.id !== record.id)].slice(0, 200);
      await saveGrowthData("timer-history", merged);
    } catch {
      // Offline — already persisted to localStorage
    }
  }, [taskLabel]);

  const playCompletionTune = useCallback((completedMode: TimerMode, force = false) => {
    if (muted && !force) return;
    const context = ensureAudioUnlocked();
    if (!context) return;
    try {
      const masterGain = context.createGain();
      masterGain.connect(context.destination);
      const startAt = context.currentTime + 0.02;
      masterGain.gain.setValueAtTime(0.0001, startAt);
      masterGain.gain.exponentialRampToValueAtTime(0.24, startAt + 0.04);
      masterGain.gain.exponentialRampToValueAtTime(0.0001, startAt + 2.2);

      const pattern =
        completedMode === "focus"
          ? [523.25, 659.25, 783.99, 1046.5]
          : [659.25, 587.33, 659.25];

      pattern.forEach((frequency, index) => {
        const osc = context.createOscillator();
        const gainNode = context.createGain();
        osc.type = "triangle";
        osc.frequency.value = frequency;
        osc.connect(gainNode);
        gainNode.connect(masterGain);

        const noteStart = startAt + index * 0.24;
        const noteEnd = noteStart + 0.22;
        gainNode.gain.setValueAtTime(0.0001, noteStart);
        gainNode.gain.exponentialRampToValueAtTime(0.9, noteStart + 0.025);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, noteEnd);
        osc.start(noteStart);
        osc.stop(noteEnd + 0.03);
      });
    } catch {
      // audio unsupported
    }
  }, [muted, ensureAudioUnlocked]);

  const notifyCompletion = useCallback((completedMode: TimerMode) => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission === "granted" && document.hidden) {
      new Notification(
        completedMode === "focus" ? "Focus session complete!" : "Break over — ready to focus?",
        { body: taskLabel.trim() || "Great pace. Take your next step." },
      );
    }
  }, [taskLabel]);

  const handleComplete = useCallback((completedMode: TimerMode, countAsDone: boolean) => {
    endTimeRef.current = null;
    setIsRunning(false);
    playCompletionTune(completedMode);
    notifyCompletion(completedMode);

    if (completedMode === "focus") {
      if (countAsDone) {
        void recordFocusSession(activeSessionMinutesRef.current);
      }
      const nextMode: TimerMode = (todayStats.sessions + (countAsDone ? 1 : 0)) % 4 === 0 && countAsDone
        ? "longBreak"
        : "shortBreak";
      setMode(nextMode);
      setTimeLeft(getDurationSeconds(nextMode));
      activeSessionMinutesRef.current = durationSettings[nextMode];
    } else {
      setMode("focus");
      setTimeLeft(getDurationSeconds("focus"));
      activeSessionMinutesRef.current = durationSettings.focus;
    }
  }, [playCompletionTune, notifyCompletion, recordFocusSession, todayStats.sessions, getDurationSeconds, durationSettings]);

  // Drift-free tick loop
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
      const remaining = Math.max(0, Math.ceil((endTimeRef.current - Date.now()) / 1000));
      setTimeLeft(remaining);
      if (remaining <= 0) {
        if (intervalRef.current) clearInterval(intervalRef.current);
        handleComplete(mode, true);
      }
    }, 250);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [isRunning, mode, handleComplete, timeLeft]);

  const toggleRun = () => {
    if (isRunning) {
      endTimeRef.current = null;
      setIsRunning(false);
    } else {
      // Unlock Web Audio right inside user gesture so completion chime is audible
      ensureAudioUnlocked();
      if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "default") {
        Notification.requestPermission().catch(() => undefined);
      }
      if (timeLeft <= 0) {
        setTimeLeft(getDurationSeconds(mode));
        endTimeRef.current = Date.now() + getDurationSeconds(mode) * 1000;
      } else {
        endTimeRef.current = Date.now() + timeLeft * 1000;
      }
      activeSessionMinutesRef.current = Math.max(1, Math.round(getDurationSeconds(mode) / 60));
      setIsRunning(true);
    }
  };

  const switchMode = (m: TimerMode) => {
    endTimeRef.current = null;
    setIsRunning(false);
    setMode(m);
    const secs = getDurationSeconds(m);
    setTimeLeft(secs);
    activeSessionMinutesRef.current = durationSettings[m];
  };

  const applyPreset = (preset: TimerDurations) => {
    endTimeRef.current = null;
    setIsRunning(false);
    setDurationSettings(preset);
    setDraftDurations({
      focus: String(preset.focus),
      shortBreak: String(preset.shortBreak),
      longBreak: String(preset.longBreak),
    });
    setTimeLeft(preset[mode] * 60);
    activeSessionMinutesRef.current = preset[mode];
  };

  const extendFiveMinutes = () => {
    const added = 5 * 60;
    setTimeLeft((prev) => prev + added);
    if (endTimeRef.current) endTimeRef.current += added * 1000;
    if (mode === "focus") activeSessionMinutesRef.current += 5;
  };

  const resetTimer = () => {
    endTimeRef.current = null;
    setIsRunning(false);
    setTimeLeft(getDurationSeconds(mode));
    activeSessionMinutesRef.current = durationSettings[mode];
  };

  const applyDurationChange = (targetMode: TimerMode, value: string) => {
    setDraftDurations((prev) => ({ ...prev, [targetMode]: value }));
    const parsed = parseInt(value, 10);
    const [min, max] = DURATION_LIMITS[targetMode];
    if (Number.isNaN(parsed) || parsed < min || parsed > max) return;

    if (targetMode === "focus") {
      // Auto-compute short (20%) & long (60%) breaks from focus duration
      const autoShort = Math.max(1, Math.min(30, Math.round(parsed / 5)));
      const autoLong = Math.max(autoShort + 1, Math.min(60, Math.round(parsed * 0.6)));
      setDurationSettings({ focus: parsed, shortBreak: autoShort, longBreak: autoLong });
      setDraftDurations({
        focus: value,
        shortBreak: String(autoShort),
        longBreak: String(autoLong),
      });
      if (!isRunning && mode === "focus") {
        setTimeLeft(parsed * 60);
        activeSessionMinutesRef.current = parsed;
      } else if (!isRunning && mode === "shortBreak") {
        setTimeLeft(autoShort * 60);
        activeSessionMinutesRef.current = autoShort;
      } else if (!isRunning && mode === "longBreak") {
        setTimeLeft(autoLong * 60);
        activeSessionMinutesRef.current = autoLong;
      }
      return;
    }

    setDurationSettings((prev) => ({ ...prev, [targetMode]: parsed }));
    if (!isRunning && mode === targetMode) {
      setTimeLeft(parsed * 60);
      activeSessionMinutesRef.current = parsed;
    }
  };

  const mins = Math.floor(timeLeft / 60);
  const secs = timeLeft % 60;
  const totalSeconds = Math.max(getDurationSeconds(mode), timeLeft, 1);
  const progress = Math.min(1, Math.max(0, (totalSeconds - timeLeft) / totalSeconds));
  const cfg = MODE_CONFIG[mode];

  return (
    <div className="space-y-3.5 text-[#070707]">
      {/* Mode segmented tabs */}
      <div className="grid grid-cols-3 border-2 border-[#070707] bg-white" role="tablist" aria-label="Timer mode">
        {(Object.keys(MODE_CONFIG) as TimerMode[]).map((m, idx) => {
          const active = mode === m;
          const mCfg = MODE_CONFIG[m];
          return (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => switchMode(m)}
              className={`py-2 font-mono text-[10px] font-bold uppercase tracking-wider transition-colors ${
                idx > 0 ? "border-l-2 border-[#070707]" : ""
              }`}
              style={{
                backgroundColor: active ? mCfg.color : "#FFFFFF",
                color: active ? mCfg.ink : "rgba(7,7,7,0.6)",
              }}
            >
              {mCfg.short}
            </button>
          );
        })}
      </div>

      {/* Focus task label */}
      <input
        type="text"
        value={taskLabel}
        onChange={(e) => setTaskLabel(e.target.value)}
        placeholder="What are you working on? (optional)"
        maxLength={60}
        className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-1.5 text-xs text-[#070707] placeholder:text-black/40 focus:border-[#070707] focus:bg-white focus:outline-none transition-colors"
      />

      {/* Countdown ring */}
      <div className="flex flex-col items-center py-1">
        <div className="relative w-32 h-32">
          <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="46" strokeWidth="5" fill="none" stroke="rgba(7,7,7,0.08)" />
            <circle
              cx="50"
              cy="50"
              r="46"
              strokeWidth="5"
              fill="none"
              stroke={cfg.color}
              strokeLinecap="butt"
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={CIRCUMFERENCE * (1 - progress)}
              className="transition-[stroke-dashoffset] duration-200 ease-linear"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-display font-bold text-3xl text-[#070707] tabular-nums leading-none">
              {String(mins).padStart(2, "0")}:{String(secs).padStart(2, "0")}
            </span>
            <span
              className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] mt-1.5"
              style={{ color: mode === "shortBreak" ? "#15574D" : mode === "longBreak" ? "#6E5409" : "#B8192C" }}
            >
              {isRunning ? "Running" : cfg.label}
            </span>
          </div>
        </div>
      </div>

      {/* Main controls */}
      <div className="grid grid-cols-[auto_1fr_auto_auto] gap-2">
        <button
          type="button"
          onClick={resetTimer}
          title="Reset timer"
          aria-label="Reset timer"
          className="w-10 h-10 border-2 border-[#070707] bg-white hover:bg-black/5 flex items-center justify-center transition-colors"
        >
          <svg aria-hidden="true" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2.2} viewBox="0 0 24 24">
            <path strokeLinecap="square" d="M4 4v6h6M20 20v-6h-6M20 9A8 8 0 0 0 6.3 5.3L4 10m16 4-2.3 4.7A8 8 0 0 1 4 15" />
          </svg>
        </button>
        <button
          type="button"
          onClick={toggleRun}
          className="h-10 border-2 border-[#070707] font-mono text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
          style={{
            backgroundColor: isRunning ? "#0B0B0B" : cfg.color,
            color: isRunning ? "#FFFFFF" : cfg.ink,
          }}
        >
          {isRunning ? "Pause" : "Start"}
        </button>
        <button
          type="button"
          onClick={extendFiveMinutes}
          title="Add 5 minutes"
          aria-label="Add 5 minutes"
          className="h-10 px-2.5 border-2 border-[#070707] bg-white hover:bg-black/5 font-mono text-[10px] font-bold transition-colors"
        >
          +5m
        </button>
        <button
          type="button"
          onClick={() => handleComplete(mode, false)}
          title="Skip to next phase"
          aria-label="Skip phase"
          className="w-10 h-10 border-2 border-[#070707] bg-white hover:bg-black/5 flex items-center justify-center transition-colors"
        >
          <svg aria-hidden="true" className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
            <path d="M5 5.5v13l9-6.5-9-6.5ZM16 5.5h3v13h-3v-13Z" />
          </svg>
        </button>
      </div>

      {/* Presets + Sound toggles */}
      <div className="flex items-center justify-between gap-2 pt-1 border-t border-black/10">
        <div className="flex items-center gap-1">
          {PRESETS.map((p) => {
            const isMatch =
              durationSettings.focus === p.durations.focus &&
              durationSettings.shortBreak === p.durations.shortBreak;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.durations)}
                className={`px-2 py-1 font-mono text-[9px] font-bold uppercase border transition-colors ${
                  isMatch
                    ? "border-[#070707] bg-[#0B0B0B] text-white"
                    : "border-black/20 bg-white text-black/60 hover:border-[#070707]"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setAmbientOn((p) => !p)}
            title={ambientOn ? "Turn off focus noise" : "Play soft brown noise while running"}
            aria-label="Toggle focus noise"
            className={`px-2 py-1 font-mono text-[9px] font-bold uppercase border transition-colors ${
              ambientOn
                ? "border-[#070707] bg-[#3EA898] text-[#070707]"
                : "border-black/20 bg-white text-black/60 hover:border-[#070707]"
            }`}
          >
            {ambientOn ? "Noise On" : "Noise"}
          </button>
          <button
            type="button"
            onClick={() => {
              const nextMuted = !muted;
              setMuted(nextMuted);
              if (!nextMuted) playCompletionTune("shortBreak", true);
            }}
            title={muted ? "Unmute completion chime" : "Mute completion chime"}
            aria-label={muted ? "Unmute chime" : "Mute chime"}
            className={`px-2 py-1 font-mono text-[9px] font-bold uppercase border transition-colors ${
              muted
                ? "border-[#F02B42] bg-[#FFF1F2] text-[#F02B42]"
                : "border-black/20 bg-white text-black/60 hover:border-[#070707]"
            }`}
          >
            {muted ? "Muted" : "Bell"}
          </button>
        </div>
      </div>

      {/* Collapsible custom durations */}
      <div className="border border-black/15 bg-[#FAFAFA]">
        <button
          type="button"
          onClick={() => setShowSettings((prev) => !prev)}
          className="w-full px-3 py-1.5 flex items-center justify-between font-mono text-[9px] font-bold uppercase tracking-[0.12em] text-black/55 hover:text-[#070707] transition-colors"
        >
          <span>Custom Minutes</span>
          <span>
            {durationSettings.focus}/{durationSettings.shortBreak}/{durationSettings.longBreak}m {showSettings ? "−" : "+"}
          </span>
        </button>
        {showSettings && (
          <div className="px-3 pb-2.5 pt-1 grid grid-cols-3 gap-2 border-t border-black/10">
            {(
              [
                { key: "focus", label: "Focus" },
                { key: "shortBreak", label: "Short" },
                { key: "longBreak", label: "Long" },
              ] as const
            ).map(({ key, label }) => {
              const [min, max] = DURATION_LIMITS[key];
              const currentValue = parseInt(draftDurations[key], 10);
              const isValid = !Number.isNaN(currentValue) && currentValue >= min && currentValue <= max;
              return (
                <label key={key} className="space-y-0.5">
                  <span className="block font-mono text-[8px] font-bold uppercase text-black/50">{label}</span>
                  <input
                    type="number"
                    min={min}
                    max={max}
                    value={draftDurations[key]}
                    onChange={(e) => applyDurationChange(key, e.target.value)}
                    className={`w-full h-7 px-1.5 border bg-white font-mono text-xs font-bold text-[#070707] focus:outline-none ${
                      isValid ? "border-black/25 focus:border-[#070707]" : "border-[#F02B42]"
                    }`}
                  />
                </label>
              );
            })}
          </div>
        )}
      </div>

      {/* Today stats footer */}
      <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase tracking-wider text-black/55">
        <span>Today: {todayStats.sessions} {todayStats.sessions === 1 ? "session" : "sessions"}</span>
        <span className="text-[#15574D]">{todayStats.minutes} min logged</span>
      </div>
    </div>
  );
}
