"use client";

import { useEffect } from "react";
import { useAuth } from "@/context/AuthContext";
import { getApiUrl } from "@/lib/api";

export function usePresence() {
  const { user, firebaseUser } = useAuth();

  useEffect(() => {
    if (!user || !firebaseUser) return;

    let cancelled = false;
    let activeController: AbortController | null = null;

    const pingPresence = async () => {
      if (cancelled) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;

      activeController?.abort();
      const controller = new AbortController();
      activeController = controller;

      try {
        const token = await firebaseUser.getIdToken();
        if (cancelled || controller.signal.aborted) return;
        await fetch(getApiUrl("/api/v1/users/me/presence"), {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
          },
          signal: controller.signal,
        });
      } catch {
        // Presence heartbeats are best-effort; ignore transient network/abort errors
      }
    };

    void pingPresence();

    const interval = setInterval(() => {
      void pingPresence();
    }, 3 * 60 * 1000);

    return () => {
      cancelled = true;
      activeController?.abort();
      clearInterval(interval);
    };
  }, [user, firebaseUser]);
}
