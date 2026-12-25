"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { getMyIepodProfile, getMyTimpInfo } from "@/lib/api";
import { usePermissions } from "@/context/PermissionsContext";
import {
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
} from "@/components/landing/MotionPrimitives";
import { TextReveal } from "@/components/landing/TextReveal";
import {
  Student3DIcon,
  TACTILE_DARK,
  TACTILE_LIGHT,
  type StudentIcon3DKind,
} from "@/components/student/StudentPrimitives";

const SIGNAL = {
  crimson: "#F02B42",
  teal: "#3EA898",
  lavender: "#8E74D1",
  sunny: "#E0B434",
  lime: "#84CC3D",
  obsidian: "#070707",
} as const;

interface HubItem {
  id: "iepod" | "timp" | "alumni";
  name: string;
  tag: string;
  description: string;
  href: string;
  iconKind: StudentIcon3DKind;
  accent: string;
  badgeInk: string;
  cta: string;
}

const HUBS: HubItem[] = [
  {
    id: "iepod",
    name: "IEPOD",
    tag: "01 · Career Track",
    description:
      "Take your niche audit, complete phase quizzes, and work on real team projects.",
    href: "/dashboard/iepod",
    iconKind: "growth",
    accent: SIGNAL.lime,
    badgeInk: SIGNAL.obsidian,
    cta: "Open IEPOD",
  },
  {
    id: "timp",
    name: "TIMP",
    tag: "02 · Peer Mentoring",
    description:
      "The IESA Mentoring Project — get paired with a mentor or guide junior students across the session.",
    href: "/dashboard/timp",
    iconKind: "network",
    accent: SIGNAL.teal,
    badgeInk: SIGNAL.obsidian,
    cta: "Open TIMP",
  },
  {
    id: "alumni",
    name: "Alumni Bridge",
    tag: "03 · Graduate Network",
    description:
      "Connect with UI IPE graduates for mentorship chats, SIWES leads, and career advice.",
    href: "/dashboard/alumni",
    iconKind: "mentorship",
    accent: SIGNAL.lavender,
    badgeInk: "#FFFFFF",
    cta: "Open Alumni Bridge",
  },
];

export default function HubsPage() {
  const { hasAnyPermission } = usePermissions();
  const [iepodStatus, setIepodStatus] = useState<string | null>(null);
  const [timpStatus, setTimpStatus] = useState<string | null>(null);

  const isIepodAdmin = hasAnyPermission(["iepod:manage", "iepod:view"]);
  const isTimpAdmin = hasAnyPermission(["timp:manage"]);

  useEffect(() => {
    let active = true;

    if (!isIepodAdmin) {
      getMyIepodProfile()
        .then((p) => {
          if (!active || !p?.registered) return;
          const reg = p.registration;
          if (reg?.completedPhases?.length === 3) setIepodStatus("Completed");
          else if (reg?.status === "approved") setIepodStatus("Active");
          else if (reg?.status === "pending") setIepodStatus("Pending");
          else setIepodStatus("Registered");
        })
        .catch(() => {});
    }

    getMyTimpInfo()
      .then((info) => {
        if (!active) return;
        if (info.isMentor && info.pairs.length > 0) setTimpStatus("Mentoring");
        else if (info.isMentee) setTimpStatus("Paired");
        else if (info.application) {
          setTimpStatus(info.application.status === "approved" ? "Approved" : "Applied");
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [isIepodAdmin]);

  const hubsWithState = useMemo(
    () =>
      HUBS.map((hub) => {
        if (hub.id === "iepod") {
          return {
            ...hub,
            href: isIepodAdmin ? "/dashboard/iepod/manage" : hub.href,
            status: isIepodAdmin ? "Manage" : iepodStatus ?? "Explore",
            cta: isIepodAdmin ? "Manage IEPOD" : hub.cta,
          };
        }
        if (hub.id === "timp") {
          return {
            ...hub,
            href: isTimpAdmin ? "/dashboard/timp/manage" : hub.href,
            status: isTimpAdmin ? "Manage" : timpStatus ?? "Explore",
            cta: isTimpAdmin ? "Manage TIMP" : hub.cta,
          };
        }
        return { ...hub, status: "Open" };
      }),
    [isIepodAdmin, isTimpAdmin, iepodStatus, timpStatus],
  );

  return (
    <main id="main-content" className="min-h-screen bg-[#F2F2F2] text-[#070707]">
      {/* ═══ FULL-VIEWPORT HERO + 3-TILE SIGNAL STRIP ═══ */}
      <div className="flex flex-col min-h-[calc(100svh-44px)]">
        <section className="relative flex-1 flex flex-col justify-center bg-[#070707] text-white border-b border-white/[0.12] overflow-x-clip">
          <HeroToroidalVortexCanvas variant="hero" />
          <FilmGrainOverlay opacity={0.48} />
          <LinedGrid dark withTicks />

          <div className="relative z-10 mx-auto w-full max-w-[1440px] px-4 sm:px-8 lg:px-10 py-14 sm:py-20">
            <div className="max-w-3xl mx-auto flex flex-col items-center text-center space-y-4">
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/45">
                UI IPE · Development Programs
              </span>

              <TextReveal
                as="h1"
                trigger="onAppear"
                duration={140}
                pause={0}
                delay={0}
                text="Hubs."
                revealColor="#3EA898"
                revealColor2="#FFFFFF"
                beforeColor="rgba(255,255,255,0.14)"
                afterColor="#FFFFFF"
                className="font-display font-normal tracking-[-0.035em] text-4xl sm:text-5xl lg:text-6xl leading-[1.02] text-white"
              />

              <p className="text-sm sm:text-base text-white/65 max-w-lg leading-relaxed">
                Three tracks to build skills, find a mentor, and connect with UI IPE graduates.
              </p>
            </div>
          </div>
        </section>

        {/* Full-width 3-tile live status strip */}
        <div className="w-full grid grid-cols-1 sm:grid-cols-3 border-b-2 border-[#070707]">
          {hubsWithState.map((hub, idx) => (
            <Link
              key={hub.id}
              href={hub.href}
              style={{ backgroundColor: hub.accent, color: hub.badgeInk }}
              className={`px-6 sm:px-8 py-5 sm:py-6 hover:brightness-95 transition-all flex items-center justify-between gap-3 ${
                idx < 2 ? "border-b sm:border-b-0 sm:border-r border-[#070707]/25" : ""
              }`}
            >
              <div>
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-75">
                  {hub.name}
                </p>
                <p className="font-display font-bold text-2xl sm:text-3xl mt-0.5 leading-none">
                  {hub.status}
                </p>
              </div>
              <span className="font-mono text-lg font-bold" aria-hidden="true">
                →
              </span>
            </Link>
          ))}
        </div>
      </div>

      {/* ═══ HUB CARDS ═══ */}
      <section className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {hubsWithState.map((hub) => (
            <article
              key={hub.id}
              className="bg-white border-2 border-[#070707] flex flex-col justify-between transition-colors hover:bg-[#FAFAFA]"
              style={{ borderTopWidth: 4, borderTopColor: hub.accent }}
            >
              <div className="p-6 sm:p-7 space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-2">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-black/45 block">
                      {hub.tag}
                    </span>
                    <span
                      className="inline-block font-mono text-[10px] font-bold uppercase px-2 py-0.5"
                      style={{ backgroundColor: hub.accent, color: hub.badgeInk }}
                    >
                      {hub.status}
                    </span>
                  </div>
                  <Student3DIcon kind={hub.iconKind} size={76} highlight="dark" />
                </div>

                <div className="space-y-2">
                  <h2 className="font-display font-bold text-2xl text-[#070707] tracking-tight">
                    {hub.name}
                  </h2>
                  <p className="text-sm text-black/65 leading-relaxed">{hub.description}</p>
                </div>
              </div>

              <div className="p-6 pt-0 space-y-2.5">
                <Link
                  href={hub.href}
                  className={`${TACTILE_DARK} w-full justify-between px-5 py-3 font-mono text-[11px] font-bold uppercase tracking-wider`}
                >
                  <span>{hub.cta}</span>
                  <span aria-hidden="true">→</span>
                </Link>
                {hub.id === "timp" && isTimpAdmin && (
                  <Link
                    href="/dashboard/timp"
                    className={`${TACTILE_LIGHT} w-full justify-between px-5 py-2.5 font-mono text-[10px] font-bold uppercase tracking-wider`}
                  >
                    <span>Student View</span>
                    <span aria-hidden="true">→</span>
                  </Link>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
