"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { AuthShell } from "@/components/auth/AuthShell";
import { TextReveal } from "@/components/landing/TextReveal";
import { RollingText } from "@/components/landing/MotionPrimitives";

export default function ForgotPasswordPage() {
  const { sendPasswordReset } = useAuth();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await sendPasswordReset(email);
      setSent(true);
      toast.success("Check your email for a reset link");
    } catch {
      setSent(true);
      toast.success("Check your email for a reset link");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      eyebrow="PASSWORD RESET"
      eyebrowSub="認証回復"
      headline="Recover"
      headlineMuted="Access."
      subtitle="Enter your registered email to receive a password reset link."
      quote="Continuity across every cohort, zero lost access."
    >
      <div className="space-y-7">
        {!sent ? (
          <>
            <div>
              <p className="nd-label text-[#F02B42] mb-2">SECURITY DESK</p>
              <TextReveal
                as="h1"
                text="Forgot Password"
                trigger="onAppear"
                revealColor="#F02B42"
                revealColor2="#111111"
                beforeColor="rgba(17,17,17,0.14)"
                afterColor="#111111"
                className="nd-display-lg text-black"
              />
              <p className="text-sm text-black/55 mt-3">
                Enter your email and we&apos;ll send you a link to reset your
                password.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label
                  htmlFor="reset-email"
                  className="block nd-label text-[10px] text-black/55 mb-2"
                >
                  EMAIL ADDRESS
                </label>
                <div className="nd-corner-tri nd-focus-line border border-black/[0.15] bg-[#FAFAFA] focus-within:bg-white transition-colors">
                  <input
                    id="reset-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="student@ui.edu.ng"
                    required
                    className="w-full h-12 bg-transparent px-4 text-sm text-black placeholder:text-black/35 focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                data-cursor="button"
                className="nd-tactile nd-tactile-dark nd-roll-trigger w-full flex items-center justify-between disabled:opacity-50 px-7 py-4"
              >
                <RollingText
                  text={loading ? "SENDING..." : "SEND RESET LINK"}
                  className="nd-label"
                />
                <span aria-hidden="true">→</span>
              </button>
            </form>
          </>
        ) : (
          <div className="space-y-5 border border-black/[0.10] bg-[#FAFAFA] p-6">
            <span className="nd-label text-[#F02B42]">DISPATCHED</span>
            <h1 className="text-2xl font-semibold tracking-[-0.03em] text-black">
              Check Your Email
            </h1>
            <p className="text-sm text-black/60 leading-relaxed">
              If an account exists with <strong>{email}</strong>, we&apos;ve sent
              a password reset link. Check your inbox and spam folder.
            </p>
            <button
              type="button"
              onClick={() => {
                setSent(false);
                setEmail("");
              }}
              className="nd-label text-[11px] text-[#F02B42] hover:underline"
            >
              TRY A DIFFERENT EMAIL
            </button>
          </div>
        )}

        <div className="pt-5 border-t border-black/[0.08] flex items-center justify-between">
          <span className="text-xs text-black/55">
            Remember your password?
          </span>
          <Link
            href="/login"
            data-cursor="link"
            className="nd-roll-trigger nd-label text-black hover:text-[#F02B42] transition-colors"
          >
            <RollingText text="SIGN IN →" />
          </Link>
        </div>
      </div>
    </AuthShell>
  );
}
