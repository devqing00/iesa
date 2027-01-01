"use client";

import StudentShell from "@/components/student/StudentShell";
import AutoPushEnrollment from "@/components/dashboard/AutoPushEnrollment";
import { ContextPopup } from "@/components/dashboard/ContextPopup";
import FloatingToolPopup from "@/components/ui/FloatingToolPopup";
import FullScreenLoader from "@/components/ui/FullScreenLoader";
import { useAuth } from "@/context/AuthContext";
import { SidebarProvider } from "@/context/SidebarContext";
import { DMProvider } from "@/context/DMContext";
import { FloatingToolProvider } from "@/context/FloatingToolContext";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { useEffect, Suspense } from "react";
import { useSSE } from "@/hooks/useSSE";
import { isExternalStudent, isRouteAllowedForExternal, isAlumni } from "@/lib/studentAccess";
import { buildAuthRedirect, pathWithQuery } from "@/lib/authRedirect";

function DashboardContent({ children }: { children: React.ReactNode }) {
  useSSE();

  return (
    <StudentShell>
      <AutoPushEnrollment />
      <ContextPopup />
      {children}
      <FloatingToolPopup />
    </StudentShell>
  );
}

function DashboardLayoutInner({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, userProfile, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Redirect unauthenticated users to login
  useEffect(() => {
    if (!loading && !user) {
      const targetPath = pathWithQuery(pathname, searchParams?.toString());
      router.replace(buildAuthRedirect("/login", targetPath));
    }
  }, [user, loading, pathname, searchParams, router]);

  // Redirect external students from restricted routes
  useEffect(() => {
    if (loading || !user || !userProfile) return;
    
    // Redirect Alumni to their ecosystem (preserving receipt QR & payment return links)
    if (isAlumni(userProfile.currentLevel)) {
      const qs = searchParams?.toString();
      const suffix = qs ? `?${qs}` : "";
      if (pathname === "/dashboard/receipt") {
        router.replace(`/alumni/receipt${suffix}`);
        return;
      }
      if (pathname === "/dashboard/payments") {
        router.replace(`/alumni/dues${suffix}`);
        return;
      }
      router.replace("/alumni/dashboard");
      return;
    }

    if (isExternalStudent(userProfile.department, userProfile.isExternalStudent) && !isRouteAllowedForExternal(pathname)) {
      router.replace("/dashboard");
    }
  }, [loading, user, userProfile, pathname, searchParams, router]);

  if (loading || !user || !userProfile) {
    return <FullScreenLoader size="sm" ecosystem="student" label="Student Hub" />;
  }

  // Prevent any split-second student UI render before redirect completes
  if (isAlumni(userProfile.currentLevel)) {
    return <FullScreenLoader size="sm" ecosystem="alumni" label="Alumni Desk" />;
  }

  if (
    isExternalStudent(userProfile.department, userProfile.isExternalStudent) &&
    !isRouteAllowedForExternal(pathname)
  ) {
    return <FullScreenLoader size="sm" ecosystem="student" label="Student Overview" />;
  }

  return (
    <SidebarProvider>
      <DMProvider>
        <FloatingToolProvider>
          <DashboardContent>{children}</DashboardContent>
        </FloatingToolProvider>
      </DMProvider>
    </SidebarProvider>
  );
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<FullScreenLoader size="sm" label="Loading..." />}>
      <DashboardLayoutInner>{children}</DashboardLayoutInner>
    </Suspense>
  );
}
