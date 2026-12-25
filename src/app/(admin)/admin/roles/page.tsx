"use client";

import { Suspense } from "react";
import { withAuth } from "@/lib/withAuth";
import RolesTab from "@/components/admin/RolesTab";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { ToolHelpModal, useToolHelp } from "@/components/ui/ToolHelpModal";

function RolesPageInner() {
  const { showHelp, openHelp, closeHelp } = useToolHelp("admin-roles");
  return (
    <>
      <ToolHelpModal toolId="admin-roles" isOpen={showHelp} onClose={closeHelp} />
      <RolesTab onOpenHelp={openHelp} />
    </>
  );
}

function RolesPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[420px] bg-[#121215] border border-white/[0.1] flex flex-col items-center justify-center gap-4">
          <GearSpinner size={44} tone="light" accentColor="#F02B42" label="Loading roles" />
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/45">
            Loading roles management
          </span>
        </div>
      }
    >
      <RolesPageInner />
    </Suspense>
  );
}

export default withAuth(RolesPage, {
  requiredPermission: "role:view",
});
