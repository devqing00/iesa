"use client";

import { useAuth } from "@/context/AuthContext";
import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { getApiUrl } from "@/lib/api";
import DashboardHeader from "@/components/dashboard/DashboardHeader";
import {
  useStudentDashboard,
  type Announcement,
  type UpcomingEvent,
  type PaymentItem,
  type ClassSession,
  type BirthdayCelebrant,
} from "@/hooks/useData";
import { StudentDashboardSkeleton } from "@/components/ui/Skeleton";
import { getMinuteRotatingQuote, type Quote } from "@/lib/quotes";
import { isExternalStudent } from "@/lib/studentAccess";
import InstallAppCard from "@/components/dashboard/InstallAppCard";
import { interpolatePersonalization } from "@/lib/personalization";
import { buildMessagesHref } from "@/lib/messaging";
import { openChatDock } from "@/components/dashboard/FloatingMessagesWidget";
import BirthdaySpotlightStage from "@/components/dashboard/BirthdaySpotlightStage";
import BirthdayCelebrantDelight from "@/components/dashboard/BirthdayCelebrantDelight";
import FestiveCelebrationBurst from "@/components/ui/FestiveCelebrationBurst";
import { useFestive } from "@/context/FestiveContext";
import { getFestiveGreeting } from "@/lib/festive";
import { usePermissions } from "@/context/PermissionsContext";
import { useSession } from "@/context/SessionContext";
import {
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
  ScrollFocusReveal,
  StaggerReveal,
} from "@/components/landing/MotionPrimitives";
import { TextReveal } from "@/components/landing/TextReveal";
import {
  ChamferFrame,
  Student3DIcon,
  TACTILE_CRIMSON,
  TACTILE_DARK,
  TACTILE_LAVENDER,
  TACTILE_LIGHT,
  TACTILE_LIME,
  TACTILE_SNOW,
  TACTILE_TEAL,
} from "@/components/student/StudentPrimitives";

const OnboardingModal = dynamic(
  () => import("@/components/ui/OnboardingModal").then((m) => m.OnboardingModal),
  { ssr: false }
);
const ExistingUserWelcomeModal = dynamic(
  () => import("@/components/ui/ExistingUserWelcomeModal").then((m) => m.ExistingUserWelcomeModal),
  { ssr: false }
);
const GenderCompletionModal = dynamic(
  () => import("@/components/ui/GenderCompletionModal").then((m) => m.GenderCompletionModal),
  { ssr: false }
);
const BirthdayConfetti = dynamic(
  () => import("@/components/ui/BirthdayConfetti").then((m) => m.BirthdayConfetti),
  { ssr: false }
);

interface BellNotice {
  _id: string;
  title: string;
  message: string;
  type: string;
  link?: string | null;
  createdAt: string;
}

export default function StudentDashboardPage() {
  const { user, userProfile, refreshProfile, getAccessToken } = useAuth();
  const { hasAnyPermission, hasPermission, loaded: permissionsLoaded } = usePermissions();
  const { currentSession } = useSession();
  const { season } = useFestive();
  const enabled = !!user;
  const isIepodAdminRole = hasAnyPermission(["iepod:manage", "iepod:view"]);
  const iepodHref = isIepodAdminRole ? "/dashboard/iepod/manage" : "/dashboard/iepod";
  const isClassRepOrAssistant = permissionsLoaded && hasPermission("class_rep:view_cohort");

  const { data, isLoading: loading, mutate: mutateStudentDashboard } = useStudentDashboard(enabled);
  const external = isExternalStudent(userProfile?.department, userProfile?.isExternalStudent);

  const announcements: Announcement[] = useMemo(() => data?.announcements ?? [], [data]);
  const events: UpcomingEvent[] = useMemo(() => data?.events ?? [], [data]);
  const payments: PaymentItem[] = useMemo(() => data?.payments ?? [], [data]);
  const classes: ClassSession[] = useMemo(() => data?.todayClasses ?? [], [data]);
  const birthdays: BirthdayCelebrant[] = useMemo(() => data?.birthdays ?? [], [data]);

  const [bellNotices, setBellNotices] = useState<BellNotice[]>([]);

  const isMyBirthday = data?.isMyBirthday ?? false;
  const isLecturePeriod = Boolean(data?.academicContext?.isLecturePeriod);

  const uidKey = user?.id ?? "anon";
  const bannerDismissedKey = `iesa_onboarding_dismissed_${uidKey}`;
  const externalWelcomeKey = `iesa_external_welcome_dismissed_${uidKey}`;
  const existingWelcomeSeenKey = `iesa_existing_welcome_seen_${uidKey}`;
  const genderOnlyDismissedKey = `iesa_gender_only_dismissed_${uidKey}`;

  const [onboardingDismissed, setOnboardingDismissed] = useState(false);
  const [externalWelcomeDismissed, setExternalWelcomeDismissed] = useState(true);
  const [showExistingUserWelcomeModal, setShowExistingUserWelcomeModal] = useState(false);
  const [genderOnlyDismissed, setGenderOnlyDismissed] = useState(false);

  useEffect(() => {
    if (!user?.id) return;
    try {
      if (localStorage.getItem(bannerDismissedKey) === "1") setOnboardingDismissed(true);
      if (localStorage.getItem(existingWelcomeSeenKey) !== "1") setShowExistingUserWelcomeModal(true);
      if (localStorage.getItem(genderOnlyDismissedKey) === "1") {
        setGenderOnlyDismissed(true);
      } else {
        setGenderOnlyDismissed(false);
      }
      if (localStorage.getItem(externalWelcomeKey) !== "1") setExternalWelcomeDismissed(false);
    } catch {
      /* localStorage unavailable */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  useEffect(() => {
    const handleTimetableRefresh = () => {
      void mutateStudentDashboard();
    };
    window.addEventListener("sse:timetable", handleTimetableRefresh);
    return () => window.removeEventListener("sse:timetable", handleTimetableRefresh);
  }, [mutateStudentDashboard]);

  useEffect(() => {
    const fetchBellNotices = async () => {
      if (!user) return;
      try {
        const token = await getAccessToken();
        const response = await fetch(getApiUrl("/api/v1/notifications/?limit=12"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) return;
        const payload: BellNotice[] = await response.json();
        const STREAK_KEYWORDS = ["streak", "momentum", "useful action"];
        const isStreakNotice = (n: BellNotice) => {
          const text = `${n.title ?? ""} ${n.message ?? ""}`.toLowerCase();
          return STREAK_KEYWORDS.some((kw) => text.includes(kw));
        };
        const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
        const nowMs = Date.now();
        const notices = (Array.isArray(payload) ? payload : [])
          .filter((n) =>
            [
              "announcement",
              "payment",
              "event",
              "team_task",
              "team_application",
              "planner_reminder",
              "system",
              "timetable",
              "timetable_reminder",
              "class_status",
              "cohort_poll",
            ].includes((n.type || "").toLowerCase()),
          )
          .filter((n) => !isStreakNotice(n))
          .filter((n) => {
            const createdTime = new Date(n.createdAt).getTime();
            return !isNaN(createdTime) && nowMs - createdTime <= SEVEN_DAYS_MS;
          })
          .slice(0, 4);
        setBellNotices(notices);
      } catch {
        /* silent */
      }
    };
    void fetchBellNotices();
  }, [getAccessToken, user]);

  const currentLevelValue = parseInt(String(userProfile?.currentLevel || userProfile?.level || "0"), 10) || 0;
  const greeting = () => {
    if (isMyBirthday) return "Happy birthday";
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 17) return "Good afternoon";
    return "Good evening";
  };
  const [activeQuote, setActiveQuote] = useState<Quote>(getMinuteRotatingQuote());

  useEffect(() => {
    const timer = setInterval(() => {
      setActiveQuote(getMinuteRotatingQuote());
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  const pendingPayments = payments.filter((p) => !p.hasPaid);
  const pendingTotal = pendingPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);

  const todayClasses = useMemo(() => {
    const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const today = days[new Date().getDay()];
    return classes.filter((c) => c.day === today).sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [classes]);

  const is400LIT =
    currentLevelValue === 400 &&
    (currentSession?.currentSemester || data?.academicContext?.currentSemester || 1) === 2;

  const smartAction = useMemo((): { text: string; cta?: string; href?: string } => {
    if (external) {
      return {
        text: "Check department announcements or continue your IEPOD track.",
        cta: "Open IEPOD",
        href: iepodHref,
      };
    }
    if (pendingPayments.length > 0) {
      return {
        text: `${pendingPayments.length} pending due${pendingPayments.length === 1 ? "" : "s"} (₦${pendingTotal.toLocaleString()}) ready to clear.`,
        cta: "Settle dues",
        href: "/dashboard/payments",
      };
    }
    if (todayClasses.length > 0 && isLecturePeriod) {
      const next = todayClasses[0];
      return {
        text: `${todayClasses.length} class${todayClasses.length === 1 ? "" : "es"} today — starting with ${next.courseCode} at ${next.startTime}.`,
        cta: "View timetable",
        href: "/dashboard/timetable",
      };
    }
    if (data?.academicContext?.isExamPeriod) {
      return {
        text: "Exams are underway — grab past questions or join a study group.",
        cta: "Study groups",
        href: "/dashboard/growth/study-groups",
      };
    }
    if (is400LIT) {
      return {
        text: "Industrial Training is active — stay on top of department updates.",
        cta: "View announcements",
        href: "/dashboard/announcements",
      };
    }
    if (events.length > 0) {
      return {
        text: `Next up: ${events[0].title}.`,
        cta: "See events",
        href: "/dashboard/events",
      };
    }
    return {
      text: "You're all caught up today — catch up on notes or browse alumni roles.",
      cta: "Open resources",
      href: "/dashboard/resources",
    };
  }, [external, iepodHref, pendingPayments.length, pendingTotal, todayClasses, isLecturePeriod, data?.academicContext?.isExamPeriod, is400LIT, events]);

  const usedWishIndicesRef = useRef<Set<number>>(new Set());

  const pickUniqueBirthdayWish = useCallback((firstName: string) => {
    const name = (firstName || "friend").trim();
    const pool = [
      `Happy Birthday, ${name}! Wishing you a year filled with calm wins, good health, and big breakthroughs.`,
      `Happy Birthday ${name}! Hope today brings you great energy, good people, and everything you've been praying for.`,
      `Cheers to a new chapter, ${name}! Wishing you smooth semesters, big milestones, and endless joy ahead.`,
      `Happy Birthday, ${name}! May this new age open doors you didn't even know were waiting for you.`,
      `Big happy birthday to you, ${name}! Enjoy every bit of your day — you deserve all the good things coming.`,
      `Wishing you the happiest of birthdays, ${name}! May your year ahead be peaceful, productive, and unforgettable.`,
      `Happy Birthday ${name}! Here's to more growth, sharper focus, and plenty of reasons to smile this year.`,
      `Happy Birthday, ${name}! Hope your day is as brilliant and steady as you are. Celebrate well!`,
      `Sending warm birthday wishes your way, ${name}! May this new year bring fresh clarity, grace, and big wins.`,
      `Happy Birthday ${name}! Wishing you laughter today and steady momentum in everything you touch this year.`,
      `Another trip around the sun — happy birthday, ${name}! Wishing you good health, strong grades, and joyful moments.`,
      `Happy Birthday, ${name}! May your new year be rich with answered prayers, good company, and standout achievements.`,
      `Warmest birthday wishes, ${name}! Hope today treats you kindly and sets the tone for an amazing year ahead.`,
      `Happy Birthday ${name}! Cheers to leveling up — wishing you peace of mind, bold ideas, and great memories.`,
      `Happy Birthday, ${name}! Take a well-earned pause today and celebrate yourself. Wishing you the very best!`,
      `Wishing you a standout birthday, ${name}! May every plan you're building this year fall right into place.`,
      `Happy Birthday ${name}! Hoping your day is full of good vibes, great food, and even better company.`,
      `Happy Birthday, ${name}! May this new chapter reward your hard work with ease, joy, and exciting opportunities.`,
      `Celebrating you today, ${name}! Happy Birthday — wishing you a year that exceeds all your expectations.`,
      `Happy Birthday ${name}! Here's to a brighter, bolder, and deeply fulfilling year ahead.`,
    ];

    if (usedWishIndicesRef.current.size >= pool.length) {
      usedWishIndicesRef.current.clear();
    }
    const available: number[] = [];
    for (let i = 0; i < pool.length; i++) {
      if (!usedWishIndicesRef.current.has(i)) available.push(i);
    }
    const chosenIdx = available[Math.floor(Math.random() * available.length)] ?? 0;
    usedWishIndicesRef.current.add(chosenIdx);
    return pool[chosenIdx];
  }, []);

  /* ── Onboarding completeness ── */
  const profileMissing: string[] = [];
  if (userProfile) {
    if (!userProfile.level && !userProfile.currentLevel) profileMissing.push("level");
    if (!userProfile.matricNumber) profileMissing.push("matric number");
    if (!userProfile.phone) profileMissing.push("phone number");
    if (!userProfile.gender) profileMissing.push("gender");
    if (!userProfile.emailVerified) profileMissing.push("email verification");
  }

  const profileMissingFields: string[] = [];
  if (userProfile) {
    if (!userProfile.matricNumber) profileMissingFields.push("matricNumber");
    if (!userProfile.phone) profileMissingFields.push("phone");
    if (!userProfile.gender) profileMissingFields.push("gender");
    if (!userProfile.level && !userProfile.currentLevel) profileMissingFields.push("level");
    if (!userProfile.admissionYear) profileMissingFields.push("admissionYear");
  }

  const profileIncomplete = !!userProfile && profileMissingFields.length > 0;
  const genderOnlyIncomplete =
    !!userProfile && profileMissingFields.length === 1 && profileMissingFields[0] === "gender";

  const showOnboarding =
    !onboardingDismissed && !userProfile?.hasCompletedOnboarding && profileMissing.length > 0;
  const shouldShowGenderOnlyModal = !!userProfile && genderOnlyIncomplete && !genderOnlyDismissed;
  const shouldShowOnboardingModal = !!userProfile && profileIncomplete && !genderOnlyIncomplete;
  const shouldShowExistingUserWelcomeModal =
    !!userProfile && !profileIncomplete && !userProfile.hasCompletedOnboarding && showExistingUserWelcomeModal;

  const dismissOnboarding = () => {
    setOnboardingDismissed(true);
    try { localStorage.setItem(bannerDismissedKey, "1"); } catch { /* ignore */ }
  };

  const dismissExternalWelcome = () => {
    setExternalWelcomeDismissed(true);
    try { localStorage.setItem(externalWelcomeKey, "1"); } catch { /* ignore */ }
  };

  const dismissGenderOnlyModal = () => {
    setGenderOnlyDismissed(true);
    try { localStorage.setItem(genderOnlyDismissedKey, "1"); } catch { /* ignore */ }
  };

  const getNoticeHref = (notice: BellNotice) => {
    if (!notice.link) return "/dashboard/announcements";
    if (notice.type === "announcement" && notice.link.startsWith("/admin/announcements")) {
      const [, query] = notice.link.split("?");
      return query ? `/dashboard/announcements?${query}` : "/dashboard/announcements";
    }
    return notice.link;
  };

  const canUseCohort = !external && permissionsLoaded && !isClassRepOrAssistant;

  const getNoticeAction = (notice: BellNotice): { label: string; href: string } => {
    const text = `${notice.title || ""} ${notice.message || ""}`.toLowerCase();
    const type = (notice.type || "").toLowerCase();
    if (type.includes("message") || type.includes("dm")) {
      return {
        label: "Open messages",
        href: buildMessagesHref({
          context: "dashboard_notice",
          contextId: notice._id,
          contextLabel: notice.title || "Notice",
        }),
      };
    }
    if (type.includes("payment") || text.includes("pay")) {
      return { label: "Pay now", href: "/dashboard/payments" };
    }
    if ((text.includes("vote") || text.includes("poll")) && canUseCohort) {
      return { label: "Vote now", href: "/dashboard/cohort?tab=polls" };
    }
    if ((text.includes("class note") || text.includes("note")) && canUseCohort) {
      return { label: "Open class update", href: "/dashboard/cohort?tab=updates" };
    }
    if (type.includes("timetable") || type.includes("class_status") || text.includes("class")) {
      return { label: "View update", href: "/dashboard/timetable" };
    }
    return { label: "Open", href: getNoticeHref(notice) };
  };

  const handleOnboardingComplete = async () => {
    await refreshProfile();
  };

  const handleGenderCompletion = async (gender: "male" | "female") => {
    if (!userProfile) return;
    const token = await getAccessToken();
    if (!token) return;
    const payload = {
      firstName: userProfile.firstName,
      lastName: userProfile.lastName,
      matricNumber: userProfile.matricNumber,
      phone: userProfile.phone,
      level: userProfile.currentLevel || userProfile.level,
      admissionYear: userProfile.admissionYear,
      gender,
      department: userProfile.department || "Industrial Engineering",
      dateOfBirth: userProfile.dateOfBirth
        ? String(userProfile.dateOfBirth).split("T")[0]
        : undefined,
    };
    const res = await fetch(getApiUrl("/api/v1/students/complete-registration"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok && res.status !== 409) throw new Error("Failed to save gender");
    setGenderOnlyDismissed(false);
    try { localStorage.removeItem(genderOnlyDismissedKey); } catch { /* ignore */ }
    await refreshProfile();
  };

  const handleExistingUserWelcomeContinue = async () => {
    setShowExistingUserWelcomeModal(false);
    try { localStorage.setItem(existingWelcomeSeenKey, "1"); } catch { /* ignore */ }
    if (!userProfile) return;
    try {
      const token = await getAccessToken();
      if (!token) return;
      const payload = {
        firstName: userProfile.firstName,
        lastName: userProfile.lastName,
        matricNumber: userProfile.matricNumber,
        phone: userProfile.phone,
        level: userProfile.currentLevel || userProfile.level,
        admissionYear: userProfile.admissionYear,
        gender: userProfile.gender,
        department: userProfile.department || "Industrial Engineering",
        dateOfBirth: userProfile.dateOfBirth
          ? String(userProfile.dateOfBirth).split("T")[0]
          : undefined,
      };
      await fetch(getApiUrl("/api/v1/students/complete-registration"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      await refreshProfile();
    } catch {
      /* non-blocking */
    }
  };

  if (loading && !data) return <StudentDashboardSkeleton />;

  return (
    <div className="min-h-screen bg-[#F5F5F5] text-[#070707]">
      <DashboardHeader title="Dashboard" showGreeting={false} />
      <FestiveCelebrationBurst audience="student" />
      {isMyBirthday && <BirthdayConfetti />}

      {shouldShowGenderOnlyModal && (
        <GenderCompletionModal onSubmit={handleGenderCompletion} onClose={dismissGenderOnlyModal} />
      )}
      {shouldShowOnboardingModal && (
        <OnboardingModal onComplete={handleOnboardingComplete} mandatory />
      )}
      {shouldShowExistingUserWelcomeModal && (
        <ExistingUserWelcomeModal onContinue={handleExistingUserWelcomeContinue} />
      )}

      {/* ══════════════════════════════════════════════════════════════
          1. FULL-VIEWPORT INITIAL FOLD: SLIM HERO + 4 BOTTOM TILES
         ══════════════════════════════════════════════════════════════ */}
      <div className="flex flex-col min-h-[calc(100svh-44px)]">
      <section className="relative flex-1 flex flex-col justify-between bg-[#070707] text-white border-b border-white/[0.12] overflow-x-clip">
        <HeroToroidalVortexCanvas variant="hero" />
        <FilmGrainOverlay opacity={0.48} />
        <LinedGrid dark withTicks />

        <div className="relative z-10 flex-1 flex items-center justify-center mx-auto w-full max-w-[1440px] px-4 sm:px-8 lg:px-10 py-10 sm:py-16 lg:py-20">
          <div className="w-full max-w-5xl mx-auto flex flex-col items-center text-center space-y-3.5 sm:space-y-4">
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/45">
              {new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}
            </span>

            <TextReveal
              as="h1"
              align="center"
              trigger="onAppear"
              duration={140}
              pause={0}
              delay={0}
              text={getFestiveGreeting({
                audience: "student",
                name: userProfile?.firstName || user?.email?.split("@")[0] || "Engineer",
                isBirthday: Boolean(isMyBirthday),
                fallbackGreeting: greeting(),
                season,
              })}
              revealColor="#F02B42"
              revealColor2="#FFFFFF"
              beforeColor="rgba(255,255,255,0.14)"
              afterColor="#FFFFFF"
              className="font-display font-normal text-center tracking-[-0.03em] text-3xl sm:text-5xl lg:text-6xl xl:text-[64px] leading-[1.06] text-white sm:whitespace-nowrap"
            />

            {!loading && (
              <p className="text-sm sm:text-base text-white/65 leading-relaxed max-w-xl">
                {smartAction.text}{" "}
                {smartAction.href && smartAction.cta && (
                  <Link
                    href={smartAction.href}
                    className="text-white underline underline-offset-4 decoration-[#F02B42] hover:text-[#F02B42] transition-colors font-medium"
                  >
                    {smartAction.cta} →
                  </Link>
                )}
              </p>
            )}

            {external && (
              <div className="flex flex-wrap items-center justify-center gap-3.5 pt-3">
                <Link href={iepodHref} data-cursor="button" className={`${TACTILE_CRIMSON} gap-3 px-6 py-3.5 text-sm font-bold`}>
                  <span>Open IEPOD Hub</span>
                  <span aria-hidden="true">→</span>
                </Link>
                <Link href="/dashboard/growth" data-cursor="button" className={`${TACTILE_SNOW} gap-3 px-6 py-3.5 text-sm font-bold`}>
                  <span>Growth Tools</span>
                  <span aria-hidden="true">↗</span>
                </Link>
              </div>
            )}
          </div>
        </div>
        {/* Event Countdown Strip anchored cleanly to the Hero bottom (swapped with marquee) */}
        {typeof data?.academicContext?.daysToNextEvent === "number" &&
          data.academicContext.daysToNextEvent <= 14 &&
          data.academicContext.nextEventTitle && (
            <div className="relative z-10 border-t border-white/10 bg-[#040404]/95">
              <div className="mx-auto max-w-[1440px] px-5 sm:px-10 py-3 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="px-2.5 py-1 bg-[#F02B42] text-white font-mono text-xs font-bold shrink-0">
                    T-{data.academicContext.daysToNextEvent}D
                  </span>
                  <p className="text-xs sm:text-sm font-medium text-white truncate">
                    Countdown to {data.academicContext.nextEventTitle}
                  </p>
                </div>
                <Link
                  href="/dashboard/events"
                  className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white/75 hover:text-[#F02B42] transition-colors shrink-0"
                >
                  VIEW EVENT →
                </Link>
              </div>
            </div>
          )}
      </section>

      {/* ══════════════════════════════════════════════════════════════
          2. FULL-BLEED 4-TILE SIGNAL PORTAL STRIP (100% viewport width)
         ══════════════════════════════════════════════════════════════ */}
      {!external && (
        <section className="relative w-full border-b border-black/15 bg-white overflow-x-clip">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 w-full">
            {/* Tile 1: Dark Grain Vault */}
            <StaggerReveal
              index={0}
              className="relative bg-[#0B0B0B] text-white p-6 sm:p-7 xl:p-9 flex flex-col justify-between gap-6 border-b border-black/15 sm:border-r lg:border-b-0 group overflow-hidden"
            >
              <FilmGrainOverlay opacity={0.45} />
              <div className="relative z-10 flex items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0">
                  <span className="nd-label text-[10px] text-[#84CC3D]">01 / ARCHIVE</span>
                  <h2 className="font-display font-bold text-xl sm:text-2xl text-white tracking-[-0.03em]">
                    Academic Vault
                  </h2>
                  <p className="text-xs text-white/65 leading-relaxed">
                    Course slides, past questions &amp; Drive archives by level.
                  </p>
                </div>
                <Student3DIcon kind="vault" size={80} highlight="white" className="hidden min-[400px]:flex sm:w-[88px] sm:h-[88px]" />
              </div>
              <div className="relative z-10 pb-1">
                <Link href="/dashboard/resources" data-cursor="button" className={`w-full justify-between px-4 py-3 text-xs font-bold ${TACTILE_LIME}`}>
                  <span>Browse Vault</span>
                  <span aria-hidden="true">→</span>
                </Link>
              </div>
            </StaggerReveal>

            {/* Tile 2: Soft Lavender Growth Hub */}
            <StaggerReveal
              index={1}
              className="relative bg-[#F4F1FA] text-[#070707] p-6 sm:p-7 xl:p-9 flex flex-col justify-between gap-6 border-b border-black/15 lg:border-b-0 lg:border-r group"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0">
                  <span className="nd-label text-[10px] text-[#4B3682]">02 / FOCUS</span>
                  <h2 className="font-display font-bold text-xl sm:text-2xl text-[#070707] tracking-[-0.03em]">
                    Growth Hub
                  </h2>
                  <p className="text-xs text-black/65 leading-relaxed">
                    CGPA calculator, Pomodoro timer, habits &amp; study groups.
                  </p>
                </div>
                <Student3DIcon kind="growth" size={80} highlight="dark" className="hidden min-[400px]:flex sm:w-[88px] sm:h-[88px]" />
              </div>
              <div className="flex items-center gap-1.5 pb-1">
                <Link href="/dashboard/growth" data-cursor="button" className={`flex-1 justify-between px-4 py-3 text-xs font-bold nd-tactile-join-left ${TACTILE_LAVENDER}`}>
                  <span>Tools</span>
                  <span aria-hidden="true">↗</span>
                </Link>
                <Link href="/dashboard/growth/study-groups" data-cursor="button" className={`px-3.5 py-3 text-xs font-bold nd-tactile-join-right ${TACTILE_DARK}`}>
                  Groups
                </Link>
              </div>
            </StaggerReveal>

            {/* Tile 3: Signature Crimson Treasury */}
            <StaggerReveal
              index={2}
              className="relative bg-[#F02B42] text-white p-6 sm:p-7 xl:p-9 flex flex-col justify-between gap-6 border-b border-black/15 sm:border-b-0 sm:border-r group"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0">
                  <span className="nd-label text-[10px] text-white/85">03 / TREASURY</span>
                  <h2 className="font-display font-bold text-xl sm:text-2xl text-white tracking-[-0.03em]">
                    Dues &amp; Receipts
                  </h2>
                  <p className="text-xs text-white/95 leading-relaxed">
                    {pendingPayments.length > 0
                      ? `${pendingPayments.length} pending due${pendingPayments.length > 1 ? "s" : ""} (₦${pendingTotal.toLocaleString()})`
                      : "All active departmental levies cleared."}
                  </p>
                </div>
                <Student3DIcon kind="treasury" size={80} highlight="white" className="hidden min-[400px]:flex sm:w-[88px] sm:h-[88px]" />
              </div>
              <div className="pb-1">
                <Link href="/dashboard/payments" data-cursor="button" className={`w-full justify-between px-4 py-3 text-xs font-bold ${TACTILE_LIGHT}`}>
                  <span>{pendingPayments.length > 0 ? "Settle Dues" : "Open Ledger"}</span>
                  <span aria-hidden="true">→</span>
                </Link>
              </div>
            </StaggerReveal>

            {/* Tile 4: Obsidian Alumni Bridge */}
            <StaggerReveal
              index={3}
              className="relative bg-[#111111] text-white p-6 sm:p-7 xl:p-9 flex flex-col justify-between gap-6 group overflow-hidden"
            >
              <FilmGrainOverlay opacity={0.35} />
              <div className="relative z-10 flex items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0">
                  <span className="nd-label text-[10px] text-[#3EA898]">04 / MENTORSHIP</span>
                  <h2 className="font-display font-bold text-xl sm:text-2xl text-white tracking-[-0.03em]">
                    Alumni Bridge
                  </h2>
                  <p className="text-xs text-white/65 leading-relaxed">
                    SIWES openings, referrals &amp; direct mentorship.
                  </p>
                </div>
                <Student3DIcon kind="mentorship" size={80} highlight="teal" className="hidden min-[400px]:flex sm:w-[88px] sm:h-[88px]" />
              </div>
              <div className="relative z-10 pb-1">
                <Link href="/dashboard/alumni" data-cursor="button" className={`w-full justify-between px-4 py-3 text-xs font-bold ${TACTILE_TEAL}`}>
                  <span>Open Bridge</span>
                  <span aria-hidden="true">→</span>
                </Link>
              </div>
            </StaggerReveal>
          </div>
        </section>
      )}
      </div>

      {/* ══════════════════════════════════════════════════════════════
          3. SLIM MAIN WORKSPACE
         ══════════════════════════════════════════════════════════════ */}
      <main className="relative isolate overflow-x-hidden bg-[#F2F2F2]">
        <LinedGrid withTicks />
        <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10 py-10 sm:py-14 space-y-10">
        {/* Profile Onboarding Alert Strip */}
        {showOnboarding && (
          <div className="relative z-10 isolate [transform:translateZ(0)] [backface-visibility:hidden] bg-white border-[1.5px] border-black border-l-4 border-l-[#F02B42] p-5 sm:p-6 shadow-[0_6px_0_-1px_rgba(7,7,7,0.14)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#F02B42]">
                ACTION REQUIRED · PROFILE INCOMPLETE
              </p>
              <h3 className="font-display font-bold text-lg text-black">Complete your academic profile</h3>
              <p className="text-xs sm:text-sm text-black/65">
                Add your {profileMissing.slice(0, 3).join(", ")}
                {profileMissing.length > 3 ? ` + ${profileMissing.length - 3} more` : ""} for full access to the IESA portal.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <Link href="/dashboard/profile" data-cursor="button" className={`${TACTILE_DARK} px-5 py-3 text-xs font-bold`}>
                Complete Profile →
              </Link>
              <button
                type="button"
                onClick={dismissOnboarding}
                aria-label="Dismiss onboarding banner"
                className="px-3 py-2 border border-black/20 text-xs font-mono uppercase text-black/60 hover:text-black"
              >
                Dismiss ×
              </button>
            </div>
          </div>
        )}

        {/* External Student Welcome Strip */}
        {external && !externalWelcomeDismissed && (
          <div className="relative z-10 isolate [transform:translateZ(0)] [backface-visibility:hidden] bg-white border-[1.5px] border-black border-l-4 border-l-[#3EA898] p-5 sm:p-6 shadow-[0_6px_0_-1px_rgba(7,7,7,0.14)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#15574D]">
                VISITING DEPARTMENT ACCESS
              </p>
              <h3 className="font-display font-bold text-lg text-black">Welcome to IESAUI</h3>
              <p className="text-xs sm:text-sm text-black/65">
                As a visiting student you have access to <strong>Announcements</strong>, <strong>IEPOD</strong>, <strong>Growth Hub</strong>, and your <strong>Profile</strong>.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <Link href={iepodHref} data-cursor="button" className={`${TACTILE_DARK} px-5 py-3 text-xs font-bold`}>
                Open IEPOD →
              </Link>
              <button
                type="button"
                onClick={dismissExternalWelcome}
                aria-label="Dismiss welcome banner"
                className="px-3 py-2 border border-black/20 text-xs font-mono uppercase text-black/60 hover:text-black"
              >
                ×
              </button>
            </div>
          </div>
        )}

        <InstallAppCard />

        {external && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <ChamferFrame corner="tl" centeredDepth surfaceClassName="bg-white text-black" contentClassName="p-6 flex flex-col justify-between h-full group">
              <div>
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-black/45">01 / BROADCAST</span>
                <h2 className="font-display font-bold text-lg text-black mt-1">Announcements</h2>
                <p className="text-xs text-black/60 mt-1">Official chapter notices &amp; updates.</p>
              </div>
              <Link href="/dashboard/announcements" data-cursor="button" className={`${TACTILE_LIGHT} mt-5 justify-between px-4 py-2.5 text-xs font-bold`}>
                <span>View All</span>
                <span>→</span>
              </Link>
            </ChamferFrame>

            <ChamferFrame corner="tr" centeredDepth surfaceClassName="bg-[#0E0E0E] text-white" contentClassName="p-6 flex flex-col justify-between h-full group">
              <div>
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#F02B42]">02 / ORIENTATION</span>
                <h2 className="font-display font-bold text-lg text-white mt-1">IEPOD Portal</h2>
                <p className="text-xs text-white/60 mt-1">Quizzes, teams, and track registration.</p>
              </div>
              <Link href={iepodHref} data-cursor="button" className={`${TACTILE_CRIMSON} mt-5 justify-between px-4 py-2.5 text-xs font-bold`}>
                <span>Enter IEPOD</span>
                <span>→</span>
              </Link>
            </ChamferFrame>

            <ChamferFrame corner="br" centeredDepth surfaceClassName="bg-white text-black" contentClassName="p-6 flex flex-col justify-between h-full group">
              <div>
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#4B3682]">03 / TOOLS</span>
                <h2 className="font-display font-bold text-lg text-black mt-1">Growth Hub</h2>
                <p className="text-xs text-black/60 mt-1">Study timer, flashcards, and planner.</p>
              </div>
              <Link href="/dashboard/growth" data-cursor="button" className={`${TACTILE_LIGHT} mt-5 justify-between px-4 py-2.5 text-xs font-bold`}>
                <span>Open Tools</span>
                <span>→</span>
              </Link>
            </ChamferFrame>

            <ChamferFrame corner="tl-br" centeredDepth surfaceClassName="bg-white text-black" contentClassName="p-6 flex flex-col justify-between h-full group">
              <div>
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-black/45">04 / ACCOUNT</span>
                <h2 className="font-display font-bold text-lg text-black mt-1">Profile</h2>
                <p className="text-xs text-black/60 mt-1">Manage verification &amp; details.</p>
              </div>
              <Link href="/dashboard/profile" data-cursor="button" className={`${TACTILE_DARK} mt-5 justify-between px-4 py-2.5 text-xs font-bold`}>
                <span>Open Profile</span>
                <span>→</span>
              </Link>
            </ChamferFrame>
          </div>
        )}

        {/* ── Calm Session Break / Holiday Mode Banner ── */}
        {!loading && (data?.academicContext?.isSessionBreak || data?.academicContext?.isHoliday) && (
          <div className="relative z-10 isolate [transform:translateZ(0)] [backface-visibility:hidden] mb-6 bg-[#070707] text-white border-2 border-[#070707] border-l-[6px] border-l-[#E0B434] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-[#E0B434] text-[#070707] font-mono text-[9.5px] font-bold uppercase tracking-[0.14em]">
                  Holiday / Session Break
                </span>
                {data.academicContext.expectedResumptionDate && (
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-white/60">
                    Expected resumption: {data.academicContext.expectedResumptionDate}
                  </span>
                )}
              </div>
              <h3 className="font-display font-bold text-lg sm:text-xl text-white">
                {data.academicContext.holidayLabel || data.academicContext.currentEventTitle || "Academic Break Active"}
              </h3>
              <p className="text-xs sm:text-sm text-white/65">
                {data.academicContext.holidayMessage ||
                  "Regular lectures and timetable alerts are paused until the next session resumes."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {!external && (
                <>
                  <Link
                    href="/dashboard/placements"
                    className="px-3.5 py-2 border border-white/25 bg-white/[0.06] font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-white hover:bg-[#3EA898] hover:text-[#070707] hover:border-[#3EA898] transition-colors"
                  >
                    IT / SIWES Directory →
                  </Link>
                  <Link
                    href="/dashboard/resources"
                    className="px-3.5 py-2 border border-white/25 bg-white/[0.06] font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-white hover:bg-white hover:text-[#070707] transition-colors"
                  >
                    Study Vault
                  </Link>
                  <Link
                    href="/dashboard/payments"
                    className="px-3.5 py-2 border border-[#E0B434]/50 bg-[#E0B434]/12 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#F5D66F] hover:bg-[#E0B434] hover:text-[#070707] transition-colors"
                  >
                    Dues Check
                  </Link>
                </>
              )}
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════
            3. MAIN WORKSPACE: SCHEDULE + ANNOUNCEMENTS (8) | DUES + EVENTS (4)
           ══════════════════════════════════════════════════════════ */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT 8 COLS */}
          <div className={external ? "lg:col-span-12 space-y-6" : "lg:col-span-8 space-y-6"}>
            {!external && (
              <ScrollFocusReveal maxBlur={4} maxShift={14}>
                <ChamferFrame
                  corner="tl"
                  borderColor="#070707"
                  depthColor="#070707"
                  surfaceClassName="bg-white text-[#070707]"
                  contentClassName="pt-9 pb-7 px-6 sm:px-8"
                  centeredDepth
                >
                  <div className="flex items-center justify-between gap-3 pb-4 mb-5 border-b border-black/10">
                    <div>
                      <span className="nd-label text-[10px] text-[#F02B42]">
                        {isLecturePeriod ? "TIMETABLE FEED" : "ACADEMIC STATUS"}
                      </span>
                      <h3 className="font-display font-bold text-2xl text-black mt-1">
                        {isLecturePeriod ? "Today's Schedule" : "Academic Calendar"}
                      </h3>
                    </div>
                    <Link
                      href={isLecturePeriod ? "/dashboard/timetable" : "/dashboard/timetable?tab=calendar"}
                      className="font-mono text-[10px] uppercase tracking-[0.14em] text-black/60 hover:text-[#F02B42]"
                    >
                      {isLecturePeriod ? "FULL TIMETABLE →" : "FULL CALENDAR →"}
                    </Link>
                  </div>

                  {loading ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {[1, 2, 3, 4].map((i) => (
                        <div key={i} className="h-20 bg-black/[0.05] animate-pulse" />
                      ))}
                    </div>
                  ) : !isLecturePeriod ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="p-5 bg-[#FAFAFA] border-2 border-[#070707] space-y-1.5">
                        <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.14em] text-black/45">
                          Current Period
                        </span>
                        <p className="font-display font-bold text-base text-black">
                          {data?.academicContext?.currentEventTitle
                            ? data.academicContext.currentEventTitle
                            : is400LIT
                            ? "400L Industrial Training (IT)"
                            : currentLevelValue === 200
                            ? "200L SWEP Workshop Window"
                            : currentLevelValue === 300
                            ? "300L SIWES Attachment"
                            : "Between Lecture Windows"}
                        </p>
                        <p className="text-xs text-black/60">
                          {is400LIT
                            ? "Off-campus 6-month industrial placement is active."
                            : data?.academicContext?.isExamPeriod
                            ? "Examination period is underway — use past questions and study groups."
                            : data?.academicContext?.isHoliday
                            ? "Academic break is active — no regular classes scheduled."
                            : "No regular lectures are scheduled right now."}
                        </p>
                      </div>

                      {data?.academicContext?.nextEventTitle ? (
                        <div className="p-5 bg-[#0B0B0B] text-white border-2 border-[#070707] space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#84CC3D]">
                              Next Milestone
                            </span>
                            {typeof data.academicContext.daysToNextEvent === "number" && (
                              <span className="px-2 py-0.5 bg-[#84CC3D] text-[#070707] font-mono text-[9.5px] font-bold uppercase">
                                {data.academicContext.daysToNextEvent === 0
                                  ? "Today"
                                  : data.academicContext.daysToNextEvent === 1
                                  ? "Tomorrow"
                                  : `In ${data.academicContext.daysToNextEvent} days`}
                              </span>
                            )}
                          </div>
                          <p className="font-display font-bold text-base text-white">
                            {data.academicContext.nextEventTitle}
                          </p>
                          <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-white/55">
                            {data.academicContext.sessionName} · Sem {data.academicContext.currentSemester}
                          </p>
                        </div>
                      ) : (
                        <div className="p-5 bg-[#FAFAFA] border-2 border-dashed border-black/15 flex items-center justify-center text-xs text-black/55">
                          No upcoming calendar milestone listed yet.
                        </div>
                      )}
                    </div>
                  ) : todayClasses.length === 0 ? (
                    <div className="p-8 bg-[#FAFAFA] border-2 border-dashed border-black/15 text-center space-y-1.5">
                      <p className="font-display font-bold text-sm text-black">
                        No classes scheduled today
                      </p>
                      <p className="text-xs text-black/55 max-w-md mx-auto">
                        Schedule clear — use Study Timer or Growth Tools to stay ahead.
                      </p>
                    </div>
                  ) : (
                    (() => {
                      const now = new Date();
                      const nowMins = now.getHours() * 60 + now.getMinutes();
                      const toMins = (hhmm: string) => {
                        const [h, m] = (hhmm || "0:0").split(":").map(Number);
                        return (Number.isNaN(h) ? 0 : h) * 60 + (Number.isNaN(m) ? 0 : m);
                      };
                      let nextIdx = -1;
                      let liveIdx = -1;
                      todayClasses.slice(0, 6).forEach((c, idx) => {
                        const s = toMins(c.startTime);
                        const e = toMins(c.endTime);
                        if (nowMins >= s && nowMins < e && liveIdx === -1) liveIdx = idx;
                        else if (s > nowMins && nextIdx === -1) nextIdx = idx;
                      });
                      return (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {todayClasses.slice(0, 6).map((cls, i) => {
                            const isLive = i === liveIdx;
                            const isNext = liveIdx === -1 && i === nextIdx;
                            return (
                              <div
                                key={cls._id || i}
                                className={`flex items-center gap-3.5 p-4 border-2 transition-colors ${
                                  isLive
                                    ? "border-[#84CC3D] bg-[#F7FDE9]"
                                    : isNext
                                    ? "border-[#F02B42] bg-[#FFF5F6]"
                                    : "border-[#070707] bg-[#FAFAFA] hover:bg-white"
                                }`}
                              >
                                <div className="w-14 h-12 bg-[#0E0E0E] text-white flex items-center justify-center shrink-0 font-mono font-bold text-xs">
                                  {cls.startTime}
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <p className="font-display font-bold text-sm text-black truncate">{cls.courseCode}</p>
                                    {isLive && (
                                      <span className="px-1.5 py-0.5 bg-[#84CC3D] text-[#070707] font-mono text-[8.5px] font-bold uppercase shrink-0">
                                        LIVE NOW
                                      </span>
                                    )}
                                    {isNext && (
                                      <span className="px-1.5 py-0.5 bg-[#F02B42] text-white font-mono text-[8.5px] font-bold uppercase shrink-0">
                                        NEXT UP
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] text-black/60 truncate">
                                    {cls.venue} · {cls.startTime}–{cls.endTime}
                                  </p>
                                </div>
                                <span className="px-2 py-0.5 bg-white border border-black/20 font-mono text-[9px] uppercase text-black/75 shrink-0">
                                  {cls.classType}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()
                  )}
                </ChamferFrame>
              </ScrollFocusReveal>
            )}

            {/* Announcements & Bell Notices (always visible, including during exams) */}
              <ScrollFocusReveal maxBlur={4} maxShift={14}>
                <ChamferFrame
                  corner="tr"
                  borderColor="#070707"
                  depthColor="#070707"
                  surfaceClassName="bg-white text-[#070707]"
                  contentClassName="pt-8 pb-7 px-6 sm:px-8 space-y-5"
                  centeredDepth
                >
                  <div className="flex items-center justify-between gap-3 pb-4 border-b border-black/10">
                    <div>
                      <span className="nd-label text-[10px] text-[#872E15]">
                        LATEST NOTICES
                      </span>
                      <h3 className="font-display font-bold text-2xl text-black mt-1">Announcements</h3>
                    </div>
                    <Link href="/dashboard/announcements" className="font-mono text-[10px] uppercase tracking-[0.14em] text-black/60 hover:text-[#F02B42]">
                      VIEW ALL →
                    </Link>
                  </div>

                  {loading ? (
                    <div className="space-y-3">
                      {[1, 2, 3].map((i) => (
                        <div key={i} className="h-14 bg-black/[0.05] animate-pulse" />
                      ))}
                    </div>
                  ) : announcements.length === 0 ? (
                    <div className="p-8 bg-[#FAFAFA] border-2 border-dashed border-black/15 text-center text-xs text-black/55">
                      No announcements published yet.
                    </div>
                  ) : (
                    <div className="divide-y divide-black/[0.08] border border-black/15">
                      {announcements.slice(0, 5).map((ann, idx) => (
                        <Link
                          key={ann.id || ann._id}
                          href={`/dashboard/announcements?highlight=${ann.id || ann._id}`}
                          className="flex items-center gap-4 p-4 hover:bg-[#FAFAFA] transition-colors group"
                        >
                          <span className="font-mono text-xs font-bold text-black/30 w-6 shrink-0">
                            {String(idx + 1).padStart(2, "0")}
                          </span>
                          <div className="flex-1 min-w-0">
                            <p className="font-semibold text-sm text-black truncate group-hover:text-[#F02B42] transition-colors">
                              {interpolatePersonalization(ann.title, user)}
                            </p>
                            <p className="text-[11px] text-black/50 mt-0.5 font-mono uppercase">
                              {new Date(ann.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })} · {ann.category}
                            </p>
                          </div>
                          {ann.priority === "urgent" && (
                            <span className="px-2 py-0.5 bg-[#F02B42] text-white font-mono text-[9px] font-bold uppercase shrink-0">
                              URGENT
                            </span>
                          )}
                          <span aria-hidden="true" className="text-xs text-black/40 group-hover:text-black">→</span>
                        </Link>
                      ))}
                    </div>
                  )}

                  {bellNotices.length > 0 && (
                    <div className="border-t border-black/10 pt-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-black/45">
                          RECENT ACTIVITY NOTICES
                        </p>
                        <Link href="/dashboard/announcements" className="font-mono text-[10px] text-black hover:text-[#F02B42]">
                          OPEN ALL →
                        </Link>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {bellNotices.map((notice) => {
                          const act = getNoticeAction(notice);
                          return (
                            <div key={notice._id} className="border-2 border-[#070707] bg-[#FAFAFA] p-3.5 flex flex-col justify-between gap-2.5">
                              <Link href={getNoticeHref(notice)} className="block hover:opacity-80">
                                <p className="text-xs font-bold text-black truncate">
                                  {interpolatePersonalization(notice.title || "Notice", user)}
                                </p>
                                <p className="text-[11px] text-black/55 truncate mt-0.5">
                                  {interpolatePersonalization(notice.message, user)}
                                </p>
                              </Link>
                              <Link href={act.href} data-cursor="button" className={`${TACTILE_LIGHT} self-start px-3 py-1.5 text-[11px] font-bold`}>
                                {act.label}
                              </Link>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </ChamferFrame>
              </ScrollFocusReveal>
          </div>

          {/* RIGHT 4 COLS */}
          {!external && (
            <div className="lg:col-span-4 space-y-5">
              {/* Pending Dues Ledger Card */}
              <ChamferFrame
                corner="tr"
                borderColor="#8E1121"
                depthColor="#8E1121"
                surfaceClassName="bg-white text-[#070707]"
                contentClassName="pt-8 pb-6 px-6 space-y-4"
                centeredDepth
              >
                <div className="flex items-center justify-between pb-3 border-b border-black/10">
                  <div>
                    <span className="nd-label text-[10px] text-[#F02B42]">TREASURY</span>
                    <h3 className="font-display font-bold text-xl text-black mt-0.5">Pending Dues</h3>
                  </div>
                  <Link href="/dashboard/payments" className="font-mono text-[10px] uppercase tracking-[0.14em] text-black hover:text-[#F02B42]">
                    PAY →
                  </Link>
                </div>

                {loading ? (
                  <div className="space-y-2.5">
                    {[1, 2].map((i) => (
                      <div key={i} className="h-16 bg-black/[0.05] animate-pulse" />
                    ))}
                  </div>
                ) : pendingPayments.length === 0 ? (
                  <div className="p-5 bg-[#F2F7EB] border-2 border-[#4A781A] text-center">
                    <p className="font-mono text-xs font-bold uppercase tracking-[0.14em] text-[#375B10]">ALL CLEAR</p>
                    <p className="text-xs text-[#375B10]/80 mt-1">No pending dues for this session.</p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {pendingPayments.slice(0, 3).map((p) => (
                      <div key={p._id || p.id} className="border-2 border-[#070707] bg-[#FAFAFA] p-4">
                        <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-black/55">{p.title}</p>
                        <div className="flex items-end justify-between mt-1.5">
                          <p className="font-display font-bold text-2xl text-black">
                            ₦{p.amount.toLocaleString()}
                          </p>
                          <span className="font-mono text-[10px] text-[#F02B42]">
                            Due {new Date(p.deadline).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                          </span>
                        </div>
                      </div>
                    ))}
                    <Link href="/dashboard/payments" data-cursor="button" className={`${TACTILE_CRIMSON} w-full justify-between px-4 py-3 text-xs font-bold mt-2`}>
                      <span>
                        {pendingPayments.length > 3
                          ? `Settle All (${pendingPayments.length})`
                          : "Open Payments Ledger"}
                      </span>
                      <span aria-hidden="true">→</span>
                    </Link>
                  </div>
                )}
              </ChamferFrame>

              {/* Upcoming Events */}
              <ChamferFrame
                corner="tl"
                borderColor="#070707"
                depthColor="#070707"
                surfaceClassName="bg-white text-[#070707]"
                contentClassName="pt-8 pb-6 px-6 space-y-4"
                centeredDepth
              >
                <div className="flex items-center justify-between pb-3 border-b border-black/10">
                  <div>
                    <span className="nd-label text-[10px] text-black/45">CALENDAR</span>
                    <h3 className="font-display font-bold text-xl text-black mt-0.5">Upcoming Events</h3>
                  </div>
                  <Link href="/dashboard/events" className="font-mono text-[10px] uppercase tracking-[0.14em] text-black hover:text-[#F02B42]">
                    ALL →
                  </Link>
                </div>

                {loading ? (
                  <div className="space-y-2">
                    {[1, 2].map((i) => (
                      <div key={i} className="h-14 bg-black/[0.05] animate-pulse" />
                    ))}
                  </div>
                ) : events.length === 0 ? (
                  <p className="text-xs text-black/50 text-center py-4">No upcoming events.</p>
                ) : (
                  <div className="space-y-2.5">
                    {events.slice(0, 4).map((evt) => (
                      <div key={evt.id || evt._id} className="flex items-center gap-3 p-3 border-2 border-[#070707] bg-[#FAFAFA]">
                        <div className="w-11 h-11 bg-[#0E0E0E] text-white flex flex-col items-center justify-center shrink-0">
                          <span className="font-mono text-[9px] leading-none text-[#F02B42]">
                            {new Date(evt.date).toLocaleDateString("en-US", { month: "short" }).toUpperCase()}
                          </span>
                          <span className="font-display font-bold text-sm leading-tight">
                            {new Date(evt.date).getDate()}
                          </span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold text-black truncate">{evt.title}</p>
                          {evt.location && (
                            <p className="text-[10px] text-black/55 truncate">{evt.location}</p>
                          )}
                        </div>
                        <Link
                          href={buildMessagesHref({
                            context: "event_coordination",
                            contextId: String(evt.id || evt._id || ""),
                            contextLabel: evt.title,
                          })}
                          className="px-2.5 py-1 border border-black text-[10px] font-mono font-bold uppercase hover:bg-black hover:text-white transition-colors shrink-0"
                        >
                          Chat
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </ChamferFrame>

            </div>
          )}
        </div>

        {/* Personal Birthday Confetti & Minimalistic Golden Delight (only for the celebrant themselves) */}
        {isMyBirthday && <BirthdayCelebrantDelight firstName={userProfile?.firstName} />}

        {/* Celebrations — Fluid Wind-Motion Golden Spotlight Stage */}
        {birthdays.length > 0 && (
          <BirthdaySpotlightStage
            birthdays={birthdays}
            isMyBirthday={isMyBirthday}
            userFirstName={userProfile?.firstName}
            onWish={(celebrant) =>
              openChatDock({
                userId: celebrant._id,
                userName: `${celebrant.firstName} ${celebrant.lastName}`.trim(),
                prefillMessage: pickUniqueBirthdayWish(celebrant.firstName),
                context: "birthday_wish",
              })
            }
          />
        )}

        {/* Centered Open-Canvas Minimal Quote (same font-display family, balanced weight, blur-fade transition) */}
        <section className="py-12 sm:py-16 lg:py-20 px-2 sm:px-6 text-center">
          <div key={activeQuote.text} className="max-w-4xl mx-auto space-y-5 nd-quote-fade">
            <blockquote className="font-display font-normal text-2xl sm:text-4xl lg:text-5xl tracking-[-0.025em] leading-[1.2] text-[#070707] text-balance">
              &ldquo;{activeQuote.text}&rdquo;
            </blockquote>
            <p className="font-display font-semibold text-base sm:text-xl lg:text-2xl tracking-[-0.02em] text-[#F02B42]">
              {activeQuote.author}
            </p>
          </div>
        </section>
        </div>
      </main>
    </div>
  );
}
