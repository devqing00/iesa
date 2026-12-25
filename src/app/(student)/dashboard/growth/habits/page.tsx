"use client";

import { useGrowthData } from "@/hooks/useGrowthData";
import { Modal } from "@/components/ui/Modal";
import Link from "next/link";
import { useState, useMemo } from "react";
import {
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
} from "@/components/landing/MotionPrimitives";
import { TextReveal } from "@/components/landing/TextReveal";
import { TACTILE_CRIMSON, TACTILE_LIGHT } from "@/components/student/StudentPrimitives";

/* ─── Types ─────────────────────────────────────────────────────── */
interface Habit {
  id: string;
  name: string;
  icon: string;
  color: "lime" | "coral" | "lavender" | "teal" | "sunny";
  frequency: "daily" | "weekdays" | "weekends" | "custom";
  customDays?: number[];
  createdAt: string;
  completions: string[];
  archived: boolean;
}

const STORAGE_KEY = "iesa-habits-data";
const COLORS: Habit["color"][] = ["lime", "coral", "lavender", "teal", "sunny"];

const PALETTE: Record<Habit["color"], { bg: string; ink: string; label: string }> = {
  lime: { bg: "#84CC3D", ink: "#070707", label: "Lime" },
  coral: { bg: "#F02B42", ink: "#FFFFFF", label: "Crimson" },
  lavender: { bg: "#8E74D1", ink: "#FFFFFF", label: "Lavender" },
  teal: { bg: "#3EA898", ink: "#070707", label: "Teal" },
  sunny: { bg: "#E0B434", ink: "#070707", label: "Sunny" },
};

const DAY_SHORT = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

function toDateStr(d: Date): string {
  return d.toISOString().split("T")[0];
}

function getToday(): string {
  return toDateStr(new Date());
}

function getLastNDates(n: number): string[] {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    out.push(toDateStr(d));
  }
  return out;
}

function computeStreak(completions: string[]): number {
  const set = new Set(completions);
  let streak = 0;
  const cursor = new Date();
  for (let i = 0; i < 365; i++) {
    const ds = toDateStr(cursor);
    if (set.has(ds)) {
      streak++;
    } else if (i > 0) {
      break;
    }
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export default function HabitsPage() {
  const [habits, setHabits] = useGrowthData<Habit[]>("habits", STORAGE_KEY, []);
  const [tab, setTab] = useState<"active" | "archived">("active");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Habit | null>(null);
  const [name, setName] = useState("");
  const [color, setColor] = useState<Habit["color"]>("lime");
  const [frequency, setFrequency] = useState<Habit["frequency"]>("daily");

  const today = getToday();
  const weekDates = useMemo(() => getLastNDates(7), []);
  const heatDates = useMemo(() => getLastNDates(28), []);

  const activeHabits = useMemo(() => habits.filter((h) => !h.archived), [habits]);
  const archivedHabits = useMemo(() => habits.filter((h) => h.archived), [habits]);
  const shown = tab === "active" ? activeHabits : archivedHabits;

  const stats = useMemo(() => {
    const doneToday = activeHabits.filter((h) => h.completions.includes(today)).length;
    const bestStreak = activeHabits.reduce((m, h) => Math.max(m, computeStreak(h.completions)), 0);
    const weekCheckins = activeHabits.reduce(
      (s, h) => s + weekDates.filter((d) => h.completions.includes(d)).length,
      0,
    );
    const possible = activeHabits.length * 7;
    const weekRate = possible > 0 ? Math.round((weekCheckins / possible) * 100) : 0;
    return { doneToday, active: activeHabits.length, bestStreak, weekRate };
  }, [activeHabits, today, weekDates]);

  const toggleDate = (habitId: string, dateStr: string) => {
    setHabits((prev) =>
      prev.map((h) => {
        if (h.id !== habitId) return h;
        const has = h.completions.includes(dateStr);
        return {
          ...h,
          completions: has ? h.completions.filter((d) => d !== dateStr) : [...h.completions, dateStr],
        };
      }),
    );
  };

  const toggleArchive = (habitId: string) => {
    setHabits((prev) => prev.map((h) => (h.id === habitId ? { ...h, archived: !h.archived } : h)));
  };

  const deleteHabit = (habitId: string) => {
    setHabits((prev) => prev.filter((h) => h.id !== habitId));
  };

  const openNew = () => {
    setEditing(null);
    setName("");
    setColor("lime");
    setFrequency("daily");
    setModalOpen(true);
  };

  const openEdit = (h: Habit) => {
    setEditing(h);
    setName(h.name);
    setColor(h.color);
    setFrequency(h.frequency);
    setModalOpen(true);
  };

  const saveHabit = () => {
    if (!name.trim()) return;
    if (editing) {
      setHabits((prev) =>
        prev.map((h) => (h.id === editing.id ? { ...h, name: name.trim(), color, frequency } : h)),
      );
    } else {
      setHabits((prev) => [
        {
          id: `${Date.now()}`,
          name: name.trim(),
          icon: "target",
          color,
          frequency,
          createdAt: new Date().toISOString(),
          completions: [],
          archived: false,
        },
        ...prev,
      ]);
    }
    setModalOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#F2F2F2] text-[#070707]">
      {/* Dark Hero */}
      <section className="relative bg-[#070707] text-white border-b border-white/[0.12] overflow-x-clip">
        <HeroToroidalVortexCanvas variant="hero" />
        <FilmGrainOverlay opacity={0.48} />
        <LinedGrid dark withTicks />

        <div className="relative z-10 mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-10 py-10 sm:py-12">
          <div className="flex flex-col items-center text-center space-y-3">
            <Link href="/dashboard/growth" className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/50 hover:text-white transition-colors">
              ← Growth Hub
            </Link>
            <TextReveal
              as="h1"
              trigger="onAppear"
              duration={140}
              pause={0}
              delay={0}
              text="Habit Tracker."
              revealColor="#84CC3D"
              revealColor2="#FFFFFF"
              beforeColor="rgba(255,255,255,0.14)"
              afterColor="#FFFFFF"
              className="font-display font-normal tracking-[-0.035em] text-4xl sm:text-5xl leading-[1.02] text-white"
            />
            <p className="text-sm text-white/65 max-w-md">
              Check off daily routines, catch up on missed days, and watch your 28-day consistency grow.
            </p>
            <button type="button" onClick={openNew} className={`${TACTILE_CRIMSON} px-5 py-2.5 text-xs font-bold mt-2`}>
              + New Habit
            </button>
          </div>
        </div>
      </section>

      {/* 4-tile Signal Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-[#070707]">
        {[
          { label: "Done Today", value: `${stats.doneToday}/${stats.active}`, bg: "#84CC3D", ink: "#070707" },
          { label: "Best Streak", value: `${stats.bestStreak}d`, bg: "#F02B42", ink: "#FFFFFF" },
          { label: "7-Day Rate", value: `${stats.weekRate}%`, bg: "#3EA898", ink: "#070707" },
          { label: "Active Habits", value: String(stats.active), bg: "#8E74D1", ink: "#FFFFFF" },
        ].map((tile) => (
          <div
            key={tile.label}
            className="px-4 sm:px-7 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-3 border-black/15 border-r [&:nth-child(2n)]:border-r-0 lg:[&:nth-child(2n)]:border-r lg:last:border-r-0 border-b lg:border-b-0 [&:nth-last-child(-n+2)]:border-b-0 min-w-0"
            style={{ backgroundColor: tile.bg, color: tile.ink }}
          >
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-85">{tile.label}</span>
            <span className="font-display font-bold text-lg sm:text-2xl leading-none truncate">{tile.value}</span>
          </div>
        ))}
      </div>

      {/* Main Content */}
      <section className="relative overflow-x-clip">
        <LinedGrid withTicks />
        <div className="relative z-10 mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-10 py-8 sm:py-10 space-y-6">
          <div className="inline-flex border-2 border-[#070707] bg-white" role="tablist">
            {(["active", "archived"] as const).map((t, i) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={`px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-wider transition-colors ${
                  i > 0 ? "border-l-2 border-[#070707]" : ""
                } ${tab === t ? "bg-[#0B0B0B] text-white" : "text-black/60 hover:bg-black/5"}`}
              >
                {t} ({t === "active" ? activeHabits.length : archivedHabits.length})
              </button>
            ))}
          </div>

          {shown.length === 0 ? (
            <div className="bg-[#0B0B0B] text-white border-2 border-[#070707] p-10 text-center space-y-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#84CC3D]">
                {tab === "active" ? "Start Small" : "Archive Empty"}
              </span>
              <p className="font-display font-bold text-xl">
                {tab === "active" ? "No habits yet" : "No archived habits"}
              </p>
              <p className="text-sm text-white/60">
                {tab === "active" ? "Add one simple routine you want to keep up this week." : "Archived habits appear here."}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {shown.map((habit) => {
                const pal = PALETTE[habit.color] ?? PALETTE.lime;
                const doneToday = habit.completions.includes(today);
                const streak = computeStreak(habit.completions);
                return (
                  <div
                    key={habit.id}
                    className="bg-white border-2 border-[#070707] border-t-4 p-5 space-y-4"
                    style={{ borderTopColor: pal.bg }}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <button
                          type="button"
                          onClick={() => toggleDate(habit.id, today)}
                          aria-label={doneToday ? "Undo today's check-in" : "Check in today"}
                          className="w-10 h-10 border-2 border-[#070707] shrink-0 flex items-center justify-center font-bold text-base transition-colors"
                          style={{
                            backgroundColor: doneToday ? pal.bg : "#FFFFFF",
                            color: doneToday ? pal.ink : "#070707",
                          }}
                        >
                          {doneToday ? "✓" : ""}
                        </button>
                        <div className="min-w-0">
                          <h3 className="font-display font-bold text-lg text-[#070707] truncate">{habit.name}</h3>
                          <p className="font-mono text-[10px] text-black/50 uppercase">
                            {habit.frequency} · {streak}d streak
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEdit(habit)}
                          className="px-2 py-1 border border-black/20 font-mono text-[9px] font-bold uppercase hover:border-[#070707]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleArchive(habit.id)}
                          className="px-2 py-1 border border-black/20 font-mono text-[9px] font-bold uppercase hover:border-[#070707]"
                        >
                          {habit.archived ? "Restore" : "Archive"}
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteHabit(habit.id)}
                          className="px-1.5 py-1 text-black/40 hover:text-[#F02B42] font-mono text-base font-bold"
                          aria-label="Delete habit"
                        >
                          ×
                        </button>
                      </div>
                    </div>

                    {/* Interactive 7-day check-in strip */}
                    <div className="grid grid-cols-7 gap-1.5">
                      {weekDates.map((ds) => {
                        const checked = habit.completions.includes(ds);
                        const dObj = new Date(ds + "T12:00:00");
                        const isToday = ds === today;
                        return (
                          <button
                            key={ds}
                            type="button"
                            onClick={() => toggleDate(habit.id, ds)}
                            className={`py-2 border text-center transition-colors ${
                              isToday ? "border-2 border-[#070707]" : "border-black/20 hover:border-[#070707]"
                            }`}
                            style={{
                              backgroundColor: checked ? pal.bg : "#FAFAFA",
                              color: checked ? pal.ink : "rgba(7,7,7,0.55)",
                            }}
                          >
                            <span className="font-mono text-[9px] font-bold block">{DAY_SHORT[dObj.getDay()]}</span>
                            <span className="font-mono text-[10px] font-bold block mt-0.5">{dObj.getDate()}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* 28-day mini heatmap */}
                    <div className="space-y-1">
                      <span className="font-mono text-[9px] uppercase tracking-wider text-black/40 block">Last 28 Days</span>
                      <div className="grid grid-cols-7 sm:grid-cols-[repeat(14,minmax(0,1fr))] gap-1">
                        {heatDates.map((ds) => {
                          const hit = habit.completions.includes(ds);
                          return (
                            <span
                              key={ds}
                              title={`${ds}${hit ? " ✓" : ""}`}
                              className="h-2.5 border border-black/10"
                              style={{ backgroundColor: hit ? pal.bg : "rgba(7,7,7,0.06)" }}
                            />
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? "Edit Habit" : "New Habit"} size="sm">
        <div className="space-y-4">
          <label className="block space-y-1">
            <span className="font-mono text-[10px] font-bold uppercase text-black/55">Habit Name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Solve 2 past questions"
              className="w-full bg-[#FAFAFA] border border-black/25 px-3.5 py-2.5 text-sm focus:border-[#070707] focus:outline-none"
            />
          </label>
          <div className="space-y-1.5">
            <span className="font-mono text-[10px] font-bold uppercase text-black/55 block">Color</span>
            <div className="grid grid-cols-5 gap-2">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`h-9 border-2 font-mono text-[9px] font-bold uppercase ${
                    color === c ? "border-[#070707] ring-2 ring-[#070707] ring-offset-1" : "border-black/20"
                  }`}
                  style={{ backgroundColor: PALETTE[c].bg, color: PALETTE[c].ink }}
                >
                  {PALETTE[c].label.slice(0, 3)}
                </button>
              ))}
            </div>
          </div>
          <label className="block space-y-1">
            <span className="font-mono text-[10px] font-bold uppercase text-black/55">Frequency</span>
            <select
              value={frequency}
              onChange={(e) => setFrequency(e.target.value as Habit["frequency"])}
              className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-2 text-xs font-bold"
            >
              <option value="daily">Daily</option>
              <option value="weekdays">Weekdays</option>
              <option value="weekends">Weekends</option>
            </select>
          </label>
          <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2 border-t border-black/10">
            <button type="button" onClick={() => setModalOpen(false)} className={`${TACTILE_LIGHT} flex-1 py-2.5 text-xs font-bold justify-center`}>
              Cancel
            </button>
            <button
              type="button"
              onClick={saveHabit}
              disabled={!name.trim()}
              className={`${TACTILE_CRIMSON} flex-1 py-2.5 text-xs font-bold justify-center disabled:opacity-45 disabled:cursor-not-allowed`}
            >
              {editing ? "Save" : "Create Habit"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
