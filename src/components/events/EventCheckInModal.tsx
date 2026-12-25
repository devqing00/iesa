"use client";

import { useEffect, useRef } from "react";
import { Html5QrcodeScanner } from "html5-qrcode";
import { toast } from "sonner";
import { getApiUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { AdminModal } from "@/components/admin/AdminModal";

interface EventCheckInModalProps {
  isOpen: boolean;
  onClose: () => void;
  eventId: string | undefined;
  eventTitle: string | undefined;
  onCheckInSuccess: () => void;
}

export function EventCheckInModal({
  isOpen,
  onClose,
  eventId,
  eventTitle,
  onCheckInSuccess,
}: EventCheckInModalProps) {
  const { getAccessToken } = useAuth();
  const scannerRef = useRef<Html5QrcodeScanner | null>(null);
  const lastScanRef = useRef<string | null>(null);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onCheckInSuccessRef = useRef(onCheckInSuccess);

  useEffect(() => {
    onCheckInSuccessRef.current = onCheckInSuccess;
  });

  useEffect(() => {
    if (!isOpen || !eventId) {
      if (scannerRef.current) {
        scannerRef.current.clear().catch(() => undefined);
        scannerRef.current = null;
      }
      if (resetTimerRef.current) {
        clearTimeout(resetTimerRef.current);
        resetTimerRef.current = null;
      }
      lastScanRef.current = null;
      return;
    }

    lastScanRef.current = null;

    const scheduleUnlock = () => {
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
      resetTimerRef.current = setTimeout(() => {
        lastScanRef.current = null;
      }, 3000);
    };

    const onScanSuccess = async (decodedText: string) => {
      if (lastScanRef.current === decodedText) return;
      lastScanRef.current = decodedText;

      try {
        const payload = JSON.parse(decodedText) as {
          eventId?: string;
          userId?: string;
          signature?: string;
        };
        if (payload.eventId !== eventId || !payload.userId) {
          toast.error("Invalid QR ticket for this event.");
          scheduleUnlock();
          return;
        }

        const token = await getAccessToken();
        const res = await fetch(getApiUrl(`/api/v1/events/${eventId}/check-in`), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            userId: payload.userId,
            signature: payload.signature,
          }),
        });

        if (!res.ok) {
          const errorData = (await res.json().catch(() => ({}))) as { detail?: string };
          throw new Error(errorData.detail || "Check-in failed");
        }

        const data = (await res.json()) as { name?: string };
        toast.success(`Checked in ${data.name || "student"}`);
        onCheckInSuccessRef.current();
        scheduleUnlock();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Failed to process QR code";
        toast.error(msg);
        scheduleUnlock();
      }
    };

    const onScanFailure = () => {
      // Ignore empty frame detection misses
    };

    const mountTimer = setTimeout(() => {
      const container = document.getElementById("qr-reader");
      if (!container) return;
      const scanner = new Html5QrcodeScanner(
        "qr-reader",
        { fps: 10, qrbox: { width: 250, height: 250 } },
        false,
      );
      scannerRef.current = scanner;
      scanner.render(onScanSuccess, onScanFailure);
    }, 60);

    return () => {
      clearTimeout(mountTimer);
      if (resetTimerRef.current) {
        clearTimeout(resetTimerRef.current);
        resetTimerRef.current = null;
      }
      if (scannerRef.current) {
        scannerRef.current.clear().catch(() => undefined);
        scannerRef.current = null;
      }
    };
  }, [isOpen, eventId, getAccessToken]);

  return (
    <AdminModal
      isOpen={isOpen}
      onClose={onClose}
      title="QR Check-In"
      description={eventTitle}
      kicker="ATTENDANCE SCANNER"
      accentColor="#84CC3D"
      size="md"
    >
      <div className="space-y-4">
        <div
          id="qr-reader"
          className="w-full min-h-[260px] bg-[#0B0B0E] border border-white/15 overflow-hidden text-white [&_button]:!rounded-none [&_button]:!border [&_button]:!border-white/25 [&_button]:!bg-[#141418] [&_button]:!text-white [&_button]:!px-3 [&_button]:!py-1.5 [&_button]:!text-xs [&_button]:!font-mono [&_select]:!bg-[#141418] [&_select]:!text-white [&_select]:!border [&_select]:!border-white/20 [&_a]:!text-[#84CC3D]"
        />
        <p className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-white/55 text-center">
          Point the camera at the student&apos;s ticket QR code.
        </p>
      </div>
    </AdminModal>
  );
}
