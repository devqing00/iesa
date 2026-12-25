"use client";

import { useEffect, useRef, useState } from "react";
import { usePushNotifications } from "@/hooks/usePushNotifications";
import { Modal } from "@/components/ui/Modal";
import { TACTILE_DARK, TACTILE_LIGHT } from "@/components/student/StudentPrimitives";

const DISMISS_KEY = "iesa_push_prompt_dismissed_v1";
const DISMISS_DURATION_MS = 24 * 60 * 60 * 1000;

function readInitialDismissed(): boolean {
  if (typeof window === "undefined") return true;
  const stored = window.localStorage.getItem(DISMISS_KEY);
  if (!stored) return false;
  if (stored === "1") {
    window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
    return true;
  }
  const dismissedAt = Number(stored);
  if (!Number.isFinite(dismissedAt)) {
    window.localStorage.removeItem(DISMISS_KEY);
    return false;
  }
  const isWithinSnooze = Date.now() - dismissedAt < DISMISS_DURATION_MS;
  if (!isWithinSnooze) {
    window.localStorage.removeItem(DISMISS_KEY);
  }
  return isWithinSnooze;
}

export default function AutoPushEnrollment() {
  const { supported, permission, subscribed, loading, error, subscribe } = usePushNotifications();
  const attemptedAutoEnrollRef = useRef(false);
  const [dismissed, setDismissed] = useState<boolean>(readInitialDismissed);

  useEffect(() => {
    if (!supported) return;
    if (permission !== "granted") return;
    if (subscribed || loading) return;
    if (attemptedAutoEnrollRef.current) return;

    attemptedAutoEnrollRef.current = true;
    void subscribe();
  }, [supported, permission, subscribed, loading, subscribe]);

  const hidePrompt = () => {
    setDismissed(true);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
    }
  };

  const showModal = supported && !subscribed && permission === "default" && !dismissed;
  if (!showModal) return null;

  return (
    <Modal isOpen={showModal} onClose={hidePrompt} title="Stay Updated Instantly" size="md">
      <div className="space-y-4">
        <p className="text-sm text-black/70 leading-relaxed">
          Allow notifications so you never miss urgent announcements, payment deadlines, or timetable changes.
        </p>
        <div className="border-2 border-[#070707] border-l-4 border-l-[#84CC3D] bg-[#F5F9EE] p-3 text-xs font-medium text-[#070707]">
          You will receive alerts even when this tab is closed.
        </div>
        {error && (
          <div className="border-2 border-[#F02B42] border-l-4 border-l-[#F02B42] bg-[#FFF1F2] p-3 text-xs text-[#B81D30]">
            {error}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => void subscribe()}
            disabled={loading}
            className={`${TACTILE_DARK} px-5 py-2.5 text-xs font-bold disabled:opacity-60`}
          >
            {loading ? "Enabling..." : "Enable Notifications"}
          </button>
          <button
            type="button"
            onClick={hidePrompt}
            className={`${TACTILE_LIGHT} px-5 py-2.5 text-xs font-bold`}
          >
            Not now
          </button>
        </div>
      </div>
    </Modal>
  );
}
