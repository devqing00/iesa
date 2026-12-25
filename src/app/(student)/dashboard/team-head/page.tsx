"use client";

import Link from "next/link";
import { withAuth } from "@/lib/withAuth";
import { TeamHeadPortal } from "@/components/team-head/TeamHeadPortal";
import { usePermissions } from "@/context/PermissionsContext";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { TACTILE_DARK, TACTILE_LIGHT } from "@/components/student/StudentPrimitives";

function StudentTeamHeadPage() {
  const { hasPermission, loading: permissionsLoading, loaded: permissionsLoaded } = usePermissions();

  if (permissionsLoading || !permissionsLoaded) {
    return (
      <div className="min-h-[70vh] bg-[#F2F2F2] flex items-center justify-center p-6">
        <div className="bg-white border-2 border-[#070707] px-6 py-4 flex items-center gap-3">
          <GearSpinner size={18} className="text-[#070707]" label="Loading team portal" />
          <span className="font-mono text-xs font-bold uppercase tracking-wider">
            Loading team portal…
          </span>
        </div>
      </div>
    );
  }

  if (!hasPermission("team_head:view_members")) {
    return (
      <main id="main-content" className="min-h-[70vh] bg-[#F2F2F2] flex items-center justify-center p-4 sm:p-6">
        <section className="max-w-lg w-full bg-white border-2 border-[#070707] border-t-4 border-t-[#F02B42] p-6 sm:p-8 space-y-4">
          <span className="inline-block px-2 py-0.5 bg-[#F02B42] text-white font-mono text-[10px] font-bold uppercase">
            Restricted
          </span>
          <h1 className="font-display font-bold text-2xl text-[#070707]">
            Team Head Access Required
          </h1>
          <p className="text-sm text-black/65 leading-relaxed">
            This portal is available to students assigned as Team Heads in the active session.
          </p>
          <div className="flex flex-wrap gap-1 pt-2">
            <Link
              href="/dashboard/teams"
              className={`${TACTILE_DARK} nd-tactile-join-left px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-wider`}
            >
              Go to Teams
            </Link>
            <Link
              href="/dashboard/applications"
              className={`${TACTILE_LIGHT} nd-tactile-join-right px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-wider`}
            >
              View Applications
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return <TeamHeadPortal />;
}

export default withAuth(StudentTeamHeadPage);
