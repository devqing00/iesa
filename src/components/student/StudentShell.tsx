"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { usePermissions } from "@/context/PermissionsContext";
import { useSession } from "@/context/SessionContext";
import { useDM } from "@/context/DMContext";
import { useScrollLock } from "@/hooks/useScrollLock";
import { prefetchRoute } from "@/hooks/useData";
import {
  EXTERNAL_HIDDEN_HREFS,
  hasAdminAccess,
  isExternalStudent,
  isRouteAllowedForExternal,
} from "@/lib/studentAccess";
import { resolveProfileImageUrl } from "@/lib/profileImage";
import NotificationBell from "@/components/dashboard/NotificationBell";
import FloatingMessagesWidget from "@/components/dashboard/FloatingMessagesWidget";
import UrgentBar from "@/components/dashboard/UrgentBar";
import SignOutConfirmModal from "@/components/ui/SignOutConfirmModal";
import FestiveLogoTag from "@/components/ui/FestiveLogoTag";
import {
  ChevronEyebrow,
  FilmGrainOverlay,
  LinedGrid,
  NeidenCursor,
  ProgressiveBottomBlur,
  RollingText,
  ScrollEdgeProgressAndTopBtn,
  SmoothScrollController,
} from "@/components/landing/MotionPrimitives";
import "@/styles/neiden.css";

interface StudentNavLink {
  num: string;
  label: string;
  display: string;
  desc: string;
  href: string;
  anyPermission?: string[];
  badge?: number;
}

interface StudentNavGroup {
  tag: string;
  accent: string;
  items: StudentNavLink[];
}

export default function StudentShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { userProfile, signOut } = useAuth();
  const { hasPermission, hasAnyPermission, permissions, loaded: permissionsLoaded } = usePermissions();
  const { currentSession, allSessions, switchSession, isLoading: sessionLoading } = useSession();
  const { totalUnread } = useDM();
  const [notifUnread, setNotifUnread] = useState(0);

  const [menuOpen, setMenuOpen] = useState(false);
  const [menuQuery, setMenuQuery] = useState("");
  const [sessionMenuOpen, setSessionMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const sessionRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const external = isExternalStudent(userProfile?.department, userProfile?.isExternalStudent);
  const isClassRepOrAssistant = permissionsLoaded && hasPermission("class_rep:view_cohort");
  const isIepodAdminRole = permissionsLoaded && hasAnyPermission(["iepod:manage", "iepod:view"]);
  const activeSession = allSessions.find((s) => s.isActive) ?? currentSession;
  const profileImageUrl = resolveProfileImageUrl(userProfile);

  useScrollLock(menuOpen || sessionMenuOpen || profileMenuOpen);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        setSessionMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (sessionRef.current && !sessionRef.current.contains(e.target as Node)) {
        setSessionMenuOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setProfileMenuOpen(false);
    };
    document.addEventListener("mousedown", onDocDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const canSeeLink = useMemo(
    () => (link: StudentNavLink) => {
      if (link.href === "/dashboard/iepod" && isIepodAdminRole) return false;
      if (link.href === "/dashboard/cohort" && !permissionsLoaded) return false;
      if (link.href === "/dashboard/cohort" && isClassRepOrAssistant) return false;
      if (external && EXTERNAL_HIDDEN_HREFS.has(link.href)) return false;
      if (external && link.href.startsWith("/dashboard") && !isRouteAllowedForExternal(link.href)) {
        return false;
      }
      if (!link.anyPermission) return true;
      return link.anyPermission.some((p) => hasPermission(p));
    },
    [
      external,
      hasPermission,
      isClassRepOrAssistant,
      isIepodAdminRole,
      permissionsLoaded,
    ],
  );

  const primaryTopNav: StudentNavLink[] = useMemo(() => {
    const base: StudentNavLink[] = [
      { num: "01", label: "OVERVIEW", display: "Overview", desc: "", href: "/dashboard" },
      { num: "02", label: "TIMETABLE", display: "Timetable", desc: "", href: "/dashboard/timetable" },
      { num: "03", label: "RESOURCES", display: "Resources", desc: "", href: "/dashboard/resources" },
      { num: "04", label: "PAYMENTS", display: "Payments", desc: "", href: "/dashboard/payments" },
      { num: "05", label: "GROWTH", display: "Growth Hub", desc: "", href: "/dashboard/growth" },
      { num: "06", label: "ALUMNI", display: "Alumni Bridge", desc: "", href: "/dashboard/alumni" },
      { num: "07", label: "ANNOUNCEMENTS", display: "Announcements", desc: "", href: "/dashboard/announcements" },
      { num: "08", label: "IEPOD", display: "IEPOD", desc: "", href: "/dashboard/iepod" },
    ];
    return base.filter(canSeeLink).slice(0, 6);
  }, [canSeeLink]);

  const drawerGroups: StudentNavGroup[] = useMemo(() => {
    const groups: StudentNavGroup[] = [
      {
        tag: "01 · CORE & ACADEMICS",
        accent: "#F02B42",
        items: [
          {
            num: "01",
            label: "OVERVIEW",
            display: "Student Overview",
            desc: "Schedule, dues & overview",
            href: "/dashboard",
          },
          {
            num: "02",
            label: "TIMETABLE",
            display: "Timetable & Exams",
            desc: "Weekly classes & exam dates",
            href: "/dashboard/timetable",
          },
          {
            num: "03",
            label: "RESOURCES",
            display: "Academic Vault",
            desc: "Slides, past questions & reader",
            href: "/dashboard/resources",
          },
          {
            num: "04",
            label: "PAYMENTS",
            display: "Dues & Receipts",
            desc: "Transfers, history & PDF receipts",
            href: "/dashboard/payments",
          },
          {
            num: "05",
            label: "EVENTS",
            display: "Events & Passes",
            desc: "Workshops & QR tickets",
            href: "/dashboard/events",
          },
          {
            num: "06",
            label: "ANNOUNCEMENTS",
            display: "Announcements",
            desc: "Broadcasts & class notices",
            href: "/dashboard/announcements",
            badge: notifUnread,
          },
        ],
      },
      {
        tag: "02 · GROWTH & COMMUNITY",
        accent: "#3EA898",
        items: [
          {
            num: "08",
            label: "GROWTH",
            display: "Growth Hub",
            desc: "CGPA, timer, flashcards & habits",
            href: "/dashboard/growth",
          },
          {
            num: "09",
            label: "IT DIRECTORY",
            display: "IT & SIWES Directory",
            desc: "Past 400L IT & 300L SIWES spots",
            href: "/dashboard/placements",
          },
          {
            num: "10",
            label: "ALUMNI BRIDGE",
            display: "Alumni Bridge",
            desc: "SIWES, referrals & mentorship",
            href: "/dashboard/alumni",
          },
          {
            num: "10",
            label: "IEPOD",
            display: "IEPOD Hub",
            desc: "Quizzes, niche audit & teams",
            href: "/dashboard/iepod",
          },
          {
            num: "11",
            label: "TIMP",
            display: "TIMP Mentorship",
            desc: "Peer mentorship & check-ins",
            href: "/dashboard/timp",
          },
          {
            num: "12",
            label: "COHORT",
            display: "Cohort Portal",
            desc: "Level deadlines & class polls",
            href: "/dashboard/cohort",
          },
          {
            num: "13",
            label: "TEAMS",
            display: "Teams & Committees",
            desc: "Unit tasks & notices",
            href: "/dashboard/teams",
          },
          {
            num: "14",
            label: "PRESS",
            display: "Press Newsroom",
            desc: "Write & review IESA Blog stories",
            href: "/dashboard/press",
          },
          {
            num: "15",
            label: "APPLICATIONS",
            display: "Team Applications",
            desc: "Apply for open student roles",
            href: "/dashboard/applications",
          },
        ],
      },
      {
        tag: "03 · LEADERSHIP OPS",
        accent: "#8E74D1",
        items: [
          {
            num: "16",
            label: "FRESHERS",
            display: "Freshers Desk",
            desc: "100L orientation & support",
            href: "/dashboard/freshers",
            anyPermission: ["freshers:manage"],
          },
          {
            num: "17",
            label: "CLASS REP",
            display: "Class Rep Portal",
            desc: "Cohort schedule, polls & updates",
            href: "/dashboard/class-rep",
            anyPermission: ["class_rep:view_cohort"],
          },
          {
            num: "18",
            label: "TEAM HEAD",
            display: "Team Head Console",
            desc: "Members, tasks & broadcasts",
            href: "/dashboard/team-head",
            anyPermission: ["team_head:view_members"],
          },
          {
            num: "19",
            label: "TIMP LEAD",
            display: "TIMP Management",
            desc: "Mentor intake & student pairing",
            href: "/dashboard/timp/manage",
            anyPermission: ["timp:manage"],
          },
          {
            num: "20",
            label: "IEPOD ADMIN",
            display: "IEPOD Admin",
            desc: "Live quizzes & society rosters",
            href: "/dashboard/iepod/manage",
            anyPermission: ["iepod:manage", "iepod:view"],
          },
        ],
      },
      {
        tag: "04 · PERSONAL & AI",
        accent: "#84CC3D",
        items: [
          {
            num: "21",
            label: "IESA AI",
            display: "IESA AI Assistant",
            desc: "Ask about dues, courses & campus",
            href: "/dashboard/iesa-ai",
          },
          {
            num: "22",
            label: "MESSAGES",
            display: "Messages",
            desc: "Direct chats with peers & alumni",
            href: "/dashboard/messages",
            badge: totalUnread,
          },
          {
            num: "23",
            label: "PROFILE",
            display: "Profile & Verification",
            desc: "Matric ID, photo & verification",
            href: "/dashboard/profile",
          },
          {
            num: "24",
            label: "SETTINGS",
            display: "Preferences",
            desc: "Alerts, channels & security",
            href: "/dashboard/settings",
          },
        ],
      },
    ];

    const q = menuQuery.trim().toLowerCase();
    return groups
      .map((g) => ({
        ...g,
        items: g.items.filter((item) => {
          if (!canSeeLink(item)) return false;
          if (!q) return true;
          return (
            item.display.toLowerCase().includes(q) ||
            item.label.toLowerCase().includes(q) ||
            item.desc.toLowerCase().includes(q)
          );
        }),
      }))
      .filter((g) => g.items.length > 0);
  }, [canSeeLink, menuQuery, notifUnread, totalUnread]);

  const handleConfirmSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
      setShowSignOutConfirm(false);
    }
  };

  const initials = `${userProfile?.firstName?.charAt(0) ?? "S"}${
    userProfile?.lastName?.charAt(0) ?? ""
  }`.toUpperCase();

  const levelDisplay = (() => {
    const lvl = userProfile?.currentLevel || userProfile?.level;
    return lvl ? `${String(lvl).replace(/L$/i, "")}L` : "STU";
  })();

  return (
    <div className="nd-root nd-student-root nd-font-sans relative min-h-screen bg-[#FAFAFA] text-[#111111] selection:bg-[#F02B42] selection:text-white overflow-x-clip">
      <SmoothScrollController />
      <NeidenCursor />
      <ProgressiveBottomBlur />
      <ScrollEdgeProgressAndTopBtn hideBackToTop />

      {/* Top 44px Architectural Bar aligned across all ecosystems */}
      <header className="fixed top-0 left-0 right-0 z-40 h-11 bg-white/95 backdrop-blur-md border-b border-black/[0.08]">
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between px-4 sm:px-10 pr-14 sm:pr-16 gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <Link
              href="/dashboard"
              className="flex items-center gap-2 group"
              data-cursor="link"
            >
              <span className="relative h-5 w-5 shrink-0">
                <Image
                  unoptimized
                  src="/assets/images/logo.png"
                  alt="IESA Logo"
                  fill
                  className="object-contain"
                />
              </span>
              <span className="nd-font-sans text-[19px] sm:text-[20px] font-semibold leading-none tracking-[-0.06em] text-black">
                iesaui<sup className="text-[11px] font-medium ml-0.5">®</sup>
              </span>
            </Link>
            <FestiveLogoTag variant="light" />

            <span className="hidden sm:inline-flex items-center gap-1.5 bg-[#0E0E0E] px-2.5 py-[3px] text-[11px] font-medium leading-[1.2] tracking-[-0.03em] text-white">
              <span className="h-1.5 w-1.5 bg-[#3EA898]" />
              <span>Student Portal</span>
            </span>

            {activeSession && (
              <div className="relative hidden md:block" ref={sessionRef}>
                <button
                  type="button"
                  onClick={() => setSessionMenuOpen((v) => !v)}
                  disabled={allSessions.length <= 1 || sessionLoading}
                  data-cursor="button"
                  className={`inline-flex items-center gap-1.5 px-2 py-[3px] border text-[10px] font-mono uppercase tracking-[0.12em] transition-colors ${
                    !activeSession.isActive
                      ? "bg-[#F02B42]/10 border-[#F02B42] text-[#F02B42]"
                      : "bg-[#FAFAFA] border-black/15 text-black/70 hover:border-black"
                  }`}
                >
                  <span>{currentSession?.name || activeSession.name}</span>
                  {allSessions.length > 1 && <span aria-hidden="true">▾</span>}
                </button>
                {sessionMenuOpen && allSessions.length > 1 && (
                  <div
                    data-lenis-prevent
                    className="absolute left-0 top-full mt-1.5 w-48 max-h-[60vh] overflow-y-auto overscroll-contain bg-white border border-black shadow-[0_12px_30px_rgba(0,0,0,0.16)] z-50"
                  >
                    <div className="px-3 py-1.5 border-b border-black/10 text-[9px] font-mono uppercase tracking-[0.16em] text-black/45">
                      Academic Session
                    </div>
                    {allSessions.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          switchSession(s.id);
                          setSessionMenuOpen(false);
                        }}
                        className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between transition-colors ${
                          currentSession?.id === s.id
                            ? "bg-[#0E0E0E] text-white font-semibold"
                            : "text-black hover:bg-[#F3F3F3]"
                        }`}
                      >
                        <span>{s.name}</span>
                        {s.isActive && (
                          <span className="text-[9px] font-mono uppercase text-[#3EA898]">
                            LIVE
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <nav
            aria-label="Student primary navigation"
            className="hidden xl:flex items-center gap-5 lg:gap-6"
          >
            {primaryTopNav.map((item) => {
              const active =
                item.href === "/dashboard"
                  ? pathname === "/dashboard"
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onMouseEnter={() => prefetchRoute(item.href)}
                  data-cursor="link"
                  className={`nd-roll-trigger inline-flex items-center gap-1.5 transition-colors ${
                    active ? "text-black" : "text-black/55 hover:text-black"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 transition-colors ${
                      active ? "bg-[#F02B42]" : "bg-transparent"
                    }`}
                  />
                  <RollingText text={item.label} className="nd-label text-[11px]" />
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent("iesaui:open-command-palette"))}
              data-cursor="button"
              aria-label="Open search and command spotlight"
              className="hidden sm:inline-flex nd-corner-tri items-center gap-2 border border-black/20 bg-[#FAFAFA] hover:border-black px-2.5 py-1.5 text-[10px] font-mono uppercase tracking-[0.14em] text-black/65 hover:text-black transition-colors"
            >
              <span>Search</span>
              <kbd className="border border-black/15 bg-white px-1 text-[9px] text-black/50">
                ⌘K
              </kbd>
            </button>

            <NotificationBell scope="student" onUnreadCountChange={setNotifUnread} />

            {/* Profile Mini-Dropdown */}
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => setProfileMenuOpen((v) => !v)}
                data-cursor="button"
                aria-expanded={profileMenuOpen}
                aria-label="Open profile menu"
                className={`inline-flex items-center gap-2 border px-2 py-1 transition-colors ${
                  profileMenuOpen
                    ? "border-[#070707] bg-[#0B0B0B] text-white"
                    : "border-black/20 bg-[#FAFAFA] text-black hover:border-black"
                }`}
              >
                <span className="relative inline-flex h-5 w-5 items-center justify-center bg-[#111111] text-[9px] font-bold text-white overflow-hidden">
                  {profileImageUrl ? (
                    <Image
                      src={profileImageUrl}
                      alt={`${userProfile?.firstName || "Student"}`}
                      width={20}
                      height={20}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    initials
                  )}
                </span>
                <span className="nd-label text-[10px] hidden lg:inline">
                  {userProfile?.firstName ?? "Student"} · {levelDisplay}
                </span>
                <span aria-hidden="true" className="text-[10px] opacity-60 hidden lg:inline">
                  ▾
                </span>
              </button>

              {profileMenuOpen && (
                <div
                  data-lenis-prevent
                  className="absolute right-0 top-[calc(100%+10px)] w-64 z-[70] overscroll-contain"
                >
                  <div className="nd-depth nd-depth-dark nd-dropdown-in bg-white text-[#070707] overflow-hidden">
                  <div className="bg-[#0B0B0B] text-white p-4 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-display !font-medium text-sm text-white truncate">
                        {userProfile?.firstName} {userProfile?.lastName}
                      </p>
                      <span className="px-1.5 py-0.5 bg-[#3EA898] text-[#070707] font-mono text-[9px] font-bold shrink-0">
                        {levelDisplay}
                      </span>
                    </div>
                    <p className="text-[11px] text-white/55 truncate">{userProfile?.email}</p>
                    {userProfile?.matricNumber && (
                      <p className="font-mono text-[10px] text-white/45 pt-0.5">
                        {userProfile.matricNumber}
                      </p>
                    )}
                  </div>

                  <div className="p-2 space-y-1">
                    <Link
                      href="/dashboard/profile"
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex items-center justify-between px-3 py-2 text-xs font-bold text-[#070707] hover:bg-[#F2F2F2] transition-colors"
                    >
                      <span>Open Profile Page</span>
                      <span aria-hidden="true">→</span>
                    </Link>
                    <Link
                      href="/dashboard/settings"
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex items-center justify-between px-3 py-2 text-xs text-black/70 hover:bg-[#F2F2F2] hover:text-[#070707] transition-colors"
                    >
                      <span>Settings</span>
                      <span aria-hidden="true">↗</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        setShowSignOutConfirm(true);
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 text-xs font-bold text-[#F02B42] hover:bg-[#FBF1EE] transition-colors border-t border-black/10 mt-1 pt-2.5"
                    >
                      <span>Sign Out</span>
                      <span aria-hidden="true">→</span>
                    </button>
                  </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Signature top-right 44x44 corner menu trigger */}
      <button
        type="button"
        data-floating-dock="true"
        onClick={() => setMenuOpen((prev) => !prev)}
        aria-label={menuOpen ? "Close student drawer" : "Open student drawer"}
        aria-expanded={menuOpen}
        data-cursor="button"
        className={`fixed top-0 right-0 z-[60] flex h-11 w-11 items-center justify-center transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] border-l border-b ${
          menuOpen
            ? "bg-[#F02B42] text-white border-[#F02B42]"
            : "bg-[#111111] text-white border-white/[0.12] hover:bg-[#F02B42] hover:border-[#F02B42]"
        }`}
      >
        <span className="relative flex h-4 w-5 items-center justify-center">
          <span
            className={`absolute h-[1.5px] bg-current transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              menuOpen
                ? "inset-x-0 mx-auto w-4 rotate-45 translate-y-0"
                : "w-5 -translate-y-[3.5px] rotate-0"
            }`}
          />
          <span
            className={`absolute h-[1.5px] bg-current transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              menuOpen
                ? "inset-x-0 mx-auto w-4 -rotate-45 translate-y-0"
                : "w-3.5 translate-y-[3.5px] right-0 rotate-0"
            }`}
          />
        </span>
      </button>

      {/* Architectural Multi-Column Student Navigation Overlay */}
      <div
        role="dialog"
        aria-modal="true"
        aria-hidden={!menuOpen}
        aria-label="Student portal navigation menu"
        onClick={() => {
          setMenuOpen(false);
          setMenuQuery("");
        }}
        className={`fixed inset-0 z-[45] flex items-center justify-center p-3 sm:p-5 lg:p-8 transition-all duration-400 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          menuOpen
            ? "pointer-events-auto opacity-100 bg-black/70 backdrop-blur-xl"
            : "pointer-events-none opacity-0 bg-black/0 backdrop-blur-none"
        }`}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className={`relative w-full max-w-[1280px] max-h-[90svh] flex flex-col bg-[#080808] text-white border border-white/[0.14] shadow-[0_32px_100px_rgba(0,0,0,0.85)] overflow-hidden transition-all duration-400 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            menuOpen
              ? "translate-y-0 scale-100 opacity-100"
              : "translate-y-4 scale-[0.98] opacity-0"
          }`}
        >
          <FilmGrainOverlay opacity={0.45} />
          <LinedGrid dark />

          {/* ── ROW 1: COMPACT TOP UTILITY HEADER ── */}
          <div className="relative z-10 shrink-0 px-5 sm:px-7 py-4 border-b border-white/[0.1] bg-[#0B0B0B]/95 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 min-w-0">
              <ChevronEyebrow tag="STUDENT PORTAL" sub="PORTAL DIRECTORY" dark />
              <span className="hidden md:inline-block h-4 w-px bg-white/15" aria-hidden="true" />
              <div className="hidden md:flex items-center gap-2.5 min-w-0">
                <span className="relative inline-flex h-6 w-6 items-center justify-center bg-white/10 border border-white/20 text-[10px] font-bold text-white overflow-hidden shrink-0">
                  {profileImageUrl ? (
                    <Image
                      src={profileImageUrl}
                      alt={userProfile?.firstName || "Student"}
                      width={24}
                      height={24}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    initials
                  )}
                </span>
                <span className="text-xs font-semibold text-white truncate max-w-[170px]">
                  {userProfile?.firstName} {userProfile?.lastName}
                </span>
                <span className="px-1.5 py-0.5 border border-white/20 text-[9px] font-mono uppercase text-white/75">
                  {levelDisplay}
                </span>
                <span className="px-1.5 py-0.5 bg-[#3EA898]/20 border border-[#3EA898]/50 text-[9px] font-mono uppercase text-[#3EA898]">
                  {activeSession?.name || "2025/2026"}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5 w-full sm:w-auto">
              {/* Quick Route Filter */}
              <div className="relative flex-1 sm:w-56">
                <input
                  type="text"
                  value={menuQuery}
                  onChange={(e) => setMenuQuery(e.target.value)}
                  placeholder="Jump to page..."
                  aria-label="Filter navigation menu"
                  className="w-full bg-[#141416] border border-white/20 px-3 py-1.5 text-xs text-white placeholder:text-white/35 focus:border-[#F02B42] focus:outline-none font-mono"
                />
                {menuQuery && (
                  <button
                    type="button"
                    onClick={() => setMenuQuery("")}
                    aria-label="Clear menu filter"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-white/50 hover:text-white text-xs cursor-pointer"
                  >
                    ×
                  </button>
                )}
              </div>

              {userProfile && hasAdminAccess(userProfile.role, permissions) && (
                <Link
                  href="/admin/dashboard"
                  onClick={() => {
                    setMenuOpen(false);
                    setMenuQuery("");
                  }}
                  data-cursor="button"
                  className="nd-tactile nd-tactile-crimson px-3 py-1.5 text-[10px] font-mono font-bold uppercase tracking-[0.12em] shrink-0"
                >
                  Admin →
                </Link>
              )}

              <span className="hidden xl:inline font-mono text-[10px] uppercase tracking-[0.12em] text-white/35 shrink-0">
                ESC
              </span>
            </div>
          </div>

          {/* ── ROW 2: BALANCED MULTI-COLUMN ARCHITECTURAL DIRECTORY GRID ── */}
          <nav
            aria-label="All student routes"
            data-lenis-prevent
            className="relative z-10 flex-1 min-h-0 overflow-y-auto minimal-scroll"
          >
            {drawerGroups.length === 0 ? (
              <div className="py-16 px-6 text-center">
                <p className="font-mono text-xs uppercase tracking-[0.14em] text-white/45">
                  No pages match &ldquo;{menuQuery}&rdquo;
                </p>
                <button
                  type="button"
                  onClick={() => setMenuQuery("")}
                  className="mt-3 px-3.5 py-1.5 border border-white/25 font-mono text-[10px] uppercase tracking-[0.12em] text-white hover:border-[#F02B42] cursor-pointer"
                >
                  Reset Filter
                </button>
              </div>
            ) : (
              <div
                className={`grid grid-cols-1 sm:grid-cols-2 ${
                  drawerGroups.length >= 4
                    ? "xl:grid-cols-4"
                    : drawerGroups.length === 3
                      ? "xl:grid-cols-3"
                      : "xl:grid-cols-2"
                } divide-y sm:divide-y-0 border-b border-white/[0.08]`}
              >
                {drawerGroups.map((grp, grpIdx) => (
                  <div
                    key={grp.tag}
                    className={`flex flex-col border-white/[0.08] ${
                      grpIdx > 0 ? "xl:border-l" : ""
                    } ${grpIdx % 2 === 1 ? "sm:border-l xl:border-l" : ""} ${
                      grpIdx >= 2 ? "sm:border-t xl:border-t-0" : ""
                    }`}
                  >
                    {/* Column Header with Signal Top Strip */}
                    <div
                      className="px-5 py-3.5 border-b border-white/[0.08] bg-white/[0.02] flex items-center justify-between gap-2"
                      style={{ borderTopWidth: 2, borderTopColor: grp.accent }}
                    >
                      <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/80">
                        {grp.tag}
                      </span>
                      <span className="font-mono text-[10px] text-white/35">
                        {grp.items.length}
                      </span>
                    </div>

                    {/* Tight Scannable Route List */}
                    <div className="divide-y divide-white/[0.06] flex-1">
                      {grp.items.map((item) => {
                        const active =
                          item.href === "/dashboard"
                            ? pathname === "/dashboard"
                            : pathname === item.href || pathname.startsWith(`${item.href}/`);
                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            onClick={() => {
                              setMenuOpen(false);
                              setMenuQuery("");
                            }}
                            onMouseEnter={() => prefetchRoute(item.href)}
                            data-cursor="link"
                            className={`group flex items-center justify-between gap-3 px-5 py-3 transition-colors ${
                              active
                                ? "bg-[#F02B42] text-white"
                                : "hover:bg-white/[0.05] text-white"
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`font-mono text-[10px] tabular-nums shrink-0 ${
                                    active ? "text-white/85" : "text-white/35 group-hover:text-[#F02B42]"
                                  }`}
                                >
                                  {item.num}
                                </span>
                                <span className="text-[13px] font-semibold tracking-[-0.015em] truncate">
                                  {item.display}
                                </span>
                              </div>
                              <p
                                className={`text-[11px] mt-0.5 pl-6 truncate ${
                                  active ? "text-white/85" : "text-white/45"
                                }`}
                              >
                                {item.desc}
                              </p>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {item.badge != null && item.badge > 0 && (
                                <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-white text-black leading-none">
                                  {item.badge > 9 ? "9+" : item.badge}
                                </span>
                              )}
                              <span
                                aria-hidden="true"
                                className={`text-xs transition-transform duration-200 ${
                                  active
                                    ? "text-white translate-x-0"
                                    : "text-white/25 group-hover:text-white group-hover:translate-x-0.5"
                                }`}
                              >
                                →
                              </span>
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </nav>

          {/* ── ROW 3: GROUNDED ARCHITECTURAL FOOTER BAR ── */}
          <div className="relative z-10 shrink-0 bg-[#0C0C0C] border-t border-white/[0.1] px-5 sm:px-7 py-3.5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <div className="flex items-center gap-4">
                {[
                  { label: "HOME", href: "/" },
                  { label: "EVENTS", href: "/events" },
                  { label: "BLOG", href: "/blog" },
                  { label: "ALUMNI", href: "/alumni-network" },
                ].map((pub) => (
                  <Link
                    key={pub.href}
                    href={pub.href}
                    onClick={() => {
                      setMenuOpen(false);
                      setMenuQuery("");
                    }}
                    className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-white/55 hover:text-[#F02B42] transition-colors inline-flex items-center gap-1"
                  >
                    <span>{pub.label}</span>
                    <span aria-hidden="true">↗</span>
                  </Link>
                ))}
              </div>

              {allSessions.length > 1 && (
                <div className="flex items-center gap-1.5 pl-0 sm:pl-4 sm:border-l border-white/15">
                  <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-white/35 mr-1">
                    SESSION
                  </span>
                  {allSessions.slice(0, 3).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => switchSession(s.id)}
                      className={`px-2 py-0.5 text-[10px] font-mono border transition-colors cursor-pointer ${
                        currentSession?.id === s.id
                          ? "bg-white text-black border-white font-bold"
                          : "border-white/20 text-white/60 hover:border-white"
                      }`}
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setMenuQuery("");
                setShowSignOutConfirm(true);
              }}
              data-cursor="button"
              className="nd-roll-trigger inline-flex items-center gap-2.5 bg-white text-black px-4 py-2 hover:bg-[#F02B42] hover:text-white transition-colors duration-300 cursor-pointer"
            >
              <RollingText text="SIGN OUT" className="nd-label text-[10px]" />
              <span aria-hidden="true" className="text-xs leading-none">
                →
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Workspace */}
      <main id="main-content" className="relative pt-11 min-h-screen bg-[#F2F2F2]">
        <UrgentBar />
        <div className="relative z-10">{children}</div>
      </main>

      <SignOutConfirmModal
        isOpen={showSignOutConfirm}
        onClose={() => setShowSignOutConfirm(false)}
        onConfirm={handleConfirmSignOut}
        isLoading={signingOut}
      />
      <FloatingMessagesWidget />
    </div>
  );
}
