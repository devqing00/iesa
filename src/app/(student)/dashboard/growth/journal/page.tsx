"use client";

import { useGrowthData } from "@/hooks/useGrowthData";
import Link from "next/link";
import { useState, useMemo } from "react";
import {
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
} from "@/components/landing/MotionPrimitives";
import { TextReveal } from "@/components/landing/TextReveal";
import { TACTILE_CRIMSON, TACTILE_DARK, TACTILE_LIGHT } from "@/components/student/StudentPrimitives";

/* ─── Types ─────────────────────────────────────────────────────── */
interface JournalEntry {
  id: string;
  weekLabel: string;
  weekKey: string;
  wentWell: string;
  toImprove: string;
  nextWeekFocus: string;
  gratitude: string;
  mood: 1 | 2 | 3 | 4 | 5;
  createdAt: string;
  updatedAt: string;
}

const STORAGE_KEY = "iesa-journal-entries";

const MOODS: { value: 1 | 2 | 3 | 4 | 5; label: string; bg: string; ink: string }[] = [
  { value: 1, label: "Tough", bg: "#F02B42", ink: "#FFFFFF" },
  { value: 2, label: "Okay", bg: "#E0B434", ink: "#070707" },
  { value: 3, label: "Good", bg: "#8E74D1", ink: "#FFFFFF" },
  { value: 4, label: "Great", bg: "#3EA898", ink: "#070707" },
  { value: 5, label: "Amazing", bg: "#84CC3D", ink: "#070707" },
];

const PROMPTS: {
  key: "wentWell" | "toImprove" | "nextWeekFocus" | "gratitude";
  label: string;
  placeholder: string;
  color: string;
}[] = [
  { key: "wentWell", label: "What went well?", placeholder: "Wins, finished assignments, concepts that finally clicked…", color: "#84CC3D" },
  { key: "toImprove", label: "What could improve?", placeholder: "Sleep, distractions, starting earlier on lab reports…", color: "#F02B42" },
  { key: "nextWeekFocus", label: "Next week's focus", placeholder: "Top 2–3 priorities for the week ahead…", color: "#8E74D1" },
  { key: "gratitude", label: "Gratitude", placeholder: "People, resources, or small moments you appreciated…", color: "#E0B434" },
];

function getWeekKey(date: Date = new Date()): string {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const week1 = new Date(d.getFullYear(), 0, 4);
  const weekNum = 1 + Math.round(((d.getTime() - week1.getTime()) / 86400000 - 3 + ((week1.getDay() + 6) % 7)) / 7);
  return `${d.getFullYear()}-W${String(weekNum).padStart(2, "0")}`;
}

function getWeekLabel(date: Date = new Date()): string {
  const d = new Date(date);
  const day = d.getDay();
  const start = new Date(d);
  start.setDate(d.getDate() - day + (day === 0 ? -6 : 1));
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  const fmt = (dt: Date) => dt.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `${fmt(start)} – ${fmt(end)}, ${end.getFullYear()}`;
}

export default function JournalPage() {
  const [entries, setEntries] = useGrowthData<JournalEntry[]>("journal", STORAGE_KEY, []);
  const currentWeekKey = getWeekKey();
  const currentWeekLabel = getWeekLabel();

  const currentEntry = useMemo(
    () => entries.find((e) => e.weekKey === currentWeekKey) ?? null,
    [entries, currentWeekKey],
  );

  const [isEditing, setIsEditing] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [wentWell, setWentWell] = useState("");
  const [toImprove, setToImprove] = useState("");
  const [nextWeekFocus, setNextWeekFocus] = useState("");
  const [gratitude, setGratitude] = useState("");
  const [mood, setMood] = useState<1 | 2 | 3 | 4 | 5>(3);

  const openEditor = (entry: JournalEntry | null) => {
    setWentWell(entry?.wentWell ?? "");
    setToImprove(entry?.toImprove ?? "");
    setNextWeekFocus(entry?.nextWeekFocus ?? "");
    setGratitude(entry?.gratitude ?? "");
    setMood(entry?.mood ?? 3);
    setIsEditing(true);
  };

  const canSave = !!(wentWell.trim() || toImprove.trim() || nextWeekFocus.trim() || gratitude.trim());

  const saveEntry = () => {
    if (!canSave) return;
    const now = new Date().toISOString();
    if (currentEntry) {
      setEntries((prev) =>
        prev.map((e) =>
          e.id === currentEntry.id
            ? { ...e, wentWell: wentWell.trim(), toImprove: toImprove.trim(), nextWeekFocus: nextWeekFocus.trim(), gratitude: gratitude.trim(), mood, updatedAt: now }
            : e,
        ),
      );
    } else {
      const next: JournalEntry = {
        id: `${Date.now()}`,
        weekKey: currentWeekKey,
        weekLabel: currentWeekLabel,
        wentWell: wentWell.trim(),
        toImprove: toImprove.trim(),
        nextWeekFocus: nextWeekFocus.trim(),
        gratitude: gratitude.trim(),
        mood,
        createdAt: now,
        updatedAt: now,
      };
      setEntries((prev) => [next, ...prev]);
    }
    setIsEditing(false);
  };

  const deleteEntry = (id: string) => {
    setEntries((prev) => prev.filter((e) => e.id !== id));
    if (selectedId === id) setSelectedId(null);
  };

  const exportMarkdown = () => {
    const md = entries
      .map(
        (e) =>
          `## ${e.weekLabel} (Mood: ${MOODS.find((m) => m.value === e.mood)?.label ?? e.mood}/5)\n\n` +
          `**What went well**\n${e.wentWell || "—"}\n\n` +
          `**What could improve**\n${e.toImprove || "—"}\n\n` +
          `**Next week's focus**\n${e.nextWeekFocus || "—"}\n\n` +
          `**Gratitude**\n${e.gratitude || "—"}\n`,
      )
      .join("\n---\n\n");
    const blob = new Blob([`# Weekly Journal\n\n${md}`], { type: "text/markdown;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `iesa-journal-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const stats = useMemo(() => {
    const avgMood =
      entries.length > 0 ? (entries.reduce((s, e) => s + e.mood, 0) / entries.length).toFixed(1) : "—";
    const last8Keys = Array.from({ length: 8 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - i * 7);
      return getWeekKey(d);
    });
    const entryWeeks = new Set(entries.map((e) => e.weekKey));
    const consistency = last8Keys.filter((k) => entryWeeks.has(k)).length;
    return { total: entries.length, avgMood, consistency, last8Keys: [...last8Keys].reverse(), entryWeeks };
  }, [entries]);

  const viewing = entries.find((e) => e.id === selectedId) ?? currentEntry;

  return (
    <div className="min-h-screen bg-[#F2F2F2] text-[#070707]">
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
              text="Weekly Journal."
              revealColor="#F02B42"
              revealColor2="#FFFFFF"
              beforeColor="rgba(255,255,255,0.14)"
              afterColor="#FFFFFF"
              className="font-display font-normal tracking-[-0.035em] text-4xl sm:text-5xl leading-[1.02] text-white"
            />
            <p className="text-sm text-white/65 max-w-md">
              Reflect once a week, track your mood trend, and export your archive anytime.
            </p>
            <div className="flex flex-wrap justify-center gap-2.5 pt-1">
              <button type="button" onClick={() => openEditor(currentEntry)} className={`${TACTILE_CRIMSON} px-5 py-2.5 text-xs font-bold`}>
                {currentEntry ? "Edit This Week" : "Write This Week"}
              </button>
              {entries.length > 0 && (
                <button type="button" onClick={exportMarkdown} className="px-4 py-2.5 border border-white/25 text-xs font-bold text-white hover:bg-white/10">
                  Export .md
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-[#070707]">
        {[
          { label: "Entries", value: String(stats.total), bg: "#F02B42", ink: "#FFFFFF" },
          { label: "Avg Mood", value: stats.avgMood === "—" ? "—" : `${stats.avgMood}/5`, bg: "#3EA898", ink: "#070707" },
          { label: "Last 8 Weeks", value: `${stats.consistency}/8`, bg: "#E0B434", ink: "#070707" },
          { label: "This Week", value: currentEntry ? "Logged" : "Pending", bg: currentEntry ? "#84CC3D" : "#8E74D1", ink: currentEntry ? "#070707" : "#FFFFFF" },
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

      <section className="relative overflow-x-clip">
        <LinedGrid withTicks />
        <div className="relative z-10 mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-10 py-8 sm:py-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Editor or Active Entry */}
            <div className="lg:col-span-8">
              {isEditing ? (
                <div className="bg-white border-2 border-[#070707] border-t-4 border-t-[#F02B42] p-5 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 pb-3">
                    <div>
                      <span className="font-mono text-[10px] font-bold uppercase text-[#F02B42]">{currentWeekKey}</span>
                      <h2 className="font-display font-bold text-xl text-[#070707]">{currentWeekLabel}</h2>
                    </div>
                  </div>

                  {/* Mood Picker */}
                  <div className="space-y-1.5">
                    <span className="font-mono text-[10px] font-bold uppercase text-black/55 block">How was your week?</span>
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                      {MOODS.map((m) => (
                        <button
                          key={m.value}
                          type="button"
                          onClick={() => setMood(m.value)}
                          className={`py-2.5 border-2 font-mono text-[10px] font-bold uppercase transition ${
                            mood === m.value ? "border-[#070707] ring-2 ring-[#070707] ring-offset-1" : "border-black/20"
                          }`}
                          style={{
                            backgroundColor: mood === m.value ? m.bg : "#FAFAFA",
                            color: mood === m.value ? m.ink : "rgba(7,7,7,0.65)",
                          }}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-4">
                    {PROMPTS.map((p) => {
                      const val = p.key === "wentWell" ? wentWell : p.key === "toImprove" ? toImprove : p.key === "nextWeekFocus" ? nextWeekFocus : gratitude;
                      const setter = p.key === "wentWell" ? setWentWell : p.key === "toImprove" ? setToImprove : p.key === "nextWeekFocus" ? setNextWeekFocus : setGratitude;
                      return (
                        <label key={p.key} className="block space-y-1.5">
                          <span className="font-mono text-[10px] font-bold uppercase tracking-wider flex items-center gap-2 text-[#070707]">
                            <span className="w-2.5 h-2.5 inline-block" style={{ backgroundColor: p.color }} />
                            {p.label}
                          </span>
                          <textarea
                            rows={3}
                            value={val}
                            onChange={(e) => setter(e.target.value)}
                            placeholder={p.placeholder}
                            className="w-full bg-[#FAFAFA] border border-black/25 px-3.5 py-2.5 text-sm focus:border-[#070707] focus:bg-white focus:outline-none resize-none"
                          />
                        </label>
                      );
                    })}
                  </div>

                  <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2 border-t border-black/10">
                    <button type="button" onClick={() => setIsEditing(false)} className={`${TACTILE_LIGHT} flex-1 py-2.5 text-xs font-bold justify-center`}>
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={saveEntry}
                      disabled={!canSave}
                      className={`${TACTILE_CRIMSON} flex-1 py-2.5 text-xs font-bold justify-center disabled:opacity-45 disabled:cursor-not-allowed`}
                    >
                      Save Reflection
                    </button>
                  </div>
                </div>
              ) : viewing ? (
                <div className="bg-white border-2 border-[#070707] border-t-4 border-t-[#3EA898] p-5 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-black/10 pb-4">
                    <div>
                      <span className="font-mono text-[10px] font-bold uppercase text-black/45">{viewing.weekKey}</span>
                      <h2 className="font-display font-bold text-2xl text-[#070707]">{viewing.weekLabel}</h2>
                    </div>
                    <div className="flex items-center gap-2">
                      {(() => {
                        const m = MOODS.find((x) => x.value === viewing.mood) ?? MOODS[2];
                        return (
                          <span className="px-2.5 py-1 font-mono text-[10px] font-bold uppercase" style={{ backgroundColor: m.bg, color: m.ink }}>
                            {m.label} ({m.value}/5)
                          </span>
                        );
                      })()}
                      {viewing.weekKey === currentWeekKey && (
                        <button type="button" onClick={() => openEditor(viewing)} className={`${TACTILE_DARK} px-3 py-1.5 text-[10px] font-bold`}>
                          Edit
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {PROMPTS.map((p) => (
                      <div key={p.key} className="bg-[#FAFAFA] border border-black/15 border-t-4 p-4 space-y-1.5" style={{ borderTopColor: p.color }}>
                        <span className="font-mono text-[10px] font-bold uppercase text-black/55 block">{p.label}</span>
                        <p className="text-sm text-[#070707] whitespace-pre-wrap leading-relaxed">{viewing[p.key] || "—"}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="bg-[#0B0B0B] text-white border-2 border-[#070707] p-10 text-center space-y-3">
                  <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#E0B434]">{currentWeekLabel}</span>
                  <p className="font-display font-bold text-2xl">Start your first weekly check-in</p>
                  <p className="text-sm text-white/60 max-w-md mx-auto">Takes 3 minutes to capture what worked and plan the week ahead.</p>
                  <button type="button" onClick={() => openEditor(null)} className={`${TACTILE_CRIMSON} px-5 py-2.5 text-xs font-bold mt-2`}>
                    Write This Week →
                  </button>
                </div>
              )}
            </div>

            {/* Right: Consistency & Archive */}
            <div className="lg:col-span-4 space-y-5">
              <div className="bg-white border-2 border-[#070707] border-t-4 border-t-[#E0B434] p-5 space-y-3">
                <span className="font-mono text-[10px] font-bold uppercase text-[#6E5409] block">8-Week Streak</span>
                <div className="grid grid-cols-8 gap-1.5">
                  {stats.last8Keys.map((wk) => {
                    const hit = stats.entryWeeks.has(wk);
                    return (
                      <div
                        key={wk}
                        title={wk}
                        className="h-7 border border-[#070707]"
                        style={{ backgroundColor: hit ? "#84CC3D" : "rgba(7,7,7,0.06)" }}
                      />
                    );
                  })}
                </div>
              </div>

              <div className="bg-white border-2 border-[#070707] p-5 space-y-3">
                <span className="font-mono text-[10px] font-bold uppercase text-black/55 block">
                  Past Entries ({entries.length})
                </span>
                {entries.length === 0 ? (
                  <p className="font-mono text-xs text-black/45 py-4 text-center">Your archive will appear here.</p>
                ) : (
                  <div className="divide-y divide-black/10 max-h-80 overflow-y-auto">
                    {entries.map((e) => {
                      const m = MOODS.find((x) => x.value === e.mood) ?? MOODS[2];
                      const active = viewing?.id === e.id;
                      return (
                        <div key={e.id} className={`py-2.5 flex items-center justify-between gap-2 ${active ? "bg-[#FAFAFA] px-2 -mx-2" : ""}`}>
                          <button type="button" onClick={() => { setSelectedId(e.id); setIsEditing(false); }} className="text-left min-w-0 flex-1">
                            <p className="text-xs font-bold text-[#070707] truncate">{e.weekLabel}</p>
                            <span className="inline-block mt-1 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase" style={{ backgroundColor: m.bg, color: m.ink }}>
                              {m.label}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteEntry(e.id)}
                            className="text-black/35 hover:text-[#F02B42] font-mono text-base font-bold shrink-0"
                            aria-label="Delete entry"
                          >
                            ×
                          </button>
                        </div>
                      );
                    })}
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
