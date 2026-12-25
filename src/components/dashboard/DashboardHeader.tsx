"use client";

import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { getTimeGreeting } from "@/lib/greeting";
import GlobalSearch from "@/components/dashboard/GlobalSearch";
import {
  ChevronEyebrow,
  FilmGrainOverlay,
  LinedGrid,
} from "@/components/landing/MotionPrimitives";
import { TACTILE_GHOST } from "@/components/student/StudentPrimitives";

export default function DashboardHeader({
  title = "Dashboard",
  showGreeting = true,
}: {
  title?: string;
  showGreeting?: boolean;
}) {
  const { userProfile } = useAuth();

  if (title === "Dashboard" && !showGreeting) {
    return null;
  }

  const lvl = userProfile?.level || userProfile?.currentLevel;
  const levelLabel = lvl ? `${String(lvl).replace(/L$/i, "")}L · STUDENT` : "STUDENT PORTAL";

  return (
    <section className="relative bg-[#070707] text-white border-b border-white/[0.12] overflow-x-clip">
      <FilmGrainOverlay opacity={0.35} />
      <LinedGrid dark withTicks />

      <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10 py-6 sm:py-8 flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <ChevronEyebrow tag={`IESAUI MODULE · ${title.toUpperCase()}`} sub={levelLabel} dark />
          <h1 className="font-display font-bold tracking-[-0.03em] text-2xl sm:text-4xl text-white leading-none">
            {showGreeting ? (
              <>
                {getTimeGreeting()}
                {userProfile?.firstName ? `, ${userProfile.firstName}.` : "."}
              </>
            ) : (
              `${title}.`
            )}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3 pb-1">
          <GlobalSearch />
          <Link
            href="/dashboard"
            data-cursor="button"
            className={`${TACTILE_GHOST} px-4 py-2 text-[11px] font-bold`}
          >
            <span>← Overview</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
