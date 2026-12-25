"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AuthShell } from "@/components/auth/AuthShell";
import { TextReveal } from "@/components/landing/TextReveal";
import { RollingText } from "@/components/landing/MotionPrimitives";

export default function ResetPasswordPage() {
  const router = useRouter();

  useEffect(() => {
    const timer = setTimeout(() => router.push("/login"), 5000);
    return () => clearTimeout(timer);
  }, [router]);

  return (
    <AuthShell
      eyebrow="PASSWORD RESET"
      eyebrowSub="認証再設定"
      headline="Secure"
      headlineMuted="Reset."
      subtitle="Password updates are completed through the reset link sent to your email."
      quote="Simple account recovery with zero friction."
    >
      <div className="space-y-6 border border-black/[0.10] bg-[#FAFAFA] p-7 sm:p-9">
        <span className="nd-label text-[#F02B42]">SECURITY REDIRECT</span>
        <TextReveal
          as="h1"
          text="Password Reset"
          trigger="onAppear"
          revealColor="#F02B42"
          revealColor2="#111111"
          beforeColor="rgba(17,17,17,0.14)"
          afterColor="#111111"
          className="nd-display-lg text-black"
        />
        <p className="text-sm text-black/60 leading-relaxed">
          Password reset is handled via the link sent to your email. Use the{" "}
          <strong>Forgot password?</strong> option on the login page to request
          a reset link.
        </p>

        <Link
          href="/login"
          data-cursor="button"
          className="nd-tactile nd-tactile-dark nd-roll-trigger w-full flex items-center justify-between px-7 py-4"
        >
          <RollingText text="GO TO LOGIN" className="nd-label" />
          <span aria-hidden="true">→</span>
        </Link>

        <p className="nd-label text-[10px] text-black/45">
          REDIRECTING AUTOMATICALLY IN 5 SECONDS...
        </p>
      </div>
    </AuthShell>
  );
}
