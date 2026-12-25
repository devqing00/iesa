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
interface Topic {
  id: string;
  name: string;
  completed: boolean;
}

interface Course {
  id: string;
  code: string;
  name: string;
  color: "lime" | "coral" | "lavender" | "teal" | "sunny";
  topics: Topic[];
  creditUnits: number;
  createdAt: string;
}

const STORAGE_KEY = "iesa-courses-progress";

const PALETTE: Record<Course["color"], { bg: string; ink: string; label: string }> = {
  teal: { bg: "#3EA898", ink: "#070707", label: "Teal" },
  lavender: { bg: "#8E74D1", ink: "#FFFFFF", label: "Lavender" },
  coral: { bg: "#F02B42", ink: "#FFFFFF", label: "Crimson" },
  sunny: { bg: "#E0B434", ink: "#070707", label: "Sunny" },
  lime: { bg: "#84CC3D", ink: "#070707", label: "Lime" },
};

export default function CourseProgressPage() {
  const [courses, setCourses] = useGrowthData<Course[]>("courses", STORAGE_KEY, []);
  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [formCode, setFormCode] = useState("");
  const [formName, setFormName] = useState("");
  const [formColor, setFormColor] = useState<Course["color"]>("teal");
  const [formCredits, setFormCredits] = useState(3);
  const [formTopics, setFormTopics] = useState("");
  const [inlineTopic, setInlineTopic] = useState<Record<string, string>>({});

  const stats = useMemo(() => {
    const totalTopics = courses.reduce((s, c) => s + c.topics.length, 0);
    const doneTopics = courses.reduce((s, c) => s + c.topics.filter((t) => t.completed).length, 0);
    const totalUnits = courses.reduce((s, c) => s + (Number(c.creditUnits) || 0), 0);
    const pct = totalTopics > 0 ? Math.round((doneTopics / totalTopics) * 100) : 0;
    return { count: courses.length, totalTopics, doneTopics, totalUnits, pct };
  }, [courses]);

  const openNew = () => {
    setEditId(null);
    setFormCode("");
    setFormName("");
    setFormColor("teal");
    setFormCredits(3);
    setFormTopics("");
    setModalOpen(true);
  };

  const openEdit = (c: Course) => {
    setEditId(c.id);
    setFormCode(c.code);
    setFormName(c.name);
    setFormColor(c.color);
    setFormCredits(c.creditUnits);
    setFormTopics("");
    setModalOpen(true);
  };

  const handleSave = () => {
    if (!formCode.trim() || !formName.trim()) return;
    if (editId) {
      setCourses((prev) =>
        prev.map((c) =>
          c.id === editId
            ? { ...c, code: formCode.trim().toUpperCase(), name: formName.trim(), color: formColor, creditUnits: formCredits }
            : c,
        ),
      );
    } else {
      const topics: Topic[] = formTopics
        .split("\n")
        .map((t) => t.trim())
        .filter(Boolean)
        .map((name, i) => ({ id: `${Date.now()}-${i}`, name, completed: false }));
      setCourses((prev) => [
        {
          id: `${Date.now()}`,
          code: formCode.trim().toUpperCase(),
          name: formName.trim(),
          color: formColor,
          creditUnits: formCredits,
          topics,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
    }
    setModalOpen(false);
  };

  const toggleTopic = (courseId: string, topicId: string) => {
    setCourses((prev) =>
      prev.map((c) =>
        c.id === courseId
          ? { ...c, topics: c.topics.map((t) => (t.id === topicId ? { ...t, completed: !t.completed } : t)) }
          : c,
      ),
    );
  };

  const addTopic = (courseId: string) => {
    const name = (inlineTopic[courseId] ?? "").trim();
    if (!name) return;
    setCourses((prev) =>
      prev.map((c) =>
        c.id === courseId
          ? { ...c, topics: [...c.topics, { id: `${Date.now()}`, name, completed: false }] }
          : c,
      ),
    );
    setInlineTopic((prev) => ({ ...prev, [courseId]: "" }));
  };

  const deleteTopic = (courseId: string, topicId: string) => {
    setCourses((prev) =>
      prev.map((c) => (c.id === courseId ? { ...c, topics: c.topics.filter((t) => t.id !== topicId) } : c)),
    );
  };

  const markAll = (courseId: string, done: boolean) => {
    setCourses((prev) =>
      prev.map((c) => (c.id === courseId ? { ...c, topics: c.topics.map((t) => ({ ...t, completed: done })) } : c)),
    );
  };

  const deleteCourse = (courseId: string) => {
    setCourses((prev) => prev.filter((c) => c.id !== courseId));
  };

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
              text="Course Progress."
              revealColor="#3EA898"
              revealColor2="#FFFFFF"
              beforeColor="rgba(255,255,255,0.14)"
              afterColor="#FFFFFF"
              className="font-display font-normal tracking-[-0.035em] text-4xl sm:text-5xl leading-[1.02] text-white"
            />
            <p className="text-sm text-white/65 max-w-md">
              Paste your syllabus once and tick off each topic as lectures wrap up.
            </p>
            <button type="button" onClick={openNew} className={`${TACTILE_CRIMSON} px-5 py-2.5 text-xs font-bold mt-2`}>
              + Add Course
            </button>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-[#070707]">
        {[
          { label: "Courses", value: String(stats.count), bg: "#3EA898", ink: "#070707" },
          { label: "Total Units", value: String(stats.totalUnits), bg: "#8E74D1", ink: "#FFFFFF" },
          { label: "Topics Done", value: `${stats.doneTopics}/${stats.totalTopics}`, bg: "#E0B434", ink: "#070707" },
          { label: "Overall", value: `${stats.pct}%`, bg: "#84CC3D", ink: "#070707" },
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
          {courses.length === 0 ? (
            <div className="bg-[#0B0B0B] text-white border-2 border-[#070707] p-10 text-center space-y-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#3EA898]">Empty Syllabus</span>
              <p className="font-display font-bold text-xl">No courses tracked yet</p>
              <p className="text-sm text-white/60">Add your registered courses and paste topics line by line.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {courses.map((course) => {
                const pal = PALETTE[course.color] ?? PALETTE.teal;
                const done = course.topics.filter((t) => t.completed).length;
                const total = course.topics.length;
                const pct = total > 0 ? Math.round((done / total) * 100) : 0;
                return (
                  <div
                    key={course.id}
                    className="bg-white border-2 border-[#070707] border-t-4 p-5 sm:p-6 space-y-4"
                    style={{ borderTopColor: pal.bg }}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 font-mono text-[10px] font-bold uppercase" style={{ backgroundColor: pal.bg, color: pal.ink }}>
                            {course.code}
                          </span>
                          <span className="font-mono text-[10px] text-black/50 uppercase">{course.creditUnits} units</span>
                        </div>
                        <h3 className="font-display font-bold text-xl text-[#070707] mt-1.5 break-words">{course.name}</h3>
                      </div>
                      <span className="font-display font-bold text-2xl text-[#070707] shrink-0">{pct}%</span>
                    </div>

                    <div className="h-2.5 bg-black/10 border border-[#070707]">
                      <div className="h-full transition-all duration-300" style={{ width: `${pct}%`, backgroundColor: pal.bg }} />
                    </div>

                    <div className="space-y-1.5 max-h-56 overflow-y-auto">
                      {course.topics.map((t) => (
                        <div key={t.id} className="flex items-center gap-2 py-1.5 px-2 bg-[#FAFAFA] border border-black/10">
                          <button
                            type="button"
                            onClick={() => toggleTopic(course.id, t.id)}
                            className={`w-4 h-4 border border-[#070707] shrink-0 flex items-center justify-center text-[10px] font-bold ${
                              t.completed ? "bg-[#84CC3D] text-[#070707]" : "bg-white"
                            }`}
                          >
                            {t.completed ? "✓" : ""}
                          </button>
                          <span className={`text-xs flex-1 min-w-0 break-words ${t.completed ? "line-through text-black/45" : "text-[#070707]"}`}>
                            {t.name}
                          </span>
                          <button
                            type="button"
                            onClick={() => deleteTopic(course.id, t.id)}
                            className="text-black/35 hover:text-[#F02B42] font-mono text-sm font-bold shrink-0"
                            aria-label="Remove topic"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        addTopic(course.id);
                      }}
                      className="flex gap-2"
                    >
                      <input
                        type="text"
                        value={inlineTopic[course.id] ?? ""}
                        onChange={(e) => setInlineTopic((prev) => ({ ...prev, [course.id]: e.target.value }))}
                        placeholder="+ Add syllabus topic…"
                        className="flex-1 bg-[#FAFAFA] border border-black/20 px-3 py-1.5 text-xs focus:border-[#070707] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!(inlineTopic[course.id] ?? "").trim()}
                        className="px-3 py-1.5 bg-[#0B0B0B] text-white font-mono text-[10px] font-bold uppercase disabled:opacity-35"
                      >
                        Add
                      </button>
                    </form>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-black/10">
                      <div className="flex gap-1.5">
                        {total > 0 && (
                          <button
                            type="button"
                            onClick={() => markAll(course.id, done < total)}
                            className="px-2.5 py-1 border border-black/20 font-mono text-[9px] font-bold uppercase hover:border-[#070707]"
                          >
                            {done < total ? "Check All" : "Reset All"}
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(course)}
                          className="px-2.5 py-1 border border-black/20 font-mono text-[9px] font-bold uppercase hover:border-[#070707]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteCourse(course.id)}
                          className="px-1.5 py-1 text-black/40 hover:text-[#F02B42] font-mono text-base font-bold"
                          aria-label="Delete course"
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

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editId ? "Edit Course" : "Add Course"} size="md">
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="font-mono text-[10px] font-bold uppercase text-black/55">Course Code</span>
              <input
                type="text"
                value={formCode}
                onChange={(e) => setFormCode(e.target.value)}
                placeholder="e.g. TIE 412"
                className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-2 text-sm uppercase focus:border-[#070707] focus:outline-none"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-mono text-[10px] font-bold uppercase text-black/55">Units</span>
              <select
                value={formCredits}
                onChange={(e) => setFormCredits(Number(e.target.value))}
                className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-2 text-sm font-bold"
              >
                {[1, 2, 3, 4, 5, 6].map((u) => (
                  <option key={u} value={u}>
                    {u} units
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="block space-y-1">
            <span className="font-mono text-[10px] font-bold uppercase text-black/55">Course Title</span>
            <input
              type="text"
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="e.g. Operations Research II"
              className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-2 text-sm focus:border-[#070707] focus:outline-none"
            />
          </label>
          <div className="grid grid-cols-5 gap-2">
            {(Object.keys(PALETTE) as Course["color"][]).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setFormColor(c)}
                className={`h-9 border-2 font-mono text-[9px] font-bold uppercase ${
                  formColor === c ? "border-[#070707] ring-2 ring-[#070707] ring-offset-1" : "border-black/20"
                }`}
                style={{ backgroundColor: PALETTE[c].bg, color: PALETTE[c].ink }}
              >
                {PALETTE[c].label.slice(0, 3)}
              </button>
            ))}
          </div>
          {!editId && (
            <label className="block space-y-1">
              <span className="font-mono text-[10px] font-bold uppercase text-black/55">Topics (one per line)</span>
              <textarea
                rows={4}
                value={formTopics}
                onChange={(e) => setFormTopics(e.target.value)}
                placeholder={"Linear Programming\nSimplex Method\nDuality Theory"}
                className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-2 text-xs focus:border-[#070707] focus:outline-none"
              />
            </label>
          )}
          <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2 border-t border-black/10">
            <button type="button" onClick={() => setModalOpen(false)} className={`${TACTILE_LIGHT} flex-1 py-2.5 text-xs font-bold justify-center`}>
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={!formCode.trim() || !formName.trim()}
              className={`${TACTILE_CRIMSON} flex-1 py-2.5 text-xs font-bold justify-center disabled:opacity-45`}
            >
              {editId ? "Save Changes" : "Add Course"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
