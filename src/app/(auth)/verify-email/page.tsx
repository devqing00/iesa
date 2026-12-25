"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { AuthShell } from "@/components/auth/AuthShell";
import { TextReveal } from "@/components/landing/TextReveal";
import { RollingText } from "@/components/landing/MotionPrimitives";
import { getApiUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { getPortalDestination, isAlumni } from "@/lib/studentAccess";
import { GearSpinner } from "@/components/ui/GearSpinner";

function VerifyEmailContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams?.get("token");
  const { user, refreshProfile } = useAuth();

  const [status, setStatus] = useState<"idle" | "verifying" | "verified" | "error">(
    token ? "verifying" : "idle",
  );
  const [message, setMessage] = useState<string>("");
  const [targetEco, setTargetEco] = useState<"student" | "alumni">("student");

  useEffect(() => {
    if (!token) {
      const timer = setTimeout(() => router.push("/login"), 6000);
      return () => clearTimeout(timer);
    }

    let cancelled = false;
    fetch(getApiUrl(`/api/v1/auth/verify-email?token=${encodeURIComponent(token)}`))
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          setStatus("error");
          setMessage(json?.detail || "This verification link is invalid or has expired.");
          return;
        }
        setStatus("verified");
        setMessage(json?.message || "Your primary email address is now verified.");
        if (json?.ecosystem === "alumni") setTargetEco("alumni");
        await refreshProfile().catch(() => {});
      })
      .catch(() => {
        if (!cancelled) {
          setStatus("error");
          setMessage("Could not verify your link right now. Please try again.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [token, router, refreshProfile]);

  const continueHref = user
    ? targetEco === "alumni" || isAlumni(user.currentLevel)
      ? "/alumni/mentorship"
      : getPortalDestination(user).profileHref
    : status === "verified"
      ? targetEco === "alumni"
        ? "/login?next=/alumni/mentorship"
        : "/login?next=/dashboard/profile"
      : "/login";

  return (
    <AuthShell
      eyebrow="VERIFICATION"
      eyebrowSub="メール確認"
      headline="Verify"
      headlineMuted="Inbox."
      subtitle="Confirm your primary iesaui® email so receipts, alerts, and mentorship messages always reach you."
      quote="Verified identity keeps your chapter records & notifications reliable."
    >
      <div className="space-y-6 border-2 border-[#070707] bg-[#FAFAFA] p-7 sm:p-9">
        <span className="nd-label text-[#F02B42]">PRIMARY VERIFICATION</span>
        <TextReveal
          as="h1"
          text="Email Verification"
          trigger="onAppear"
          revealColor="#F02B42"
          revealColor2="#111111"
          beforeColor="rgba(17,17,17,0.14)"
          afterColor="#111111"
          className="nd-display-lg text-black"
        />

        {status === "verifying" ? (
          <div className="flex items-center gap-3 py-2 text-sm text-black/75">
            <GearSpinner size={18} className="text-[#070707]" label="Confirming your verification link" />
            <span>Confirming your verification link&hellip;</span>
          </div>
        ) : status === "verified" ? (
          <div className="border-l-4 border-emerald-600 bg-emerald-50 p-4 space-y-1">
            <p className="nd-label text-[10px] text-emerald-700">CONFIRMED</p>
            <p className="text-sm font-medium text-black">{message}</p>
          </div>
        ) : status === "error" ? (
          <div className="border-l-4 border-[#F02B42] bg-[#F02B42]/10 p-4 space-y-1">
            <p className="nd-label text-[10px] text-[#F02B42]">VERIFICATION ISSUE</p>
            <p className="text-sm font-medium text-black">{message}</p>
            <p className="text-xs text-black/60 pt-1">
              Sign in and visit your Profile page anytime to request a fresh verification link.
            </p>
          </div>
        ) : (
          <p className="text-sm text-black/60 leading-relaxed">
            Check your inbox for a verification email from iesaui®, confirm
            your address, and return to your portal.
          </p>
        )}

        <Link
          href={continueHref}
          data-cursor="button"
          className="nd-tactile nd-tactile-dark nd-roll-trigger w-full flex items-center justify-between px-7 py-4 text-xs font-bold"
        >
          <RollingText text={user ? "OPEN MY PROFILE" : "GO TO LOGIN"} className="nd-label" />
          <span aria-hidden="true">→</span>
        </Link>

        <div className="flex items-center justify-between pt-2 nd-label text-[10px] text-black/45">
          <span>{token ? "IESAUI® IDENTITY DESK" : "REDIRECTING IN 6S..."}</span>
          <Link href="/contact" className="text-black hover:text-[#F02B42]">
            SUPPORT →
          </Link>
        </div>
      </div>
    </AuthShell>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#070707]" />}>
      <VerifyEmailContent />
    </Suspense>
  );
}
