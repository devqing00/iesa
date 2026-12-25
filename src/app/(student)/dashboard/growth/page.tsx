"use client";

import { getAllGrowthData } from "@/lib/api/growth";
import Link from "next/link";
import { useState, useEffect } from "react";
import { useFloatingTool } from "@/context/FloatingToolContext";
import {
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
  OdometerNumber,
  ScrollFocusReveal,
  StaggerReveal,
} from "@/components/landing/MotionPrimitives";
import { TextReveal } from "@/components/landing/TextReveal";
import { TACTILE_CRIMSON, TACTILE_DARK } from "@/components/student/StudentPrimitives";

/* ─── Types ─────────────────────────────────────────────────────── */

interface SemesterRecord {
  id: string;
  gpa: number;
  credits: number;
  timestamp: string;
}

interface PlannerTask {
  id: string;
  completed: boolean;
  dueDate?: string;
}

interface TimerRecord {
  mode: string;
  duration: number;
  date: string;
}

interface GoalData {
  id: string;
  completedAt?: string;
  milestones?: { completed: boolean }[];
}

interface HabitData {
  id: string;
  completions: string[];
  archived: boolean;
}

interface DeckData {
  id: string;
  cards: { nextReview: string }[];
}

interface JournalEntry {
  weekKey: string;
  mood: number;
}

interface CourseData {
  id: string;
  topics: { completed: boolean }[];
}

/* ─── Tool definitions (IESA signal palette) ────────────────────── */

const TOOLS = [
  {
    id: "cgpa",
    title: "CGPA Calculator",
    desc: "Calculate semester GPA, model future grades, and track your cumulative progress.",
    href: "cgpa",
    accent: "#8E74D1",
    ink: "#FFFFFF",
    statInk: "#5A3FA3",
  },
  {
    id: "planner",
    title: "Personal Planner",
    desc: "Keep assignments, deadlines, and daily tasks organized in one place.",
    href: "planner",
    accent: "#F02B42",
    ink: "#FFFFFF",
    statInk: "#B8192C",
  },
  {
    id: "timer",
    title: "Study Timer",
    desc: "Run focused Pomodoro sessions and build steady study streaks.",
    href: "timer",
    accent: "#E0B434",
    ink: "#070707",
    statInk: "#6E5409",
  },
  {
    id: "goals",
    title: "Goal Tracker",
    desc: "Break big semester targets into milestones and check them off as you go.",
    href: "goals",
    accent: "#3EA898",
    ink: "#070707",
    statInk: "#15574D",
  },
  {
    id: "habits",
    title: "Habit Tracker",
    desc: "Build daily study routines with streaks and weekly check-ins.",
    href: "habits",
    accent: "#84CC3D",
    ink: "#070707",
    statInk: "#356112",
  },
  {
    id: "flashcards",
    title: "Flashcards",
    desc: "Create decks and review with spaced repetition so tough topics stick.",
    href: "flashcards",
    accent: "#8E74D1",
    ink: "#FFFFFF",
    statInk: "#5A3FA3",
  },
  {
    id: "journal",
    title: "Weekly Journal",
    desc: "Log what went well, spot what slowed you down, and plan next week.",
    href: "journal",
    accent: "#F02B42",
    ink: "#FFFFFF",
    statInk: "#B8192C",
  },
  {
    id: "courses",
    title: "Course Progress",
    desc: "Tick off syllabus topics course by course and see how much is left.",
    href: "courses",
    accent: "#3EA898",
    ink: "#070707",
    statInk: "#15574D",
  },
  {
    id: "study-groups",
    title: "Study Groups",
    desc: "Find course partners, start a group, and schedule revision sessions.",
    href: "study-groups",
    accent: "#E0B434",
    ink: "#070707",
    statInk: "#6E5409",
  },
] as const;

const toolIcons: Record<string, React.ReactNode> = {
  cgpa: (
    <svg aria-hidden="true" className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
      <path d="M11.7 2.805a.75.75 0 01.6 0A60.65 60.65 0 0122.83 8.72a.75.75 0 01-.231 1.337 49.949 49.949 0 00-9.902 3.912l-.003.002-.34.18a.75.75 0 01-.707 0A50.009 50.009 0 007.5 12.174v-.224c0-.131.067-.248.172-.311a54.614 54.614 0 014.653-2.52.75.75 0 00-.65-1.352 56.129 56.129 0 00-4.78 2.589 1.858 1.858 0 00-.859 1.228 49.803 49.803 0 00-4.634-1.527.75.75 0 01-.231-1.337A60.653 60.653 0 0111.7 2.805z" />
      <path d="M13.06 15.473a48.45 48.45 0 017.666-3.282c.134 1.414.22 2.843.255 4.284a.75.75 0 01-.46.71 47.878 47.878 0 00-8.105 4.342.75.75 0 01-.832 0 47.877 47.877 0 00-8.104-4.342.75.75 0 01-.461-.71c.035-1.442.121-2.87.255-4.286A48.4 48.4 0 016 13.18v1.27a1.5 1.5 0 00-.14 2.508c-.09.38-.222.753-.397 1.11.452.213.901.434 1.346.661a6.729 6.729 0 00.551-1.607 1.5 1.5 0 00.14-2.67v-.645a48.549 48.549 0 013.44 1.667 2.25 2.25 0 002.12 0z" />
      <path d="M4.462 19.462c.42-.419.753-.89 1-1.395.453.214.902.435 1.347.662a6.742 6.742 0 01-1.286 1.794.75.75 0 01-1.06-1.06z" />
    </svg>
  ),
  planner: (
    <svg aria-hidden="true" className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
      <path fillRule="evenodd" d="M7.502 6h7.128A3.375 3.375 0 0118 9.375v9.375a3 3 0 003-3V6.108c0-1.505-1.125-2.811-2.664-2.94A48.972 48.972 0 0012 3c-2.227 0-4.406.141-6.336.405A3.005 3.005 0 003 6.108v8.142a3 3 0 003 3h1.5V9.375A3.375 3.375 0 0110.875 6h-3.373z" clipRule="evenodd" />
      <path fillRule="evenodd" d="M10.875 6A2.625 2.625 0 008.25 8.625v10.5A2.625 2.625 0 0010.875 21.75h6.75A2.625 2.625 0 0020.25 19.125V8.625A2.625 2.625 0 0017.625 6h-6.75zm-1.5 3.75a.75.75 0 01.75-.75h5.25a.75.75 0 010 1.5h-5.25a.75.75 0 01-.75-.75zm.75 2.25a.75.75 0 000 1.5h5.25a.75.75 0 000-1.5h-5.25zm0 3a.75.75 0 000 1.5h3a.75.75 0 000-1.5h-3z" clipRule="evenodd" />
    </svg>
  ),
  timer: (
    <svg aria-hidden="true" className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
      <path fillRule="evenodd" d="M12 2.25c-5.385 0-9.75 4.365-9.75 9.75s4.365 9.75 9.75 9.75 9.75-4.365 9.75-9.75S17.385 2.25 12 2.25zM12.75 6a.75.75 0 00-1.5 0v6c0 .414.336.75.75.75h4.5a.75.75 0 000-1.5h-3.75V6z" clipRule="evenodd" />
    </svg>
  ),
  goals: (
    <svg aria-hidden="true" className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
      <path fillRule="evenodd" d="M3 2.25a.75.75 0 01.75.75v.54l1.838-.46a9.75 9.75 0 016.725.738l.108.054a8.25 8.25 0 005.58.652l3.109-.732a.75.75 0 01.917.81 47.784 47.784 0 00.005 10.337.75.75 0 01-.574.812l-3.114.733a9.75 9.75 0 01-6.594-.77l-.108-.054a8.25 8.25 0 00-5.69-.625l-2.202.55V21a.75.75 0 01-1.5 0V3A.75.75 0 013 2.25z" clipRule="evenodd" />
    </svg>
  ),
  habits: (
    <svg aria-hidden="true" className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
      <path fillRule="evenodd" d="M2.25 13.5a8.25 8.25 0 018.25-8.25.75.75 0 01.75.75v6.75H18a.75.75 0 01.75.75 8.25 8.25 0 01-16.5 0z" clipRule="evenodd" />
      <path fillRule="evenodd" d="M12.75 3a.75.75 0 01.75-.75 8.25 8.25 0 018.25 8.25.75.75 0 01-.75.75h-7.5a.75.75 0 01-.75-.75V3z" clipRule="evenodd" />
    </svg>
  ),
  flashcards: (
    <svg aria-hidden="true" className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
      <path d="M11.25 4.533A9.707 9.707 0 006 3a9.735 9.735 0 00-3.25.555.75.75 0 00-.5.707v14.25a.75.75 0 001 .707A8.237 8.237 0 016 18.75c1.995 0 3.823.707 5.25 1.886V4.533zM12.75 20.636A8.214 8.214 0 0118 18.75c.966 0 1.89.166 2.75.47a.75.75 0 001-.708V4.262a.75.75 0 00-.5-.707A9.735 9.735 0 0018 3a9.707 9.707 0 00-5.25 1.533v16.103z" />
    </svg>
  ),
  journal: (
    <svg aria-hidden="true" className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
      <path fillRule="evenodd" d="M4.125 3C3.089 3 2.25 3.84 2.25 4.875V18a3 3 0 003 3h15a.75.75 0 000-1.5H5.25a1.5 1.5 0 01-1.5-1.5h15.75a.75.75 0 00.75-.75V4.875C20.25 3.839 19.41 3 18.375 3H4.125zM12 9.75a.75.75 0 000 1.5h4.5a.75.75 0 000-1.5H12zm-3-1.5a.75.75 0 01.75-.75h4.5a.75.75 0 010 1.5h-4.5a.75.75 0 01-.75-.75zm.75 4.5a.75.75 0 000 1.5h4.5a.75.75 0 000-1.5h-4.5z" clipRule="evenodd" />
    </svg>
  ),
  courses: (
    <svg aria-hidden="true" className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
      <path fillRule="evenodd" d="M1.5 5.625c0-1.036.84-1.875 1.875-1.875h17.25c1.035 0 1.875.84 1.875 1.875v12.75c0 1.035-.84 1.875-1.875 1.875H3.375A1.875 1.875 0 011.5 18.375V5.625zM21 9.375A.375.375 0 0020.625 9h-7.5a.375.375 0 00-.375.375v1.5c0 .207.168.375.375.375h7.5A.375.375 0 0021 10.875v-1.5zm0 3.75a.375.375 0 00-.375-.375h-7.5a.375.375 0 00-.375.375v1.5c0 .207.168.375.375.375h7.5a.375.375 0 00.375-.375v-1.5zm0 3.75a.375.375 0 00-.375-.375h-7.5a.375.375 0 00-.375.375v1.5c0 .207.168.375.375.375h7.5a.375.375 0 00.375-.375v-1.5zM10.875 18.75a.375.375 0 00.375-.375v-1.5a.375.375 0 00-.375-.375h-7.5a.375.375 0 00-.375.375v1.5c0 .207.168.375.375.375h7.5zM3.375 15h7.5a.375.375 0 00.375-.375v-1.5a.375.375 0 00-.375-.375h-7.5a.375.375 0 00-.375.375v1.5c0 .207.168.375.375.375zm0-3.75h7.5a.375.375 0 00.375-.375v-1.5A.375.375 0 0010.875 9h-7.5A.375.375 0 003 9.375v1.5c0 .207.168.375.375.375z" clipRule="evenodd" />
    </svg>
  ),
  "study-groups": (
    <svg aria-hidden="true" className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
      <path d="M8.25 6.75a3.75 3.75 0 117.5 0 3.75 3.75 0 01-7.5 0zM15.75 9.75a3 3 0 116 0 3 3 0 01-6 0zM2.25 9.75a3 3 0 116 0 3 3 0 01-6 0zM6.31 15.117A6.745 6.745 0 0112 12a6.745 6.745 0 016.709 7.498.75.75 0 01-.372.568A12.696 12.696 0 0112 21.75c-2.305 0-4.47-.612-6.337-1.684a.75.75 0 01-.372-.568 6.787 6.787 0 011.019-4.38z" />
      <path d="M5.082 14.254a8.287 8.287 0 00-1.308 5.135 9.687 9.687 0 01-1.764-.44l-.115-.04a.563.563 0 01-.373-.487l-.01-.121a3.75 3.75 0 013.57-4.047zM20.226 19.389a8.287 8.287 0 00-1.308-5.135 3.75 3.75 0 013.57 4.047l-.01.121a.563.563 0 01-.373.486l-.115.04c-.567.2-1.156.349-1.764.441z" />
    </svg>
  ),
};

/* ─── Component ─────────────────────────────────────────────────── */

export default function GrowthPage() {
  const { openTool } = useFloatingTool();
  const [stats, setStats] = useState({
    latestGpa: 0,
    totalRecords: 0,
    tasksCompleted: 0,
    tasksPending: 0,
    goalsActive: 0,
    goalsCompleted: 0,
    focusMinutes: 0,
    focusSessions: 0,
    habitsActive: 0,
    habitsStreak: 0,
    flashcardDecks: 0,
    flashcardsDue: 0,
    journalEntries: 0,
    coursesTracked: 0,
    coursesProgress: 0,
    weeklyFocusMinutes: 0,
    weeklyFocusSessions: 0,
    weeklyHabitCompletions: 0,
    weeklyJournalEntries: 0,
    weeklyTasksCompleted: 0,
  });

  useEffect(() => {
    function parse<T>(apiData: Record<string, { data: unknown }> | null, toolKey: string, lsKey: string): T | null {
      if (apiData && apiData[toolKey]?.data != null) return apiData[toolKey].data as T;
      try {
        const raw = localStorage.getItem(lsKey);
        if (raw) return JSON.parse(raw) as T;
      } catch {}
      return null;
    }

    async function loadStats() {
      let apiData: Record<string, { data: unknown }> | null = null;
      try {
        apiData = await getAllGrowthData() as unknown as Record<string, { data: unknown }>;
      } catch {
        // API unavailable — fall through to localStorage
      }

      const cgpaRecords = parse<SemesterRecord[]>(apiData, "cgpa-history", "iesa-cgpa-history") ?? [];
      const tasks = parse<PlannerTask[]>(apiData, "planner", "iesa-planner-tasks") ?? [];
      const completed = tasks.filter((t) => t.completed).length;
      const pending = tasks.filter((t) => !t.completed).length;

      const timerRecords = parse<TimerRecord[]>(apiData, "timer-history", "iesa-timer-history") ?? [];
      const today = new Date().toDateString();
      const todayFocus = timerRecords.filter((r) => r.date === today && r.mode === "focus");
      const focusMinutes = todayFocus.reduce((acc, r) => acc + r.duration, 0);

      const now = new Date();
      const nowISO = now.toISOString();
      const dayOfWeek = now.getDay();
      const mondayOffset = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
      const weekStart = new Date(now);
      weekStart.setDate(now.getDate() - mondayOffset);
      weekStart.setHours(0, 0, 0, 0);
      const weekStartStr = weekStart.toISOString().slice(0, 10);

      const isThisWeek = (dateStr: string) => {
        const d = new Date(dateStr);
        return !isNaN(d.getTime()) && d >= weekStart && d <= now;
      };

      const weeklyFocus = timerRecords.filter((r) => r.mode === "focus" && isThisWeek(r.date));
      const weeklyFocusMinutes = weeklyFocus.reduce((acc, r) => acc + r.duration, 0);
      const weeklyFocusSessions = weeklyFocus.length;

      const goals = parse<GoalData[]>(apiData, "goals", "iesa-goals") ?? [];
      const goalsCompleted = goals.filter((g) => g.completedAt).length;
      const goalsActive = goals.length - goalsCompleted;

      const habits = parse<HabitData[]>(apiData, "habits", "iesa-habits-data") ?? [];
      const activeHabits = habits.filter((h) => !h.archived);
      let maxStreak = 0;
      activeHabits.forEach((h) => {
        const todayStr = new Date().toISOString().slice(0, 10);
        let streak = 0;
        const sorted = [...h.completions].sort().reverse();
        for (const d of sorted) {
          const expected = new Date();
          expected.setDate(expected.getDate() - streak);
          if (d === expected.toISOString().slice(0, 10) || d === todayStr) {
            streak++;
          } else {
            break;
          }
        }
        if (streak > maxStreak) maxStreak = streak;
      });

      const decks = parse<DeckData[]>(apiData, "flashcards", "iesa-flashcards-data") ?? [];
      const dueCards = decks.reduce((acc, d) => acc + d.cards.filter((c) => c.nextReview <= nowISO).length, 0);

      const journalEntries = parse<JournalEntry[]>(apiData, "journal", "iesa-journal-entries") ?? [];

      const weeklyHabitCompletions = habits.reduce((acc, h) => {
        return acc + h.completions.filter((c) => c >= weekStartStr && c <= now.toISOString().slice(0, 10)).length;
      }, 0);

      const weekNum = Math.ceil(((now.getTime() - new Date(now.getFullYear(), 0, 1).getTime()) / 86400000 + new Date(now.getFullYear(), 0, 1).getDay() + 1) / 7);
      const currentWeekKey = `${now.getFullYear()}-W${String(weekNum).padStart(2, "0")}`;
      const weeklyJournalEntries = journalEntries.filter((j) => j.weekKey === currentWeekKey).length;

      const courses = parse<CourseData[]>(apiData, "courses", "iesa-courses-progress") ?? [];
      const totalTopics = courses.reduce((a, c) => a + c.topics.length, 0);
      const completedTopics = courses.reduce((a, c) => a + c.topics.filter((t) => t.completed).length, 0);
      const coursesPct = totalTopics > 0 ? Math.round((completedTopics / totalTopics) * 100) : 0;

      setStats({
        latestGpa: cgpaRecords.length > 0 ? cgpaRecords[0].gpa : 0,
        totalRecords: cgpaRecords.length,
        tasksCompleted: completed,
        tasksPending: pending,
        goalsActive,
        goalsCompleted,
        focusMinutes,
        focusSessions: todayFocus.length,
        habitsActive: activeHabits.length,
        habitsStreak: maxStreak,
        flashcardDecks: decks.length,
        flashcardsDue: dueCards,
        journalEntries: journalEntries.length,
        coursesTracked: courses.length,
        coursesProgress: coursesPct,
        weeklyFocusMinutes,
        weeklyFocusSessions,
        weeklyHabitCompletions,
        weeklyJournalEntries,
        weeklyTasksCompleted: completed,
      });
    }

    loadStats();
  }, []);

  const getToolStats = (id: string) => {
    switch (id) {
      case "cgpa":
        return stats.totalRecords > 0 ? `${stats.totalRecords} semesters saved` : "No semesters yet";
      case "planner":
        return stats.tasksCompleted + stats.tasksPending > 0
          ? `${stats.tasksCompleted} done · ${stats.tasksPending} left`
          : "No tasks yet";
      case "timer":
        return stats.focusSessions > 0
          ? `${stats.focusMinutes}m today · ${stats.focusSessions} sessions`
          : "Ready to focus";
      case "goals":
        return stats.goalsActive + stats.goalsCompleted > 0
          ? `${stats.goalsCompleted} done · ${stats.goalsActive} active`
          : "Set your first goal";
      case "habits":
        return stats.habitsActive > 0
          ? `${stats.habitsActive} habits · ${stats.habitsStreak}d streak`
          : "Build a routine";
      case "flashcards":
        return stats.flashcardDecks > 0
          ? `${stats.flashcardDecks} decks · ${stats.flashcardsDue} due`
          : "Create a deck";
      case "journal":
        return stats.journalEntries > 0
          ? `${stats.journalEntries} entries`
          : "Write your first note";
      case "courses":
        return stats.coursesTracked > 0
          ? `${stats.coursesTracked} courses · ${stats.coursesProgress}% done`
          : "Track your syllabus";
      case "study-groups":
        return "Find study partners";
      default:
        return "";
    }
  };

  const hasWeeklyActivity =
    stats.weeklyFocusMinutes > 0 ||
    stats.weeklyHabitCompletions > 0 ||
    stats.weeklyJournalEntries > 0 ||
    stats.weeklyTasksCompleted > 0;

  return (
    <div className="min-h-screen bg-[#F2F2F2] text-[#070707]">
      {/* ══════════════════════ FULL-VIEWPORT INITIAL FOLD: CENTERED HERO + 4-TILE STRIP ══════════════════════ */}
      <div className="flex flex-col min-h-[calc(100svh-44px)]">
        <section className="relative flex-1 flex flex-col justify-center bg-[#070707] text-white border-b border-white/[0.12] overflow-x-clip">
          <HeroToroidalVortexCanvas variant="hero" />
          <FilmGrainOverlay opacity={0.48} />
          <LinedGrid dark withTicks />

          <div className="relative z-10 mx-auto w-full max-w-[1440px] px-4 sm:px-8 lg:px-10 py-14 sm:py-20">
            <div className="max-w-3xl mx-auto flex flex-col items-center text-center space-y-4">
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/45">
                Study & Growth · 9 Tools
              </span>

              <TextReveal
                as="h1"
                trigger="onAppear"
                duration={140}
                pause={0}
                delay={0}
                text="Growth Hub."
                revealColor="#3EA898"
                revealColor2="#FFFFFF"
                beforeColor="rgba(255,255,255,0.14)"
                afterColor="#FFFFFF"
                className="font-display font-normal tracking-[-0.035em] text-4xl sm:text-5xl lg:text-6xl leading-[1.02] text-white"
              />

              <p className="text-sm sm:text-base text-white/65 max-w-lg leading-relaxed">
                {stats.tasksPending > 0 || stats.flashcardsDue > 0 ? (
                  <>
                    {stats.tasksPending > 0 && (
                      <>
                        <span className="text-[#F02B42] font-semibold">
                          {stats.tasksPending} {stats.tasksPending === 1 ? "task" : "tasks"}
                        </span>{" "}
                        open
                      </>
                    )}
                    {stats.tasksPending > 0 && stats.flashcardsDue > 0 && " · "}
                    {stats.flashcardsDue > 0 && (
                      <>
                        <span className="text-[#8E74D1] font-semibold">
                          {stats.flashcardsDue} {stats.flashcardsDue === 1 ? "card" : "cards"}
                        </span>{" "}
                        due for review
                      </>
                    )}
                    . Pick a tool below to keep moving.
                  </>
                ) : (
                  "Track grades, plan tasks, focus with a timer, and revise smarter across the semester."
                )}
              </p>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => openTool("timer")}
                  data-cursor="button"
                  className={`${TACTILE_CRIMSON} px-5 py-2.5 text-xs font-bold`}
                >
                  Start Focus Timer →
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Full-width 4-tile IESA signal palette summary strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-[#070707]">
          {[
            {
              label: "Latest GPA",
              value: stats.latestGpa > 0 ? stats.latestGpa.toFixed(2) : "—",
              bg: "#8E74D1",
              ink: "#FFFFFF",
            },
            {
              label: "Focus Today",
              value: `${stats.focusMinutes}m`,
              bg: "#F02B42",
              ink: "#FFFFFF",
            },
            {
              label: "Tasks Done",
              value: String(stats.tasksCompleted),
              bg: "#84CC3D",
              ink: "#070707",
            },
            {
              label: stats.flashcardsDue > 0 ? "Cards Due" : "Pending Tasks",
              value: String(stats.flashcardsDue > 0 ? stats.flashcardsDue : stats.tasksPending),
              bg: "#E0B434",
              ink: "#070707",
            },
          ].map((tile) => (
            <div
              key={tile.label}
              className="px-4 sm:px-7 py-4 sm:py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-3 border-black/15 border-r [&:nth-child(2n)]:border-r-0 lg:[&:nth-child(2n)]:border-r lg:last:border-r-0 border-b lg:border-b-0 [&:nth-last-child(-n+2)]:border-b-0 min-w-0"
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
      </div>

      {/* ── Tools Canvas ── */}
      <section className="relative overflow-x-clip bg-[#F2F2F2]">
        <LinedGrid withTicks />
        <div className="relative z-10 mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-10 py-10 sm:py-14 space-y-10">
          {/* ═══ WEEKLY SUMMARY (only shown when active) ═══ */}
          {hasWeeklyActivity && (
            <ScrollFocusReveal maxBlur={4} maxShift={12}>
              <div className="space-y-4">
                <div className="flex flex-wrap items-end justify-between gap-2 border-b border-black/15 pb-3">
                  <div>
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#3EA898]">
                      This Week
                    </span>
                    <h2 className="font-display font-bold text-xl sm:text-2xl text-[#070707] mt-0.5">
                      Weekly Snapshot
                    </h2>
                  </div>
                  <span className="font-mono text-[10px] font-bold text-black/45 uppercase tracking-[0.14em]">
                    Mon – Sun
                  </span>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 border-2 border-[#070707] bg-white">
                  {[
                    {
                      label: "Focus",
                      value: `${stats.weeklyFocusMinutes}`,
                      unit: "min",
                      sub: `${stats.weeklyFocusSessions} ${stats.weeklyFocusSessions === 1 ? "session" : "sessions"}`,
                      accent: "#F02B42",
                    },
                    {
                      label: "Tasks Done",
                      value: String(stats.weeklyTasksCompleted),
                      unit: "",
                      sub: `${stats.tasksPending} left`,
                      accent: "#3EA898",
                    },
                    {
                      label: "Habits",
                      value: String(stats.weeklyHabitCompletions),
                      unit: "",
                      sub: "check-ins",
                      accent: "#84CC3D",
                    },
                    {
                      label: "Journal",
                      value: String(stats.weeklyJournalEntries),
                      unit: "",
                      sub: stats.weeklyJournalEntries === 1 ? "entry" : "entries",
                      accent: "#8E74D1",
                    },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="p-4 sm:p-5 border-t-4 border-black/15 border-r [&:nth-child(2n)]:border-r-0 lg:[&:nth-child(2n)]:border-r lg:last:border-r-0 border-b lg:border-b-0 [&:nth-last-child(-n+2)]:border-b-0 min-w-0"
                      style={{ borderTopColor: item.accent }}
                    >
                      <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-black/50 block">
                        {item.label}
                      </span>
                      <p className="font-display font-bold text-2xl sm:text-3xl text-[#070707] mt-1 leading-none">
                        <OdometerNumber value={item.value} />
                        {item.unit && (
                          <span className="font-mono text-xs text-black/50 ml-1">{item.unit}</span>
                        )}
                      </p>
                      <p className="font-mono text-[10px] text-black/50 mt-1.5 uppercase">
                        {item.sub}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </ScrollFocusReveal>
          )}

          {/* ═══ TOOLS GRID ═══ */}
          <ScrollFocusReveal maxBlur={4} maxShift={12}>
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-black/15 pb-3.5">
                <div>
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#8E74D1]">
                    All Modules
                  </span>
                  <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#070707] mt-0.5">
                    Study Tools ({TOOLS.length})
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => openTool("timer")}
                  data-cursor="button"
                  className={`${TACTILE_DARK} px-4 py-2 text-xs font-bold self-start sm:self-auto`}
                >
                  Quick Timer
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
                {TOOLS.map((tool, i) => (
                  <StaggerReveal key={tool.id} index={i}>
                    <Link
                      href={`/dashboard/growth/${tool.href}`}
                      data-cursor="button"
                      className="group flex flex-col justify-between h-full bg-white text-[#070707] border-2 border-[#070707] border-t-4 hover:bg-[#FAFAFA] transition-colors"
                      style={{ borderTopColor: tool.accent }}
                    >
                      <div className="p-5 sm:p-6 flex items-start gap-4 flex-1">
                        <div
                          className="w-11 h-11 flex items-center justify-center shrink-0 border-2 border-[#070707]"
                          style={{ backgroundColor: tool.accent, color: tool.ink }}
                        >
                          {toolIcons[tool.id]}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-display font-bold text-lg text-[#070707] leading-snug">
                              {tool.title}
                            </h3>
                            <span className="font-mono text-[10px] font-bold text-black/35 shrink-0 pt-1">
                              {String(i + 1).padStart(2, "0")}
                            </span>
                          </div>
                          <p className="text-xs sm:text-sm text-black/60 mt-1.5 leading-relaxed">
                            {tool.desc}
                          </p>
                        </div>
                      </div>

                      <div className="px-5 sm:px-6 py-3 border-t border-black/10 bg-[#FAFAFA] flex items-center justify-between gap-3">
                        <span
                          className="font-mono text-[10px] font-bold uppercase tracking-wider truncate"
                          style={{ color: tool.statInk }}
                        >
                          {getToolStats(tool.id)}
                        </span>
                        <span className="font-mono text-xs font-bold text-black/45 group-hover:text-[#070707] group-hover:translate-x-1 transition-all shrink-0">
                          →
                        </span>
                      </div>
                    </Link>
                  </StaggerReveal>
                ))}
              </div>
            </div>
          </ScrollFocusReveal>
        </div>
      </section>
    </div>
  );
}
