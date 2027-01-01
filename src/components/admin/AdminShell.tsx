"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  Activity,
  ArrowUp,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Briefcase,
  Cake,
  Calendar,
  CalendarClock,
  ChevronDown,
  Clock,
  CreditCard,
  FileSearch,
  Globe,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Mail,
  Megaphone,
  Menu,
  MessageSquareWarning,
  Search,
  Shield,
  Sparkles,
  UserCheck,
  Users,
  UsersRound,
  Wallet,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { usePermissions } from "@/context/PermissionsContext";
import { useSession } from "@/context/SessionContext";
import { useDM } from "@/context/DMContext";
import { useScrollLock } from "@/hooks/useScrollLock";
import { prefetchRoute } from "@/hooks/useData";
import { resolveProfileImageUrl } from "@/lib/profileImage";
import { isAlumni } from "@/lib/studentAccess";
import NotificationBell from "@/components/dashboard/NotificationBell";
import FestiveLogoTag from "@/components/ui/FestiveLogoTag";
import FloatingMessagesWidget from "@/components/dashboard/FloatingMessagesWidget";
import UrgentBar from "@/components/dashboard/UrgentBar";
import SignOutConfirmModal from "@/components/ui/SignOutConfirmModal";
import {
  NeidenCursor,
  SmoothScrollController,
} from "@/components/landing/MotionPrimitives";
import {
  TACTILE_CRIMSON,
  TACTILE_GHOST,
} from "@/components/student/StudentPrimitives";
import "@/styles/neiden.css";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  anyPermission?: string[];
  badgeKey?: "notif" | "dm";
}

interface NavGroup {
  id: string;
  label: string;
  defaultOpen: boolean;
  items: NavItem[];
}

const ADMIN_NAV_GROUPS: NavGroup[] = [
  {
    id: "command",
    label: "COMMAND",
    defaultOpen: true,
    items: [
      { href: "/admin/dashboard", label: "Overview", icon: LayoutDashboard },
      { href: "/admin/analytics", label: "Analytics", icon: BarChart3, anyPermission: ["admin:dashboard"] },
      { href: "/admin/users", label: "Users", icon: Users, anyPermission: ["user:view_all"] },
      { href: "/admin/users/birthdays", label: "Birthdays", icon: Cake, anyPermission: ["user:view_all"] },
      { href: "/admin/sessions", label: "Sessions", icon: Calendar, anyPermission: ["session:view"] },
      { href: "/admin/enrollments", label: "Enrollments", icon: UserCheck, anyPermission: ["enrollment:view"] },
      { href: "/admin/roles", label: "Roles", icon: Shield, anyPermission: ["role:view"] },
    ],
  },
  {
    id: "finance",
    label: "FINANCE & COMMS",
    defaultOpen: true,
    items: [
      {
        href: "/admin/payments",
        label: "Payments",
        icon: CreditCard,
        anyPermission: [
          "payment:view_all",
          "payment:create",
          "payment:edit",
          "payment:delete",
          "payment:approve",
          "bank_transfer:review",
          "bank_transfer:manage_accounts",
        ],
      },
      { href: "/admin/treasury", label: "Treasury", icon: Wallet, anyPermission: ["payment:view_all"] },
      {
        href: "/admin/announcements",
        label: "Announcements",
        icon: Megaphone,
        anyPermission: ["announcement:create", "announcement:edit", "announcement:view"],
        badgeKey: "notif",
      },
      { href: "/admin/campaigns", label: "Campaigns", icon: Sparkles, anyPermission: ["campaign:manage"] },
      {
        href: "/admin/events",
        label: "Events",
        icon: CalendarClock,
        anyPermission: ["event:create", "event:edit", "event:view", "event:manage"],
      },
      {
        href: "/admin/messages",
        label: "Messages",
        icon: Mail,
        anyPermission: ["messages:manage", "contact:view", "contact:manage"],
        badgeKey: "dm",
      },
      {
        href: "/admin/moderation",
        label: "Moderation",
        icon: MessageSquareWarning,
        anyPermission: ["messages:manage", "message:moderate"],
      },
    ],
  },
  {
    id: "academics",
    label: "ACADEMICS & UNITS",
    defaultOpen: false,
    items: [
      {
        href: "/admin/resources",
        label: "Resources",
        icon: BookOpen,
        anyPermission: ["resource:view", "resource:approve", "resource:create"],
      },
      {
        href: "/admin/timetable",
        label: "Timetable",
        icon: Clock,
        anyPermission: ["timetable:create", "timetable:edit", "timetable:view"],
      },
      { href: "/admin/teams", label: "Teams & Apps", icon: UsersRound, anyPermission: ["team:review", "team:manage"] },
      {
        href: "/admin/placements",
        label: "IT Directory",
        icon: Briefcase,
        anyPermission: ["resource:approve", "user:view_all", "team:manage", "admin:dashboard"],
      },
      {
        href: "/admin/alumni",
        label: "Alumni Desk",
        icon: GraduationCap,
        anyPermission: [
          "user:view_all",
          "event:create",
          "announcement:create",
          "session:view",
          "payment:view_all",
          "bank_transfer:review",
        ],
      },
    ],
  },
  {
    id: "system",
    label: "SYSTEM",
    defaultOpen: false,
    items: [
      { href: "/admin/audit-logs", label: "Audit Logs", icon: FileSearch, anyPermission: ["audit:view", "audit:export"] },
      { href: "/admin/health", label: "System Health", icon: Activity, anyPermission: ["system:health"] },
    ],
  },
];

const PORTAL_SHORTCUTS = [
  { label: "Student Portal", href: "/dashboard" },
  { label: "Live Site", href: "/" },
  { label: "Events", href: "/events" },
  { label: "Blog", href: "/blog" },
  { label: "Alumni Network", href: "/alumni-network" },
] as const;

const SECTION_LABELS: Record<string, string> = {
  "/admin/dashboard": "OVERVIEW",
  "/admin/analytics": "ANALYTICS",
  "/admin/users/birthdays": "BIRTHDAYS",
  "/admin/users": "USERS",
  "/admin/sessions": "SESSIONS",
  "/admin/enrollments": "ENROLLMENTS",
  "/admin/roles/audit": "ROLE AUDIT",
  "/admin/roles": "ROLES",
  "/admin/payments": "PAYMENTS",
  "/admin/treasury": "TREASURY",
  "/admin/announcements": "ANNOUNCEMENTS",
  "/admin/campaigns": "CAMPAIGNS",
  "/admin/events": "EVENTS",
  "/admin/messages": "MESSAGES",
  "/admin/moderation": "MODERATION",
  "/admin/resources": "RESOURCES",
  "/admin/timetable": "TIMETABLE",
  "/admin/teams": "TEAMS",
  "/admin/applications": "APPLICATIONS",
  "/admin/alumni": "ALUMNI DESK",
  "/admin/audit-logs": "AUDIT LOGS",
  "/admin/health": "SYSTEM HEALTH",
};

function getSectionLabel(pathname: string): string {
  const match = Object.keys(SECTION_LABELS)
    .sort((a, b) => b.length - a.length)
    .find((key) => pathname === key || pathname.startsWith(`${key}/`));
  return match ? SECTION_LABELS[match] : "CONSOLE";
}

const AdminWatClock = React.memo(function AdminWatClock({
  className = "",
}: {
  className?: string;
}) {
  const [clock, setClock] = useState("WAT · UTC+1");

  useEffect(() => {
    const update = () => {
      try {
        const formatted = new Intl.DateTimeFormat("en-GB", {
          timeZone: "Africa/Lagos",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: false,
        }).format(new Date());
        setClock(`${formatted} WAT`);
      } catch {
        setClock("WAT · UTC+1");
      }
    };
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, []);

  return <span className={className}>{clock}</span>;
});

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/admin/dashboard";
  const { userProfile, signOut } = useAuth();
  const { hasPermission } = usePermissions();
  const { currentSession, allSessions, switchSession, isLoading: sessionLoading } = useSession();
  const { totalUnread } = useDM();

  const [notifUnread, setNotifUnread] = useState(0);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [portalsOpen, setPortalsOpen] = useState(false);
  const [sessionMenuOpen, setSessionMenuOpen] = useState(false);
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [manualGroups, setManualGroups] = useState<Record<string, boolean>>({});
  const sessionRef = useRef<HTMLDivElement>(null);

  const activeSession = allSessions.find((s) => s.isActive) ?? currentSession;
  const profileImageUrl = resolveProfileImageUrl(userProfile);

  useScrollLock(mobileOpen);

  useEffect(() => {
    const onScroll = () => {
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      setScrollProgress(max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, [pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileOpen(false);
        setSessionMenuOpen(false);
      }
    };
    const onDocDown = (e: MouseEvent) => {
      if (sessionRef.current && !sessionRef.current.contains(e.target as Node)) {
        setSessionMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDocDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDocDown);
    };
  }, []);

  const visibleGroups = useMemo(
    () =>
      ADMIN_NAV_GROUPS.map((group) => ({
        ...group,
        items: group.items.filter(
          (item) => !item.anyPermission || item.anyPermission.some((p) => hasPermission(p)),
        ),
      })).filter((group) => group.items.length > 0),
    [hasPermission],
  );

  const isRouteActive = (href: string) => {
    if (href === "/admin/dashboard") return pathname === "/admin/dashboard" || pathname === "/admin";
    if (href === "/admin/users") return pathname === "/admin/users";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const isGroupExpanded = (group: NavGroup) => {
    if (Object.prototype.hasOwnProperty.call(manualGroups, group.id)) {
      return manualGroups[group.id];
    }
    const containsActive = group.items.some((item) => isRouteActive(item.href));
    return group.defaultOpen || containsActive;
  };

  const toggleGroup = (groupId: string, currentlyOpen: boolean) => {
    setManualGroups((prev) => ({ ...prev, [groupId]: !currentlyOpen }));
  };

  const handleConfirmSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
      setShowSignOutConfirm(false);
    }
  };

  const initials = `${userProfile?.firstName?.charAt(0) ?? "A"}${
    userProfile?.lastName?.charAt(0) ?? ""
  }`.toUpperCase();

  const roleBadge = (userProfile?.role || "admin").replace(/_/g, " ").toUpperCase();
  const currentSectionLabel = getSectionLabel(pathname);

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between gap-4 p-4 text-white">
      <div className="flex flex-col gap-4">
        {/* Brand Header */}
        <div className="flex items-center justify-between gap-3 border-b border-dashed border-white/15 pb-3.5">
          <Link
            href="/admin/dashboard"
            onClick={() => setMobileOpen(false)}
            className="inline-flex items-center gap-2.5 group focus-visible:outline-none"
          >
            <span className="relative h-7 w-7 shrink-0 flex items-center justify-center">
              <Image
                unoptimized
                src="/assets/images/logo.png"
                alt="IESA Logo"
                width={26}
                height={26}
                className="object-contain"
              />
            </span>
            <div className="flex flex-col">
              <div className="flex items-center gap-1.5">
                <span className="nd-font-sans text-[19px] font-semibold leading-none tracking-[-0.05em] text-white">
                  iesaui<sup className="text-[10px] font-medium ml-0.5">®</sup>
                </span>
                <FestiveLogoTag variant="dark" compact />
              </div>
              <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-[#F02B42] mt-0.5">
                ADMIN CONSOLE
              </span>
            </div>
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="inline-flex lg:hidden h-8 w-8 items-center justify-center border border-white/20 text-white hover:border-[#F02B42] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Groups */}
        <nav aria-label="Admin Navigation" className="flex flex-col gap-3">
          {visibleGroups.map((group, groupIdx) => {
            const expanded = isGroupExpanded(group);
            return (
              <div
                key={group.id}
                className={
                  groupIdx > 0 ? "border-t border-dashed border-white/12 pt-3" : ""
                }
              >
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id, expanded)}
                  aria-expanded={expanded}
                  className="w-full flex items-center justify-between px-2 pb-1.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/45 hover:text-white/80 transition-colors cursor-pointer"
                >
                  <span>{group.label}</span>
                  <ChevronDown
                    className={`h-3 w-3 transition-transform duration-200 ${
                      expanded ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {expanded && (
                  <div className="flex flex-col gap-0.5">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = isRouteActive(item.href);
                      const badge =
                        item.badgeKey === "notif"
                          ? notifUnread
                          : item.badgeKey === "dm"
                            ? totalUnread
                            : 0;
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={() => setMobileOpen(false)}
                          onMouseEnter={() => prefetchRoute(item.href)}
                          className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-[13px] font-medium transition-colors whitespace-nowrap ${
                            active
                              ? "bg-white text-[#070707] border-l-[3px] border-l-[#F02B42] font-semibold"
                              : "text-white/70 border-l-[3px] border-l-transparent hover:bg-white/[0.05] hover:text-white"
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <Icon
                              className={`h-4 w-4 shrink-0 ${
                                active ? "text-[#F02B42]" : "text-white/55"
                              }`}
                              strokeWidth={1.85}
                            />
                            <span className="truncate">{item.label}</span>
                          </span>
                          {badge > 0 && (
                            <span
                              className={`px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none tabular-nums ${
                                active
                                  ? "bg-[#F02B42] text-white"
                                  : "bg-[#F02B42]/20 text-[#F02B42]"
                              }`}
                            >
                              {badge > 9 ? "9+" : badge}
                            </span>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Collapsible Portals & Public Site Dropdown */}
        <div className="border-t border-dashed border-white/15 pt-3">
          <button
            type="button"
            onClick={() => setPortalsOpen((v) => !v)}
            aria-expanded={portalsOpen}
            className="flex w-full items-center justify-between px-3 py-2 text-white/75 hover:bg-white/[0.05] hover:text-white transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Globe className="h-4 w-4 shrink-0 text-[#3EA898]" strokeWidth={1.85} />
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em]">
                Portals &amp; Site
              </span>
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 text-white/50 transition-transform duration-200 ${
                portalsOpen ? "rotate-180 text-white" : ""
              }`}
            />
          </button>

          {portalsOpen && (
            <div className="mt-1 flex flex-col gap-0.5 pl-2">
              {PORTAL_SHORTCUTS.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  className="group flex items-center justify-between px-3 py-1.5 text-[12.5px] text-white/65 hover:bg-white/[0.05] hover:text-white transition-colors"
                >
                  <span>{link.label}</span>
                  <ArrowUpRight className="h-3.5 w-3.5 opacity-50 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" />
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Footer: WAT Clock + Identity Card */}
      <div className="border-t border-dashed border-white/15 pt-3 flex flex-col gap-2.5">
        <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.12em] text-white/45 tabular-nums">
          <span>LAGOS WAT</span>
          <AdminWatClock className="text-white/85" />
        </div>

        <div className="flex items-center gap-2.5 border border-white/10 bg-white/[0.04] p-2.5">
          <span className="relative h-8 w-8 shrink-0 bg-[#0B0B0B] border border-white/15 flex items-center justify-center text-[10px] font-bold text-white overflow-hidden">
            {profileImageUrl ? (
              <Image
                src={profileImageUrl}
                alt={userProfile?.firstName || "Admin"}
                width={32}
                height={32}
                className="w-full h-full object-cover"
              />
            ) : (
              initials
            )}
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[12.5px] font-semibold text-white">
              {userProfile?.firstName} {userProfile?.lastName}
            </div>
            <div className="truncate font-mono text-[9.5px] uppercase tracking-[0.1em] text-white/50">
              {roleBadge}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowSignOutConfirm(true)}
            title="Sign out"
            aria-label="Sign out of admin console"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center border border-white/15 bg-white/[0.04] text-white/70 transition-colors hover:bg-[#F02B42] hover:border-[#F02B42] hover:text-white cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="nd-root nd-admin-root nd-font-sans min-h-screen w-full bg-[#09090B] text-white overflow-x-clip selection:bg-[#F02B42] selection:text-white">
      <SmoothScrollController />
      <NeidenCursor />

      {/* Top Crimson Scroll Progress Hairline */}
      <div
        aria-hidden="true"
        className="fixed top-0 left-0 right-0 z-50 h-[2px] origin-left bg-[#F02B42] pointer-events-none transition-transform duration-75"
        style={{ transform: `scaleX(${scrollProgress})` }}
      />

      {/* Mobile Compact Top Bar */}
      <header className="lg:hidden sticky top-0 z-40 px-3 pt-3">
        <div className="bg-gradient-to-b from-[#1C1C20] to-[#0E0E11] border border-white/[0.12] px-4 py-2.5 flex items-center justify-between gap-3">
          <Link href="/admin/dashboard" className="flex items-center gap-2 shrink-0">
            <Image
              unoptimized
              src="/assets/images/logo.png"
              alt="IESA Logo"
              width={22}
              height={22}
              className="object-contain"
            />
            <span className="nd-font-sans text-[16px] font-semibold tracking-[-0.04em] text-white">
              iesaui<sup className="text-[9px] ml-0.5">®</sup>
            </span>
            <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-[#F02B42] border border-[#F02B42]/40 px-1.5 py-0.5">
              ADMIN
            </span>
            <FestiveLogoTag variant="dark" compact />
          </Link>

          <div className="flex items-center gap-2 shrink-0">
            <NotificationBell variant="dark" scope="admin" onUnreadCountChange={setNotifUnread} />
          {hasPermission("announcement:create") && (
            <Link
              href="/admin/announcements"
              className="hidden sm:inline-flex bg-[#F02B42] px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-white whitespace-nowrap"
            >
              + Broadcast
            </Link>
          )}
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open admin navigation"
              className="inline-flex h-8 w-8 items-center justify-center border border-white/20 text-white hover:border-[#F02B42] cursor-pointer"
            >
              <Menu className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Slide-In Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-black/75 backdrop-blur-sm p-3"
          onClick={() => setMobileOpen(false)}
        >
          <aside
            data-lenis-prevent
            onClick={(e) => e.stopPropagation()}
            className="h-full w-full max-w-[290px] overflow-y-auto minimal-scroll bg-gradient-to-b from-[#17171B] to-[#0D0D10] border border-white/15"
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Two-Column Obsidian Architectural Grid */}
      <div className="mx-auto w-full max-w-[1920px] p-3 sm:p-4 lg:p-5 grid grid-cols-1 lg:grid-cols-[256px_minmax(0,1fr)] gap-4 lg:gap-5 items-start">
        {/* Sticky Left Sidebar (Desktop) */}
        <aside
          data-lenis-prevent
          className="hidden lg:block sticky top-5 h-[calc(100vh-40px)] overflow-y-auto minimal-scroll bg-gradient-to-b from-[#17171B] to-[#0D0D10] border border-white/[0.1]"
        >
          {sidebarContent}
        </aside>

        {/* Right Workspace Column */}
        <div className="min-w-0 flex flex-col gap-4 lg:gap-5">
          {/* Desktop Top Utility Breadcrumb Strip */}
          <div className="hidden lg:flex items-center justify-between gap-6 bg-[#121215] border border-white/[0.1] px-5 xl:px-6 py-2.5">
            <div className="flex items-center gap-3 font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/45 tabular-nums whitespace-nowrap min-w-0">
              <Link
                href="/admin/dashboard"
                className="text-white font-bold hover:text-[#F02B42] transition-colors"
              >
                ADMIN CONSOLE
              </Link>
              <span>/</span>
              <span className="text-white/85 truncate">{currentSectionLabel}</span>
              <span>/</span>
              <AdminWatClock className="text-white/55" />
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {/* Session Switcher */}
              {activeSession && (
                <div className="relative" ref={sessionRef}>
                  <button
                    type="button"
                    onClick={() => setSessionMenuOpen((v) => !v)}
                    disabled={allSessions.length <= 1 || sessionLoading}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 border font-mono text-[10px] uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                      !activeSession.isActive
                        ? "border-[#F02B42] text-[#F02B42] bg-[#F02B42]/10"
                        : "border-white/15 bg-white/[0.04] text-white/80 hover:border-white/40"
                    }`}
                  >
                    <span className="h-1.5 w-1.5 bg-[#3EA898]" />
                    <span>{currentSession?.name || activeSession.name}</span>
                    {allSessions.length > 1 && <ChevronDown className="h-3 w-3 opacity-60" />}
                  </button>

                  {sessionMenuOpen && allSessions.length > 1 && (
                    <div
                      data-lenis-prevent
                      className="absolute right-0 top-full mt-1.5 w-52 max-h-[60vh] overflow-y-auto minimal-scroll bg-[#141418] border border-white/20 shadow-[0_18px_40px_rgba(0,0,0,0.65)] z-50"
                    >
                      <div className="px-3 py-1.5 border-b border-white/10 font-mono text-[9px] uppercase tracking-[0.16em] text-white/45">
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
                          className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between transition-colors cursor-pointer ${
                            currentSession?.id === s.id
                              ? "bg-white text-[#070707] font-semibold"
                              : "text-white/80 hover:bg-white/[0.08]"
                          }`}
                        >
                          <span>{s.name}</span>
                          {s.isActive && (
                            <span
                              className={`font-mono text-[9px] uppercase font-bold ${
                                currentSession?.id === s.id ? "text-[#15574D]" : "text-[#3EA898]"
                              }`}
                            >
                              LIVE
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Search Command Palette Trigger */}
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent("iesaui:open-command-palette"))}
                aria-label="Open command search"
                className="inline-flex items-center gap-2 border border-white/15 bg-white/[0.04] hover:border-white/40 px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-white/65 hover:text-white transition-colors cursor-pointer"
              >
                <Search className="h-3.5 w-3.5" />
                <span>Search</span>
                <kbd className="border border-white/15 px-1 text-[9px] text-white/45">⌘K</kbd>
              </button>

              <NotificationBell variant="dark" scope="admin" onUnreadCountChange={setNotifUnread} />

              {/* Joined Tactile Quick Actions */}
              <div className="flex items-center">
                {hasPermission("announcement:create") && (
                  <Link
                    href="/admin/announcements"
                    className={`${TACTILE_CRIMSON} nd-tactile-join-left px-3.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] whitespace-nowrap`}
                  >
                    + Broadcast
                  </Link>
                )}
                <Link
                  href={isAlumni(userProfile?.currentLevel) ? "/alumni/dashboard" : "/dashboard"}
                  className={`${TACTILE_GHOST} ${
                    hasPermission("announcement:create") ? "nd-tactile-join-right" : ""
                  } px-3.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] whitespace-nowrap inline-flex items-center gap-1`}
                >
                  <span>{isAlumni(userProfile?.currentLevel) ? "Alumni Desk" : "Student"}</span>
                  <ArrowUpRight className="h-3 w-3" />
                </Link>
              </div>
            </div>
          </div>

          <UrgentBar />

          <main id="main-content" className="flex flex-col gap-4 lg:gap-5">
            {children}
          </main>

          {/* Quiet Editorial Dark Footer */}
          <footer className="bg-[#121215] border border-white/[0.1] px-5 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/45 tabular-nums">
              IESAUI® ADMIN · {activeSession?.name || "NO ACTIVE SESSION"} · AFRICA/LAGOS WAT
            </div>
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
              className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/75 hover:text-[#F02B42] transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>Back to Top</span>
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
          </footer>
        </div>
      </div>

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
