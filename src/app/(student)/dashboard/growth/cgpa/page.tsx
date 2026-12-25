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

/* ─── Types ───────────────────────────────────────────────── */
interface Course {
  id: string;
  name: string;
  credits: number;
  grade: string;
}

interface SemesterRecord {
  id: string;
  semester: string;
  gpa: number;
  credits: number;
  courses: Course[];
  timestamp: string;
  gradingSystem?: GradingSystem;
  semesterGPA?: number;
  previousCGPA?: string;
  previousCredits?: string;
  targetCGPA?: string;
}

type GradingSystem = "4.0" | "5.0";

const GRADING_SYSTEMS: Record<
  GradingSystem,
  { grades: Record<string, number>; maxGpa: number; label: string }
> = {
  "5.0": {
    grades: { A: 5.0, B: 4.0, C: 3.0, D: 2.0, E: 1.0, F: 0.0 },
    maxGpa: 5.0,
    label: "5.0 Scale (UI)",
  },
  "4.0": {
    grades: { A: 4.0, B: 3.0, C: 2.0, D: 1.0, F: 0.0 },
    maxGpa: 4.0,
    label: "4.0 Scale (US)",
  },
};

const GRADE_STYLE: Record<string, { bg: string; ink: string }> = {
  A: { bg: "#84CC3D", ink: "#070707" },
  B: { bg: "#3EA898", ink: "#070707" },
  C: { bg: "#8E74D1", ink: "#FFFFFF" },
  D: { bg: "#E0B434", ink: "#070707" },
  E: { bg: "#F02B42", ink: "#FFFFFF" },
  F: { bg: "#0B0B0B", ink: "#FFFFFF" },
};

function getClassification(gpa: number, system: GradingSystem) {
  if (system === "5.0") {
    if (gpa >= 4.5) return { label: "First Class", short: "1st Class", bg: "#84CC3D", ink: "#070707" };
    if (gpa >= 3.5) return { label: "Second Class Upper", short: "2:1", bg: "#3EA898", ink: "#070707" };
    if (gpa >= 2.4) return { label: "Second Class Lower", short: "2:2", bg: "#E0B434", ink: "#070707" };
    if (gpa >= 1.5) return { label: "Third Class", short: "3rd Class", bg: "#F02B42", ink: "#FFFFFF" };
    if (gpa >= 1.0) return { label: "Pass", short: "Pass", bg: "#8E74D1", ink: "#FFFFFF" };
    return { label: "Fail", short: "Fail", bg: "#0B0B0B", ink: "#FFFFFF" };
  }
  if (gpa >= 3.6) return { label: "First Class", short: "1st Class", bg: "#84CC3D", ink: "#070707" };
  if (gpa >= 3.0) return { label: "Second Class Upper", short: "2:1", bg: "#3EA898", ink: "#070707" };
  if (gpa >= 2.0) return { label: "Second Class Lower", short: "2:2", bg: "#E0B434", ink: "#070707" };
  if (gpa >= 1.5) return { label: "Third Class", short: "3rd Class", bg: "#F02B42", ink: "#FFFFFF" };
  if (gpa >= 1.0) return { label: "Pass", short: "Pass", bg: "#8E74D1", ink: "#FFFFFF" };
  return { label: "Fail", short: "Fail", bg: "#0B0B0B", ink: "#FFFFFF" };
}

export default function CgpaPage() {
  const [gradingSystem, setGradingSystem] = useGrowthData<GradingSystem>("cgpa-grading", "iesa-grading-system", "5.0");
  const [history, setHistory] = useGrowthData<SemesterRecord[]>("cgpa-history", "iesa-cgpa-history", []);

  const [courses, setCourses] = useState<Course[]>([
    { id: "1", name: "", credits: 3, grade: "A" },
    { id: "2", name: "", credits: 3, grade: "B" },
  ]);
  const [semesterLabel, setSemesterLabel] = useState("");
  const [previousCGPA, setPreviousCGPA] = useState("");
  const [previousCredits, setPreviousCredits] = useState("");
  const [targetCGPA, setTargetCGPA] = useState("");
  const [savedNotice, setSavedNotice] = useState(false);

  const currentGrading = GRADING_SYSTEMS[gradingSystem];
  const gradeKeys = Object.keys(currentGrading.grades);

  const handleScaleChange = (sys: GradingSystem) => {
    setGradingSystem(sys);
    setCourses((prev) =>
      prev.map((c) => ({
        ...c,
        grade: GRADING_SYSTEMS[sys].grades[c.grade] !== undefined ? c.grade : "A",
      })),
    );
  };

  const result = useMemo(() => {
    let semesterPoints = 0;
    let semesterCredits = 0;
    courses.forEach((c) => {
      const pts = currentGrading.grades[c.grade] ?? 0;
      const cr = Math.max(0, Number(c.credits) || 0);
      semesterPoints += pts * cr;
      semesterCredits += cr;
    });
    const semesterGPA = semesterCredits > 0 ? semesterPoints / semesterCredits : 0;

    const prevG = parseFloat(previousCGPA);
    const prevC = parseFloat(previousCredits);
    const hasPrev = !Number.isNaN(prevG) && !Number.isNaN(prevC) && prevC > 0;

    const totalPoints = hasPrev ? prevG * prevC + semesterPoints : semesterPoints;
    const totalCredits = hasPrev ? prevC + semesterCredits : semesterCredits;
    const cgpa = totalCredits > 0 ? totalPoints / totalCredits : 0;

    return { cgpa, semesterGPA, totalCredits, semesterCredits, hasPrev, prevG, prevC };
  }, [courses, previousCGPA, previousCredits, currentGrading]);

  const targetInsight = useMemo(() => {
    const t = parseFloat(targetCGPA);
    if (Number.isNaN(t) || t <= 0 || result.semesterCredits <= 0) return null;
    const prevPoints = result.hasPrev ? result.prevG * result.prevC : 0;
    const neededPoints = t * result.totalCredits - prevPoints;
    const neededGpa = neededPoints / result.semesterCredits;
    if (result.cgpa >= t) return { status: "reached" as const, neededGpa: 0, target: t };
    if (neededGpa > currentGrading.maxGpa) return { status: "impossible" as const, neededGpa, target: t };
    return { status: "possible" as const, neededGpa: Math.max(0, neededGpa), target: t };
  }, [targetCGPA, result, currentGrading.maxGpa]);

  const standing = getClassification(result.cgpa, gradingSystem);

  const addCourse = () => {
    setCourses((prev) => [...prev, { id: `${Date.now()}-${prev.length}`, name: "", credits: 3, grade: "A" }]);
  };

  const removeCourse = (id: string) => {
    if (courses.length <= 1) return;
    setCourses((prev) => prev.filter((c) => c.id !== id));
  };

  const updateCourse = (id: string, field: keyof Course, value: string | number) => {
    setCourses((prev) => prev.map((c) => (c.id === id ? { ...c, [field]: value } : c)));
  };

  const resetAll = () => {
    setCourses([{ id: "1", name: "", credits: 3, grade: "A" }]);
    setSemesterLabel("");
    setPreviousCGPA("");
    setPreviousCredits("");
    setTargetCGPA("");
  };

  const saveSnapshot = () => {
    if (result.semesterCredits <= 0) return;
    const record: SemesterRecord = {
      id: `${Date.now()}`,
      semester: semesterLabel.trim() || `Semester ${history.length + 1}`,
      gpa: Number(result.cgpa.toFixed(2)),
      credits: result.totalCredits,
      courses: courses.map((c) => ({ ...c })),
      timestamp: new Date().toISOString(),
      gradingSystem,
      semesterGPA: Number(result.semesterGPA.toFixed(2)),
      previousCGPA: previousCGPA || undefined,
      previousCredits: previousCredits || undefined,
      targetCGPA: targetCGPA || undefined,
    };
    setHistory((prev) => [record, ...prev].slice(0, 20));
    setSemesterLabel("");
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2000);
  };

  const loadSnapshot = (rec: SemesterRecord) => {
    setCourses(rec.courses.length > 0 ? rec.courses : [{ id: "1", name: "", credits: 3, grade: "A" }]);
    if (rec.gradingSystem) setGradingSystem(rec.gradingSystem);
    setPreviousCGPA(rec.previousCGPA ?? "");
    setPreviousCredits(rec.previousCredits ?? "");
    setTargetCGPA(rec.targetCGPA ?? "");
    setSemesterLabel(rec.semester);
  };

  const exportCsv = () => {
    const rows = [
      ["Semester", "Course", "Units", "Grade", "Points", "Scale"],
      ...courses.map((c) => [
        semesterLabel.trim() || "Current Semester",
        c.name || "Untitled Course",
        String(c.credits),
        c.grade,
        String(currentGrading.grades[c.grade] ?? 0),
        gradingSystem,
      ]),
      [],
      ["Semester GPA", result.semesterGPA.toFixed(2)],
      ["Projected CGPA", result.cgpa.toFixed(2)],
      ["Total Units", String(result.totalCredits)],
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cgpa-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Ordered oldest → newest for trend chart
  const chartData = useMemo(() => [...history].reverse().slice(-8), [history]);

  return (
    <div className="min-h-screen bg-[#F2F2F2] text-[#070707]">
      {/* Dark Hero */}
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
              text="CGPA Calculator."
              revealColor="#8E74D1"
              revealColor2="#FFFFFF"
              beforeColor="rgba(255,255,255,0.14)"
              afterColor="#FFFFFF"
              className="font-display font-normal tracking-[-0.035em] text-4xl sm:text-5xl leading-[1.02] text-white"
            />
            <p className="text-sm text-white/65 max-w-md">
              Calculate semester GPA, see the exact grade you need for your target, and track your trend.
            </p>
            <div className="inline-flex border border-white/25 bg-white/[0.04] p-0.5 mt-2">
              {(["5.0", "4.0"] as GradingSystem[]).map((sys) => (
                <button
                  key={sys}
                  type="button"
                  onClick={() => handleScaleChange(sys)}
                  className={`px-3.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider transition-colors ${
                    gradingSystem === sys ? "bg-[#8E74D1] text-white" : "text-white/70 hover:text-white"
                  }`}
                >
                  {GRADING_SYSTEMS[sys].label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Full-width 4-tile signal strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-[#070707]">
        {[
          { label: "Projected CGPA", value: result.cgpa.toFixed(2), bg: "#8E74D1", ink: "#FFFFFF" },
          { label: "Semester GPA", value: result.semesterGPA.toFixed(2), bg: "#3EA898", ink: "#070707" },
          { label: "Total Units", value: String(result.totalCredits), bg: "#E0B434", ink: "#070707" },
          { label: "Standing", value: standing.short, bg: standing.bg, ink: standing.ink },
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

      {/* Main Content */}
      <section className="relative overflow-x-clip">
        <LinedGrid withTicks />
        <div className="relative z-10 mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-10 py-8 sm:py-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Course Entry Table */}
            <div className="lg:col-span-8 bg-white border-2 border-[#070707] border-t-4 border-t-[#8E74D1] p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-black/10 pb-4">
                <input
                  type="text"
                  value={semesterLabel}
                  onChange={(e) => setSemesterLabel(e.target.value)}
                  placeholder="Semester name (e.g. 400L 1st Semester)"
                  className="bg-[#FAFAFA] border border-black/20 px-3 py-2 text-sm font-bold text-[#070707] placeholder:font-normal placeholder:text-black/40 focus:border-[#070707] focus:outline-none w-full sm:max-w-xs"
                />
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={exportCsv} className={`${TACTILE_LIGHT} px-3 py-2 text-[11px] font-bold`}>
                    Export CSV
                  </button>
                  <button type="button" onClick={resetAll} className={`${TACTILE_LIGHT} px-3 py-2 text-[11px] font-bold`}>
                    Reset
                  </button>
                  <button
                    type="button"
                    onClick={saveSnapshot}
                    disabled={result.semesterCredits <= 0}
                    className={`${TACTILE_CRIMSON} px-4 py-2 text-[11px] font-bold disabled:opacity-45 disabled:cursor-not-allowed`}
                  >
                    {savedNotice ? "Saved ✓" : "Save Semester"}
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                {courses.map((course, idx) => (
                  <div
                    key={course.id}
                    className="border border-black/15 bg-[#FAFAFA] p-3 sm:p-3.5 space-y-2.5 sm:space-y-0 sm:grid sm:grid-cols-[1fr_auto_auto_auto] sm:items-center sm:gap-3"
                  >
                    <input
                      type="text"
                      value={course.name}
                      onChange={(e) => updateCourse(course.id, "name", e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") addCourse();
                      }}
                      placeholder={`Course ${idx + 1} (e.g. TIE 412)`}
                      className="w-full bg-white border border-black/20 px-3 py-2 text-sm text-[#070707] placeholder:text-black/40 focus:border-[#070707] focus:outline-none"
                    />

                    {/* Units */}
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[9px] font-bold uppercase text-black/45 sm:hidden">Units:</span>
                      <select
                        value={course.credits}
                        aria-label={`Units for course ${idx + 1}`}
                        onChange={(e) => updateCourse(course.id, "credits", Number(e.target.value))}
                        className="bg-white border border-black/25 px-2 py-2 font-mono text-xs font-bold text-[#070707] focus:border-[#070707] focus:outline-none"
                      >
                        {[1, 2, 3, 4, 5, 6].map((u) => (
                          <option key={u} value={u}>
                            {u}u
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* One-tap Grade Pills */}
                    <div className="flex items-center gap-1 flex-wrap">
                      {gradeKeys.map((g) => {
                        const selected = course.grade === g;
                        const st = GRADE_STYLE[g] ?? { bg: "#0B0B0B", ink: "#FFFFFF" };
                        return (
                          <button
                            key={g}
                            type="button"
                            onClick={() => updateCourse(course.id, "grade", g)}
                            className="w-8 h-8 border font-mono text-xs font-bold transition-colors"
                            style={{
                              backgroundColor: selected ? st.bg : "#FFFFFF",
                              color: selected ? st.ink : "rgba(7,7,7,0.55)",
                              borderColor: selected ? "#070707" : "rgba(0,0,0,0.2)",
                            }}
                          >
                            {g}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => removeCourse(course.id)}
                      disabled={courses.length <= 1}
                      aria-label="Remove course"
                      className="justify-self-end px-2 py-1 text-black/40 hover:text-[#F02B42] disabled:opacity-25 font-mono text-base font-bold transition-colors"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={addCourse}
                className={`${TACTILE_DARK} w-full py-2.5 text-xs font-bold justify-center`}
              >
                + Add Course Row
              </button>
            </div>

            {/* Right: Previous CGPA + Target Planner + History Trend */}
            <div className="lg:col-span-4 space-y-5">
              {/* Target Planner */}
              <div className="bg-white border-2 border-[#070707] border-t-4 border-t-[#3EA898] p-5 space-y-4">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#15574D] block">
                  Cumulative & Target
                </span>

                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="font-mono text-[9px] font-bold uppercase text-black/55 block">Prev CGPA</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max={currentGrading.maxGpa}
                      value={previousCGPA}
                      onChange={(e) => setPreviousCGPA(e.target.value)}
                      placeholder="e.g. 4.10"
                      className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-2 font-mono text-sm focus:border-[#070707] focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-mono text-[9px] font-bold uppercase text-black/55 block">Prev Units</span>
                    <input
                      type="number"
                      min="0"
                      value={previousCredits}
                      onChange={(e) => setPreviousCredits(e.target.value)}
                      placeholder="e.g. 60"
                      className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-2 font-mono text-sm focus:border-[#070707] focus:outline-none"
                    />
                  </label>
                </div>

                <label className="space-y-1 block">
                  <span className="font-mono text-[9px] font-bold uppercase text-black/55 block">
                    Target CGPA ({gradingSystem} max)
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max={currentGrading.maxGpa}
                    value={targetCGPA}
                    onChange={(e) => setTargetCGPA(e.target.value)}
                    placeholder={gradingSystem === "5.0" ? "e.g. 4.50" : "e.g. 3.60"}
                    className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-2 font-mono text-sm focus:border-[#070707] focus:outline-none"
                  />
                </label>

                {targetInsight && (
                  <div
                    className="p-3.5 border-2 border-[#070707] text-xs space-y-1"
                    style={{
                      backgroundColor:
                        targetInsight.status === "reached"
                          ? "#EAF6DE"
                          : targetInsight.status === "possible"
                            ? "#FBF6E6"
                            : "#FFF1F2",
                    }}
                  >
                    {targetInsight.status === "reached" && (
                      <p className="font-bold text-[#356112]">Target reached! You&apos;re already at {result.cgpa.toFixed(2)}.</p>
                    )}
                    {targetInsight.status === "possible" && (
                      <p className="text-[#070707]">
                        You need at least{" "}
                        <strong className="font-mono">{targetInsight.neededGpa.toFixed(2)} GPA</strong> across{" "}
                        {result.semesterCredits} units this semester to hit {targetInsight.target.toFixed(2)}.
                      </p>
                    )}
                    {targetInsight.status === "impossible" && (
                      <p className="font-bold text-[#B8192C]">
                        Needs {targetInsight.neededGpa.toFixed(2)} GPA this semester (above {gradingSystem} max). Add more units or adjust target.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Trend & Saved Semesters */}
              <div className="bg-white border-2 border-[#070707] border-t-4 border-t-[#E0B434] p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#6E5409]">
                    Saved Semesters ({history.length})
                  </span>
                </div>

                {chartData.length >= 2 && (
                  <div className="grid grid-flow-col auto-cols-fr gap-1.5 items-end h-20 pt-2 border-b border-black/10 pb-2">
                    {chartData.map((r) => {
                      const max = r.gradingSystem === "4.0" ? 4 : 5;
                      const h = Math.max(10, Math.round((r.gpa / max) * 100));
                      return (
                        <div key={r.id} className="flex flex-col items-center gap-1 h-full justify-end">
                          <div
                            className="w-full bg-[#8E74D1]"
                            style={{ height: `${h}%` }}
                            title={`${r.semester}: ${r.gpa.toFixed(2)}`}
                          />
                          <span className="font-mono text-[8px] text-black/50 truncate max-w-full">
                            {r.gpa.toFixed(1)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {history.length === 0 ? (
                  <p className="font-mono text-xs text-black/45 py-4 text-center">
                    Save a semester to start your GPA history.
                  </p>
                ) : (
                  <div className="divide-y divide-black/10 max-h-64 overflow-y-auto">
                    {history.map((rec) => (
                      <div key={rec.id} className="py-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#070707] truncate">{rec.semester}</p>
                          <p className="font-mono text-[10px] text-black/50">
                            {rec.gpa.toFixed(2)} CGPA · {rec.credits}u
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => loadSnapshot(rec)}
                            className="px-2 py-1 border border-black/20 font-mono text-[9px] font-bold uppercase hover:border-[#070707]"
                          >
                            Load
                          </button>
                          <button
                            type="button"
                            onClick={() => setHistory((prev) => prev.filter((h) => h.id !== rec.id))}
                            className="px-1.5 py-1 text-black/40 hover:text-[#F02B42] font-mono text-sm font-bold"
                            aria-label="Delete saved semester"
                          >
                            ×
                          </button>
                        </div>
                      </div>
                    ))}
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
