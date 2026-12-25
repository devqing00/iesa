"use client";

import { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { toast } from "sonner";
import { PasswordInput } from "@/components/ui/Input";
import FullScreenLoader from "@/components/ui/FullScreenLoader";
import { AuthShell } from "@/components/auth/AuthShell";
import { TextReveal } from "@/components/landing/TextReveal";
import { RollingText } from "@/components/landing/MotionPrimitives";
import { AUTH_RETURN_TO_PARAM, sanitizeReturnToPath } from "@/lib/authRedirect";
import { isAlumni, resolvePortalReturnTo } from "@/lib/studentAccess";
import { getEcosystemFromPath } from "@/components/ui/EcosystemRouteTransition";

const ND_INPUT =
  "w-full h-12 bg-transparent px-4 text-sm text-black placeholder:text-black/35 focus:outline-none";

function StudentLoginContent() {
  const router = useRouter();
  const { user, loading: authLoading, signInWithEmail, signInWithGoogle, sendPasswordReset } = useAuth();
  const searchParams = useSearchParams();
  const returnTo = sanitizeReturnToPath(
    searchParams?.get(AUTH_RETURN_TO_PARAM),
  );
  const registerHref = returnTo
    ? `/register?${AUTH_RETURN_TO_PARAM}=${encodeURIComponent(returnTo)}`
    : "/register";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const [showForgot, setShowForgot] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotSent, setForgotSent] = useState(false);

  useEffect(() => {
    if (!authLoading && user) {
      router.replace(resolvePortalReturnTo(user, returnTo));
    }
  }, [authLoading, user, returnTo, router]);

  if (!authLoading && user) {
    const dest = resolvePortalReturnTo(user, returnTo);
    const destEco = getEcosystemFromPath(dest);
    return (
      <FullScreenLoader
        size="md"
        ecosystem={destEco}
        label={isAlumni(user.currentLevel) ? "Alumni Desk" : "Portal"}
      />
    );
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      await signInWithEmail(email, password, returnTo || undefined);
      toast.success("Welcome back!", {
        description: "Redirecting to your dashboard...",
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message || "Failed to login"
          : "Failed to login";
      setError(msg);
      if (
        !msg.includes("Incorrect") &&
        !msg.includes("password") &&
        !msg.includes("email")
      ) {
        toast.error("Login failed", { description: msg });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError("");
    setGoogleLoading(true);
    try {
      const success = await signInWithGoogle(returnTo || undefined);
      if (success) {
        toast.success("Welcome!", {
          description: "Redirecting to your dashboard...",
        });
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message || "Google sign-in failed"
          : "Google sign-in failed";
      if (!msg.includes("popup-closed")) {
        setError(msg);
        toast.error("Sign-in failed", { description: msg });
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotLoading(true);
    try {
      await sendPasswordReset(forgotEmail);
      setForgotSent(true);
      toast.success("Check your email for a reset link");
    } catch {
      setForgotSent(true);
      toast.success("Check your email for a reset link");
    } finally {
      setForgotLoading(false);
    }
  };

  return (
    <AuthShell
      eyebrow="PORTAL LOGIN"
      eyebrowSub="メンバーポータル"
      headline="Welcome"
      headlineMuted="Back."
      subtitle="Your member portal — course materials, event QR passes, mentorship desk, and alumni community — organized in one place."
      quote="Every UI Industrial Engineering cohort, organized and connected."
    >
      {showForgot ? (
        <div className="space-y-7">
          <div>
            <p className="nd-label text-[#F02B42] mb-2">ACCOUNT RECOVERY</p>
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-[-0.04em] text-black">
              Reset Password
            </h1>
            <p className="text-sm text-black/55 mt-2 leading-relaxed">
              Enter your account email and we&apos;ll send you a reset link.
            </p>
          </div>

          {!forgotSent ? (
            <form onSubmit={handleForgotPassword} className="space-y-5">
              <div>
                <label
                  htmlFor="forgot-email"
                  className="block nd-label text-[10px] text-black/55 mb-2"
                >
                  EMAIL ADDRESS
                </label>
                <div className="nd-corner-tri nd-focus-line border border-black/[0.15] bg-[#FAFAFA] focus-within:bg-white transition-colors">
                  <input
                    id="forgot-email"
                    type="email"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="you@ui.edu.ng / name@gmail.com"
                    required
                    className={ND_INPUT}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={forgotLoading}
                data-cursor="button"
                className="nd-tactile nd-tactile-dark nd-roll-trigger w-full flex items-center justify-between disabled:opacity-50 px-6 py-4"
              >
                <RollingText
                  text={forgotLoading ? "SENDING..." : "SEND RESET LINK"}
                  className="nd-label"
                />
                <span aria-hidden="true">→</span>
              </button>
            </form>
          ) : (
            <div className="space-y-4 border-l-2 border-[#F02B42] bg-[#F5F5F5] p-5">
              <p className="text-sm text-black/80 leading-relaxed">
                If an account exists with <strong>{forgotEmail}</strong>, a
                reset link has been dispatched. Check your inbox and spam folder.
              </p>
              <button
                type="button"
                onClick={() => {
                  setForgotSent(false);
                  setForgotEmail("");
                }}
                className="nd-label text-[11px] text-[#F02B42] hover:underline"
              >
                TRY A DIFFERENT EMAIL
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setShowForgot(false);
              setForgotSent(false);
              setForgotEmail("");
            }}
            className="nd-roll-trigger inline-flex items-center gap-2 nd-label text-black/60 hover:text-[#F02B42] transition-colors"
          >
            <span>↩</span>
            <RollingText text="BACK TO LOGIN" />
          </button>
        </div>
      ) : (
        <div className="space-y-7">
          <div>
            <p className="nd-label text-[#F02B42] mb-2">MEMBER ACCESS</p>
            <TextReveal
              as="h1"
              text="Sign In"
              trigger="onAppear"
              revealColor="#F02B42"
              revealColor2="#111111"
              beforeColor="rgba(17,17,17,0.14)"
              afterColor="#111111"
              className="nd-display-lg text-black"
            />
            <p className="text-sm text-black/55 mt-3">
              Access your student dashboard and chapter utilities.
            </p>
          </div>

          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={googleLoading || loading}
            data-cursor="button"
            className="nd-tactile nd-tactile-light nd-roll-trigger w-full flex items-center justify-between px-5 py-3.5 disabled:opacity-50"
          >
            <span className="flex items-center gap-3">
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
                  fill="#4285F4"
                />
                <path
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  fill="#34A853"
                />
                <path
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  fill="#FBBC05"
                />
                <path
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  fill="#EA4335"
                />
              </svg>
              <RollingText
                text={googleLoading ? "SIGNING IN..." : "CONTINUE WITH GOOGLE"}
                className="nd-label"
              />
            </span>
            <span aria-hidden="true">↗</span>
          </button>

          <div className="flex items-center gap-4">
            <div className="flex-1 h-px bg-black/[0.08]" />
            <span className="nd-label text-[10px] text-black/40">OR EMAIL</span>
            <div className="flex-1 h-px bg-black/[0.08]" />
          </div>

          <form onSubmit={handleLogin} className="space-y-7">
            <div className="space-y-6">
              <div className="nd-focus-line border-b border-black/[0.16] pb-1 transition-colors">
                <label
                  htmlFor="login-email"
                  className="block nd-label text-[10px] text-black/45 mb-1.5"
                >
                  01 · EMAIL ADDRESS
                </label>
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@ui.edu.ng / name@gmail.com"
                  required
                  className="w-full h-10 bg-transparent text-base text-black placeholder:text-black/30 focus:outline-none"
                />
              </div>

              <div className="nd-focus-line border-b border-black/[0.16] pb-1 transition-colors">
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="login-password"
                    className="nd-label text-[10px] text-black/45"
                  >
                    02 · PASSWORD
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setShowForgot(true);
                      setForgotEmail(email);
                    }}
                    className="nd-label text-[10px] text-black/45 hover:text-[#F02B42] transition-colors"
                  >
                    FORGOT?
                  </button>
                </div>
                <PasswordInput
                  id="login-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="w-full h-10 bg-transparent text-base text-black placeholder:text-black/30 focus:outline-none"
                />
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="border-l-2 border-[#F02B42] bg-[#F02B42]/[0.06] p-4 space-y-2"
              >
                <p className="text-xs font-medium text-[#F02B42]">{error}</p>
                {error.includes("No account found") && (
                  <a
                    href={registerHref}
                    className="inline-block nd-label text-[10px] text-black underline"
                  >
                    CREATE ACCOUNT →
                  </a>
                )}
                {(error.includes("Incorrect password") ||
                  error.includes("Incorrect email or password") ||
                  error.includes("credentials")) && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowForgot(true);
                      setForgotEmail(email);
                    }}
                    className="block nd-label text-[10px] text-black underline"
                  >
                    RESET PASSWORD →
                  </button>
                )}
                {(error.toLowerCase().includes("linked to google") ||
                  error.toLowerCase().includes("continue with google")) && (
                  <button
                    type="button"
                    onClick={handleGoogleLogin}
                    className="block nd-label text-[10px] text-black underline"
                  >
                    CONTINUE WITH GOOGLE →
                  </button>
                )}
                {error.includes("Too many") && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowForgot(true);
                      setForgotEmail(email);
                    }}
                    className="block nd-label text-[10px] text-black underline"
                  >
                    RESET PASSWORD →
                  </button>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              data-cursor="button"
              className="nd-tactile nd-tactile-dark nd-roll-trigger w-full flex items-center justify-between disabled:opacity-50 px-7 py-4"
            >
              <RollingText
                text={loading ? "SIGNING IN..." : "SIGN IN TO PORTAL"}
                className="nd-label"
              />
              <span aria-hidden="true">+</span>
            </button>
          </form>

          <div className="pt-5 border-t border-black/[0.08] flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-black/55">
              Don&apos;t have an account?
            </span>
            <Link
              href={registerHref}
              data-cursor="link"
              className="nd-roll-trigger nd-label text-black hover:text-[#F02B42] transition-colors"
            >
              <RollingText text="REGISTER ACCOUNT →" />
            </Link>
          </div>
        </div>
      )}
    </AuthShell>
  );
}

export default function StudentLoginPage() {
  return (
    <Suspense fallback={<FullScreenLoader size="md" />}>
      <StudentLoginContent />
    </Suspense>
  );
}
