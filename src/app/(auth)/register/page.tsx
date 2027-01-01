"use client";

import { useState, useEffect, useRef, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { getApiUrl } from "@/lib/api";
import { isInstitutionalEmail } from "@/lib/emailUtils";
import { AUTH_RETURN_TO_PARAM, sanitizeReturnToPath } from "@/lib/authRedirect";
import { resolvePortalReturnTo } from "@/lib/studentAccess";
import { toast } from "sonner";
import { PasswordInput } from "@/components/ui/Input";
import FullScreenLoader from "@/components/ui/FullScreenLoader";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { AuthShell } from "@/components/auth/AuthShell";
import { TextReveal } from "@/components/landing/TextReveal";
import { RollingText } from "@/components/landing/MotionPrimitives";

const ND_INPUT =
  "w-full h-10 bg-transparent px-0 text-sm text-black placeholder:text-black/30 focus:outline-none";

function RegisterContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading, signUpWithEmail, signInWithGoogle } = useAuth();
  const returnTo = sanitizeReturnToPath(
    searchParams?.get(AUTH_RETURN_TO_PARAM),
  );
  const initialTrack = searchParams?.get("track") === "alumni" ? "alumni" : "student";

  const [accountTrack, setAccountTrack] = useState<"student" | "alumni">(initialTrack);
  const [graduationYear, setGraduationYear] = useState("");
  const [currentRole, setCurrentRole] = useState("");
  const [currentCompany, setCurrentCompany] = useState("");
  const [alumniLocation, setAlumniLocation] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [matricNumber, setMatricNumber] = useState("");
  const [phone, setPhone] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [gender, setGender] = useState<"male" | "female" | "">("");
  const [admittedSession, setAdmittedSession] = useState("");
  const [levelConfirmed, setLevelConfirmed] = useState(false);
  const [isExternalStudent, setIsExternalStudent] = useState(false);
  const [department, setDepartment] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [manualVisible, setManualVisible] = useState(initialTrack === "alumni");
  const [registrationSuccess, setRegistrationSuccess] = useState(false);
  const submittingRef = useRef(false);
  const [currentSecondYear, setCurrentSecondYear] = useState<number | null>(
    null,
  );
  const [sessionName, setSessionName] = useState("");
  const [apiSessionNames, setApiSessionNames] = useState<string[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [similarMatches, setSimilarMatches] = useState<
    { maskedEmail: string; firstName: string; confidence: number }[]
  >([]);
  const [similarDismissed, setSimilarDismissed] = useState(false);
  const [checkingEmail, setCheckingEmail] = useState(false);
  const [holidayBanner, setHolidayBanner] = useState<{
    isHolidayMode: boolean;
    holidayLabel?: string | null;
  } | null>(null);

  useEffect(() => {
    fetch(getApiUrl("/api/v1/settings/academic-mode"))
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.isHolidayMode) setHolidayBanner(d);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const fetchSessions = async () => {
      try {
        const res = await fetch(getApiUrl("/api/v1/sessions/"), {
          signal: controller.signal,
        });
        if (res.ok) {
          const sessions: { isActive: boolean; name: string }[] =
            await res.json();
          const active = sessions.find((s) => s.isActive);
          if (active?.name) {
            setSessionName(active.name);
            const secondYear = parseInt(active.name.split("/")[1]);
            if (!isNaN(secondYear)) setCurrentSecondYear(secondYear);
          }
          setApiSessionNames(sessions.map((s) => s.name));
        }
      } catch {
        // Offline / API unavailable
      } finally {
        clearTimeout(timer);
        setSessionsLoading(false);
      }
    };
    fetchSessions();
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, []);

  const sessionOptions: string[] = (() => {
    const baseSecondYear = currentSecondYear ?? new Date().getFullYear() + 1;
    const generated: string[] = [];
    for (let y = baseSecondYear; y >= baseSecondYear - 5; y--) {
      generated.push(`${y - 1}/${y}`);
    }
    for (const name of apiSessionNames) {
      if (!generated.includes(name)) generated.push(name);
    }
    return generated.sort((a, b) => b.localeCompare(a));
  })();

  const calculateLevel = (admSession: string): string => {
    if (currentSecondYear === null) return "";
    const admSecondYear = parseInt(admSession.split("/")[1]);
    if (isNaN(admSecondYear)) return "";
    const yearDiff = currentSecondYear - admSecondYear;
    const levelNum = Math.max(100, Math.min(500, yearDiff * 100 + 100));
    return `${levelNum}L`;
  };

  const calculatedLevel = admittedSession ? calculateLevel(admittedSession) : "";
  const derivedAdmissionYear = admittedSession
    ? parseInt(admittedSession.split("/")[1])
    : 0;

  useEffect(() => {
    setLevelConfirmed(false);
  }, [admittedSession]);

  const checkSimilarEmail = async (
    emailToCheck: string,
    fName?: string,
    lName?: string,
  ) => {
    if (!emailToCheck || !emailToCheck.includes("@")) return;
    setCheckingEmail(true);
    setSimilarDismissed(false);
    try {
      const params = new URLSearchParams({ email: emailToCheck });
      if (fName) params.set("first_name", fName);
      if (lName) params.set("last_name", lName);
      const res = await fetch(
        getApiUrl(`/api/v1/auth/check-similar-email?${params.toString()}`),
      );
      if (!res.ok) return;
      const data: {
        matches: { maskedEmail: string; firstName: string; confidence: number }[];
      } = await res.json();
      setSimilarMatches(data.matches ?? []);
    } catch {
      // non-critical
    } finally {
      setCheckingEmail(false);
    }
  };

  const handleEmailBlur = () => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (email && emailRegex.test(email)) {
      void checkSimilarEmail(
        email,
        firstName.trim() || undefined,
        lastName.trim() || undefined,
      );
    }
  };

  useEffect(() => {
    if (!loading && user) {
      router.replace(resolvePortalReturnTo(user, returnTo));
    }
  }, [user, loading, returnTo, router]);

  if (!loading && user) {
    return <FullScreenLoader size="md" label="Opening your portal..." />;
  }

  const validateForm = (): boolean => {
    setError("");
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email) {
      setError("Email is required");
      return false;
    }
    if (!emailRegex.test(email)) {
      setError("Please enter a valid email address");
      return false;
    }
    if (!password) {
      setError("Password is required");
      return false;
    }
    if (password.length < 8) {
      setError(
        "Password must be at least 8 characters with uppercase, lowercase, and a number",
      );
      return false;
    }
    if (!/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/.test(password)) {
      setError(
        "Password must include uppercase, lowercase, and a number",
      );
      return false;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return false;
    }
    if (!firstName.trim()) {
      setError("First name is required");
      return false;
    }
    if (!lastName.trim()) {
      setError("Last name is required");
      return false;
    }
    if (accountTrack === "student") {
      if (!matricNumber.trim()) {
        setError("Matric number is required");
        return false;
      }
      if (!/^\d{6}$/.test(matricNumber)) {
        setError("Matric number must be exactly 6 digits");
        return false;
      }
    } else if (matricNumber.trim() && !/^\d{6}$/.test(matricNumber.trim())) {
      setError("Matric number, if entered, must be 6 digits");
      return false;
    }
    if (!phone.trim()) {
      setError("Phone number is required");
      return false;
    }
    if (accountTrack === "student" && !/^(\+234|0)[789]\d{9}$/.test(phone)) {
      setError("Invalid Nigerian phone number");
      return false;
    }
    if (accountTrack === "alumni" && !/^\+?[0-9]{7,15}$/.test(phone.replace(/[\s()-]/g, ""))) {
      setError("Please enter a valid phone number (7-15 digits, optional +)");
      return false;
    }
    if (!gender) {
      setError("Please select your gender");
      return false;
    }
    if (accountTrack === "student") {
      if (!admittedSession) {
        setError("Session admitted is required");
        return false;
      }
      if (!/^\d{4}\/\d{4}$/.test(admittedSession)) {
        setError("Session must be in format YYYY/YYYY (e.g. 2022/2023)");
        return false;
      }
      if (!levelConfirmed) {
        setError("Please confirm your calculated level");
        return false;
      }
    } else {
      const gradNum = Number(graduationYear);
      const maxGrad = new Date().getFullYear() + 1;
      if (!graduationYear.trim() || !Number.isInteger(gradNum) || gradNum < 1980 || gradNum > maxGrad) {
        setError(`Please enter a valid UI IPE graduation year (1980-${maxGrad})`);
        return false;
      }
    }
    return true;
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    if (!validateForm()) return;
    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      const normalizedPhone = phone.replace(/[\s()-]/g, "").trim();
      await signUpWithEmail(
        email,
        password,
        accountTrack === "alumni"
          ? {
              firstName: firstName.trim(),
              lastName: lastName.trim(),
              matricNumber: matricNumber.trim() || undefined,
              phone: normalizedPhone,
              level: "Alumni",
              graduationYear: Number(graduationYear),
              currentRole: currentRole.trim() || undefined,
              currentCompany: currentCompany.trim() || undefined,
              location: alumniLocation.trim() || undefined,
              linkedinUrl: linkedinUrl.trim() || undefined,
              department: "Industrial Engineering",
              dateOfBirth: dateOfBirth || undefined,
              gender: gender || undefined,
            }
          : {
              firstName: firstName.trim(),
              lastName: lastName.trim(),
              matricNumber: matricNumber.trim(),
              phone: normalizedPhone,
              level: calculatedLevel,
              admissionYear: derivedAdmissionYear,
              department:
                isExternalStudent && department.trim()
                  ? department.trim()
                  : "Industrial Engineering",
              dateOfBirth: dateOfBirth || undefined,
              gender: gender || undefined,
            },
        accountTrack === "alumni" ? returnTo || "/alumni/dashboard" : returnTo || undefined,
      );
      setRegistrationSuccess(true);
      toast.success("Account created!", {
        description: "Verification email sent. Check your inbox.",
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message || "Registration failed. Please try again."
          : "An unexpected error occurred. Please try again.";
      setError(msg);
      toast.error("Registration failed", { description: msg });
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleGoogleSignUp = async () => {
    setError("");
    if (accountTrack === "alumni") {
      const gradNum = Number(graduationYear);
      const maxGrad = new Date().getFullYear() + 1;
      if (!graduationYear.trim() || !Number.isInteger(gradNum) || gradNum < 1980 || gradNum > maxGrad) {
        setError(`Enter your UI IPE graduation year (1980-${maxGrad}) above before continuing with Google.`);
        setManualVisible(true);
        document.getElementById("register-alumni-google-year")?.focus();
        return;
      }
    }
    setGoogleLoading(true);
    if (
      email &&
      email.includes("@") &&
      similarMatches.length === 0 &&
      !similarDismissed
    ) {
      await checkSimilarEmail(
        email,
        firstName.trim() || undefined,
        lastName.trim() || undefined,
      );
      if (similarMatches.length > 0) {
        setGoogleLoading(false);
        return;
      }
    }
    try {
      const success = await signInWithGoogle(
        accountTrack === "alumni" ? returnTo || "/alumni/dashboard" : returnTo || undefined,
        accountTrack === "alumni"
          ? {
              level: "Alumni",
              graduationYear: Number(graduationYear),
              currentRole: currentRole.trim() || undefined,
              currentCompany: currentCompany.trim() || undefined,
              location: alumniLocation.trim() || undefined,
              linkedinUrl: linkedinUrl.trim() || undefined,
              department: "Industrial Engineering",
            }
          : undefined,
      );
      if (success) {
        toast.success("Account ready!", {
          description:
            accountTrack === "alumni"
              ? "Welcome to the IESA Alumni Portal."
              : "Redirecting to your dashboard…",
        });
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message || "Google sign-up failed"
          : "Google sign-up failed";
      if (!msg.includes("popup-closed")) {
        setError(msg);
        toast.error("Google sign-up failed", { description: msg });
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  if (loading) {
    return <FullScreenLoader size="sm" />;
  }

  return (
    <AuthShell
      eyebrow="JOIN IESA"
      eyebrowSub="新規登録"
      headline="Create"
      headlineMuted="Account."
      subtitle="Join the Industrial Engineering Students' Association for course resources, timetables, events, and TIMP mentorship."
      quote="Everything you need for your academic journey — in one place."
    >
      {registrationSuccess ? (
        <div className="border border-black/[0.12] bg-[#FAFAFA] p-8 sm:p-10 space-y-5">
          <span className="nd-label text-[#F02B42]">WELCOME TO IESA</span>
          <h2 className="text-3xl font-semibold tracking-[-0.04em] text-black">
            Account Created!
          </h2>
          <p className="text-sm text-black/60 leading-relaxed">
            Taking you to your dashboard&hellip;
          </p>
          <div className="flex items-center gap-3 nd-label text-[11px] text-black/55">
            <GearSpinner size={16} className="text-black" label="Loading portal" />
            <span>LOADING PORTAL</span>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div>
            <p className="nd-label text-[#F02B42] mb-2">ONBOARDING</p>
            <TextReveal
              as="h1"
              text="Create Account"
              trigger="onAppear"
              revealColor="#F02B42"
              revealColor2="#111111"
              beforeColor="rgba(17,17,17,0.14)"
              afterColor="#111111"
              className="nd-display-lg text-black"
            />
            <p className="text-sm text-black/55 mt-2">
              {accountTrack === "alumni"
                ? "Past UI Industrial Engineering graduate? Register your alumni profile below."
                : "Register with any email you own — institutional or personal."}
            </p>
          </div>

          {/* 00. Track Toggle: Current Student vs UI IPE Alumnus */}
          <div className="grid grid-cols-2 border-2 border-black bg-[#F5F5F5]">
            {[
              { key: "student", label: "CURRENT STUDENT", sub: "100L–500L Undergraduate" },
              { key: "alumni", label: "UI IPE ALUMNUS", sub: "Past Graduate (Any Set)" },
            ].map((item) => {
              const active = accountTrack === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setAccountTrack(item.key as "student" | "alumni");
                    setError("");
                    if (item.key === "alumni") setManualVisible(true);
                  }}
                  className={`p-3.5 text-left transition-colors ${
                    active ? "bg-black text-white" : "bg-transparent text-black hover:bg-black/5"
                  }`}
                >
                  <span className={`block nd-label text-[10px] ${active ? "text-[#F02B42]" : "text-black/60"}`}>
                    {item.label}
                  </span>
                  <span className={`block text-xs mt-0.5 ${active ? "text-white/85" : "text-black/65"}`}>
                    {item.sub}
                  </span>
                </button>
              );
            })}
          </div>

          {accountTrack === "alumni" && (
            <div className="border border-black/15 bg-[#FAFAFA] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <label
                  htmlFor="register-alumni-google-year"
                  className="block nd-label text-[10px] text-[#F02B42]"
                >
                  GRADUATING CLASS YEAR *
                </label>
                <p className="text-[11px] text-black/55 mt-0.5">
                  Needed before Google or email alumni sign-up (1980&ndash;{new Date().getFullYear() + 1})
                </p>
              </div>
              <input
                id="register-alumni-google-year"
                type="number"
                min={1980}
                max={new Date().getFullYear() + 1}
                value={graduationYear}
                onChange={(e) => {
                  setGraduationYear(e.target.value);
                  if (error) setError("");
                }}
                placeholder="e.g. 2021"
                className="w-full sm:w-32 px-3 py-2 border-b-2 border-black bg-white text-sm font-semibold text-black focus:outline-none focus:border-[#F02B42]"
              />
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleSignUp}
            disabled={googleLoading || isSubmitting}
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
                text={googleLoading ? "SIGNING UP..." : "CONTINUE WITH GOOGLE"}
                className="nd-label"
              />
            </span>
            <span aria-hidden="true">↗</span>
          </button>

          <div className="flex items-center gap-4">
            <div className="flex-1 h-px bg-black/[0.08]" />
            <span className="nd-label text-[10px] text-black/40">
              OR SIGN UP WITH EMAIL
            </span>
            <div className="flex-1 h-px bg-black/[0.08]" />
          </div>

          {error && !manualVisible && (
            <div
              role="alert"
              className="border-l-2 border-[#F02B42] bg-[#F02B42]/[0.06] p-4"
            >
              <p className="text-xs font-medium text-[#F02B42]">{error}</p>
            </div>
          )}

          <div>
            <div
              className={`overflow-hidden transition-[max-height] duration-700 ease-in-out ${
                manualVisible ? "max-h-[5000px]" : "max-h-0"
              }`}
            >
              <form onSubmit={handleRegister} className="space-y-8 pt-1">
                {/* 01. Account */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 pb-2 border-b border-black/[0.08]">
                    <span className="nd-label text-[#F02B42]">01.</span>
                    <span className="nd-label text-black/70">ACCOUNT</span>
                  </div>

                  <div>
                    <label
                      htmlFor="register-email"
                      className="block nd-label text-[10px] text-black/55 mb-2"
                    >
                      EMAIL ADDRESS
                    </label>
                    <div className="nd-focus-line border-b border-black/[0.16] pb-1 transition-colors">
                      <input
                        id="register-email"
                        type="email"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          setSimilarMatches([]);
                          setSimilarDismissed(false);
                        }}
                        onBlur={handleEmailBlur}
                        placeholder="you@stu.ui.edu.ng / you@gmail.com"
                        required
                        className={ND_INPUT}
                      />
                    </div>

                    {!similarDismissed && similarMatches.length > 0 && (
                      <div
                        role="alert"
                        className="mt-3 border-l-2 border-[#F02B42] bg-[#F5F5F5] p-4 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="nd-label text-[10px] text-[#F02B42]">
                              POSSIBLE EXISTING ACCOUNT
                            </p>
                            <p className="text-xs text-black/65 mt-1">
                              We found {similarMatches.length} similar account
                              {similarMatches.length > 1 ? "s" : ""}.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSimilarDismissed(true)}
                            aria-label="Dismiss warning"
                            className="nd-label text-black/45 hover:text-black"
                          >
                            ✕
                          </button>
                        </div>
                        <div className="space-y-1">
                          {similarMatches.map((m, i) => (
                            <p key={i} className="text-xs font-medium text-black">
                              {m.maskedEmail}{" "}
                              {m.firstName ? `(${m.firstName})` : ""}
                            </p>
                          ))}
                        </div>
                        <div className="flex flex-wrap gap-2 pt-1">
                          <Link
                            href="/login"
                            className="px-3.5 py-2 bg-black text-white nd-label text-[10px]"
                          >
                            GO TO LOGIN →
                          </Link>
                          <button
                            type="button"
                            onClick={() => setSimilarDismissed(true)}
                            className="px-3.5 py-2 border border-black/15 nd-label text-[10px] text-black"
                          >
                            CONTINUE ANYWAY
                          </button>
                        </div>
                      </div>
                    )}

                    {checkingEmail && (
                      <p className="mt-1.5 nd-label text-[10px] text-black/45">
                        CHECKING ACCOUNT DIRECTORY...
                      </p>
                    )}

                    {email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && (
                      <div className="mt-2 flex items-center gap-2">
                        <span className="px-2.5 py-1 bg-[#F2F2F2] nd-label text-[10px] text-black">
                          {isInstitutionalEmail(email)
                            ? "INSTITUTIONAL EMAIL"
                            : "PERSONAL EMAIL"}
                        </span>
                        <span className="text-[11px] text-black/45">
                          Alternate email can be linked later
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="register-password"
                        className="block nd-label text-[10px] text-black/55 mb-2"
                      >
                        PASSWORD
                      </label>
                      <div className="nd-focus-line border-b border-black/[0.16] pb-1 transition-colors">
                        <PasswordInput
                          id="register-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                          required
                          minLength={8}
                          className={ND_INPUT}
                        />
                      </div>
                      <p className="text-[11px] text-black/45 mt-1">
                        8+ chars, upper, lower &amp; digit
                      </p>
                    </div>
                    <div>
                      <label
                        htmlFor="register-confirm-password"
                        className="block nd-label text-[10px] text-black/55 mb-2"
                      >
                        CONFIRM PASSWORD
                      </label>
                      <div className="nd-focus-line border-b border-black/[0.16] pb-1 transition-colors">
                        <PasswordInput
                          id="register-confirm-password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="••••••••"
                          required
                          minLength={8}
                          className={ND_INPUT}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* 02. Personal Info */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 pb-2 border-b border-black/[0.08]">
                    <span className="nd-label text-[#F02B42]">02.</span>
                    <span className="nd-label text-black/70">
                      PERSONAL PROFILE
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="register-first-name"
                        className="block nd-label text-[10px] text-black/55 mb-2"
                      >
                        FIRST NAME
                      </label>
                      <div className="nd-focus-line border-b border-black/[0.16] pb-1 transition-colors">
                        <input
                          id="register-first-name"
                          type="text"
                          value={firstName}
                          onChange={(e) => setFirstName(e.target.value)}
                          placeholder="Toluwani"
                          required
                          className={ND_INPUT}
                        />
                      </div>
                    </div>
                    <div>
                      <label
                        htmlFor="register-last-name"
                        className="block nd-label text-[10px] text-black/55 mb-2"
                      >
                        LAST NAME
                      </label>
                      <div className="nd-focus-line border-b border-black/[0.16] pb-1 transition-colors">
                        <input
                          id="register-last-name"
                          type="text"
                          value={lastName}
                          onChange={(e) => setLastName(e.target.value)}
                          placeholder="Adeyemi"
                          required
                          className={ND_INPUT}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="register-matric-number"
                        className="block nd-label text-[10px] text-black/55 mb-2"
                      >
                        {accountTrack === "alumni" ? "MATRIC NUMBER (OPTIONAL)" : "MATRIC NUMBER (6 DIGITS)"}
                      </label>
                      <div className="nd-focus-line border-b border-black/[0.16] pb-1 transition-colors">
                        <input
                          id="register-matric-number"
                          type="text"
                          value={matricNumber}
                          onChange={(e) =>
                            setMatricNumber(
                              e.target.value.replace(/\D/g, "").slice(0, 6),
                            )
                          }
                          placeholder={accountTrack === "alumni" ? "e.g. 194123 (if known)" : "236123"}
                          required={accountTrack === "student"}
                          maxLength={6}
                          className={ND_INPUT}
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="register-phone"
                        className="block nd-label text-[10px] text-black/55 mb-2"
                      >
                        PHONE NUMBER
                      </label>
                      <div className="nd-focus-line border-b border-black/[0.16] pb-1 transition-colors">
                        <input
                          id="register-phone"
                          type="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+234 812 345 6789"
                          required
                          className={ND_INPUT}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="register-gender"
                        className="block nd-label text-[10px] text-black/55 mb-2"
                      >
                        GENDER
                      </label>
                      <div className="nd-focus-line border-b border-black/[0.16] pb-1 transition-colors">
                        <select
                          id="register-gender"
                          value={gender}
                          onChange={(e) =>
                            setGender(e.target.value as "male" | "female" | "")
                          }
                          required
                          className={`${ND_INPUT} cursor-pointer`}
                        >
                          <option value="">Select gender</option>
                          <option value="male">Male</option>
                          <option value="female">Female</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="register-dob"
                        className="block nd-label text-[10px] text-black/55 mb-2"
                      >
                        DATE OF BIRTH (OPTIONAL)
                      </label>
                      <div className="nd-focus-line border-b border-black/[0.16] pb-1 transition-colors">
                        <input
                          id="register-dob"
                          type="date"
                          value={dateOfBirth}
                          onChange={(e) => setDateOfBirth(e.target.value)}
                          max={new Date().toISOString().split("T")[0]}
                          className={ND_INPUT}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* 03. Academic / Alumni Info */}
                {accountTrack === "alumni" ? (
                  <div className="space-y-4">
                    <div className="flex items-center gap-2 pb-2 border-b border-black/[0.08]">
                      <span className="nd-label text-[#F02B42]">03.</span>
                      <span className="nd-label text-black/70">GRADUATION &amp; CAREER</span>
                    </div>

                    <div className="p-4 border border-[#F02B42]/40 bg-[#F02B42]/[0.04] text-xs text-black/75 leading-relaxed">
                      Self-registered Alumni accounts are verified by UI IPE Alumni Relations before
                      public showcase &amp; job posting become available.
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="register-grad-year"
                          className="block nd-label text-[10px] text-black/55 mb-2"
                        >
                          GRADUATION YEAR *
                        </label>
                        <div className="nd-focus-line border-b border-black/[0.16] pb-1 transition-colors">
                          <input
                            id="register-grad-year"
                            type="number"
                            min={1980}
                            max={new Date().getFullYear() + 1}
                            value={graduationYear}
                            onChange={(e) => setGraduationYear(e.target.value)}
                            placeholder="e.g. 2021"
                            required
                            className={ND_INPUT}
                          />
                        </div>
                      </div>
                      <div>
                        <label
                          htmlFor="register-alumni-location"
                          className="block nd-label text-[10px] text-black/55 mb-2"
                        >
                          CITY &amp; COUNTRY
                        </label>
                        <div className="nd-focus-line border-b border-black/[0.16] pb-1 transition-colors">
                          <input
                            id="register-alumni-location"
                            type="text"
                            value={alumniLocation}
                            onChange={(e) => setAlumniLocation(e.target.value)}
                            placeholder="Lagos / London / Houston"
                            className={ND_INPUT}
                          />
                        </div>
                      </div>
                      <div>
                        <label
                          htmlFor="register-alumni-role"
                          className="block nd-label text-[10px] text-black/55 mb-2"
                        >
                          CURRENT ROLE
                        </label>
                        <div className="nd-focus-line border-b border-black/[0.16] pb-1 transition-colors">
                          <input
                            id="register-alumni-role"
                            type="text"
                            value={currentRole}
                            onChange={(e) => setCurrentRole(e.target.value)}
                            placeholder="e.g. Operations Manager"
                            className={ND_INPUT}
                          />
                        </div>
                      </div>
                      <div>
                        <label
                          htmlFor="register-alumni-company"
                          className="block nd-label text-[10px] text-black/55 mb-2"
                        >
                          COMPANY / ORGANIZATION
                        </label>
                        <div className="nd-focus-line border-b border-black/[0.16] pb-1 transition-colors">
                          <input
                            id="register-alumni-company"
                            type="text"
                            value={currentCompany}
                            onChange={(e) => setCurrentCompany(e.target.value)}
                            placeholder="e.g. Flutterwave / ExxonMobil"
                            className={ND_INPUT}
                          />
                        </div>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="register-alumni-linkedin"
                        className="block nd-label text-[10px] text-black/55 mb-2"
                      >
                        LINKEDIN PROFILE URL (HELPS FASTER VERIFICATION)
                      </label>
                      <div className="nd-focus-line border-b border-black/[0.16] pb-1 transition-colors">
                        <input
                          id="register-alumni-linkedin"
                          type="text"
                          value={linkedinUrl}
                          onChange={(e) => setLinkedinUrl(e.target.value)}
                          placeholder="https://linkedin.com/in/your-name"
                          className={ND_INPUT}
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex items-center gap-2 pb-2 border-b border-black/[0.08]">
                      <span className="nd-label text-[#F02B42]">03.</span>
                      <span className="nd-label text-black/70">ACADEMIC RECORD</span>
                    </div>

                    <div className="flex items-center justify-between border border-black/[0.08] bg-[#FAFAFA] px-4 py-3.5">
                      <div>
                        <p className="text-xs font-semibold text-black">
                          Not from Industrial Engineering?
                        </p>
                        <p className="text-[11px] text-black/50 mt-0.5">
                          Enable if joining from another department
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setIsExternalStudent(!isExternalStudent);
                          setDepartment("");
                        }}
                        className={`relative w-12 h-6 transition-colors ${
                          isExternalStudent ? "bg-[#F02B42]" : "bg-black/15"
                        }`}
                        title={
                          isExternalStudent
                            ? "External student"
                            : "IPE student"
                        }
                      >
                        <span
                          className={`absolute top-1 h-4 w-4 bg-white transition-all ${
                            isExternalStudent ? "left-7" : "left-1"
                          }`}
                        />
                      </button>
                    </div>

                    {isExternalStudent && (
                      <div>
                        <label
                          htmlFor="register-department"
                          className="block nd-label text-[10px] text-black/55 mb-2"
                        >
                          YOUR DEPARTMENT
                        </label>
                        <div className="nd-focus-line border-b border-black/[0.16] pb-1 transition-colors">
                          <input
                            id="register-department"
                            type="text"
                            value={department}
                            onChange={(e) => setDepartment(e.target.value)}
                            placeholder="e.g. Mechanical Engineering"
                            required={isExternalStudent}
                            maxLength={200}
                            className={ND_INPUT}
                          />
                        </div>
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="register-admitted-session"
                        className="block nd-label text-[10px] text-black/55 mb-2"
                      >
                        SESSION ADMITTED
                      </label>
                      <div className="nd-focus-line border-b border-black/[0.16] pb-1 transition-colors">
                        {sessionsLoading ? (
                          <div className="h-12 px-4 flex items-center gap-2 text-xs text-black/50">
                            Loading sessions...
                          </div>
                        ) : (
                          <select
                            id="register-admitted-session"
                            value={admittedSession}
                            onChange={(e) => setAdmittedSession(e.target.value)}
                            required
                            className={`${ND_INPUT} cursor-pointer`}
                          >
                            <option value="">
                              Select the session you were admitted
                            </option>
                            {sessionOptions.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </div>

                    {holidayBanner?.isHolidayMode && (
                      <div className="p-3 border border-[#E0B434]/60 bg-[#E0B434]/10 text-[11px] text-black/80">
                        <span className="font-mono font-bold uppercase tracking-[0.08em] text-[#8A6A0A]">
                          {holidayBanner.holidayLabel || "Session Break"}:
                        </span>{" "}
                        Confirm the level you are entering for the upcoming session.
                      </div>
                    )}

                    {admittedSession &&
                      !sessionsLoading &&
                      (calculatedLevel ? (
                        <div
                          className={`p-4 border transition-colors ${
                            levelConfirmed
                              ? "border-black bg-[#F5F5F5]"
                              : "border-[#F02B42] bg-[#F02B42]/[0.04]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-4">
                            <div>
                              <p className="text-xs font-semibold text-black">
                                Calculated Level:{" "}
                                <span className="text-[#F02B42]">
                                  {calculatedLevel}
                                </span>
                              </p>
                              <p className="text-[11px] text-black/55 mt-0.5">
                                Admitted {admittedSession}
                                {sessionName ? ` · Session ${sessionName}` : ""}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setLevelConfirmed(!levelConfirmed)}
                              className={`px-4 py-2 nd-label text-[10px] transition-colors ${
                                levelConfirmed
                                  ? "bg-black text-white"
                                  : "bg-white border border-black text-black hover:bg-[#F02B42] hover:text-white hover:border-[#F02B42]"
                              }`}
                            >
                              {levelConfirmed ? "CONFIRMED ✓" : "CONFIRM"}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="border-l-2 border-[#F02B42] bg-[#F02B42]/[0.06] p-4">
                          <p className="text-xs font-semibold text-black">
                            Could not calculate level
                          </p>
                          <p className="text-[11px] text-black/55 mt-0.5">
                            No active academic session loaded.
                          </p>
                        </div>
                      ))}
                  </div>
                )}

                {error && manualVisible && (
                  <div
                    role="alert"
                    className="border-l-2 border-[#F02B42] bg-[#F02B42]/[0.06] p-4 space-y-2"
                  >
                    <p className="text-xs font-medium text-[#F02B42]">{error}</p>
                    {(error.includes("already exists") ||
                      error.includes("already in use")) && (
                      <Link
                        href="/login"
                        className="inline-block nd-label text-[10px] text-black underline"
                      >
                        SIGN IN INSTEAD →
                      </Link>
                    )}
                    {(error.toLowerCase().includes("linked to google") ||
                      error.toLowerCase().includes("continue with google")) && (
                      <button
                        type="button"
                        onClick={handleGoogleSignUp}
                        className="block nd-label text-[10px] text-black underline"
                      >
                        TRY GOOGLE SIGN-UP →
                      </button>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  data-cursor="button"
                  className="nd-tactile nd-tactile-dark nd-roll-trigger w-full flex items-center justify-between disabled:opacity-50 px-7 py-4"
                >
                  <RollingText
                    text={isSubmitting ? "CREATING ACCOUNT..." : "CREATE ACCOUNT"}
                    className="nd-label"
                  />
                  <span aria-hidden="true">+</span>
                </button>
              </form>
            </div>

            {!manualVisible && (
              <div className="relative border border-black/[0.12] bg-[#FAFAFA] overflow-hidden">
                <div
                  className="px-5 pt-5 pb-3 space-y-3 pointer-events-none select-none opacity-45"
                  aria-hidden="true"
                >
                  <div className="flex items-center gap-2">
                    <span className="nd-label text-[10px] text-[#F02B42]">
                      01.
                    </span>
                    <div className="h-2.5 bg-black/25 w-24" />
                  </div>
                  <div className="h-11 bg-white border border-black/15" />
                  <div className="grid grid-cols-2 gap-3">
                    <div className="h-11 bg-white border border-black/15" />
                    <div className="h-11 bg-white border border-black/15" />
                  </div>
                </div>
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      "linear-gradient(to bottom, transparent 0%, rgba(255,255,255,0.92) 72%)",
                  }}
                />
                <div className="relative z-10 px-5 pb-5 space-y-2">
                  <button
                    type="button"
                    onClick={() => setManualVisible(true)}
                    data-cursor="button"
                    className="nd-roll-trigger w-full flex items-center justify-between bg-black hover:bg-[#F02B42] text-white px-6 py-3.5 transition-colors duration-500"
                  >
                    <RollingText
                      text="CONTINUE WITH EMAIL & PASSWORD"
                      className="nd-label"
                    />
                    <span aria-hidden="true">↓</span>
                  </button>
                  <p className="text-[11px] text-black/45 text-center">
                    Takes about 2 minutes
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="pt-5 border-t border-black/[0.08] flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-black/55">
              Already have an account?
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
      )}
    </AuthShell>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<FullScreenLoader size="sm" />}>
      <RegisterContent />
    </Suspense>
  );
}
