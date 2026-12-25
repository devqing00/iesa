"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { usePermissions } from "@/context/PermissionsContext";
import { getApiUrl } from "@/lib/api";
import { hasAdminAccess, isAlumni, isExternalStudent } from "@/lib/studentAccess";
import { getEcosystemFromPath } from "./EcosystemRouteTransition";
import { GearSpinner } from "./GearSpinner";

interface PaletteItem {
  id: string;
  label: string;
  sub: string;
  category: string;
  href?: string;
  onSelect?: () => void;
}

function CommandPaletteInner() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, getAccessToken, signOut } = useAuth();
  const { permissions, hasPermission, hasAnyPermission } = usePermissions();
  const ecosystem = getEcosystemFromPath(pathname);
  const inputRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [alumniHits, setAlumniHits] = useState<
    { id: string; firstName: string; lastName: string; currentRole?: string; currentCompany?: string; graduationYear?: number }[]
  >([]);
  const [studentSearchHits, setStudentSearchHits] = useState<
    { id: string; title: string; snippet?: string; type: string; link: string }[]
  >([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => {
          const next = !prev;
          if (next) {
            setQuery("");
            setActiveIndex(0);
            setAlumniHits([]);
            setStudentSearchHits([]);
          }
          return next;
        });
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    };
    const onCustomOpen = () => {
      setQuery("");
      setActiveIndex(0);
      setAlumniHits([]);
      setStudentSearchHits([]);
      setOpen(true);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("iesaui:open-command-palette", onCustomOpen);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("iesaui:open-command-palette", onCustomOpen);
    };
  }, []);

  useEffect(() => {
    if (open) {
      const id = window.setTimeout(() => inputRef.current?.focus(), 40);
      return () => window.clearTimeout(id);
    }
  }, [open]);

  // Live quick lookup (alumni directory + student global search) when signed in and query has 2+ chars
  useEffect(() => {
    if (!open || !user?.id || query.trim().length < 2) {
      setAlumniHits([]);
      setStudentSearchHits([]);
      setSearching(false);
      return;
    }
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const token = await getAccessToken();
        if (!token) return;
        const qEncoded = encodeURIComponent(query.trim());
        const isStudent = !isAlumni(user.currentLevel);
        const [dirRes, searchRes] = await Promise.all([
          fetch(getApiUrl(`/api/v1/alumni/directory?search=${qEncoded}`), {
            headers: { Authorization: `Bearer ${token}` },
          }),
          isStudent
            ? fetch(getApiUrl(`/api/v1/search?q=${qEncoded}&limit=6`), {
                headers: { Authorization: `Bearer ${token}` },
              })
            : Promise.resolve(null),
        ]);
        if (dirRes.ok) {
          const data = await dirRes.json();
          setAlumniHits(Array.isArray(data) ? data.slice(0, 4) : []);
        }
        if (searchRes && searchRes.ok) {
          const sData = await searchRes.json();
          const r = sData?.results || {};
          const flat = [
            ...(r.announcements || []),
            ...(r.events || []),
            ...(r.resources || []),
            ...(r.notifications || []),
          ];
          setStudentSearchHits(flat.slice(0, 5));
        } else if (!isStudent) {
          setStudentSearchHits([]);
        }
      } catch {
        // non-critical
      } finally {
        setSearching(false);
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [open, user?.id, user?.currentLevel, query, getAccessToken]);

  const baseItems: PaletteItem[] = useMemo(() => {
    const items: PaletteItem[] = [];
    const userIsAlumni = isAlumni(user?.currentLevel);
    const userIsOps = hasAdminAccess(user?.role, permissions);

    if (userIsAlumni) {
      items.push(
        { id: "al-home", label: "Alumni Home", sub: "Desk overview, offers, and chapter support ledger", category: "ALUMNI", href: "/alumni/dashboard" },
        { id: "al-dir", label: "Alumni Directory", sub: "Search fellow graduates by class set, sector, or city", category: "ALUMNI", href: "/alumni/directory" },
        { id: "al-jobs", label: "Jobs & Openings", sub: "Post, edit, or review student SIWES & job roles", category: "ALUMNI", href: "/alumni/opportunities" },
        { id: "al-chat", label: "Profile, Booking & Messages", sub: "Cal.com link, verification, student requests & portal chat", category: "ALUMNI", href: "/alumni/mentorship" },
        { id: "al-sup", label: "Support & Chapter Donations", sub: "Back chapter causes, log bank transfer, download receipts", category: "ALUMNI", href: "/alumni/dashboard#support" },
      );
    }

    if (user && !userIsAlumni) {
      const external = isExternalStudent(user.department, user.isExternalStudent);
      if (external) {
        items.push(
          { id: "st-home", label: "Student Dashboard", sub: "Announcements, quick guides & overview", category: "STUDENT", href: "/dashboard" },
          { id: "st-ann", label: "Announcements", sub: "Department notices & broadcasts", category: "STUDENT", href: "/dashboard/announcements" },
          { id: "st-iepod", label: "IEPOD Hub", sub: "Industrial Engineering orientation quizzes & teams", category: "STUDENT", href: "/dashboard/iepod" },
          { id: "st-growth", label: "Growth Hub", sub: "CGPA calculator, planner, flashcards & timer", category: "STUDENT", href: "/dashboard/growth" },
          { id: "st-prof", label: "My Profile & Verification", sub: "Email verification, matric & notification settings", category: "STUDENT", href: "/dashboard/profile" },
          { id: "st-set", label: "Settings", sub: "Notification channels & security", category: "STUDENT", href: "/dashboard/settings" },
        );
      } else {
        items.push(
          { id: "st-home", label: "Student Dashboard", sub: "Classes, quick tools, announcements & growth", category: "STUDENT", href: "/dashboard" },
          { id: "st-tt", label: "Course Timetable", sub: "Weekly lectures, live status & exam timetable", category: "STUDENT", href: "/dashboard/timetable" },
          { id: "st-res", label: "Academic Resources & Past Questions", sub: "Slides, notes, Drive files & course materials", category: "STUDENT", href: "/dashboard/resources" },
          { id: "st-pay", label: "Payments & Receipts", sub: "Department dues, bank transfers & PDF receipts", category: "STUDENT", href: "/dashboard/payments" },
          { id: "st-al", label: "Industry Mentors & Openings", sub: "Alumni jobs, referral pitches, saved alerts & chats", category: "STUDENT", href: "/dashboard/alumni" },
          { id: "st-msg", label: "Messages", sub: "Direct portal conversations with peers & alumni mentors", category: "STUDENT", href: "/dashboard/messages" },
          { id: "st-grw", label: "Growth Hub (CGPA, Study Groups, Timer)", sub: "CGPA calculator, Pomodoro timer, habits & study groups", category: "STUDENT", href: "/dashboard/growth" },
          { id: "st-sg", label: "Study Groups", sub: "Join peer study sessions & course groups", category: "STUDENT", href: "/dashboard/growth/study-groups" },
          { id: "st-cgpa", label: "CGPA Calculator", sub: "Track semester GPA & degree trajectory", category: "STUDENT", href: "/dashboard/growth/cgpa" },
          { id: "st-iepod", label: "IEPOD Hub", sub: "Orientation quizzes, niche audit & teams", category: "STUDENT", href: "/dashboard/iepod" },
          { id: "st-timp", label: "TIMP Peer Mentorship", sub: "200L–500L technical & industrial peer pairing", category: "STUDENT", href: "/dashboard/timp" },
          { id: "st-ev", label: "Department Events & Tickets", sub: "RSVP for chapter events & access QR passes", category: "STUDENT", href: "/dashboard/events" },
          { id: "st-ai", label: "IESA AI Assistant", sub: "Ask about dues, courses, timetable, or tools", category: "STUDENT", href: "/dashboard/iesa-ai" },
          { id: "st-prof", label: "My Profile & Verification", sub: "Email verification, matric & academic profile", category: "STUDENT", href: "/dashboard/profile" },
          { id: "st-set", label: "Settings", sub: "Notifications, channels, privacy & password", category: "STUDENT", href: "/dashboard/settings" },
        );
      }
    }

    if (userIsOps) {
      const adminItems: PaletteItem[] = [
        { id: "ad-dash", label: "Admin Console", sub: "Overview of registrations, dues, and activity", category: "ADMIN", href: "/admin/dashboard" },
        { id: "ad-an", label: "Analytics", sub: "Growth, finance, engagement, programs & risk", category: "ADMIN", href: "/admin/analytics" },
      ];
      if (hasPermission("user:view_all")) {
        adminItems.push(
          { id: "ad-usr", label: "Users Directory", sub: "Accounts, roles & academic profiles", category: "ADMIN", href: "/admin/users" },
          { id: "ad-bday", label: "Birthdays Ledger", sub: "Upcoming and monthly member birthdays", category: "ADMIN", href: "/admin/users/birthdays" },
        );
      }
      if (hasPermission("session:view")) {
        adminItems.push({ id: "ad-ses", label: "Academic Sessions", sub: "Semesters, rollover & academic calendar", category: "ADMIN", href: "/admin/sessions" });
      }
      if (hasPermission("enrollment:view")) {
        adminItems.push({ id: "ad-enr", label: "Enrollments", sub: "Active session student rosters", category: "ADMIN", href: "/admin/enrollments" });
      }
      if (hasPermission("role:view")) {
        adminItems.push({ id: "ad-rol", label: "Roles & Permissions", sub: "Executive positions & permissions", category: "ADMIN", href: "/admin/roles" });
      }
      if (hasAnyPermission(["payment:view_all", "payment:create", "payment:edit", "payment:approve", "bank_transfer:review"])) {
        adminItems.push({ id: "ad-pay", label: "Payments & Transfers", sub: "Dues, bank transfers & verification", category: "ADMIN", href: "/admin/payments" });
      }
      if (hasPermission("payment:view_all")) {
        adminItems.push({ id: "ad-trs", label: "Treasury & Forecast", sub: "Expenses, cashflow & net balance", category: "ADMIN", href: "/admin/treasury" });
      }
      if (hasAnyPermission(["announcement:create", "announcement:edit", "announcement:view"])) {
        adminItems.push({ id: "ad-ann", label: "Announcements Admin", sub: "Broadcasts, schedules & email blasts", category: "ADMIN", href: "/admin/announcements" });
      }
      if (hasPermission("campaign:manage")) {
        adminItems.push({ id: "ad-cmp", label: "Automated Campaigns", sub: "Scheduled reminders & outreach drips", category: "ADMIN", href: "/admin/campaigns" });
      }
      if (hasAnyPermission(["event:create", "event:edit", "event:view", "event:manage"])) {
        adminItems.push({ id: "ad-ev", label: "Events Admin", sub: "Check-in, attendance & event setup", category: "ADMIN", href: "/admin/events" });
      }
      if (hasAnyPermission(["messages:manage", "contact:view", "contact:manage"])) {
        adminItems.push({ id: "ad-msg", label: "Contact Inbox", sub: "Visitor inquiries & email replies", category: "ADMIN", href: "/admin/messages" });
      }
      if (hasAnyPermission(["messages:manage", "message:moderate"])) {
        adminItems.push({ id: "ad-mod", label: "Moderation Desk", sub: "DM reports, warnings & user mutes", category: "ADMIN", href: "/admin/moderation" });
      }
      if (hasAnyPermission(["resource:view", "resource:approve", "resource:create"])) {
        adminItems.push({ id: "ad-res", label: "Resources Vault Admin", sub: "Review & approve uploaded materials", category: "ADMIN", href: "/admin/resources" });
      }
      if (hasAnyPermission(["timetable:create", "timetable:edit", "timetable:view"])) {
        adminItems.push({ id: "ad-tt", label: "Timetable Admin", sub: "Class sessions & exam schedules", category: "ADMIN", href: "/admin/timetable" });
      }
      if (hasAnyPermission(["team:review", "team:manage"])) {
        adminItems.push({ id: "ad-tm", label: "Teams & Applications", sub: "Unit rosters, settings & applications", category: "ADMIN", href: "/admin/teams" });
      }
      if (hasAnyPermission(["user:view_all", "event:create", "announcement:create", "session:view", "payment:view_all", "bank_transfer:review"])) {
        adminItems.push({ id: "ad-al", label: "Alumni Desk Admin", sub: "Verifications, donations & chapter causes", category: "ADMIN", href: "/admin/alumni" });
      }
      if (hasAnyPermission(["iepod:manage", "iepod:view"])) {
        adminItems.push({ id: "ad-iep", label: "IEPOD Manage", sub: "Societies, quizzes & registrations", category: "ADMIN", href: "/dashboard/iepod/manage" });
      }
      if (hasAnyPermission(["timp:manage", "timp:view"])) {
        adminItems.push({ id: "ad-tmp", label: "TIMP Manage", sub: "Mentor intake, pairing & feedback", category: "ADMIN", href: "/dashboard/timp/manage" });
      }
      if (hasAnyPermission(["audit:view", "audit:export"])) {
        adminItems.push({ id: "ad-aud", label: "Audit Logs", sub: "Record of admin changes and actions", category: "ADMIN", href: "/admin/audit-logs" });
      }
      if (hasPermission("system:health")) {
        adminItems.push({ id: "ad-hlt", label: "System Health", sub: "Server status, storage, and background jobs", category: "ADMIN", href: "/admin/health" });
      }
      items.push(...adminItems);
    }

    items.push(
      { id: "pub-home", label: "Homepage (iesaui®)", sub: "Public showcase & systems manifesto", category: "PUBLIC", href: "/" },
      { id: "pub-al", label: "Public Alumni Showcase", sub: "Explore graduate voices, sectors & open partnerships", category: "PUBLIC", href: "/alumni-network" },
      { id: "pub-ev", label: "Events Calendar", sub: "Upcoming workshops, industrial visits & chapter events", category: "PUBLIC", href: "/events" },
      { id: "pub-blog", label: "Editorial & Blog", sub: "Stories from UI Industrial Engineering", category: "PUBLIC", href: "/blog" },
      { id: "pub-contact", label: "Contact / Partner Desk", sub: "Reach the executive council or hire UI IPE talent", category: "PUBLIC", href: "/contact" },
    );

    if (!user) {
      items.push(
        { id: "auth-in", label: "Sign In", sub: "Access your Student, Alumni, or Admin portal", category: "ACCOUNT", href: "/login" },
        { id: "auth-reg-al", label: "Register as UI IPE Alumnus", sub: "Create an alumni profile (any graduating set)", category: "ACCOUNT", href: "/register?track=alumni" },
        { id: "auth-reg-st", label: "Register as Student", sub: "100L–500L undergraduate onboarding", category: "ACCOUNT", href: "/register" },
      );
    } else {
      items.push({
        id: "auth-out",
        label: "Sign Out",
        sub: `Signed in as ${user.email}`,
        category: "ACCOUNT",
        onSelect: () => {
          setOpen(false);
          void signOut();
        },
      });
    }

    return items;
  }, [user, signOut, permissions, hasPermission, hasAnyPermission]);

  const combinedItems: PaletteItem[] = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filteredNav = q
      ? baseItems.filter((it) => `${it.label} ${it.sub} ${it.category}`.toLowerCase().includes(q))
      : baseItems;

    const directoryDestination = isAlumni(user?.currentLevel) ? "/alumni/directory" : "/dashboard/alumni";
    const dynamicAlumni: PaletteItem[] =
      q.length >= 2
        ? alumniHits.map((a) => ({
            id: `hit-${a.id}`,
            label: `${a.firstName} ${a.lastName}${a.graduationYear ? ` ('${String(a.graduationYear).slice(-2)})` : ""}`,
            sub: [a.currentRole, a.currentCompany].filter(Boolean).join(" · ") || "Verified Alumnus",
            category: "GRADUATE MATCH",
            href: directoryDestination,
          }))
        : [];

    const dynamicContent: PaletteItem[] =
      q.length >= 2
        ? studentSearchHits.map((s) => ({
            id: `sr-${s.type}-${s.id}`,
            label: s.title,
            sub: s.snippet || `${s.type} match`,
            category: s.type.toUpperCase(),
            href: s.link,
          }))
        : [];

    return [...dynamicContent, ...dynamicAlumni, ...filteredNav].slice(0, 14);
  }, [baseItems, alumniHits, studentSearchHits, query, user?.currentLevel]);

  const executeItem = (item: PaletteItem) => {
    setOpen(false);
    if (item.onSelect) {
      item.onSelect();
      return;
    }
    if (item.href) {
      if (item.href.includes("#")) {
        window.location.href = item.href;
      } else {
        router.push(item.href);
      }
    }
  };

  if (!open) return null;

  const isSharpSystem = true;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onClick={() => setOpen(false)}
      className="fixed inset-0 z-[10005] flex items-start justify-center pt-[10vh] px-4 bg-black/65 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={
          isSharpSystem
            ? "w-full max-w-2xl nd-modal-in bg-[#090909] text-white border-2 border-white/25 shadow-[0_28px_90px_rgba(0,0,0,0.8)] overflow-hidden"
            : "w-full max-w-2xl nd-modal-in bg-snow text-navy border-[3px] border-navy rounded-3xl shadow-[8px_8px_0_0_#000] overflow-hidden"
        }
      >
        <div
          className={
            isSharpSystem
              ? "flex items-center gap-3 px-5 py-4 border-b border-white/15 bg-[#070707]"
              : "flex items-center gap-3 px-5 py-4 border-b-[3px] border-navy bg-ghost"
          }
        >
          <span
            className={
              isSharpSystem
                ? "px-2 py-0.5 bg-[#F02B42] text-white font-mono text-[10px] font-bold uppercase"
                : "px-2.5 py-1 rounded-lg bg-navy text-lime font-mono text-[10px] font-bold uppercase"
            }
          >
            {ecosystem.toUpperCase()}
          </span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIndex((i) => Math.min(combinedItems.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIndex((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter" && combinedItems[activeIndex]) {
                e.preventDefault();
                executeItem(combinedItems[activeIndex]);
              }
            }}
            placeholder={
              user
                ? "Jump to page, open ledger, or search verified alumni..."
                : "Jump to a public page, alumni showcase, or sign in..."
            }
            className={
              isSharpSystem
                ? "flex-1 bg-transparent text-sm text-white placeholder:text-white/40 focus:outline-none"
                : "flex-1 bg-transparent text-sm font-bold text-navy placeholder:text-slate focus:outline-none"
            }
          />
          {searching && <GearSpinner size={16} className="shrink-0 opacity-75" label="Searching" />}
          <kbd
            className={
              isSharpSystem
                ? "px-2 py-0.5 border border-white/25 font-mono text-[10px] text-white/55"
                : "px-2 py-0.5 border-2 border-navy/25 rounded-lg font-mono text-[10px] text-slate"
            }
          >
            ESC
          </kbd>
        </div>

        <div className="max-h-[56vh] overflow-y-auto divide-y divide-current/10">
          {combinedItems.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs opacity-60">
              No matching commands or alumni results.
            </div>
          ) : (
            combinedItems.map((item, idx) => {
              const selected = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => executeItem(item)}
                  className={
                    isSharpSystem
                      ? `w-full px-5 py-3.5 text-left flex items-center justify-between gap-4 transition-colors ${
                          selected ? "bg-[#F02B42] text-white" : "hover:bg-white/[0.05] text-white"
                        }`
                      : `w-full px-5 py-3.5 text-left flex items-center justify-between gap-4 transition-colors ${
                          selected
                            ? ecosystem === "admin"
                              ? "bg-navy text-lime"
                              : "bg-lime text-navy"
                            : "hover:bg-ghost text-navy"
                        }`
                  }
                >
                  <div className="min-w-0">
                    <p className="font-bold text-sm truncate">{item.label}</p>
                    <p
                      className={`text-xs truncate ${
                        selected ? "opacity-90" : "opacity-60"
                      }`}
                    >
                      {item.sub}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] font-bold uppercase opacity-70">
                    {item.category}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div
          className={
            isSharpSystem
              ? "px-5 py-2.5 border-t border-white/15 bg-[#070707] flex items-center justify-between font-mono text-[10px] text-white/45"
              : "px-5 py-2.5 border-t-2 border-navy/15 bg-ghost flex items-center justify-between font-mono text-[10px] text-slate"
          }
        >
          <span>↑↓ NAVIGATE · ↵ OPEN</span>
          <span>CTRL / CMD + K</span>
        </div>
      </div>
    </div>
  );
}

export default function CommandPalette() {
  return (
    <Suspense fallback={null}>
      <CommandPaletteInner />
    </Suspense>
  );
}
