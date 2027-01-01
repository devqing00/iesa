"use client";

import AdminShell from "@/components/admin/AdminShell";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { useAuth } from "@/context/AuthContext";
import { DMProvider } from "@/context/DMContext";
import { usePermissions } from "@/context/PermissionsContext";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, Suspense } from "react";
import { useSSE } from "@/hooks/useSSE";
import { hasAdminAccess as checkAdminAccess, getPortalDestination } from "@/lib/studentAccess";
import { buildAuthRedirect, pathWithQuery } from "@/lib/authRedirect";

function AdminStatusScreen({ label }: { label: string }) {
  return (
    <div className="min-h-screen bg-[#070707] text-white flex flex-col items-center justify-center gap-5 px-6">
      <GearSpinner size={52} tone="light" accentColor="#F02B42" label={label} />
      <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-white/55">
        {label}
      </p>
    </div>
  );
}

function AdminContent({ children }: { children: React.ReactNode }) {
  useSSE();
  return (
    <DMProvider>
      <AdminShell>{children}</AdminShell>
    </DMProvider>
  );
}

function AdminLayoutInner({ children }: { children: React.ReactNode }) {
  const { user, userProfile, loading } = useAuth();
  const { permissions, isSuperAdmin, loading: permissionsLoading, loaded: permissionsLoaded } = usePermissions();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // User has admin access if they have admin:dashboard permission
  // (graduated Alumni lose admin access unless they are active super_admin)
  const userHasAdminAccess =
    userProfile &&
    checkAdminAccess(userProfile.role, permissions, userProfile.currentLevel, isSuperAdmin);

  useEffect(() => {
    if (loading) return;

    if (!user) {
      const targetPath = pathWithQuery(pathname, searchParams?.toString());
      router.replace(buildAuthRedirect("/login", targetPath));
      return;
    }

    if (permissionsLoading || !permissionsLoaded) return;

    // Redirect users with no admin access directly to their active ecosystem home
    if (userProfile && !userHasAdminAccess) {
      router.replace(
        getPortalDestination({ currentLevel: userProfile.currentLevel, role: "student" }).href,
      );
    }
  }, [
    user,
    userProfile,
    loading,
    permissionsLoading,
    permissionsLoaded,
    userHasAdminAccess,
    pathname,
    searchParams,
    router,
  ]);

  if (loading) {
    return <AdminStatusScreen label="Initializing admin console" />;
  }

  if (!user) return null;

  if (permissionsLoading || !permissionsLoaded) {
    return <AdminStatusScreen label="Verifying console permissions" />;
  }

  if (userProfile && !userHasAdminAccess) {
    return <AdminStatusScreen label="Redirecting to your portal" />;
  }

  return <AdminContent>{children}</AdminContent>;
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<AdminStatusScreen label="Loading admin console" />}>
      <AdminLayoutInner>{children}</AdminLayoutInner>
    </Suspense>
  );
}
