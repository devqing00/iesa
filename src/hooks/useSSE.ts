/**
 * useSSE — Ref-counted singleton real-time WebSocket hook
 *
 * Maintains a single shared WebSocket connection per authenticated user across
 * all mounted layouts (Admin / Student / Alumni) and React StrictMode double
 * mounts. Dispatches SWR `mutate()` calls when backend events arrive.
 */

"use client";

import { useEffect } from "react";
import { mutate } from "swr";
import { useAuth } from "@/context/AuthContext";
import { API_BASE_URL } from "@/lib/api/client";

// Map realtime event types → SWR cache keys that should be revalidated
const EVENT_KEY_MAP: Record<string, string[]> = {
  announcement_created: ["/api/v1/announcements/", "/api/v1/student/dashboard", "/api/v1/admin/stats"],
  announcement_updated: ["/api/v1/announcements/", "/api/v1/student/dashboard"],
  announcement_deleted: ["/api/v1/announcements/", "/api/v1/student/dashboard", "/api/v1/admin/stats"],
  event_created: ["/api/v1/events/", "/api/v1/student/dashboard", "/api/v1/admin/stats"],
  event_updated: ["/api/v1/events/", "/api/v1/student/dashboard", "/api/v1/admin/stats"],
  event_deleted: ["/api/v1/events/", "/api/v1/student/dashboard", "/api/v1/admin/stats"],
  payment_created: ["/api/v1/payments/", "/api/v1/student/dashboard", "/api/v1/admin/stats"],
  enrollment_created: ["/api/v1/admin/stats"],
  enrollment_deleted: ["/api/v1/admin/stats"],
  notification_created: ["/api/v1/notifications/"],
  class_status_updated: ["/api/v1/student/dashboard", "/api/v1/timetable/classes"],
  class_cancelled: ["/api/v1/student/dashboard", "/api/v1/timetable/classes"],
};

const NOTIFICATION_EVENTS = new Set([
  "notification_created",
  "announcement_created",
  "announcement_updated",
  "announcement_deleted",
  "event_created",
  "payment_created",
  "class_status_updated",
  "class_cancelled",
]);

const TIMETABLE_EVENTS = new Set([
  "class_status_updated",
  "class_cancelled",
]);

function revalidateForEvent(eventType: string) {
  const keys = EVENT_KEY_MAP[eventType];
  if (!keys) return;
  for (const key of keys) {
    void mutate(key);
  }
  if (NOTIFICATION_EVENTS.has(eventType)) {
    window.dispatchEvent(new CustomEvent("sse:notification"));
  }
  if (TIMETABLE_EVENTS.has(eventType)) {
    window.dispatchEvent(new CustomEvent("sse:timetable"));
  }
}

function buildRealtimeWsUrl(token: string): string {
  const base = new URL(API_BASE_URL);
  base.protocol = base.protocol === "https:" ? "wss:" : "ws:";
  base.pathname = `${base.pathname.replace(/\/$/, "")}/api/v1/sse/ws`;
  base.search = new URLSearchParams({ token }).toString();
  return base.toString();
}

// ── Module-level singleton connection state ─────────────────────────────────
let sharedWs: WebSocket | null = null;
let subscriberCount = 0;
let activeUserId: string | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let closeGraceTimer: ReturnType<typeof setTimeout> | null = null;
let retryCount = 0;
let connectGeneration = 0;
let latestTokenGetter: (() => Promise<string | null>) | null = null;

function clearTimers() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (closeGraceTimer) {
    clearTimeout(closeGraceTimer);
    closeGraceTimer = null;
  }
}

function closeSharedSocket() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  const ws = sharedWs;
  sharedWs = null;
  activeUserId = null;
  if (ws) {
    ws.onopen = null;
    ws.onmessage = null;
    ws.onerror = null;
    ws.onclose = null;
    try {
      ws.close();
    } catch {
      // ignore close errors
    }
  }
}

async function ensureConnected(uid: string) {
  if (typeof window === "undefined") return;

  if (
    sharedWs &&
    activeUserId === uid &&
    (sharedWs.readyState === WebSocket.OPEN || sharedWs.readyState === WebSocket.CONNECTING)
  ) {
    return;
  }

  if (activeUserId && activeUserId !== uid) {
    closeSharedSocket();
  }

  const myGen = ++connectGeneration;
  const getToken = latestTokenGetter;
  if (!getToken) return;

  const token = await getToken();
  if (!token || connectGeneration !== myGen || subscriberCount === 0) {
    return;
  }

  // Re-check in case another call opened a socket while awaiting token
  if (
    sharedWs &&
    activeUserId === uid &&
    (sharedWs.readyState === WebSocket.OPEN || sharedWs.readyState === WebSocket.CONNECTING)
  ) {
    return;
  }

  closeSharedSocket();
  activeUserId = uid;

  const ws = new WebSocket(buildRealtimeWsUrl(token));
  sharedWs = ws;

  ws.onopen = () => {
    retryCount = 0;
  };

  ws.onmessage = (event) => {
    try {
      const parsed = JSON.parse(event.data) as { type?: string };
      const eventType = parsed?.type;
      if (!eventType || eventType === "heartbeat" || eventType === "pong") return;
      revalidateForEvent(eventType);
    } catch {
      // ignore malformed frames
    }
  };

  ws.onerror = () => {
    try {
      ws.close();
    } catch {
      // ignore
    }
  };

  ws.onclose = () => {
    if (sharedWs !== ws) return;
    sharedWs = null;
    if (subscriberCount <= 0 || !activeUserId) return;

    const targetUid = activeUserId;
    const delay = Math.min(1000 * 2 ** retryCount, 30_000);
    retryCount += 1;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      if (subscriberCount > 0 && activeUserId === targetUid) {
        void ensureConnected(targetUid);
      }
    }, delay);
  };
}

/**
 * Opens or reuses the shared authenticated WebSocket stream.
 */
export function useSSE() {
  const { user, getAccessToken } = useAuth();
  const uid = user?.id ?? null;

  useEffect(() => {
    latestTokenGetter = getAccessToken;
  }, [getAccessToken]);

  useEffect(() => {
    if (!uid) {
      closeSharedSocket();
      return;
    }

    if (closeGraceTimer) {
      clearTimeout(closeGraceTimer);
      closeGraceTimer = null;
    }

    subscriberCount += 1;
    void ensureConnected(uid);

    return () => {
      subscriberCount = Math.max(0, subscriberCount - 1);
      if (subscriberCount === 0) {
        // Short grace period avoids churn during React StrictMode double-mounts
        // and instant Admin ↔ Student layout transitions.
        clearTimers();
        closeGraceTimer = setTimeout(() => {
          closeGraceTimer = null;
          if (subscriberCount === 0) {
            connectGeneration += 1;
            closeSharedSocket();
          }
        }, 300);
      }
    };
  }, [uid]);
}
