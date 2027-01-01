"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";
import { AuthProvider } from "@/context/AuthContext";
import { PresenceProvider } from "@/components/PresenceProvider";
import { SessionProvider } from "@/context/SessionContext";
import { PermissionsProvider } from "@/context/PermissionsContext";
import { FestiveProvider } from "@/context/FestiveContext";
import { ToastProvider } from "@/components/ui";
import ServiceWorkerManager from "@/components/layout/ServiceWorkerManager";
import { RateLimitOverlay } from "@/components/ui/RateLimitOverlay";
import EcosystemRouteTransition from "@/components/ui/EcosystemRouteTransition";
import CommandPalette from "@/components/ui/CommandPalette";
import { Toaster } from "sonner";
import * as React from "react";

export function ThemeProvider({
  children,
  ...props
}: React.ComponentProps<typeof NextThemesProvider>) {
  return <NextThemesProvider {...props}>{children}</NextThemesProvider>;
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="light"
      disableTransitionOnChange
    >
      <AuthProvider>
        <PresenceProvider>
          <SessionProvider>
            <PermissionsProvider>
              <FestiveProvider>
              <ServiceWorkerManager />
              <EcosystemRouteTransition />
              <CommandPalette />
              <ToastProvider>{children}</ToastProvider>
              <Toaster
                position="top-right"
                toastOptions={{
                  classNames: {
                    toast: "font-sans font-medium text-sm border-2 border-[#070707] shadow-[4px_4px_0_0_rgba(0,0,0,0.28)] rounded-none",
                    title: "font-display font-semibold",
                    description: "font-normal",
                    success: "bg-[#3EA898] text-white border-[#070707]",
                    error: "bg-[#F02B42] text-white border-[#070707]",
                    warning: "bg-[#E0B434] text-[#070707] border-[#070707]",
                    info: "bg-[#8E74D1] text-white border-[#070707]",
                  },
                }}
              />
              <RateLimitOverlay />
              </FestiveProvider>
            </PermissionsProvider>
          </SessionProvider>
        </PresenceProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
