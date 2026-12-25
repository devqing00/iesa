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
import { TACTILE_CRIMSON, TACTILE_DARK, TACTILE_LIGHT } from "@/components/student/StudentPrimitives";

/* ─── Types ───────────────────────────────────────────────── */
interface Milestone {
  id: string;
  title: string;
  completed: boolean;
}

interface Goal {
  id: string;
  title: string;
  description: string;
  category: "academic" | "career" | "personal" | "skill";
  priority: "high" | "medium" | "low";
  deadline?: string;
  milestones: Milestone[];
  createdAt: string;
  completedAt?: string;
}

const CATEGORIES: Record<Goal["category"], { label: string; color: string; ink: string }> = {
  academic: { label: "Academic", color: "#8E74D1", ink: "#FFFFFF" },
  career: { label: "Career", color: "#3EA898", ink: "#070707" },
  personal: { label: "Personal", color: "#F02B42", ink: "#FFFFFF" },
  skill: { label: "Skill", color: "#E0B434", ink: "#070707" },
};

const STORAGE_KEY = "iesa-goals";

export default function GoalsPage() {
  const [goals, setGoals] = useGrowthData<Goal[]>("goals", STORAGE_KEY, []);
  const [filter, setFilter] = useState<"active" | "completed" | "all">("active");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [inlineMilestone, setInlineMilestone] = useState<Record<string, string>>({});

  const [modalOpen, setModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null);
  const [formTitle, setFormTitle] = useState("");
  const [formDesc, setFormDesc] = useState("");
  const [formCategory, setFormCategory] = useState<Goal["category"]>("academic");
  const [formPriority, setFormPriority] = useState<Goal["priority"]>("high");
  const [formDeadline, setFormDeadline] = useState("");
  const [formMilestones, setFormMilestones] = useState<string[]>([""]);

  const stats = useMemo(() => {
    const completed = goals.filter((g) => !!g.completedAt).length;
    const active = goals.length - completed;
    const highPriority = goals.filter((g) => g.priority === "high" && !g.completedAt).length;
    const rate = goals.length > 0 ? Math.round((completed / goals.length) * 100) : 0;
    return { total: goals.length, completed, active, highPriority, rate };
  }, [goals]);

  const filtered = useMemo(() => {
    const order = { high: 0, medium: 1, low: 2 };
    return goals
      .filter((g) => (filter === "active" ? !g.completedAt : filter === "completed" ? !!g.completedAt : true))
      .filter((g) => categoryFilter === "all" || g.category === categoryFilter)
      .sort((a, b) => {
        if (!!a.completedAt !== !!b.completedAt) return a.completedAt ? 1 : -1;
        return order[a.priority] - order[b.priority];
      });
  }, [goals, filter, categoryFilter]);

  const getProgress = (g: Goal) => {
    if (g.milestones.length === 0) return g.completedAt ? 100 : 0;
    const done = g.milestones.filter((m) => m.completed).length;
    return Math.round((done / g.milestones.length) * 100);
  };

  const toggleMilestone = (goalId: string, milestoneId: string) => {
    setGoals((prev) =>
      prev.map((g) => {
        if (g.id !== goalId) return g;
        const milestones = g.milestones.map((m) => (m.id === milestoneId ? { ...m, completed: !m.completed } : m));
        const allDone = milestones.length > 0 && milestones.every((m) => m.completed);
        return { ...g, milestones, completedAt: allDone ? new Date().toISOString() : undefined };
      }),
    );
  };

  const addInlineMilestone = (goalId: string) => {
    const text = (inlineMilestone[goalId] ?? "").trim();
    if (!text) return;
    setGoals((prev) =>
      prev.map((g) =>
        g.id === goalId
          ? {
              ...g,
              completedAt: undefined,
              milestones: [...g.milestones, { id: `${Date.now()}`, title: text, completed: false }],
            }
          : g,
      ),
    );
    setInlineMilestone((prev) => ({ ...prev, [goalId]: "" }));
  };

  const toggleGoalDone = (goalId: string) => {
    setGoals((prev) =>
      prev.map((g) => (g.id === goalId ? { ...g, completedAt: g.completedAt ? undefined : new Date().toISOString() } : g)),
    );
  };

  const deleteGoal = (goalId: string) => {
    setGoals((prev) => prev.filter((g) => g.id !== goalId));
  };

  const openNew = () => {
    setEditingGoal(null);
    setFormTitle("");
    setFormDesc("");
    setFormCategory("academic");
    setFormPriority("high");
    setFormDeadline("");
    setFormMilestones([""]);
    setModalOpen(true);
  };

  const openEdit = (g: Goal) => {
    setEditingGoal(g);
    setFormTitle(g.title);
    setFormDesc(g.description);
    setFormCategory(g.category);
    setFormPriority(g.priority);
    setFormDeadline(g.deadline ? g.deadline.slice(0, 10) : "");
    setFormMilestones(g.milestones.length > 0 ? g.milestones.map((m) => m.title) : [""]);
    setModalOpen(true);
  };

  const saveGoal = () => {
    if (!formTitle.trim()) return;
    const cleanedMilestones = formMilestones
      .map((t) => t.trim())
      .filter(Boolean)
      .map((title, i) => {
        const existing = editingGoal?.milestones.find((m) => m.title === title);
        return existing ?? { id: `${Date.now()}-${i}`, title, completed: false };
      });

    if (editingGoal) {
      setGoals((prev) =>
        prev.map((g) =>
          g.id === editingGoal.id
            ? {
                ...g,
                title: formTitle.trim(),
                description: formDesc.trim(),
                category: formCategory,
                priority: formPriority,
                deadline: formDeadline || undefined,
                milestones: cleanedMilestones,
              }
            : g,
        ),
      );
    } else {
      setGoals((prev) => [
        {
          id: `${Date.now()}`,
          title: formTitle.trim(),
          description: formDesc.trim(),
          category: formCategory,
          priority: formPriority,
          deadline: formDeadline || undefined,
          milestones: cleanedMilestones,
          createdAt: new Date().toISOString(),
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
              text="Goal Tracker."
              revealColor="#3EA898"
              revealColor2="#FFFFFF"
              beforeColor="rgba(255,255,255,0.14)"
              afterColor="#FFFFFF"
              className="font-display font-normal tracking-[-0.035em] text-4xl sm:text-5xl leading-[1.02] text-white"
            />
            <p className="text-sm text-white/65 max-w-md">
              Break semester targets into clear milestones and add steps as you go.
            </p>
            <button type="button" onClick={openNew} className={`${TACTILE_CRIMSON} px-5 py-2.5 text-xs font-bold mt-2`}>
              + New Goal
            </button>
          </div>
        </div>
      </section>

      {/* 4-tile Signal Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-[#070707]">
        {[
          { label: "Active", value: String(stats.active), bg: "#3EA898", ink: "#070707" },
          { label: "Completed", value: String(stats.completed), bg: "#84CC3D", ink: "#070707" },
          { label: "High Priority", value: String(stats.highPriority), bg: "#F02B42", ink: "#FFFFFF" },
          { label: "Done Rate", value: `${stats.rate}%`, bg: "#8E74D1", ink: "#FFFFFF" },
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
          {/* Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex border-2 border-[#070707] bg-white" role="tablist">
              {(["active", "completed", "all"] as const).map((tab, i) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={filter === tab}
                  onClick={() => setFilter(tab)}
                  className={`px-3.5 py-2 font-mono text-[10px] font-bold uppercase tracking-wider transition-colors ${
                    i > 0 ? "border-l-2 border-[#070707]" : ""
                  } ${filter === tab ? "bg-[#0B0B0B] text-white" : "text-black/60 hover:bg-black/5"}`}
                >
                  {tab}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {["all", "academic", "career", "skill", "personal"].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCategoryFilter(c)}
                  className={`px-3 py-1.5 border-2 font-mono text-[10px] font-bold uppercase transition-colors ${
                    categoryFilter === c
                      ? "border-[#070707] bg-[#0B0B0B] text-white"
                      : "border-black/20 bg-white text-black/60 hover:border-[#070707]"
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="bg-[#0B0B0B] text-white border-2 border-[#070707] p-10 text-center space-y-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#3EA898]">No Goals</span>
              <p className="font-display font-bold text-xl">Set your next target</p>
              <p className="text-sm text-white/60">Create a goal and break it down into milestones you can check off.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {filtered.map((goal) => {
                const cat = CATEGORIES[goal.category];
                const pct = getProgress(goal);
                return (
                  <div
                    key={goal.id}
                    className="bg-white border-2 border-[#070707] border-t-4 p-5 sm:p-6 flex flex-col gap-4"
                    style={{ borderTopColor: goal.completedAt ? "#84CC3D" : cat.color }}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 font-mono text-[9px] font-bold uppercase" style={{ backgroundColor: cat.color, color: cat.ink }}>
                            {cat.label}
                          </span>
                          <span className="px-2 py-0.5 border border-black/15 font-mono text-[9px] font-bold uppercase text-black/60">
                            {goal.priority}
                          </span>
                          {goal.deadline && (
                            <span className="font-mono text-[10px] text-black/50">
                              Due {new Date(goal.deadline).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                            </span>
                          )}
                        </div>
                        <h3 className={`font-display font-bold text-xl text-[#070707] break-words ${goal.completedAt ? "line-through text-black/45" : ""}`}>
                          {goal.title}
                        </h3>
                        {goal.description && <p className="text-xs text-black/60 leading-relaxed">{goal.description}</p>}
                      </div>
                      <span className="font-display font-bold text-2xl text-[#070707] shrink-0">{pct}%</span>
                    </div>

                    <div className="h-2.5 bg-black/10 border border-[#070707]">
                      <div className="h-full transition-all duration-300" style={{ width: `${pct}%`, backgroundColor: goal.completedAt ? "#84CC3D" : cat.color }} />
                    </div>

                    {/* Milestones */}
                    <div className="space-y-1.5">
                      {goal.milestones.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => toggleMilestone(goal.id, m.id)}
                          className="w-full flex items-center gap-2.5 text-left py-1.5 px-2 bg-[#FAFAFA] border border-black/10 hover:border-[#070707] transition-colors"
                        >
                          <span
                            className={`w-4 h-4 border border-[#070707] shrink-0 flex items-center justify-center text-[10px] font-bold ${
                              m.completed ? "bg-[#84CC3D] text-[#070707]" : "bg-white"
                            }`}
                          >
                            {m.completed ? "✓" : ""}
                          </span>
                          <span className={`text-xs ${m.completed ? "line-through text-black/45" : "text-[#070707]"}`}>{m.title}</span>
                        </button>
                      ))}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          addInlineMilestone(goal.id);
                        }}
                        className="flex gap-2 pt-1"
                      >
                        <input
                          type="text"
                          value={inlineMilestone[goal.id] ?? ""}
                          onChange={(e) => setInlineMilestone((prev) => ({ ...prev, [goal.id]: e.target.value }))}
                          placeholder="+ Add a milestone step…"
                          className="flex-1 bg-white border border-black/20 px-2.5 py-1.5 text-xs focus:border-[#070707] focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={!(inlineMilestone[goal.id] ?? "").trim()}
                          className="px-3 py-1.5 bg-[#0B0B0B] text-white font-mono text-[10px] font-bold uppercase disabled:opacity-35"
                        >
                          Add
                        </button>
                      </form>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-3 border-t border-black/10">
                      <button
                        type="button"
                        onClick={() => toggleGoalDone(goal.id)}
                        className={`${goal.completedAt ? TACTILE_LIGHT : TACTILE_DARK} px-3.5 py-1.5 text-[10px] font-bold`}
                      >
                        {goal.completedAt ? "Reopen Goal" : "Mark Complete"}
                      </button>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(goal)}
                          className="px-2.5 py-1.5 border border-black/20 font-mono text-[10px] font-bold uppercase hover:border-[#070707]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteGoal(goal.id)}
                          className="px-2 py-1.5 text-black/40 hover:text-[#F02B42] font-mono text-base font-bold"
                          aria-label="Delete goal"
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editingGoal ? "Edit Goal" : "New Goal"} size="md">
        <div className="space-y-4">
          <label className="block space-y-1">
            <span className="font-mono text-[10px] font-bold uppercase text-black/55">Goal Title</span>
            <input
              type="text"
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="e.g. Finish semester with 4.5+ GPA"
              className="w-full bg-[#FAFAFA] border border-black/25 px-3.5 py-2.5 text-sm focus:border-[#070707] focus:outline-none"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-mono text-[10px] font-bold uppercase text-black/55">Why it matters (optional)</span>
            <textarea
              rows={2}
              value={formDesc}
              onChange={(e) => setFormDesc(e.target.value)}
              className="w-full bg-[#FAFAFA] border border-black/25 px-3.5 py-2 text-sm focus:border-[#070707] focus:outline-none resize-none"
            />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block space-y-1">
              <span className="font-mono text-[10px] font-bold uppercase text-black/55">Category</span>
              <select value={formCategory} onChange={(e) => setFormCategory(e.target.value as Goal["category"])} className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-2 text-xs font-bold">
                <option value="academic">Academic</option>
                <option value="career">Career</option>
                <option value="skill">Skill</option>
                <option value="personal">Personal</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="font-mono text-[10px] font-bold uppercase text-black/55">Priority</span>
              <select value={formPriority} onChange={(e) => setFormPriority(e.target.value as Goal["priority"])} className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-2 text-xs font-bold">
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="font-mono text-[10px] font-bold uppercase text-black/55">Target Date</span>
              <input type="date" value={formDeadline} onChange={(e) => setFormDeadline(e.target.value)} className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-2 text-xs" />
            </label>
          </div>
          <div className="space-y-2">
            <span className="font-mono text-[10px] font-bold uppercase text-black/55 block">Milestones</span>
            {formMilestones.map((val, idx) => (
              <div key={idx} className="flex gap-2">
                <input
                  type="text"
                  value={val}
                  onChange={(e) => setFormMilestones((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))}
                  placeholder={`Step ${idx + 1}`}
                  className="flex-1 bg-[#FAFAFA] border border-black/25 px-3 py-2 text-xs focus:border-[#070707] focus:outline-none"
                />
                {formMilestones.length > 1 && (
                  <button type="button" onClick={() => setFormMilestones((prev) => prev.filter((_, i) => i !== idx))} className="px-2 text-black/40 hover:text-[#F02B42]">
                    ×
                  </button>
                )}
              </div>
            ))}
            <button type="button" onClick={() => setFormMilestones((prev) => [...prev, ""])} className="font-mono text-[10px] font-bold uppercase text-[#15574D] hover:underline">
              + Add Step
            </button>
          </div>
          <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2 border-t border-black/10">
            <button type="button" onClick={() => setModalOpen(false)} className={`${TACTILE_LIGHT} flex-1 py-2.5 text-xs font-bold justify-center`}>
              Cancel
            </button>
            <button
              type="button"
              onClick={saveGoal}
              disabled={!formTitle.trim()}
              className={`${TACTILE_CRIMSON} flex-1 py-2.5 text-xs font-bold justify-center disabled:opacity-45 disabled:cursor-not-allowed`}
            >
              {editingGoal ? "Save Changes" : "Create Goal"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
