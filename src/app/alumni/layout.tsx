"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { DMProvider } from "@/context/DMContext";
import { usePermissions } from "@/context/PermissionsContext";
import { useScrollLock } from "@/hooks/useScrollLock";
import { useSSE } from "@/hooks/useSSE";
import { isAlumni, getPortalDestination, hasAdminAccess } from "@/lib/studentAccess";
import { buildAuthRedirect, pathWithQuery } from "@/lib/authRedirect";
import FullScreenLoader from "@/components/ui/FullScreenLoader";
import SignOutConfirmModal from "@/components/ui/SignOutConfirmModal";
import FloatingMessagesWidget from "@/components/dashboard/FloatingMessagesWidget";
import NotificationBell from "@/components/dashboard/NotificationBell";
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

interface AlumniNavLink {
  num: string;
  label: string;
  display: string;
  desc: string;
  href: string;
}

const ALUMNI_NAV: AlumniNavLink[] = [
  {
    num: "01.",
    label: "HOME",
    display: "Alumni Home",
    desc: "Overview, student mentorship inbox, campus updates, and support.",
    href: "/alumni/dashboard",
  },
  {
    num: "02.",
    label: "DIRECTORY",
    display: "Alumni Directory",
    desc: "Find UI IPE graduates by role, company, city, and class.",
    href: "/alumni/directory",
  },
  {
    num: "03.",
    label: "JOBS & ROLES",
    display: "Jobs & Openings",
    desc: "Post internships, SIWES slots, graduate jobs, and referrals.",
    href: "/alumni/opportunities",
  },
  {
    num: "04.",
    label: "PROFILE & CHATS",
    display: "Profile & Chats",
    desc: "Update your career card, reply to students, and control public visibility.",
    href: "/alumni/mentorship",
  },
];

const PUBLIC_SHORTCUTS = [
  { num: "05.", label: "DUES & RECEIPTS", href: "/alumni/dues" },
  { num: "06.", label: "IT DIRECTORY", href: "/placements" },
  { num: "07.", label: "PUBLIC SHOWCASE", href: "/alumni-network" },
  { num: "08.", label: "EVENTS", href: "/events" },
  { num: "09.", label: "BLOG", href: "/blog" },
];

const ALUMNI_NAV_DOTS: Record<string, string> = {
  "/alumni/dashboard": "bg-[#F02B42]",
  "/alumni/directory": "bg-[#3EA898]",
  "/alumni/opportunities": "bg-[#84CC3D]",
  "/alumni/mentorship": "bg-[#8E74D1]",
};

function AlumniShell({ children }: { children: React.ReactNode }) {
  useSSE();
  const pathname = usePathname();
  const { userProfile, signOut } = useAuth();
  const { permissions, isSuperAdmin } = usePermissions();
  const canOpenAdmin = hasAdminAccess(
    userProfile?.role,
    permissions,
    userProfile?.currentLevel,
    isSuperAdmin,
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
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

  useScrollLock(menuOpen || profileMenuOpen);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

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

  return (
    <div className="nd-root nd-font-sans relative min-h-screen bg-[#FFFFFF] text-[#111111] selection:bg-[#F02B42] selection:text-white overflow-x-clip">
      <SmoothScrollController />
      <NeidenCursor />
      <ProgressiveBottomBlur />
      <ScrollEdgeProgressAndTopBtn hideBackToTop />

      {/* Top 44px architectural bar matching the Landing & Auth system */}
      <header className="fixed top-0 left-0 right-0 z-40 h-11 bg-white/95 backdrop-blur-md border-b border-black/[0.08]">
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between px-4 sm:px-10 pr-14 sm:pr-16">
          <div className="flex items-center gap-3 shrink-0">
            <Link
              href="/alumni/dashboard"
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
              <span className="nd-font-sans text-[20px] font-semibold leading-none tracking-[-0.06em] text-black">
                iesaui<sup className="text-[11px] font-medium ml-0.5">®</sup>
              </span>
            </Link>
            <FestiveLogoTag variant="light" />

            <span className="hidden sm:inline-flex items-center bg-[#F02B42] px-2.5 py-[3px] text-[12px] font-medium leading-[1.2] tracking-[-0.04em] text-white">
              Alumni Network
            </span>
          </div>

          <nav
            aria-label="Alumni portal navigation"
            className="hidden xl:flex items-center gap-6 lg:gap-8"
          >
            {ALUMNI_NAV.map((item) => {
              const active = pathname === item.href;
              const dotCls = ALUMNI_NAV_DOTS[item.href] || "bg-[#F02B42]";
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  data-cursor="link"
                  aria-current={active ? "page" : undefined}
                  className={`nd-roll-trigger inline-flex items-center gap-1.5 transition-colors ${
                    active ? "text-black font-semibold" : "text-black/55 hover:text-black"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 transition-colors ${
                      active ? dotCls : "bg-transparent"
                    }`}
                  />
                  <RollingText text={item.label} className="nd-label" />
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-3 sm:gap-4">
            <NotificationBell scope="alumni" />
            <div className="relative hidden xl:block" ref={profileRef}>
              <button
                type="button"
                onClick={() => setProfileMenuOpen((v) => !v)}
                data-cursor="button"
                aria-expanded={profileMenuOpen}
                aria-label="Open alumni profile menu"
                className={`inline-flex items-center gap-2 border px-2.5 py-1 transition-colors ${
                  profileMenuOpen
                    ? "border-[#070707] bg-[#0B0B0B] text-white"
                    : "border-black/[0.12] bg-[#FAFAFA] text-black hover:border-black"
                }`}
              >
                <span className="inline-flex h-5 w-5 items-center justify-center bg-[#111111] text-[10px] font-bold text-white">
                  {initials}
                </span>
                <span className="nd-label text-[10px]">
                  {userProfile?.firstName ?? "Alumni"}
                </span>
                {userProfile?.openToMentorship && (
                  <span
                    title="Open to Mentorship"
                    className="h-1.5 w-1.5 bg-[#3EA898]"
                  />
                )}
                <span aria-hidden="true" className="text-[10px] opacity-60">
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
                        <p className="font-display font-medium text-sm text-white truncate">
                          {userProfile?.firstName} {userProfile?.lastName}
                        </p>
                        {userProfile?.graduationYear && (
                          <span className="px-1.5 py-0.5 bg-[#3EA898] text-[#070707] font-mono text-[9px] font-bold shrink-0">
                            &rsquo;{String(userProfile.graduationYear).slice(-2)}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-white/55 truncate">{userProfile?.email}</p>
                    </div>

                    <div className="p-2 space-y-1">
                      <Link
                        href="/alumni/dues"
                        onClick={() => setProfileMenuOpen(false)}
                        className="flex items-center justify-between px-3 py-2 text-xs font-bold text-[#070707] hover:bg-[#F2F2F2] transition-colors"
                      >
                        <span>Dues &amp; Receipts</span>
                        <span aria-hidden="true">→</span>
                      </Link>
                      <Link
                        href="/alumni/mentorship"
                        onClick={() => setProfileMenuOpen(false)}
                        className="flex items-center justify-between px-3 py-2 text-xs font-bold text-[#070707] hover:bg-[#F2F2F2] transition-colors"
                      >
                        <span>Profile &amp; Chats</span>
                        <span aria-hidden="true">→</span>
                      </Link>
                      {canOpenAdmin && (
                        <Link
                          href="/admin/dashboard"
                          onClick={() => setProfileMenuOpen(false)}
                          className="flex items-center justify-between px-3 py-2 text-xs font-bold text-[#F02B42] hover:bg-[#FBF1EE] transition-colors"
                        >
                          <span>Admin Console</span>
                          <span aria-hidden="true">↗</span>
                        </Link>
                      )}
                      <Link
                        href="/alumni-network"
                        onClick={() => setProfileMenuOpen(false)}
                        className="flex items-center justify-between px-3 py-2 text-xs text-black/70 hover:bg-[#F2F2F2] hover:text-[#070707] transition-colors"
                      >
                        <span>Public Showcase</span>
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

            <button
              type="button"
              onClick={() => setShowSignOutConfirm(true)}
              data-cursor="button"
              className="hidden xl:inline-flex nd-roll-trigger items-center gap-1.5 text-black/60 hover:text-[#F02B42] transition-colors"
            >
              <RollingText text="SIGN OUT" className="nd-label text-[11px]" />
            </button>
          </div>
        </div>
      </header>

      {/* Signature top-right 44x44 corner menu trigger */}
      <button
        type="button"
        onClick={() => setMenuOpen((prev) => !prev)}
        aria-label={menuOpen ? "Close alumni drawer" : "Open alumni drawer"}
        aria-expanded={menuOpen}
        data-cursor="button"
        className={`fixed top-0 right-0 z-[60] flex h-11 w-11 items-center justify-center transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] border-l border-b ${
          menuOpen
            ? "bg-[#141414] text-white border-white/15 hover:bg-[#F02B42] hover:border-[#F02B42]"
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

      {/* Compact Dark Bento Drawer */}
      <div
        role="dialog"
        aria-modal="true"
        aria-hidden={!menuOpen}
        aria-label="Alumni portal navigation drawer"
        onClick={() => setMenuOpen(false)}
        className={`fixed inset-0 z-[45] flex items-center justify-center p-3 sm:p-6 lg:p-8 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          menuOpen
            ? "pointer-events-auto opacity-100 bg-black/55 backdrop-blur-xl"
            : "pointer-events-none opacity-0 bg-black/0 backdrop-blur-none"
        }`}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className={`relative w-full max-w-[980px] max-h-[92svh] overflow-y-auto bg-[#090909] text-white border border-white/[0.12] shadow-[0_32px_100px_rgba(0,0,0,0.75)] transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            menuOpen
              ? "translate-y-0 scale-100 opacity-100 blur-0"
              : "translate-y-5 scale-[0.97] opacity-0 blur-[4px]"
          }`}
        >
          <FilmGrainOverlay opacity={0.55} />
          <LinedGrid dark />

          <div className="relative z-10 p-5 sm:p-8">
            <div className="flex items-center justify-between pb-5 border-b border-white/[0.08]">
              <ChevronEyebrow tag="ALUMNI PORTAL" sub="卒業生空間" dark />
              <span className="nd-label text-[10px] text-white/40">
                ESC TO CLOSE
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 border-x border-b border-white/[0.08]">
              <nav
                aria-label="Alumni portal pages"
                className="lg:col-span-7 group/nav p-5 sm:p-7 flex flex-col justify-between gap-2 border-b lg:border-b-0 lg:border-r border-white/[0.08]"
              >
                <p className="nd-label text-[10px] text-white/35 mb-2">
                  ALUMNI SECTIONS
                </p>
                <div className="flex flex-col gap-2">
                  {ALUMNI_NAV.map((item, idx) => {
                    const active = pathname === item.href;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMenuOpen(false)}
                        data-cursor="link"
                        style={{
                          transitionDelay: menuOpen ? `${50 + idx * 45}ms` : "0ms",
                        }}
                        className={`nd-roll-trigger group/item flex items-baseline gap-3.5 py-1.5 transition-all duration-500 group-hover/nav:opacity-35 hover:!opacity-100 ${
                          active ? "text-[#F02B42]" : "text-white"
                        } ${
                          menuOpen
                            ? "opacity-100 translate-y-0"
                            : "opacity-0 translate-y-3"
                        }`}
                      >
                        <span className="nd-label text-[10px] text-[#F02B42] w-6 shrink-0">
                          {item.num}
                        </span>
                        <div>
                          <span className="block text-[clamp(1.65rem,4.2vw,2.65rem)] font-semibold tracking-[-0.045em] leading-[1.06] group-hover/item:text-[#F02B42] transition-colors">
                            <RollingText text={item.display} />
                          </span>
                          <span className="block text-xs text-white/45 mt-1">
                            {item.desc}
                          </span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </nav>

              <div className="lg:col-span-5 flex flex-col justify-between">
                <div className="p-5 sm:p-7 space-y-6">
                  <div>
                    <p className="nd-label text-[10px] text-white/35 mb-2">
                      SIGNED IN AS
                    </p>
                    <p className="text-lg font-semibold tracking-[-0.03em] text-white">
                      {userProfile?.firstName} {userProfile?.lastName}
                    </p>
                    <p className="text-xs text-white/50 mt-0.5">
                      {userProfile?.email}
                    </p>
                  </div>

                  <div className="border-t border-white/[0.08] pt-5 grid grid-cols-2 gap-3">
                    {canOpenAdmin && (
                      <Link
                        href="/admin/dashboard"
                        onClick={() => setMenuOpen(false)}
                        data-cursor="link"
                        className="col-span-2 nd-roll-trigger flex items-center justify-between py-2 px-3 bg-[#F02B42] text-white hover:bg-white hover:text-[#070707] transition-colors"
                      >
                        <RollingText text="ADMIN CONSOLE" className="nd-label text-[11px]" />
                        <span aria-hidden="true" className="text-[10px]">
                          ↗
                        </span>
                      </Link>
                    )}
                    {PUBLIC_SHORTCUTS.map((link) => (
                      <Link
                        key={link.href}
                        href={link.href}
                        onClick={() => setMenuOpen(false)}
                        data-cursor="link"
                        className="nd-roll-trigger flex items-center justify-between py-1.5 border-b border-white/[0.06] text-white/70 hover:text-[#F02B42] transition-colors"
                      >
                        <RollingText
                          text={link.label}
                          className="nd-label text-[11px]"
                        />
                        <span aria-hidden="true" className="text-[10px]">
                          ↗
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setShowSignOutConfirm(true);
                  }}
                  data-cursor="button"
                  className="nd-roll-trigger group flex items-center justify-between bg-white text-black px-6 py-5 hover:bg-[#F02B42] hover:text-white transition-colors duration-500 border-t border-white/[0.08]"
                >
                  <RollingText text="SIGN OUT OF PORTAL" className="nd-label" />
                  <span aria-hidden="true" className="text-sm leading-none">
                    →
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main id="main-content" className="pt-11 pb-10">
        {children}
      </main>

      <SignOutConfirmModal
        isOpen={showSignOutConfirm}
        onClose={() => setShowSignOutConfirm(false)}
        onConfirm={handleConfirmSignOut}
        isLoading={signingOut}
      />
      <FloatingMessagesWidget mode="alumni" />
    </div>
  );
}

function AlumniLayoutInner({ children }: { children: React.ReactNode }) {
  const { user, userProfile, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    if (!loading && !user) {
      const targetPath = pathWithQuery(pathname, searchParams?.toString());
      router.replace(buildAuthRedirect("/login", targetPath));
    }
  }, [user, loading, pathname, searchParams, router]);

  useEffect(() => {
    if (loading || !user || !userProfile) return;

    if (!isAlumni(userProfile.currentLevel)) {
      router.replace(getPortalDestination(userProfile).href);
    }
  }, [loading, user, userProfile, router]);

  if (loading || !user || !userProfile || !isAlumni(userProfile.currentLevel)) {
    return <FullScreenLoader size="sm" label="Loading Alumni Portal..." />;
  }

  return (
    <DMProvider>
      <AlumniShell>{children}</AlumniShell>
    </DMProvider>
  );
}

export default function AlumniLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<FullScreenLoader size="sm" label="Loading Alumni Portal..." />}>
      <AlumniLayoutInner>{children}</AlumniLayoutInner>
    </Suspense>
  );
}
