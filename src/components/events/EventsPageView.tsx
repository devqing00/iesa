"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { TextReveal } from "@/components/landing/TextReveal";
import {
  ChevronEyebrow,
  FilmGrainOverlay,
  LinedGrid,
  NeidenCursor,
  ProgressiveBottomBlur,
  RollingText,
  ScrollEdgeProgressAndTopBtn,
  SmoothScrollController,
  StaggerReveal,
} from "@/components/landing/MotionPrimitives";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { LandingFooter } from "@/components/landing/LandingFooter";
import {
  LetsTalkSection,
  QuickFaqSection,
} from "@/components/landing/SharedSections";
import { useAuth } from "@/context/AuthContext";
import { getPortalDestination, isAlumni } from "@/lib/studentAccess";
import { getEventCategorySignal } from "@/lib/publicPalette";
import { buildSingleEventIcs, downloadIcsFile } from "@/lib/icsExport";
import { toast } from "sonner";
import "@/styles/neiden.css";

export interface PublicEvent {
  _id: string;
  title: string;
  date: string;
  location: string;
  category: string;
  description: string;
  imageUrl?: string;
  requiresPayment?: boolean;
  paymentAmount?: number;
  maxAttendees?: number;
}

interface NormalizedEvent extends PublicEvent {
  status: "UPCOMING" | "PAST";
  resolvedImage: string;
  yearLabel: string;
}

const FALLBACK_IMAGES: Record<string, string> = {
  IEPOD: "/images/landing/innovation-team.jpg",
  CONFERENCE: "/images/landing/innovation-team.jpg",
  WORKSHOP: "/images/landing/workshop-session.jpg",
  TOUR: "/images/landing/robotics-hardware.jpg",
  INDUSTRIAL: "/images/landing/robotics-hardware.jpg",
  ACADEMIC: "/images/landing/lecture-seminar.jpg",
  SOCIAL: "/images/landing/community-gathering.jpg",
};

const CURATED_SHOWCASE_EVENTS: PublicEvent[] = [
  {
    _id: "curated-iepod-2026",
    title: "IEPOD Industry & Operations Summit 2026",
    date: "2026-06-18T09:00:00.000Z",
    location: "Trenchard Hall, University of Ibadan",
    category: "IEPOD",
    description:
      "Our yearly Industrial Engineering Open Day bringing company leaders, alumni, and UI students together for talks and case challenges.",
    imageUrl: "/images/landing/innovation-team.jpg",
    requiresPayment: false,
    maxAttendees: 450,
  },
  {
    _id: "curated-or-clinic",
    title: "Excel & Python Analytics Workshop",
    date: "2026-05-24T13:00:00.000Z",
    location: "IPE Design Studio, Faculty of Technology",
    category: "WORKSHOP",
    description:
      "Practical coding and modeling session using real factory schedules and logistics examples.",
    imageUrl: "/images/landing/workshop-session.jpg",
    requiresPayment: false,
    maxAttendees: 120,
  },
  {
    _id: "curated-plant-tour",
    title: "FMCG Bottling & Packaging Plant Visit",
    date: "2025-11-14T08:30:00.000Z",
    location: "Ibadan Manufacturing Corridor",
    category: "INDUSTRIAL TOUR",
    description:
      "Guided tour through an active factory floor to see production lines, quality checks, and warehouse workflows up close.",
    imageUrl: "/images/landing/robotics-hardware.jpg",
    requiresPayment: true,
    paymentAmount: 2500,
    maxAttendees: 60,
  },
  {
    _id: "curated-freshers-drive",
    title: "100L Freshers Orientation & Study Pack Day",
    date: "2025-10-10T10:00:00.000Z",
    location: "IPE Lecture Theatre, UI",
    category: "ACADEMIC",
    description:
      "Welcoming new 100L students to UI IPE with study notes, class group onboarding, and TIMP mentor matching.",
    imageUrl: "/images/landing/lecture-seminar.jpg",
    requiresPayment: false,
    maxAttendees: 180,
  },
  {
    _id: "curated-annual-dinner",
    title: "Annual Chapter Dinner & Awards Night",
    date: "2025-08-22T18:00:00.000Z",
    location: "International Conference Centre, UI",
    category: "SOCIAL",
    description:
      "End-of-session evening celebrating graduating 500L finalists, top scholars, and student volunteers.",
    imageUrl: "/images/landing/community-gathering.jpg",
    requiresPayment: true,
    paymentAmount: 6500,
    maxAttendees: 260,
  },
];

function resolveEventImage(category: string, imageUrl?: string): string {
  if (imageUrl && imageUrl.trim().length > 0) return imageUrl;
  const upper = category.toUpperCase();
  const match = Object.keys(FALLBACK_IMAGES).find((k) => upper.includes(k));
  return match ? FALLBACK_IMAGES[match] : "/images/landing/study-group.jpg";
}

function formatShortDate(dateStr: string): string {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-NG", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatFullDate(dateStr: string): string {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-NG", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function EventsPageView({
  upcoming,
  past,
  sessionName,
}: {
  upcoming: PublicEvent[];
  past: PublicEvent[];
  sessionName: string | null;
}) {
  const { user } = useAuth();
  const portal = user ? getPortalDestination(user) : null;
  const userIsAlumni = isAlumni(user?.currentLevel);
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [dropdownOpen, setDropdownOpen] = useState<boolean>(false);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [selectedEvent, setSelectedEvent] = useState<NormalizedEvent | null>(
    null,
  );

  const dropdownRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLElement | null)[]>([]);

  // Prefer live API events; fall back to curated UI IPE showcase events if backend is empty/offline
  const hasLiveEvents = upcoming.length + past.length > 0;

  const allEvents = useMemo<NormalizedEvent[]>(() => {
    if (hasLiveEvents) {
      const up = upcoming.map((ev) => ({
        ...ev,
        status: "UPCOMING" as const,
        resolvedImage: resolveEventImage(ev.category, ev.imageUrl),
        yearLabel: String(
          new Date(ev.date).getFullYear() || new Date().getFullYear(),
        ),
      }));
      const pa = past.map((ev) => ({
        ...ev,
        status: "PAST" as const,
        resolvedImage: resolveEventImage(ev.category, ev.imageUrl),
        yearLabel: String(
          new Date(ev.date).getFullYear() || new Date().getFullYear(),
        ),
      }));
      return [...up, ...pa];
    }

    return CURATED_SHOWCASE_EVENTS.map((ev, i) => ({
      ...ev,
      status: i < 2 ? ("UPCOMING" as const) : ("PAST" as const),
      resolvedImage: resolveEventImage(ev.category, ev.imageUrl),
      yearLabel: String(new Date(ev.date).getFullYear()),
    }));
  }, [hasLiveEvents, upcoming, past]);

  const categories = useMemo(() => {
    const unique = new Set<string>(["ALL", "UPCOMING", "PAST"]);
    allEvents.forEach((ev) => {
      if (ev.category) unique.add(ev.category.trim().toUpperCase());
    });
    return Array.from(unique);
  }, [allEvents]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allEvents.filter((ev) => {
      const catUpper = (ev.category || "").trim().toUpperCase();
      const catMatch =
        selectedCategory === "ALL" ||
        (selectedCategory === "UPCOMING" && ev.status === "UPCOMING") ||
        (selectedCategory === "PAST" && ev.status === "PAST") ||
        catUpper === selectedCategory;

      const textMatch =
        !q ||
        ev.title.toLowerCase().includes(q) ||
        ev.location.toLowerCase().includes(q) ||
        ev.category.toLowerCase().includes(q) ||
        ev.description.toLowerCase().includes(q);

      return catMatch && textMatch;
    });
  }, [allEvents, selectedCategory, searchQuery]);

  // Close category dropdown on outside click or Escape, and modal on Escape
  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDropdownOpen(false);
        setSelectedEvent(null);
      }
    };
    window.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKey);
    };
  }, []);

  // Track which showcase plate is centered in viewport for the shared sticky blurred backdrop
  useEffect(() => {
    cardRefs.current = cardRefs.current.slice(0, filteredEvents.length);

    if (filteredEvents.length === 0) return;

    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const idx = Number(
              (entry.target as HTMLElement).dataset.eventIndex,
            );
            if (!Number.isNaN(idx)) setActiveIndex(idx);
          }
        });
      },
      { threshold: 0.38, rootMargin: "-12% 0px -18% 0px" },
    );

    cardRefs.current.forEach((el) => {
      if (el) io.observe(el);
    });

    return () => io.disconnect();
  }, [filteredEvents]);

  const activeCategoryLabel =
    selectedCategory === "ALL" ? "ALL CATEGORIES" : selectedCategory;
  const safeActiveIndex =
    filteredEvents.length > 0
      ? Math.min(activeIndex, filteredEvents.length - 1)
      : 0;

  return (
    <div className="nd-root nd-font-sans relative min-h-screen bg-[#090909] text-white selection:bg-[#F02B42] selection:text-white overflow-x-clip">
      <SmoothScrollController />
      <NeidenCursor />
      <ProgressiveBottomBlur />
      <ScrollEdgeProgressAndTopBtn />
      <LandingHeader />

      <main id="main-content" className="relative">
        {/* 1. Light Architectural Events Hero + Edge Filter Strip (matching page_075–076) */}
        <section className="relative z-30 bg-white text-black pt-24 sm:pt-36 lg:pt-44 overflow-visible">
          <LinedGrid />

          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
            <div className="grid grid-cols-1 lg:grid-cols-3 lg:gap-0 pb-14 sm:pb-24">
              <div className="hidden lg:flex flex-col justify-end pb-1 pr-6">
                <p className="nd-label text-black/45">
                  {sessionName ? `SESSION ${sessionName}` : "2025/26 CALENDAR"}
                </p>
                <p className="text-xs text-black/55 mt-1">
                  {filteredEvents.length} {filteredEvents.length === 1 ? "Event" : "Events"} Listed
                </p>
              </div>

              <div className="lg:col-span-2">
                <ChevronEyebrow tag="EVENTS" sub="UI · IPE" />
                <TextReveal
                  as="h1"
                  text="Chapter Events"
                  revealColor="#84CC3D"
                  revealColor2="#111111"
                  beforeColor="rgba(17,17,17,0.14)"
                  afterColor="#111111"
                  className="nd-display-lg text-black mt-5 mb-5"
                />
                <p className="text-sm sm:text-base text-black/55 max-w-lg leading-relaxed">
                  Workshops, factory visits, IEPOD summits, and student
                  events happening across our session at UI.
                </p>
              </div>
            </div>

            {/* Bottom Edge Filter Row flush with 3-col architectural hairlines */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 lg:gap-0 border-t border-black/[0.08]">
              {/* Col 1: Interactive Frosted Category Dropdown */}
              <div ref={dropdownRef} className="relative">
                <button
                  type="button"
                  aria-expanded={dropdownOpen}
                  aria-haspopup="listbox"
                  onClick={() => setDropdownOpen((o) => !o)}
                  data-cursor="button"
                  className="w-full h-full bg-[#F2F2F2] hover:bg-[#EAEAEA] px-5 sm:px-6 py-4 flex items-center justify-between text-left transition-colors duration-300"
                >
                  <span className="nd-label text-black">
                    {activeCategoryLabel}
                  </span>
                  <span
                    aria-hidden="true"
                    className={`text-xs text-black/65 transition-transform duration-300 ${
                      dropdownOpen ? "rotate-180 text-[#F02B42]" : ""
                    }`}
                  >
                    ▾
                  </span>
                </button>

                {dropdownOpen && (
                  <div
                    role="listbox"
                    aria-label="Filter events by category"
                    className="nd-dropdown-in absolute left-0 top-full w-full z-50 backdrop-blur-2xl bg-white/88 border-x border-b border-black/[0.12] shadow-[0_24px_50px_rgba(0,0,0,0.38)]"
                  >
                    {categories.map((cat) => {
                      const isActive = selectedCategory === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          onClick={() => {
                            setSelectedCategory(cat);
                            setDropdownOpen(false);
                          }}
                          className={`w-full px-5 sm:px-6 py-3 flex items-center justify-between text-left nd-label text-[11px] border-b border-black/[0.05] last:border-b-0 transition-colors duration-200 ${
                            isActive
                              ? cat === "ALL" || cat === "UPCOMING"
                                ? "bg-[#84CC3D] text-[#070707]"
                                : cat === "PAST"
                                  ? "bg-black text-white"
                                  : getEventCategorySignal(cat).badgeCls
                              : "text-black/80 hover:bg-black/[0.06] hover:text-black"
                          }`}
                        >
                          <span>{cat === "ALL" ? "ALL CATEGORIES" : cat}</span>
                          {isActive && <span aria-hidden="true">●</span>}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Col 2: Empty architectural spacer on desktop */}
              <div className="hidden lg:block" />

              {/* Col 3: Right-side Search Input */}
              <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-3.5 border-t sm:border-t-0 sm:border-l lg:border-l-0 border-black/[0.08] bg-white">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="SEARCH EVENTS"
                  aria-label="Search chapter events"
                  className="w-full bg-transparent nd-label text-[11px] text-black placeholder:text-black/60 focus:outline-none"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear search"
                    className="nd-label text-black/45 hover:text-[#F02B42] transition-colors shrink-0"
                  >
                    ✕
                  </button>
                ) : (
                  <svg
                    aria-hidden="true"
                    className="w-4 h-4 text-black/65 shrink-0"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={1.75}
                  >
                    <circle cx="11" cy="11" r="7" />
                    <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
                  </svg>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 2. Dark Showcase Feed with Shared Sticky Lightly-Blurred Active Backdrop */}
        <section className="relative bg-[#090909] text-white min-h-[60vh]">
          {/* Shared sticky blurred backdrop crossfading across [in-view] events */}
          <div
            aria-hidden="true"
            className="pointer-events-none sticky top-0 h-[100svh] w-full overflow-hidden -mb-[100svh] z-0"
          >
            {filteredEvents.map((ev, idx) => (
              <div
                key={`bg-${ev._id}`}
                className={`absolute inset-0 transition-opacity duration-700 ease-out ${
                  idx === safeActiveIndex ? "opacity-60" : "opacity-0"
                }`}
              >
                <Image
                  unoptimized
                  src={ev.resolvedImage}
                  alt=""
                  fill
                  sizes="100vw"
                  className="object-cover scale-[1.07] blur-[26px] brightness-[0.82]"
                />
              </div>
            ))}
            <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-black/25 to-[#090909]/85" />
            <FilmGrainOverlay opacity={0.58} />
            <LinedGrid dark />
          </div>

          {/* Foreground Event Plates */}
          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10 py-14 sm:py-24">
            {filteredEvents.length === 0 ? (
              <div className="py-20 text-center max-w-md mx-auto">
                <p className="nd-label text-[#F02B42] mb-3">NO MATCHES FOUND</p>
                <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-white mb-4">
                  No events match that filter.
                </h2>
                <p className="text-sm text-white/60 mb-8">
                  Try clearing your search term or switching back to all
                  chapter categories.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory("ALL");
                    setSearchQuery("");
                  }}
                  className="nd-tactile nd-tactile-snow inline-flex items-center gap-4 px-7 py-3.5 nd-label"
                >
                  RESET FILTERS ↺
                </button>
              </div>
            ) : (
              <div className="space-y-24 sm:space-y-36">
                {filteredEvents.map((ev, idx) => {
                  const num = String(idx + 1).padStart(2, "0");
                  const evSignal = getEventCategorySignal(ev.category);
                  return (
                    <article
                      key={ev._id}
                      ref={(el) => {
                        cardRefs.current[idx] = el;
                      }}
                      data-event-index={idx}
                      className="scroll-mt-24"
                    >
                      <StaggerReveal index={idx % 3} stepMs={70}>
                        {/* Metadata Strip aligned to 3-column architectural grid */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-y-2 sm:gap-0 pb-4 items-baseline">
                          <div className="flex items-center gap-3 flex-wrap">
                            <span className="nd-label text-white/55">
                              {num}.
                            </span>
                            <span
                              className={`nd-label ${
                                ev.status === "UPCOMING"
                                  ? "bg-[#84CC3D] text-[#070707] px-2 py-0.5"
                                  : "text-white/45"
                              }`}
                            >
                              {ev.status}
                            </span>
                            {ev.requiresPayment && ev.paymentAmount ? (
                              <span className="nd-label bg-white/10 text-white px-2 py-0.5 border border-white/15">
                                ₦{ev.paymentAmount.toLocaleString()}
                              </span>
                            ) : (
                              <span className="nd-label text-white/40">
                                FREE ENTRY
                              </span>
                            )}
                          </div>

                          <div>
                            <span className="nd-label text-white/40 mr-2">
                              DATE
                            </span>
                            <span className="nd-label text-white">
                              {formatShortDate(ev.date)}
                            </span>
                          </div>

                          <div>
                            <span className="nd-label text-white/40 mr-2">
                              LOCATION
                            </span>
                            <span className="nd-label text-white">
                              {ev.location}
                            </span>
                          </div>
                        </div>

                        {/* Crisp 16:9 Showcase Plate with Architectural Tapered Perspective Shadow */}
                        <div className="pb-2">
                        <button
                          type="button"
                          onClick={() => setSelectedEvent(ev)}
                          data-cursor="case"
                          className={`nd-depth ${evSignal.depthCls} group relative block w-full aspect-[16/9] sm:aspect-[16/8.6] bg-[#121212] text-left`}
                        >
                          <div className="relative h-full w-full overflow-hidden">
                          <Image
                            unoptimized
                            src={ev.resolvedImage}
                            alt={ev.title}
                            fill
                            sizes="(max-width: 768px) 100vw, 1360px"
                            className="object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.03]"
                          />
                          <div
                            aria-hidden="true"
                            className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent"
                          />

                          {/* Subtle Category Corner Stamp */}
                          <div className="absolute top-4 left-4 sm:top-6 sm:left-6 flex items-center gap-2">
                            <span
                              className={`nd-label px-3 py-1 ${evSignal.badgeCls}`}
                            >
                              {ev.category}
                            </span>
                          </div>

                          {/* Center Calm Hover Reveal Tag (desktop hover only so photos stay unobstructed on touch) */}
                          <div className="pointer-events-none absolute inset-0 hidden lg:flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-500">
                            <span className="nd-label bg-black/80 backdrop-blur-md text-white px-5 py-2.5 border border-white/20">
                              INSPECT EVENT BRIEF ↗
                            </span>
                          </div>
                          </div>
                        </button>
                        </div>

                        {/* Bottom Caption & Register Action */}
                        <div className="pt-5 sm:pt-6 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
                          <div>
                            <h2 className="text-xl sm:text-3xl font-semibold tracking-[-0.03em] text-white">
                              {ev.title}
                            </h2>
                            <p className="mt-2 text-sm text-white/65 max-w-2xl leading-relaxed">
                              {ev.description}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-4 shrink-0">
                            {ev.maxAttendees ? (
                              <span className="nd-label text-white/45">
                                CAP {ev.maxAttendees} SEATS
                              </span>
                            ) : null}

                            {ev.status === "UPCOMING" ? (
                              <div className="flex flex-wrap items-center gap-2.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const ics = buildSingleEventIcs({
                                      uid: `iesa-public-event-${ev._id}`,
                                      title: ev.title,
                                      startDate: ev.date,
                                      location: ev.location,
                                      description: ev.description,
                                    });
                                    downloadIcsFile(
                                      `IESA_${ev.title.replace(/[^a-z0-9]+/gi, "_").slice(0, 40)}.ics`,
                                      ics,
                                    );
                                    toast.success("Added event calendar file (.ics)");
                                  }}
                                  data-cursor="button"
                                  className="nd-tactile nd-tactile-ghost nd-roll-trigger inline-flex items-center gap-2 px-4 py-3.5"
                                >
                                  <RollingText text=".ICS" className="nd-label" />
                                </button>
                                <Link
                                  href={
                                    portal
                                      ? userIsAlumni
                                        ? "/alumni/dashboard"
                                        : ev._id.startsWith("curated-")
                                          ? "/dashboard/events"
                                          : `/dashboard/events?highlight=${ev._id}`
                                      : "/register"
                                  }
                                  data-cursor="button"
                                  className="nd-tactile nd-tactile-snow nd-roll-trigger group inline-flex items-center gap-4 px-6 py-3.5"
                                >
                                  <RollingText
                                    text={
                                      portal
                                        ? userIsAlumni
                                          ? "OPEN ALUMNI DESK"
                                          : "RSVP IN PORTAL"
                                        : "REGISTER NOW"
                                    }
                                    className="nd-label"
                                  />
                                  <span aria-hidden="true">→</span>
                                </Link>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setSelectedEvent(ev)}
                                data-cursor="button"
                                className="nd-tactile nd-tactile-ghost nd-roll-trigger group inline-flex items-center gap-4 px-6 py-3.5"
                              >
                                <RollingText
                                  text="VIEW RECAP"
                                  className="nd-label"
                                />
                                <span aria-hidden="true">+</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </StaggerReveal>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* 3. White FAQ Section matching page_094 */}
        <QuickFaqSection />

        {/* 4. Dark Contact / Inquiry Band */}
        <LetsTalkSection
          sessionName={sessionName}
          eyebrowTag="HOST OR ATTEND"
          eyebrowSub="DEPT. DESK"
          accentHex="#84CC3D"
          accentVariant="lime"
        />
      </main>

      <LandingFooter />

      {/* Event Detail Modal Drawer */}
      {selectedEvent && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="event-detail-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 sm:p-6"
          onClick={() => setSelectedEvent(null)}
        >
          <div
            className="nd-modal-in relative w-full max-w-2xl bg-[#111111] border border-white/15 text-white overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative aspect-[16/8] w-full overflow-hidden bg-black">
              <Image
                unoptimized
                src={selectedEvent.resolvedImage}
                alt={selectedEvent.title}
                fill
                sizes="680px"
                className="object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#111111] via-black/30 to-transparent" />
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                aria-label="Close event brief"
                className="absolute top-4 right-4 h-10 w-10 bg-black/75 hover:bg-[#F02B42] text-white flex items-center justify-center nd-label transition-colors duration-300"
              >
                ✕
              </button>
              <div className="absolute bottom-4 left-6 flex items-center gap-2">
                <span
                  className={`nd-label px-2.5 py-1 ${
                    selectedEvent.status === "UPCOMING"
                      ? "bg-[#84CC3D] text-[#070707]"
                      : "bg-black/80 text-white border border-white/20"
                  }`}
                >
                  {selectedEvent.status}
                </span>
                <span
                  className={`nd-label px-2.5 py-1 ${
                    getEventCategorySignal(selectedEvent.category).badgeCls
                  }`}
                >
                  {selectedEvent.category}
                </span>
              </div>
            </div>

            <div className="p-6 sm:p-8 space-y-5">
              <h3
                id="event-detail-title"
                className="text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-white"
              >
                {selectedEvent.title}
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4 border-y border-white/[0.08]">
                <div>
                  <p className="nd-label text-white/40 mb-1">DATE &amp; SCHEDULE</p>
                  <p className="text-sm text-white">
                    {formatFullDate(selectedEvent.date)}
                  </p>
                </div>
                <div>
                  <p className="nd-label text-white/40 mb-1">VENUE / LOCATION</p>
                  <p className="text-sm text-white">{selectedEvent.location}</p>
                </div>
              </div>

              <p className="text-sm text-white/70 leading-relaxed">
                {selectedEvent.description}
              </p>

              <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <span className="nd-label text-white/75">
                    {selectedEvent.requiresPayment && selectedEvent.paymentAmount
                      ? `FEE: ₦${selectedEvent.paymentAmount.toLocaleString()}`
                      : "ENTRY: FREE FOR STUDENTS"}
                  </span>
                  {selectedEvent.maxAttendees ? (
                    <span className="nd-label text-white/45">
                      CAPACITY: {selectedEvent.maxAttendees}
                    </span>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {selectedEvent.status === "UPCOMING" && (
                    <button
                      type="button"
                      onClick={() => {
                        const ics = buildSingleEventIcs({
                          uid: `iesa-public-event-${selectedEvent._id}`,
                          title: selectedEvent.title,
                          startDate: selectedEvent.date,
                          location: selectedEvent.location,
                          description: selectedEvent.description,
                        });
                        downloadIcsFile(
                          `IESA_${selectedEvent.title.replace(/[^a-z0-9]+/gi, "_").slice(0, 40)}.ics`,
                          ics,
                        );
                        toast.success("Added event calendar file (.ics)");
                      }}
                      data-cursor="button"
                      className="nd-tactile nd-tactile-ghost inline-flex items-center justify-center px-5 py-3.5 nd-label cursor-pointer"
                    >
                      ADD TO CALENDAR (.ICS)
                    </button>
                  )}

                  <Link
                    href={
                      portal
                        ? selectedEvent.status === "UPCOMING"
                          ? userIsAlumni
                            ? "/alumni/dashboard"
                            : selectedEvent._id.startsWith("curated-")
                              ? "/dashboard/events"
                              : `/dashboard/events?highlight=${selectedEvent._id}`
                          : portal.href
                        : "/register"
                    }
                    data-cursor="button"
                    className={`nd-tactile ${
                      selectedEvent.status === "UPCOMING"
                        ? "nd-tactile-lime"
                        : "nd-tactile-snow"
                    } inline-flex items-center justify-center gap-4 px-6 py-3.5 nd-label`}
                  >
                    {selectedEvent.status === "UPCOMING"
                      ? portal
                        ? userIsAlumni
                          ? "OPEN ALUMNI DESK →"
                          : "OPEN EVENT PORTAL →"
                        : "REGISTER FOR EVENT →"
                      : portal
                        ? `${portal.actionLabel} →`
                        : "JOIN CHAPTER FOR NEXT EDITION →"}
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
