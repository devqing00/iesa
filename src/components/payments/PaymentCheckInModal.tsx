"use client";

import { useEffect, useRef } from "react";
import { Html5QrcodeScanner } from "html5-qrcode";
import { toast } from "sonner";
import { getApiUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { AdminModal } from "@/components/admin/AdminModal";

interface PaymentCheckInModalProps {
  isOpen: boolean;
  onClose: () => void;
  paymentId: string | undefined;
  paymentTitle: string | undefined;
  onCheckInSuccess: () => void;
}

export function PaymentCheckInModal({
  isOpen,
  onClose,
  paymentId,
  paymentTitle,
  onCheckInSuccess,
}: PaymentCheckInModalProps) {
  const { getAccessToken } = useAuth();
  const lastScanRef = useRef<string | null>(null);
  const scannerRef = useRef<Html5QrcodeScanner | null>(null);

  useEffect(() => {
    if (!isOpen || !paymentId) {
      if (scannerRef.current) {
        scannerRef.current.clear().catch(console.error);
        scannerRef.current = null;
      }
      return;
    }

    lastScanRef.current = null;

    const onScanSuccess = async (decodedText: string) => {
      if (lastScanRef.current === decodedText) return;
      lastScanRef.current = decodedText;

      try {
        if (!decodedText.startsWith("IESA_EVENT:")) {
          toast.error("Invalid QR code format. Not a valid ticket.");
          setTimeout(() => {
            lastScanRef.current = null;
          }, 3000);
          return;
        }

        const token = await getAccessToken();
        const res = await fetch(getApiUrl(`/api/v1/payments/${paymentId}/check-in`), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ qrData: decodedText }),
        });

        if (!res.ok) {
          const errorData = await res.json().catch(() => ({}));
          const nestedMsg =
            errorData?.error && typeof errorData.error === "object"
              ? errorData.error.message
              : undefined;
          throw new Error(nestedMsg || errorData.detail || errorData.message || "Check-in failed");
        }

        const data = await res.json();
        if (data.message === "Already checked in") {
          toast.info(data.message);
        } else {
          toast.success(data.message || "Check-in successful");
          onCheckInSuccess();
        }
        setTimeout(() => {
          lastScanRef.current = null;
        }, 3000);
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Failed to process QR code";
        toast.error(message);
        setTimeout(() => {
          lastScanRef.current = null;
        }, 3000);
      }
    };

    const onScanFailure = () => {
      // Ignore continuous scan misses
    };

    const scanner = new Html5QrcodeScanner(
      "qr-reader-payment",
      { fps: 10, qrbox: { width: 250, height: 250 } },
      false,
    );
    scannerRef.current = scanner;
    scanner.render(onScanSuccess, onScanFailure);

    return () => {
      if (scannerRef.current) {
        scannerRef.current.clear().catch(console.error);
        scannerRef.current = null;
      }
    };
  }, [isOpen, paymentId, getAccessToken, onCheckInSuccess]);

  return (
    <AdminModal
      isOpen={isOpen}
      onClose={onClose}
      kicker="QR CHECK-IN"
      title="Ticket Scanner"
      description={paymentTitle || "Scan paid ticket QR codes"}
      accentColor="#3EA898"
      size="sm"
    >
      <div className="space-y-4">
        <div
          id="qr-reader-payment"
          className="w-full overflow-hidden border border-white/20 bg-black"
        />
        <p className="text-center font-mono text-[11px] uppercase tracking-[0.08em] text-white/60">
          Point the camera at the student&apos;s ticket QR code.
        </p>
      </div>
    </AdminModal>
  );
}
