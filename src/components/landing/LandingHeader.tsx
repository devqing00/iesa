"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { getPortalDestination } from "@/lib/studentAccess";
import FestiveLogoTag from "@/components/ui/FestiveLogoTag";
import {
  BrandSocialIcon,
  FilmGrainOverlay,
  LinedGrid,
  RollingText,
} from "./MotionPrimitives";

interface NavItemEntry {
  num: string;
  label: string;
  display?: string;
  href: string;
  count?: string;
  desc: string;
  img: string;
}

const PRIMARY_NAV: NavItemEntry[] = [
  {
    num: "01.",
    label: "ABOUT",
    display: "About",
    href: "/about",
    desc: "Our story, values, and student life at UI since 2018.",
    img: "/images/landing/study-group.jpg",
  },
  {
    num: "02.",
    label: "EVENTS",
    display: "Events",
    href: "/events",
    desc: "Workshops, factory visits, IEPOD summits, and chapter hangouts.",
    img: "/images/landing/innovation-team.jpg",
  },
  {
    num: "03.",
    label: "IEPOD",
    display: "IEPOD Hub",
    href: "/iepod",
    desc: "Three-stage student hub for real projects and industry talks.",
    img: "/images/landing/robotics-hardware.jpg",
  },
  {
    num: "04.",
    label: "BLOG",
    display: "Blog Insights",
    href: "/blog",
    desc: "Stories, study tips, and notes from IPE students and alumni.",
    img: "/images/landing/workshop-session.jpg",
  },
];

const SECONDARY_NAV: NavItemEntry[] = [
  {
    num: "05.",
    label: "LEADERSHIP",
    href: "/team",
    desc: "Meet the executive team, class reps, and unit leads.",
    img: "/images/landing/team-mentor.jpg",
  },
  {
    num: "06.",
    label: "HISTORY",
    href: "/history",
    desc: "How our chapter grew from 2018 to today.",
    img: "/images/landing/lecture-seminar.jpg",
  },
  {
    num: "07.",
    label: "CONTACT",
    href: "/contact",
    desc: "Write to the IESA secretariat or partner with us.",
    img: "/images/landing/community-gathering.jpg",
  },
  {
    num: "08.",
    label: "PORTAL",
    href: "/login",
    desc: "Past questions, course timetables, receipts, and TIMP mentors.",
    img: "/images/landing/engineering-lab.jpg",
  },
  {
    num: "09.",
    label: "IT DIRECTORY",
    href: "/placements",
    desc: "Reference guide of past 400L IT and 300L SIWES placements.",
    img: "/images/landing/engineering-lab.jpg",
  },
  {
    num: "10.",
    label: "ALUMNI",
    href: "/alumni-network",
    desc: "Graduated UI IPE engineers, career spotlights, and talent hiring.",
    img: "/images/landing/team-mentor.jpg",
  },
];

const ALL_PREVIEWS = [...PRIMARY_NAV, ...SECONDARY_NAV];

const ROUTE_DOT_COLORS: Record<string, string> = {
  "/about": "bg-[#8E74D1]",
  "/events": "bg-[#84CC3D]",
  "/blog": "bg-[#8E74D1]",
  "/iepod": "bg-[#3EA898]",
  "/team": "bg-[#E0B434]",
  "/history": "bg-[#8E74D1]",
  "/contact": "bg-[#D96846]",
  "/alumni-network": "bg-[#3EA898]",
};

export function LandingHeader() {
  const { user } = useAuth();
  const pathname = usePathname();
  const portal = user ? getPortalDestination(user) : null;
  const [menuOpen, setMenuOpen] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState<number>(0);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    document.body.style.overflow = menuOpen ? "hidden" : "";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const activePreview = ALL_PREVIEWS[hoveredIdx] ?? ALL_PREVIEWS[0];

  return (
    <>
      {/* Top 44px architectural bar */}
      <header
        className={`fixed top-0 left-0 right-0 z-40 h-11 lg:backdrop-blur-md border-b transition-colors duration-300 ${
          scrolled
            ? "bg-white/[0.98] border-black/[0.14]"
            : "bg-white/[0.95] lg:bg-white/90 border-black/[0.08]"
        }`}
      >
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between px-4 sm:px-10 pr-14 sm:pr-16">
          <div className="flex items-center gap-3 shrink-0">
            <Link
              href="/"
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
              <span className="nd-font-sans text-[21px] font-semibold leading-none tracking-[-0.06em] text-black">
                iesaui<sup className="text-[11px] font-medium ml-0.5">®</sup>
              </span>
            </Link>
            <FestiveLogoTag variant="light" />

            <span className="hidden sm:inline-flex items-center bg-[#F02B42] px-2.5 py-[3px] text-[13px] font-medium leading-[1.2] tracking-[-0.04em] text-white">
              Built Around Systems
            </span>
          </div>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-5 lg:gap-8"
          >
            {[
              PRIMARY_NAV[0],
              PRIMARY_NAV[1],
              PRIMARY_NAV[3],
              PRIMARY_NAV[2],
              SECONDARY_NAV[0],
            ].map((item, idx) => {
              const isActive =
                pathname === item.href ||
                (item.href !== "/" && pathname?.startsWith(`${item.href}/`));
              const dotColor = ROUTE_DOT_COLORS[item.href] || "bg-[#F02B42]";
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  data-cursor="link"
                  aria-current={isActive ? "page" : undefined}
                  className={`nd-roll-trigger relative items-center gap-1.5 transition-colors ${
                    idx >= 3 ? "hidden lg:inline-flex" : "inline-flex"
                  } ${
                    isActive
                      ? "text-black font-semibold"
                      : "text-black/75 hover:text-black"
                  }`}
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 ${dotColor} shrink-0`}
                    />
                  )}
                  <RollingText text={item.label} className="nd-label" />
                </Link>
              );
            })}

            <Link
              href={portal ? portal.href : "/login"}
              data-cursor="button"
              className="nd-roll-trigger inline-flex items-center gap-1.5 text-black font-bold ml-2 lg:ml-4"
            >
              <RollingText
                text={portal ? portal.label : "PORTAL LOGIN"}
                className="nd-label"
              />
              <span className="h-1.5 w-1.5 bg-[#F02B42]" aria-hidden="true" />
            </Link>
          </nav>

          <div className="w-8 md:hidden" />
        </div>
      </header>

      {/* Persistent top-right 44x44 corner menu trigger */}
      <button
        type="button"
        onClick={() => setMenuOpen((prev) => !prev)}
        aria-label={
          menuOpen ? "Close navigation drawer" : "Open navigation drawer"
        }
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

      {/* Compact Asymmetric Bento Overlay Menu (large focal links + compact secondary grid) */}
      <div
        role="dialog"
        aria-modal="true"
        aria-hidden={!menuOpen}
        aria-label="Site navigation"
        onClick={() => setMenuOpen(false)}
        className={`fixed inset-0 z-[45] flex items-center justify-center p-3 sm:p-6 lg:p-8 transition-opacity duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          menuOpen
            ? "pointer-events-auto opacity-100 bg-black/82 lg:bg-black/55 lg:backdrop-blur-xl"
            : "pointer-events-none opacity-0 bg-black/0"
        }`}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className={`relative w-full max-w-[1140px] max-h-[92svh] overflow-y-auto bg-[#090909] text-white border border-white/[0.12] shadow-[0_32px_100px_rgba(0,0,0,0.75)] will-change-transform transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            menuOpen
              ? "translate-y-0 scale-100 opacity-100"
              : "translate-y-4 scale-[0.98] opacity-0"
          }`}
        >
          <FilmGrainOverlay opacity={0.55} />
          <LinedGrid dark />

          <div className="relative z-10 p-4 sm:p-7">
            {/* Compact Top Header */}
            <div className="flex items-center justify-between pb-5 border-b border-white/[0.08]">
              <div className="flex items-center gap-3">
                <span className="relative h-5 w-5 shrink-0">
                  <Image
                    unoptimized
                    src="/assets/images/logo.png"
                    alt=""
                    fill
                    className="object-contain"
                  />
                </span>
                <span className="nd-font-sans text-[20px] font-semibold tracking-[-0.06em] text-white">
                  iesaui<sup className="text-[10px] ml-0.5">®</sup>
                </span>
                <FestiveLogoTag variant="dark" />
                <span className="bg-[#F02B42] px-2.5 py-[2px] text-[11px] font-medium tracking-[-0.03em] text-white">
                  Built Around Systems
                </span>
              </div>
              <span className="hidden lg:inline-block nd-label text-[10px] text-white/40">
                ESC TO CLOSE
              </span>
            </div>

            {/* Asymmetric 3-Column Bento Body */}
            <div className="grid grid-cols-1 lg:grid-cols-12 border-x border-b border-white/[0.08]">
              {/* Col 1 (5 cols): Large Primary Editorial Links */}
              <nav
                aria-label="Primary destinations"
                className="lg:col-span-5 group/nav p-5 sm:p-7 flex flex-col justify-between gap-2 border-b lg:border-b-0 lg:border-r border-white/[0.08]"
              >
                <p className="nd-label text-[10px] text-white/35 mb-2">
                  CORE PAGES
                </p>
                <div className="flex flex-col gap-1.5">
                  {PRIMARY_NAV.map((item, idx) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMenuOpen(false)}
                      onMouseEnter={() => setHoveredIdx(idx)}
                      onFocus={() => setHoveredIdx(idx)}
                      data-cursor="link"
                      style={{
                        transitionDelay: menuOpen ? `${50 + idx * 35}ms` : "0ms",
                      }}
                      className={`nd-roll-trigger group/item flex items-baseline gap-3.5 py-1 text-white group-hover/nav:opacity-35 hover:!opacity-100 transition-all duration-500 ${
                        menuOpen
                          ? "opacity-100 translate-y-0"
                          : "opacity-0 translate-y-3"
                      }`}
                    >
                      <span className="nd-label text-[10px] text-[#F02B42] w-6 shrink-0">
                        {item.num}
                      </span>
                      <span className="text-[clamp(1.6rem,5.2vw,2.65rem)] lg:text-[clamp(1.75rem,3vw,2.75rem)] font-semibold tracking-[-0.045em] leading-[1.06] group-hover/item:text-[#F02B42] transition-colors">
                        <RollingText text={item.display || item.label} />
                      </span>
                      {item.count && (
                        <span className="nd-label text-[10px] text-[#F02B42] self-start mt-1">
                          ({item.count})
                        </span>
                      )}
                    </Link>
                  ))}
                </div>
                <p className="nd-label text-[10px] text-white/30 pt-4">
                  2018–26© UI IPE
                </p>
              </nav>

              {/* Col 2 (4 cols): Split Bento — Chamfered Preview Card + Small Directory Links */}
              <div className="lg:col-span-4 flex flex-col border-b lg:border-b-0 lg:border-r border-white/[0.08]">
                <div className="hidden sm:block p-5 border-b border-white/[0.08]">
                  <div className="relative aspect-[16/9] w-full overflow-hidden border border-white/[0.10] bg-[#141414] nd-chamfer-tl">
                    {ALL_PREVIEWS.map((item, idx) => (
                      <Image
                        key={item.href}
                        unoptimized
                        src={item.img}
                        alt=""
                        fill
                        sizes="360px"
                        className={`object-cover transition-all duration-500 ${
                          hoveredIdx === idx
                            ? "opacity-90 scale-100"
                            : "opacity-0 scale-105"
                        }`}
                      />
                    ))}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                    <span className="absolute bottom-2.5 left-3.5 nd-label text-[10px] text-white">
                      {activePreview.num} {activePreview.label}
                    </span>
                  </div>
                  <p className="mt-2.5 text-[11px] text-white/55 leading-relaxed line-clamp-2">
                    {activePreview.desc}
                  </p>
                </div>

                {/* Compact Small Directory Grid */}
                <div className="p-5 grid grid-cols-2 gap-x-4 gap-y-3 my-auto">
                  {SECONDARY_NAV.map((item, idx) => (
                    <Link
                      key={item.href}
                      href={
                        item.label === "PORTAL"
                          ? portal
                            ? portal.href
                            : "/login"
                          : item.href
                      }
                      onClick={() => setMenuOpen(false)}
                      onMouseEnter={() =>
                        setHoveredIdx(PRIMARY_NAV.length + idx)
                      }
                      data-cursor="link"
                      className="nd-roll-trigger group flex items-center justify-between py-1.5 border-b border-white/[0.06] text-white/75 hover:text-[#F02B42] hover:border-[#F02B42]/40 transition-colors"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="nd-label text-[9px] text-white/35">
                          {item.num}
                        </span>
                        <RollingText
                          text={
                            item.label === "PORTAL" && portal
                              ? portal.label
                              : item.label
                          }
                          className="nd-label text-[11px]"
                        />
                      </span>
                      <span aria-hidden="true" className="text-[10px]">
                        ↗
                      </span>
                    </Link>
                  ))}
                </div>
              </div>

              {/* Col 3 (3 cols): Compact Desk Info + Full Action Button */}
              <div className="lg:col-span-3 flex flex-col justify-between">
                <div className="p-5 sm:p-6 space-y-5">
                  <div>
                    <p className="nd-label text-[10px] text-white/35 mb-2">
                      CHAPTER DESK
                    </p>
                    <p className="text-sm font-medium text-white">
                      info@iesaui.org
                    </p>
                    <p className="text-[11px] text-white/45 mt-1 leading-relaxed">
                      Dept. of IPE, Faculty of Technology, UI Ibadan
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5 pt-1 text-white/75">
                    <a
                      href="https://twitter.com/iesa_ui"
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="IESA on X"
                      className="inline-flex h-8 w-8 items-center justify-center border border-white/[0.10] hover:border-[#F02B42] hover:text-[#F02B42] transition-colors"
                    >
                      <BrandSocialIcon name="x" size={12} />
                    </a>
                    <a
                      href="https://instagram.com/iesa_ui"
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="IESA on Instagram"
                      className="inline-flex h-8 w-8 items-center justify-center border border-white/[0.10] hover:border-[#F02B42] hover:text-[#F02B42] transition-colors"
                    >
                      <BrandSocialIcon name="instagram" size={13} />
                    </a>
                    <a
                      href="https://linkedin.com/company/iesa-ui"
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="IESA on LinkedIn"
                      className="inline-flex h-8 w-8 items-center justify-center border border-white/[0.10] hover:border-[#F02B42] hover:text-[#F02B42] transition-colors"
                    >
                      <BrandSocialIcon name="linkedin" size={13} />
                    </a>
                  </div>
                </div>

                <Link
                  href={portal ? portal.href : "/register"}
                  onClick={() => setMenuOpen(false)}
                  data-cursor="button"
                  className="nd-roll-trigger group flex items-center justify-between bg-white text-black px-6 py-5 hover:bg-[#F02B42] hover:text-white transition-colors duration-500 border-t border-white/[0.08]"
                >
                  <RollingText
                    text={portal ? portal.actionLabel : "JOIN IESA"}
                    className="nd-label"
                  />
                  <span
                    aria-hidden="true"
                    className="text-sm leading-none transition-transform duration-500 group-hover:rotate-90"
                  >
                    +
                  </span>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
