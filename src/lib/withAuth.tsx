"use client";

import { useEffect, ComponentType } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { usePermissions } from "@/context/PermissionsContext";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { buildAuthRedirect, pathWithQuery } from "@/lib/authRedirect";
import { getPortalDestination } from "@/lib/studentAccess";

interface WithAuthOptions {
  requiredPermission?: string;
  requiredPermissions?: string[]; // ALL permissions required
  anyPermission?: string[]; // ANY permission required
  allowedRoles?: string[];
  redirectTo?: string;
}

/**
 * Higher-Order Component for protecting routes with authentication and permissions.
 * 
 * Usage:
 * 
 * // Require authentication only
 * export default withAuth(MyComponent);
 * 
 * // Require specific permission
 * export default withAuth(MyComponent, { 
 *   requiredPermission: "announcement:create" 
 * });
 * 
 * // Require ANY of multiple permissions
 * export default withAuth(MyComponent, { 
 *   anyPermission: ["event:create", "event:edit"] 
 * });
 * 
 * // Require ALL permissions
 * export default withAuth(MyComponent, { 
 *   requiredPermissions: ["payment:approve", "payment:edit"] 
 * });
 * 
 * // Require role (legacy, prefer permissions)
 * export default withAuth(MyComponent, { 
 *   allowedRoles: ["admin", "exco"] 
 * });
 */
export function withAuth<P extends object>(
  Component: ComponentType<P>,
  options: WithAuthOptions = {}
) {
  return function AuthenticatedComponent(props: P) {
    const { user, userProfile, loading: authLoading } = useAuth();
    const { hasPermission, hasAnyPermission, hasAllPermissions, loading: permissionsLoading, loaded: permissionsLoaded } = usePermissions();
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();

    const {
      requiredPermission,
      requiredPermissions,
      anyPermission,
      allowedRoles,
      redirectTo = "/login",
    } = options;

    useEffect(() => {
      // Redirect unauthenticated users immediately without waiting for permissions
      if (authLoading) return;

      if (!user) {
        const targetPath = pathWithQuery(pathname, searchParams?.toString());
        router.push(buildAuthRedirect(redirectTo, targetPath));
        return;
      }

      // Wait for permissions to load once authenticated
      if (permissionsLoading || !permissionsLoaded) return;

      // Determine correct dashboard based on active user ecosystem & role
      const dashboardPath = getPortalDestination(userProfile).href;

      // Helper to show toast once and redirect
      const denyAccess = () => {
        router.replace(dashboardPath);
      };

      // Check role-based access (legacy)
      if (allowedRoles && userProfile && !allowedRoles.includes(userProfile.role)) {
        denyAccess();
        return;
      }

      // Check single permission
      if (requiredPermission && !hasPermission(requiredPermission)) {
        denyAccess();
        return;
      }

      // Check ANY permission
      if (anyPermission && !hasAnyPermission(anyPermission)) {
        denyAccess();
        return;
      }

      // Check ALL permissions
      if (requiredPermissions && !hasAllPermissions(requiredPermissions)) {
        denyAccess();
        return;
      }
    }, [
      user,
      userProfile,
      authLoading,
      permissionsLoading,
      permissionsLoaded,
      hasPermission,
      hasAnyPermission,
      hasAllPermissions,
      requiredPermission,
      requiredPermissions,
      anyPermission,
      allowedRoles,
      redirectTo,
      pathname,
      searchParams,
      router,
    ]);

    // Show ecosystem-aware loading state
    if (authLoading || (user && (permissionsLoading || !permissionsLoaded))) {
      const isAdminRoute = pathname?.startsWith("/admin");
      if (isAdminRoute) {
        return (
          <div className="min-h-[60vh] w-full bg-[#09090B] text-white flex flex-col items-center justify-center gap-4 px-6">
            <GearSpinner size={44} tone="light" accentColor="#F02B42" label="Loading admin view" />
            <p className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-white/50">
              Loading module...
            </p>
          </div>
        );
      }
      return (
        <div className="min-h-[60vh] w-full bg-[#FAFAFA] text-[#111111] flex flex-col items-center justify-center gap-4 px-6">
          <GearSpinner size={40} tone="dark" label="Loading page" />
          <p className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-black/45">
            Loading...
          </p>
        </div>
      );
    }

    // Don't render if not authenticated/authorized
    if (!user) return null;

    if (allowedRoles && userProfile && !allowedRoles.includes(userProfile.role)) {
      return null;
    }

    if (requiredPermission && !hasPermission(requiredPermission)) {
      return null;
    }

    if (anyPermission && !hasAnyPermission(anyPermission)) {
      return null;
    }

    if (requiredPermissions && !hasAllPermissions(requiredPermissions)) {
      return null;
    }

    return <Component {...props} />;
  };
}

/**
 * Hook for checking permissions in components.
 * 
 * Usage:
 * const canCreate = usePermissionCheck("announcement:create");
 * if (canCreate) {
 *   return <CreateButton />;
 * }
 */
export function usePermissionCheck(permission: string): boolean {
  const { hasPermission } = usePermissions();
  return hasPermission(permission);
}

/**
 * Component for conditionally rendering based on permissions.
 * 
 * Usage:
 * <PermissionGate permission="announcement:create">
 *   <CreateAnnouncementButton />
 * </PermissionGate>
 */
interface PermissionGateProps {
  permission?: string;
  anyPermission?: string[];
  allPermissions?: string[];
  fallback?: React.ReactNode;
  children: React.ReactNode;
}

export function PermissionGate({
  permission,
  anyPermission,
  allPermissions,
  fallback = null,
  children,
}: PermissionGateProps) {
  const { hasPermission, hasAnyPermission, hasAllPermissions } = usePermissions();

  let hasAccess = true;

  if (permission) {
    hasAccess = hasPermission(permission);
  } else if (anyPermission) {
    hasAccess = hasAnyPermission(anyPermission);
  } else if (allPermissions) {
    hasAccess = hasAllPermissions(allPermissions);
  }

  return hasAccess ? <>{children}</> : <>{fallback}</>;
}
