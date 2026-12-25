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

/* ─── Types ─── */
interface Task {
  id: string;
  title: string;
  description?: string;
  category: "study" | "assignment" | "project" | "exam" | "meeting" | "personal";
  priority: "high" | "medium" | "low";
  dueDate?: string;
  completed: boolean;
  createdAt: string;
  completedAt?: string;
}

const CATEGORY_CONFIG: Record<Task["category"], { label: string; color: string; ink: string }> = {
  study: { label: "Study", color: "#8E74D1", ink: "#FFFFFF" },
  assignment: { label: "Assignment", color: "#F02B42", ink: "#FFFFFF" },
  project: { label: "Project", color: "#3EA898", ink: "#070707" },
  exam: { label: "Exam", color: "#0B0B0B", ink: "#FFFFFF" },
  meeting: { label: "Meeting", color: "#E0B434", ink: "#070707" },
  personal: { label: "Personal", color: "#84CC3D", ink: "#070707" },
};

const PRIORITY_CONFIG: Record<Task["priority"], { label: string; color: string; ink: string }> = {
  high: { label: "High", color: "#F02B42", ink: "#FFFFFF" },
  medium: { label: "Medium", color: "#E0B434", ink: "#070707" },
  low: { label: "Low", color: "#3EA898", ink: "#070707" },
};

const STORAGE_KEY = "iesa-planner-tasks";

function isSameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export default function PlannerPage() {
  const [tasks, setTasks] = useGrowthData<Task[]>("planner", STORAGE_KEY, []);
  const [quickTitle, setQuickTitle] = useState("");
  const [quickCategory, setQuickCategory] = useState<Task["category"]>("study");
  const [quickDue, setQuickDue] = useState("");

  const [filter, setFilter] = useState<"active" | "completed" | "all">("active");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<"date" | "priority" | "created">("date");
  const [search, setSearch] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [formTitle, setFormTitle] = useState("");
  const [formDesc, setFormDesc] = useState("");
  const [formCategory, setFormCategory] = useState<Task["category"]>("study");
  const [formPriority, setFormPriority] = useState<Task["priority"]>("medium");
  const [formDue, setFormDue] = useState("");

  const stats = useMemo(() => {
    const today = new Date();
    const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    const completed = tasks.filter((t) => t.completed).length;
    const active = tasks.length - completed;
    const dueToday = tasks.filter((t) => {
      if (t.completed || !t.dueDate) return false;
      return isSameDay(new Date(t.dueDate), today);
    }).length;
    const overdue = tasks.filter((t) => {
      if (t.completed || !t.dueDate) return false;
      return new Date(t.dueDate).getTime() < todayStart;
    }).length;
    return { total: tasks.length, completed, active, dueToday, overdue };
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks
      .filter((t) => (filter === "active" ? !t.completed : filter === "completed" ? t.completed : true))
      .filter((t) => categoryFilter === "all" || t.category === categoryFilter)
      .filter((t) => !q || t.title.toLowerCase().includes(q) || (t.description ?? "").toLowerCase().includes(q))
      .sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        if (sortBy === "date") {
          if (!a.dueDate && !b.dueDate) return 0;
          if (!a.dueDate) return 1;
          if (!b.dueDate) return -1;
          return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
        }
        if (sortBy === "priority") {
          const order = { high: 0, medium: 1, low: 2 };
          return order[a.priority] - order[b.priority];
        }
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [tasks, filter, categoryFilter, sortBy, search]);

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const title = quickTitle.trim();
    if (!title) return;
    const task: Task = {
      id: `${Date.now()}`,
      title,
      category: quickCategory,
      priority: "medium",
      dueDate: quickDue || undefined,
      completed: false,
      createdAt: new Date().toISOString(),
    };
    setTasks((prev) => [task, ...prev]);
    setQuickTitle("");
    setQuickDue("");
  };

  const openNewModal = () => {
    setEditingTask(null);
    setFormTitle("");
    setFormDesc("");
    setFormCategory("study");
    setFormPriority("medium");
    setFormDue("");
    setModalOpen(true);
  };

  const openEditModal = (t: Task) => {
    setEditingTask(t);
    setFormTitle(t.title);
    setFormDesc(t.description ?? "");
    setFormCategory(t.category);
    setFormPriority(t.priority);
    setFormDue(t.dueDate ? t.dueDate.slice(0, 10) : "");
    setModalOpen(true);
  };

  const handleSaveModal = () => {
    if (!formTitle.trim()) return;
    if (editingTask) {
      setTasks((prev) =>
        prev.map((t) =>
          t.id === editingTask.id
            ? {
                ...t,
                title: formTitle.trim(),
                description: formDesc.trim() || undefined,
                category: formCategory,
                priority: formPriority,
                dueDate: formDue || undefined,
              }
            : t,
        ),
      );
    } else {
      setTasks((prev) => [
        {
          id: `${Date.now()}`,
          title: formTitle.trim(),
          description: formDesc.trim() || undefined,
          category: formCategory,
          priority: formPriority,
          dueDate: formDue || undefined,
          completed: false,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
    }
    setModalOpen(false);
  };

  const toggleComplete = (id: string) => {
    setTasks((prev) =>
      prev.map((t) =>
        t.id === id ? { ...t, completed: !t.completed, completedAt: !t.completed ? new Date().toISOString() : undefined } : t,
      ),
    );
  };

  const deleteTask = (id: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== id));
  };

  const clearCompleted = () => {
    setTasks((prev) => prev.filter((t) => !t.completed));
  };

  const getDueBadge = (task: Task) => {
    if (!task.dueDate || task.completed) return null;
    const due = new Date(task.dueDate);
    const today = new Date();
    const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    if (isSameDay(due, today)) return { text: "Due Today", bg: "#E0B434", ink: "#070707" };
    if (due.getTime() < todayStart) return { text: "Overdue", bg: "#F02B42", ink: "#FFFFFF" };
    return {
      text: due.toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
      bg: "#FAFAFA",
      ink: "#070707",
    };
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
              text="Personal Planner."
              revealColor="#F02B42"
              revealColor2="#FFFFFF"
              beforeColor="rgba(255,255,255,0.14)"
              afterColor="#FFFFFF"
              className="font-display font-normal tracking-[-0.035em] text-4xl sm:text-5xl leading-[1.02] text-white"
            />
            <p className="text-sm text-white/65 max-w-md">
              Capture assignments, exams, and daily tasks fast. Stay ahead of every deadline.
            </p>
            <button type="button" onClick={openNewModal} className={`${TACTILE_CRIMSON} px-5 py-2.5 text-xs font-bold mt-2`}>
              + Detailed Task
            </button>
          </div>
        </div>
      </section>

      {/* 4-tile Signal Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-[#070707]">
        {[
          { label: "Open", value: String(stats.active), bg: "#F02B42", ink: "#FFFFFF" },
          { label: "Due Today", value: String(stats.dueToday), bg: "#E0B434", ink: "#070707" },
          { label: "Overdue", value: String(stats.overdue), bg: "#8E74D1", ink: "#FFFFFF" },
          { label: "Completed", value: String(stats.completed), bg: "#84CC3D", ink: "#070707" },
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
          {/* Quick-Add Bar */}
          <form onSubmit={handleQuickAdd} className="bg-white border-2 border-[#070707] p-3 sm:p-4 grid grid-cols-1 md:grid-cols-[1fr_auto_auto_auto] gap-2.5">
            <input
              type="text"
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder="Quick add a task and press Enter…"
              className="w-full bg-[#FAFAFA] border border-black/20 px-3.5 py-2.5 text-sm text-[#070707] placeholder:text-black/40 focus:border-[#070707] focus:bg-white focus:outline-none"
            />
            <select
              value={quickCategory}
              aria-label="Task category"
              onChange={(e) => setQuickCategory(e.target.value as Task["category"])}
              className="bg-[#FAFAFA] border border-black/20 px-3 py-2.5 font-mono text-xs font-bold focus:border-[#070707] focus:outline-none"
            >
              {(Object.keys(CATEGORY_CONFIG) as Task["category"][]).map((k) => (
                <option key={k} value={k}>
                  {CATEGORY_CONFIG[k].label}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={quickDue}
              aria-label="Due date"
              onChange={(e) => setQuickDue(e.target.value)}
              className="bg-[#FAFAFA] border border-black/20 px-3 py-2.5 font-mono text-xs focus:border-[#070707] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!quickTitle.trim()}
              className={`${TACTILE_DARK} px-5 py-2.5 text-xs font-bold justify-center disabled:opacity-45 disabled:cursor-not-allowed`}
            >
              Add Task
            </button>
          </form>

          {/* Filters & Search */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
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
              <select
                value={categoryFilter}
                aria-label="Filter by category"
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="bg-white border-2 border-[#070707] px-3 py-2 font-mono text-[10px] font-bold uppercase focus:outline-none"
              >
                <option value="all">All Types</option>
                {(Object.keys(CATEGORY_CONFIG) as Task["category"][]).map((k) => (
                  <option key={k} value={k}>
                    {CATEGORY_CONFIG[k].label}
                  </option>
                ))}
              </select>
              <select
                value={sortBy}
                aria-label="Sort tasks"
                onChange={(e) => setSortBy(e.target.value as "date" | "priority" | "created")}
                className="bg-white border-2 border-[#070707] px-3 py-2 font-mono text-[10px] font-bold uppercase focus:outline-none"
              >
                <option value="date">Sort: Due Date</option>
                <option value="priority">Sort: Priority</option>
                <option value="created">Sort: Newest</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tasks…"
                className="bg-white border-2 border-[#070707] px-3 py-2 text-xs text-[#070707] placeholder:text-black/40 focus:outline-none w-full sm:w-52"
              />
              {stats.completed > 0 && (
                <button type="button" onClick={clearCompleted} className={`${TACTILE_LIGHT} px-3 py-2 text-[10px] font-bold whitespace-nowrap`}>
                  Clear Done
                </button>
              )}
            </div>
          </div>

          {/* Task List */}
          {filteredTasks.length === 0 ? (
            <div className="bg-[#0B0B0B] text-white border-2 border-[#070707] p-10 text-center space-y-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#84CC3D]">All Clear</span>
              <p className="font-display font-bold text-xl">No tasks match this view</p>
              <p className="text-sm text-white/60">Use the quick-add bar above to drop your next task.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3">
              {filteredTasks.map((task) => {
                const cat = CATEGORY_CONFIG[task.category];
                const pri = PRIORITY_CONFIG[task.priority];
                const dueBadge = getDueBadge(task);
                return (
                  <div
                    key={task.id}
                    className={`bg-white border-2 border-[#070707] border-l-[6px] p-4 sm:p-5 flex items-start justify-between gap-4 transition-opacity ${
                      task.completed ? "opacity-60" : ""
                    }`}
                    style={{ borderLeftColor: task.completed ? "#84CC3D" : cat.color }}
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => toggleComplete(task.id)}
                        aria-label={task.completed ? "Mark incomplete" : "Mark complete"}
                        className={`mt-0.5 w-6 h-6 border-2 border-[#070707] shrink-0 flex items-center justify-center font-bold text-xs transition-colors ${
                          task.completed ? "bg-[#84CC3D] text-[#070707]" : "bg-white hover:bg-black/5"
                        }`}
                      >
                        {task.completed ? "✓" : ""}
                      </button>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 font-mono text-[9px] font-bold uppercase" style={{ backgroundColor: cat.color, color: cat.ink }}>
                            {cat.label}
                          </span>
                          <span className="px-2 py-0.5 font-mono text-[9px] font-bold uppercase" style={{ backgroundColor: pri.color, color: pri.ink }}>
                            {pri.label}
                          </span>
                          {dueBadge && (
                            <span
                              className="px-2 py-0.5 font-mono text-[9px] font-bold uppercase border border-black/15"
                              style={{ backgroundColor: dueBadge.bg, color: dueBadge.ink }}
                            >
                              {dueBadge.text}
                            </span>
                          )}
                        </div>
                        <p className={`font-display font-bold text-base sm:text-lg text-[#070707] break-words ${task.completed ? "line-through text-black/50" : ""}`}>
                          {task.title}
                        </p>
                        {task.description && <p className="text-xs text-black/60 leading-relaxed break-words">{task.description}</p>}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(task)}
                        className="px-2.5 py-1.5 border border-black/20 font-mono text-[10px] font-bold uppercase hover:border-[#070707] transition-colors"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteTask(task.id)}
                        className="px-2 py-1.5 text-black/40 hover:text-[#F02B42] font-mono text-base font-bold transition-colors"
                        aria-label="Delete task"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Sharp Add/Edit Modal */}
      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editingTask ? "Edit Task" : "New Task"} size="md">
        <div className="space-y-4">
          <label className="block space-y-1">
            <span className="font-mono text-[10px] font-bold uppercase text-black/55">Title</span>
            <input
              type="text"
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="e.g. Submit Lab Report 3"
              className="w-full bg-[#FAFAFA] border border-black/25 px-3.5 py-2.5 text-sm focus:border-[#070707] focus:outline-none"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-mono text-[10px] font-bold uppercase text-black/55">Notes (optional)</span>
            <textarea
              rows={3}
              value={formDesc}
              onChange={(e) => setFormDesc(e.target.value)}
              placeholder="Details, links, or submission instructions…"
              className="w-full bg-[#FAFAFA] border border-black/25 px-3.5 py-2.5 text-sm focus:border-[#070707] focus:outline-none resize-none"
            />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block space-y-1">
              <span className="font-mono text-[10px] font-bold uppercase text-black/55">Type</span>
              <select
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value as Task["category"])}
                className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-2 text-xs font-bold focus:border-[#070707] focus:outline-none"
              >
                {(Object.keys(CATEGORY_CONFIG) as Task["category"][]).map((k) => (
                  <option key={k} value={k}>
                    {CATEGORY_CONFIG[k].label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="font-mono text-[10px] font-bold uppercase text-black/55">Priority</span>
              <select
                value={formPriority}
                onChange={(e) => setFormPriority(e.target.value as Task["priority"])}
                className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-2 text-xs font-bold focus:border-[#070707] focus:outline-none"
              >
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="font-mono text-[10px] font-bold uppercase text-black/55">Due Date</span>
              <input
                type="date"
                value={formDue}
                onChange={(e) => setFormDue(e.target.value)}
                className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-2 text-xs focus:border-[#070707] focus:outline-none"
              />
            </label>
          </div>
          <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2 border-t border-black/10">
            <button type="button" onClick={() => setModalOpen(false)} className={`${TACTILE_LIGHT} flex-1 py-2.5 text-xs font-bold justify-center`}>
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveModal}
              disabled={!formTitle.trim()}
              className={`${TACTILE_CRIMSON} flex-1 py-2.5 text-xs font-bold justify-center disabled:opacity-45 disabled:cursor-not-allowed`}
            >
              {editingTask ? "Save Changes" : "Create Task"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
