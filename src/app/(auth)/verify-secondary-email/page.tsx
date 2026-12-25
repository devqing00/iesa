"use client";

import { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { getApiUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { getPortalDestination } from "@/lib/studentAccess";
import FullScreenLoader from "@/components/ui/FullScreenLoader";
import { AuthShell } from "@/components/auth/AuthShell";
import { RollingText } from "@/components/landing/MotionPrimitives";

function VerifySecondaryEmailContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const { user } = useAuth();
  const profileDestination = user ? getPortalDestination(user).profileHref : "/login?next=/dashboard/profile";

  const [status, setStatus] = useState<
    "verifying" | "success" | "error" | "already-verified"
  >("verifying");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (!token) {
      setStatus("error");
      setErrorMessage("No verification token provided");
      return;
    }

    const verifyEmail = async () => {
      try {
        const fullUrl = getApiUrl(
          `/api/v1/auth/verify-secondary-email?token=${token}`,
        );
        const response = await fetch(fullUrl, {
          method: "GET",
          headers: { "Content-Type": "application/json" },
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.detail || "Verification failed");
        }
        setStatus(data.alreadyVerified ? "already-verified" : "success");
      } catch (error: unknown) {
        setStatus("error");
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Failed to verify email. Please try again.",
        );
      }
    };
    verifyEmail();
  }, [token]);

  return (
    <AuthShell
      eyebrow="ALTERNATE EMAIL"
      eyebrowSub="予備メール確認"
      headline="Link"
      headlineMuted="Verified."
      subtitle="Linking a secondary email guarantees uninterrupted chapter dispatches and payment receipts."
      quote="Redundant communication channels built for reliability."
    >
      <div className="border border-black/[0.10] bg-[#FAFAFA] p-7 sm:p-9 space-y-6">
        {status === "verifying" && (
          <div className="space-y-4">
            <span className="nd-label text-[#F02B42]">CHECKING TOKEN</span>
            <h1 className="text-3xl font-semibold tracking-[-0.04em] text-black">
              Verifying Email...
            </h1>
            <p className="text-sm text-black/60">
              Please wait while we validate your secondary email link.
            </p>
          </div>
        )}

        {status === "success" && (
          <div className="space-y-5">
            <span className="nd-label text-[#F02B42]">CONFIRMED ✓</span>
            <h1 className="text-3xl font-semibold tracking-[-0.04em] text-black">
              Secondary Email Verified
            </h1>
            <p className="text-sm text-black/60 leading-relaxed">
              Your secondary email has been verified and enabled for portal
              notifications and receipts.
            </p>
            <button
              type="button"
              onClick={() => router.push(profileDestination)}
              data-cursor="button"
              className="nd-tactile nd-tactile-dark nd-roll-trigger w-full flex items-center justify-between px-7 py-4"
            >
              <RollingText text={user ? "OPEN MY PROFILE" : "SIGN IN"} className="nd-label" />
              <span aria-hidden="true">→</span>
            </button>
          </div>
        )}

        {status === "already-verified" && (
          <div className="space-y-5">
            <span className="nd-label text-black/55">ALREADY ACTIVE</span>
            <h1 className="text-3xl font-semibold tracking-[-0.04em] text-black">
              Already Verified
            </h1>
            <p className="text-sm text-black/60 leading-relaxed">
              This secondary email address has already been confirmed on your
              account.
            </p>
            <button
              type="button"
              onClick={() => router.push(profileDestination)}
              data-cursor="button"
              className="nd-tactile nd-tactile-dark nd-roll-trigger w-full flex items-center justify-between px-7 py-4"
            >
              <RollingText text={user ? "OPEN MY PROFILE" : "SIGN IN"} className="nd-label" />
              <span aria-hidden="true">→</span>
            </button>
          </div>
        )}

        {status === "error" && (
          <div className="space-y-5">
            <span className="nd-label text-[#F02B42]">LINK INVALID</span>
            <h1 className="text-3xl font-semibold tracking-[-0.04em] text-black">
              Verification Failed
            </h1>
            <p className="text-sm text-black/60 leading-relaxed">
              {errorMessage || "Failed to verify email. The link may have expired."}
            </p>
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => router.push(profileDestination)}
                data-cursor="button"
                className="nd-tactile nd-tactile-dark nd-roll-trigger w-full flex items-center justify-between px-7 py-4"
              >
                <RollingText text={user ? "OPEN MY PROFILE" : "SIGN IN"} className="nd-label" />
                <span aria-hidden="true">→</span>
              </button>
              <Link
                href="/contact"
                className="nd-roll-trigger w-full flex items-center justify-between border border-black/15 px-7 py-3.5 nd-label text-black hover:border-[#F02B42] hover:text-[#F02B42] transition-colors"
              >
                <RollingText text="CONTACT SUPPORT" />
                <span aria-hidden="true">↗</span>
              </Link>
            </div>
          </div>
        )}
      </div>
    </AuthShell>
  );
}

export default function VerifySecondaryEmailPage() {
  return (
    <Suspense fallback={<FullScreenLoader size="md" label="Loading..." />}>
      <VerifySecondaryEmailContent />
    </Suspense>
  );
}
