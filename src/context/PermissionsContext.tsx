"use client";

import {
  createContext,
  useContext,
  useState,
  useEffect,
  ReactNode,
  useCallback,
  useMemo,
} from "react";
import { useAuth } from "./AuthContext";
import { getApiUrl } from "@/lib/api";

import { isAlumni } from "@/lib/studentAccess";

interface PermissionsContextType {
  permissions: string[];
  isSuperAdmin: boolean;
  loaded: boolean;
  hasPermission: (permission: string) => boolean;
  hasAnyPermission: (permissions: string[]) => boolean;
  hasAllPermissions: (permissions: string[]) => boolean;
  loading: boolean;
  refetch: () => Promise<void>;
}

const PermissionsContext = createContext<PermissionsContextType>({
  permissions: [],
  isSuperAdmin: false,
  loaded: false,
  hasPermission: () => false,
  hasAnyPermission: () => false,
  hasAllPermissions: () => false,
  loading: true,
  refetch: async () => {},
});

export const usePermissions = () => useContext(PermissionsContext);

export function PermissionsProvider({ children }: { children: ReactNode }) {
  const { user, userProfile, getAccessToken } = useAuth();
  const [permissions, setPermissions] = useState<string[]>([]);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);

  const fetchPermissions = useCallback(async () => {
    // Always gate with loading=true while fetching to prevent race conditions
    // (e.g., withAuth seeing stale empty permissions during account switch)
    setLoading(true);

    if (!user || !userProfile) {
      setPermissions([]);
      setIsSuperAdmin(false);
      setLoading(false);
      setLoaded(false);
      return;
    }

    try {
      const token = await getAccessToken();
      if (!token) {
        setPermissions([]);
        setIsSuperAdmin(false);
        setLoading(false);
        setLoaded(false);
        return;
      }

      // Fetch user's permissions from backend
      const response = await fetch(getApiUrl("/api/v1/users/me/permissions"), {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const userIsAlumni = isAlumni(userProfile.currentLevel);

      const ensureAdminDashboardAccess = async (currentPermissions: string[]) => {
        // Hard post-graduation lockout: NEVER elevate Alumni accounts via client fallback
        if (userIsAlumni) return currentPermissions;
        if (currentPermissions.includes("admin:dashboard")) return currentPermissions;

        try {
          const rolesRes = await fetch(getApiUrl("/api/v1/roles/my-roles/current"), {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          });

          if (!rolesRes.ok) return currentPermissions;

          const roles = await rolesRes.json();
          const adminDashboardPositions = new Set([
            "super_admin",
            "admin",
            "president",
            "general_secretary",
            "treasurer",
            "financial_secretary",
            "pro",
          ]);

          const hasEligibleActiveRole = Array.isArray(roles)
            && roles.some((role: { position?: string; isActive?: boolean; session?: { isActive?: boolean } }) => {
              const position = role?.position;
              const roleIsActive = Boolean(role?.isActive);
              const sessionIsActive = role?.session?.isActive;
              return Boolean(
                position
                && adminDashboardPositions.has(position)
                && roleIsActive
                && (sessionIsActive === undefined || sessionIsActive === true)
              );
            });

          if (!hasEligibleActiveRole) return currentPermissions;

          return [...currentPermissions, "admin:dashboard"];
        } catch {
          return currentPermissions;
        }
      };

      if (response.ok) {
        const data = await response.json();
        const perms = data.permissions || [];
        const superFlag = Boolean(data.isSuperAdmin);
        setIsSuperAdmin(superFlag);
        // Trust the backend strictly for graduated Alumni accounts (only super_admin keeps console access)
        if (userIsAlumni && !superFlag) {
          setPermissions([]);
        } else {
          setPermissions(await ensureAdminDashboardAccess(perms));
        }
      } else {
        setIsSuperAdmin(false);
        setPermissions(userIsAlumni ? [] : await ensureAdminDashboardAccess([]));
      }
    } catch {
      setIsSuperAdmin(false);
      setPermissions([]);
    } finally {
      setLoading(false);
      setLoaded(true);
    }
  }, [user, userProfile, getAccessToken]);

  useEffect(() => {
    fetchPermissions();
  }, [fetchPermissions]);

  // Throttled focus refresh so an already-open tab of a newly graduated executive
  // loses admin permissions cleanly without requiring manual reload.
  useEffect(() => {
    if (!user || !userProfile) return;
    let lastCheck = Date.now();
    const onFocus = () => {
      if (Date.now() - lastCheck < 30_000) return;
      lastCheck = Date.now();
      void fetchPermissions();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [user, userProfile, fetchPermissions]);

  // Safety timeout: if permissions never load (e.g. old Safari where Firebase
  // or fetch silently hangs), unblock withAuth after 10 seconds.
  useEffect(() => {
    if (loaded) return; // already done, no timer needed
    const safetyTimer = setTimeout(() => {
      setLoading(false);
      setLoaded(true);
    }, 10000);
    return () => clearTimeout(safetyTimer);
  }, [loaded]);

  useEffect(() => {
    if (!user || !userProfile || loaded || loading) return;

    const retryTimer = setTimeout(() => {
      fetchPermissions();
    }, 300);

    return () => clearTimeout(retryTimer);
  }, [user, userProfile, loaded, loading, fetchPermissions]);

  // Stabilize permission check functions to prevent unnecessary re-renders
  const hasPermission = useCallback((permission: string): boolean => {
    return permissions.includes(permission);
  }, [permissions]);

  const hasAnyPermission = useCallback((perms: string[]): boolean => {
    return perms.some((p) => permissions.includes(p));
  }, [permissions]);

  const hasAllPermissions = useCallback((perms: string[]): boolean => {
    return perms.every((p) => permissions.includes(p));
  }, [permissions]);

  const contextValue = useMemo(
    () => ({
      permissions,
      isSuperAdmin,
      loaded,
      hasPermission,
      hasAnyPermission,
      hasAllPermissions,
      loading,
      refetch: fetchPermissions,
    }),
    [permissions, isSuperAdmin, loaded, hasPermission, hasAnyPermission, hasAllPermissions, loading, fetchPermissions]
  );

  return (
    <PermissionsContext.Provider value={contextValue}>
      {children}
    </PermissionsContext.Provider>
  );
}
