"use client";

import { useEffect, useState } from "react";
import { withAuth } from "@/lib/withAuth";
import { ClassRepPortal } from "@/components/class-rep/ClassRepPortal";
import { useAuth } from "@/context/AuthContext";
import { getApiUrl } from "@/lib/api";
import { GearSpinner } from "@/components/ui/GearSpinner";

function FreshersCoordinatorPage() {
  const { getAccessToken } = useAuth();
  const [loading, setLoading] = useState(true);
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function verifyAccess() {
      try {
        const token = await getAccessToken();
        const res = await fetch(getApiUrl("/api/v1/class-rep/freshers/verify"), {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!cancelled) setAllowed(res.ok);
      } catch {
        if (!cancelled) setAllowed(false);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    verifyAccess();
    return () => {
      cancelled = true;
    };
  }, [getAccessToken]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F2F2F2] flex items-center justify-center p-6">
        <div className="bg-white border-2 border-[#070707] p-6 flex items-center gap-3">
          <GearSpinner size={20} className="text-[#070707]" label="Checking access" />
          <span className="font-mono text-xs font-bold uppercase">Checking access…</span>
        </div>
      </div>
    );
  }

  if (!allowed) {
    return (
      <div className="min-h-screen bg-[#F2F2F2] flex items-center justify-center p-4 sm:p-6">
        <div className="max-w-lg w-full bg-white border-2 border-[#070707] border-t-4 border-t-[#F02B42] p-6 sm:p-8 space-y-3">
          <span className="px-2 py-0.5 bg-[#F02B42] text-white font-mono text-[10px] font-bold uppercase">
            Restricted
          </span>
          <h1 className="font-display font-bold text-2xl text-[#070707]">Freshers Access Restricted</h1>
          <p className="text-sm text-black/65 leading-relaxed">
            This portal is reserved for the active Freshers Coordinator role (100L) in the current session.
          </p>
        </div>
      </div>
    );
  }

  return <ClassRepPortal variant="freshers" />;
}

export default withAuth(FreshersCoordinatorPage, {
  requiredPermission: "freshers:manage",
});
