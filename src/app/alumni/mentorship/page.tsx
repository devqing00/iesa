"use client";

import React, { useCallback, useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { getApiUrl } from "@/lib/api";
import {
  ChevronEyebrow,
  FilmGrainOverlay,
  LinedGrid,
  ScrollFocusReveal,
  StaggerReveal,
} from "@/components/landing/MotionPrimitives";
import { TextReveal } from "@/components/landing/TextReveal";
import {
  Alumni3DIcon,
  AlumniToggle,
  ChamferFrame,
  TACTILE_CRIMSON,
  TACTILE_DARK,
  TACTILE_GHOST,
  TACTILE_LIGHT,
  TACTILE_SNOW,
} from "@/components/alumni/AlumniPrimitives";
import { AlumniMessagesPanel } from "@/components/alumni/AlumniMessagesPanel";
import { GearSpinner } from "@/components/ui/GearSpinner";

interface MentorshipRequestItem {
  id: string;
  studentId: string;
  studentName: string;
  studentEmail?: string | null;
  studentLevel?: string | null;
  topic: string;
  preferredFormat: string;
  message: string;
  status: "pending" | "accepted" | "declined" | "cancelled" | "completed";
  responseNote?: string | null;
  meetingLink?: string | null;
  meetingNote?: string | null;
  meetingLinkUpdatedByName?: string | null;
}

function AlumniStudioContent() {
  const searchParams = useSearchParams();
  const rawTab = searchParams?.get("tab");
  const peerParam = searchParams?.get("peer");
  const initialTab: "profile" | "inbox" | "messages" =
    rawTab === "messages" || Boolean(peerParam)
      ? "messages"
      : rawTab === "inbox"
        ? "inbox"
        : "profile";

  const { user, getAccessToken, refreshProfile, sendVerificationEmail } = useAuth();

  const [activeTab, setActiveTab] = useState<"profile" | "inbox" | "messages">(initialTab);
  const [selectedPeerId, setSelectedPeerId] = useState<string | null>(peerParam);
  const [saving, setSaving] = useState(false);
  const [resendingEmailVerif, setResendingEmailVerif] = useState(false);
  const [resendCooldownSec, setResendCooldownSec] = useState(0);
  const [syncingEmailVerif, setSyncingEmailVerif] = useState(false);

  useEffect(() => {
    if (resendCooldownSec <= 0) return;
    const t = window.setInterval(() => {
      setResendCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [resendCooldownSec]);

  const [editingLinkId, setEditingLinkId] = useState<string | null>(null);
  const [sharedLinkInput, setSharedLinkInput] = useState("");
  const [sharedNoteInput, setSharedNoteInput] = useState("");
  const [savingSharedLink, setSavingSharedLink] = useState(false);

  const [graduationYear, setGraduationYear] = useState(
    user?.graduationYear ? String(user.graduationYear) : ""
  );
  const [currentRole, setCurrentRole] = useState(user?.currentRole || "");
  const [currentCompany, setCurrentCompany] = useState(user?.currentCompany || "");
  const [industry, setIndustry] = useState(user?.industry || "");
  const [location, setLocation] = useState(user?.location || "");
  const [linkedinUrl, setLinkedinUrl] = useState(user?.linkedinUrl || "");
  const [portfolioUrl, setPortfolioUrl] = useState(user?.portfolioUrl || "");
  const [bookingUrl, setBookingUrl] = useState(user?.bookingUrl || "");
  const [monthlyCap, setMonthlyCap] = useState(String(user?.monthlyMentorshipCap ?? 4));
  const [openToMentorship, setOpenToMentorship] = useState(Boolean(user?.openToMentorship));
  const [openToReferrals, setOpenToReferrals] = useState(Boolean(user?.openToReferrals));
  const [publicSpotlightOptIn, setPublicSpotlightOptIn] = useState(Boolean(user?.publicSpotlightOptIn));
  const [showEmailInDirectory, setShowEmailInDirectory] = useState(
    Boolean(user?.showEmailInDirectory)
  );
  const [showOnDonorRoll, setShowOnDonorRoll] = useState(user?.showOnDonorRoll ?? true);
  const [mentorshipBio, setMentorshipBio] = useState(user?.mentorshipBio || "");
  const [skillsText, setSkillsText] = useState((user?.skills || []).join(", "));

  const [incoming, setIncoming] = useState<MentorshipRequestItem[]>([]);
  const [loadingInbox, setLoadingInbox] = useState(true);
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [responseNote, setResponseNote] = useState("");
  const [meetingLink, setMeetingLink] = useState("");
  const [acting, setActing] = useState(false);

  useEffect(() => {
    if (!user) return;
    setGraduationYear(user.graduationYear ? String(user.graduationYear) : "");
    setCurrentRole(user.currentRole || "");
    setCurrentCompany(user.currentCompany || "");
    setIndustry(user.industry || "");
    setLocation(user.location || "");
    setLinkedinUrl(user.linkedinUrl || "");
    setPortfolioUrl(user.portfolioUrl || "");
    setBookingUrl(user.bookingUrl || "");
    setMonthlyCap(String(user.monthlyMentorshipCap ?? 4));
    setOpenToMentorship(Boolean(user.openToMentorship));
    setOpenToReferrals(Boolean(user.openToReferrals));
    setPublicSpotlightOptIn(Boolean(user.publicSpotlightOptIn));
    setShowEmailInDirectory(Boolean(user.showEmailInDirectory));
    setShowOnDonorRoll(user.showOnDonorRoll ?? true);
    setMentorshipBio(user.mentorshipBio || "");
    setSkillsText((user.skills || []).join(", "));
  }, [user]);

  useEffect(() => {
    if (peerParam) {
      setSelectedPeerId(peerParam);
      setActiveTab("messages");
    } else if (rawTab === "messages" || rawTab === "inbox" || rawTab === "profile") {
      setActiveTab(rawTab);
    }
  }, [peerParam, rawTab]);

  const fetchInbox = useCallback(async () => {
    if (!user?.id) return;
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/alumni/mentorship-requests"), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) return;
      const data = await res.json();
      setIncoming(Array.isArray(data?.incoming) ? data.incoming : []);
    } finally {
      setLoadingInbox(false);
    }
  }, [user?.id, getAccessToken]);

  useEffect(() => {
    fetchInbox();
  }, [fetchInbox]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const token = await getAccessToken();
      const parsedSkills = skillsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 15);
      const parsedYear = graduationYear.trim() ? Number(graduationYear) : undefined;
      const parsedCap = Math.max(1, Math.min(30, Number(monthlyCap) || 4));

      const res = await fetch(getApiUrl("/api/v1/users/me"), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          graduationYear: parsedYear,
          currentRole: currentRole.trim() || null,
          currentCompany: currentCompany.trim() || null,
          industry: industry.trim() || null,
          location: location.trim() || null,
          linkedinUrl: linkedinUrl.trim() || null,
          portfolioUrl: portfolioUrl.trim() || null,
          bookingUrl: bookingUrl.trim() || null,
          monthlyMentorshipCap: parsedCap,
          openToMentorship,
          openToReferrals,
          publicSpotlightOptIn,
          showEmailInDirectory,
          showOnDonorRoll,
          mentorshipBio: mentorshipBio.trim() || null,
          skills: parsedSkills,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.detail || "Could not save profile");
      }
      await refreshProfile();
      toast.success("Career & privacy profile updated.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save changes");
    } finally {
      setSaving(false);
    }
  };

  const handleInboxAction = async (reqId: string, status: "accepted" | "declined" | "completed") => {
    setActing(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/alumni/mentorship-requests/${reqId}`), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          status,
          responseNote: responseNote.trim() || undefined,
          meetingLink: status === "accepted" ? meetingLink.trim() || undefined : undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.detail || "Action failed");
      toast.success(
        status === "accepted"
          ? "Accepted! Portal chat thread opened with the student."
          : status === "completed"
            ? "Mentorship session marked completed."
            : "Request declined."
      );
      setRespondingId(null);
      setResponseNote("");
      setMeetingLink("");
      await fetchInbox();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update mentorship request");
    } finally {
      setActing(false);
    }
  };

  const handleSaveSharedLink = async (reqId: string) => {
    if (!sharedLinkInput.trim()) {
      toast.error("Please paste a valid meeting or call link.");
      return;
    }
    setSavingSharedLink(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/alumni/mentorship-requests/${reqId}/meeting-link`), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          meetingLink: sharedLinkInput.trim(),
          meetingNote: sharedNoteInput.trim() || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.detail || "Could not update meeting link");
      toast.success("Meeting link updated & shared with student.");
      setEditingLinkId(null);
      setSharedLinkInput("");
      setSharedNoteInput("");
      await fetchInbox();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save meeting link");
    } finally {
      setSavingSharedLink(false);
    }
  };

  const handleResendPrimaryEmail = async () => {
    if (resendCooldownSec > 0) return;
    setResendingEmailVerif(true);
    try {
      const result = await sendVerificationEmail();
      setResendCooldownSec(result?.cooldownSeconds || 60);
      toast.success(`Verification email sent to ${user?.email || "your inbox"}.`);
    } catch (err) {
      const retrySec = (err as Error & { retryAfterSeconds?: number })?.retryAfterSeconds;
      if (retrySec && retrySec > 0) setResendCooldownSec(retrySec);
      toast.error(err instanceof Error ? err.message : "Could not send verification email");
    } finally {
      setResendingEmailVerif(false);
    }
  };

  const handleRefreshEmailStatus = async () => {
    setSyncingEmailVerif(true);
    try {
      const token = await getAccessToken(true);
      await fetch(getApiUrl("/api/v1/auth/sync-email-verified"), {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      await refreshProfile();
      toast.info("Email verification status refreshed.");
    } catch {
      toast.error("Could not refresh email status right now.");
    } finally {
      setSyncingEmailVerif(false);
    }
  };

  const pendingCount = incoming.filter((r) => r.status === "pending").length;
  const isPendingVerification = user?.alumniVerificationStatus === "pending";
  const isProfileDirty = Boolean(user) && (
    graduationYear.trim() !== (user?.graduationYear ? String(user.graduationYear) : "") ||
    currentRole.trim() !== (user?.currentRole || "") ||
    currentCompany.trim() !== (user?.currentCompany || "") ||
    industry.trim() !== (user?.industry || "") ||
    location.trim() !== (user?.location || "") ||
    linkedinUrl.trim() !== (user?.linkedinUrl || "") ||
    portfolioUrl.trim() !== (user?.portfolioUrl || "") ||
    bookingUrl.trim() !== (user?.bookingUrl || "") ||
    monthlyCap.trim() !== String(user?.monthlyMentorshipCap ?? 4) ||
    openToMentorship !== Boolean(user?.openToMentorship) ||
    openToReferrals !== Boolean(user?.openToReferrals) ||
    publicSpotlightOptIn !== Boolean(user?.publicSpotlightOptIn) ||
    showEmailInDirectory !== Boolean(user?.showEmailInDirectory) ||
    showOnDonorRoll !== (user?.showOnDonorRoll ?? true) ||
    mentorshipBio.trim() !== (user?.mentorshipBio || "") ||
    skillsText.trim() !== (user?.skills || []).join(", ")
  );

  return (
    <div className="min-h-screen bg-[#F2F2F2] text-[#070707]">
      {/* ── Architectural Obsidian Header + Big Spotlight 3D Mentorship Icon ── */}
      <section className="relative bg-[#070707] text-white border-b border-white/[0.12] overflow-x-clip">
        <FilmGrainOverlay opacity={0.48} />
        <LinedGrid dark withTicks />

        <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10 py-10 sm:py-14 flex flex-col md:flex-row md:items-end justify-between gap-6 group">
          <div className="space-y-3">
            <ChevronEyebrow tag="PROFILE & MENTORSHIP" sub="指導と実績" dark />
            <TextReveal
              as="h1"
              trigger="onAppear"
              duration={140}
              pause={0}
              delay={0}
              text="Profile & Chats"
              revealColor="#8E74D1"
              revealColor2="#FFFFFF"
              beforeColor="rgba(255,255,255,0.12)"
              afterColor="#FFFFFF"
              className="font-display font-bold tracking-[-0.04em] text-4xl sm:text-5xl text-white"
            />
            <p className="text-sm sm:text-base text-white/70 max-w-xl">
              Manage your career card, Cal.com booking link, email privacy, mentorship requests,
              and portal messages.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 pb-2">
            <Alumni3DIcon kind="mentorship" size={126} highlight="crimson" className="hidden lg:flex" />
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                data-cursor="button"
                onClick={() => setActiveTab("profile")}
                className={`px-4 py-3 text-xs font-bold ${
                  activeTab === "profile" ? TACTILE_SNOW : TACTILE_GHOST
                }`}
              >
                My Career Profile
              </button>
              <button
                type="button"
                data-cursor="button"
                onClick={() => setActiveTab("inbox")}
                className={`px-4 py-3 text-xs font-bold ${
                  activeTab === "inbox" ? TACTILE_CRIMSON : TACTILE_GHOST
                }`}
              >
                Mentorship Requests{pendingCount > 0 ? ` (${pendingCount})` : ""}
              </button>
              <button
                type="button"
                data-cursor="button"
                onClick={() => setActiveTab("messages")}
                className={`px-4 py-3 text-xs font-bold ${
                  activeTab === "messages" ? TACTILE_SNOW : TACTILE_GHOST
                }`}
              >
                Messages
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ── Main Content with Architectural Blueprint Gridlines ─────── */}
      <section className="relative overflow-x-clip">
        <LinedGrid withTicks />
        <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10 py-10 sm:py-12">
          {activeTab === "profile" ? (
            <ScrollFocusReveal maxBlur={6} maxShift={18}>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                {/* Left Sticky Dark Chamfered Card Preview */}
                <div className="lg:col-span-4 lg:sticky lg:top-16 space-y-3">
                  <p className="nd-label text-[11px] text-black/60">HOW OTHERS SEE YOU</p>
                  <ChamferFrame
                    corner="tl"
                    borderColor="#8E1121"
                    depthColor="#8E1121"
                    surfaceClassName="bg-[#0B0B0B] text-white"
                    contentClassName="pt-9 pb-7 px-7 space-y-4"
                    centeredDepth
                  >
                    <div className="flex items-center justify-between">
                      <div className="h-12 w-12 rounded-none bg-white text-[#070707] flex items-center justify-center font-display font-bold text-base border-2 border-[#070707]">
                        {user?.firstName?.[0]}
                        {user?.lastName?.[0]}
                      </div>
                      <span className="text-xs font-bold text-white/60 uppercase tracking-wider">
                        {graduationYear ? `Class of ${graduationYear}` : "Alumni"}
                      </span>
                    </div>

                    <div>
                      <h2 className="font-display font-bold text-2xl text-white">
                        {user?.firstName} {user?.lastName}
                      </h2>
                      <p className="text-sm text-white/80 mt-1">
                        {currentRole || industry || "UI IPE Graduate"}
                        {currentCompany ? ` at ${currentCompany}` : ""}
                      </p>
                      {location && <p className="text-xs text-white/50 mt-1">{location}</p>}
                    </div>

                    <p className="text-xs font-bold text-[#F02B42]">
                      {[
                        openToMentorship ? `Mentor (Cap ${monthlyCap || 4}/mo)` : "",
                        openToReferrals ? "Referrals Open" : "",
                        publicSpotlightOptIn ? "Public Showcase" : "",
                      ]
                        .filter(Boolean)
                        .join(" · ") || "Private Profile"}
                    </p>

                    {bookingUrl && (
                      <p className="text-[11px] text-[#3EA898] font-bold truncate">
                        Cal / Booking Ready: {bookingUrl}
                      </p>
                    )}

                    {mentorshipBio && (
                      <p className="text-xs text-white/75 border-t border-white/15 pt-4 leading-relaxed">
                        {mentorshipBio}
                      </p>
                    )}
                  </ChamferFrame>
                </div>

                {/* Right Career & Scheduling Form */}
                <div className="lg:col-span-8">
                  <ChamferFrame
                    corner="tl"
                    borderColor="#070707"
                    depthColor="#070707"
                    surfaceClassName="bg-white text-[#070707]"
                    contentClassName="pt-9 pb-8 px-6 sm:px-9"
                    centeredDepth
                  >
                    <form onSubmit={handleSaveProfile} className="space-y-6">
                      <h2 className="font-display font-bold text-2xl text-[#070707] border-b border-black/15 pb-4">
                        Career, Scheduling &amp; Privacy
                      </h2>

                      {/* Email Confirmation Card */}
                      <div className="border-2 border-[#070707] bg-[#FAFAFA] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="nd-label text-[10px] text-black/55">PRIMARY EMAIL</span>
                            <span
                              className={`px-2 py-0.5 text-[10px] font-bold uppercase ${
                                user?.emailVerified
                                  ? "bg-[#84CC3D] text-[#070707]"
                                  : "bg-[#F02B42] text-white"
                              }`}
                            >
                              {user?.emailVerified ? "Verified ✓" : "Unverified"}
                            </span>
                          </div>
                          <p className="text-sm font-bold text-[#070707] truncate mt-1">
                            {user?.email || "—"}
                          </p>
                        </div>

                        {!user?.emailVerified && (
                          <div className="flex flex-wrap gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={resendingEmailVerif || resendCooldownSec > 0}
                              onClick={handleResendPrimaryEmail}
                              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-bold disabled:opacity-50 ${TACTILE_CRIMSON}`}
                            >
                              {resendingEmailVerif && <GearSpinner size={14} />}
                              <span>
                                {resendingEmailVerif
                                  ? "Sending..."
                                  : resendCooldownSec > 0
                                    ? `Resend in ${resendCooldownSec}s`
                                    : "Resend Verification"}
                              </span>
                            </button>
                            <button
                              type="button"
                              disabled={syncingEmailVerif}
                              onClick={handleRefreshEmailStatus}
                              className={`px-3.5 py-2 text-xs font-bold disabled:opacity-50 ${TACTILE_LIGHT}`}
                            >
                              {syncingEmailVerif ? "Checking..." : "Refresh Status ↻"}
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-bold uppercase tracking-wider text-black/60 mb-1.5">
                            Graduation Year
                          </label>
                          <div className="nd-corner-tri nd-focus-line">
                            <input
                              type="number"
                              value={graduationYear}
                              onChange={(e) => setGraduationYear(e.target.value)}
                              placeholder="e.g. 2024"
                              className="w-full px-4 py-3 rounded-none border-2 border-[#070707] bg-[#FAFAFA] text-sm focus:outline-none focus:bg-white"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-bold uppercase tracking-wider text-black/60 mb-1.5">
                            Industry
                          </label>
                          <div className="nd-corner-tri nd-focus-line">
                            <input
                              value={industry}
                              onChange={(e) => setIndustry(e.target.value)}
                              placeholder="e.g. Supply Chain, Consulting, Tech"
                              className="w-full px-4 py-3 rounded-none border-2 border-[#070707] bg-[#FAFAFA] text-sm focus:outline-none focus:bg-white"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-bold uppercase tracking-wider text-black/60 mb-1.5">
                            Job Title
                          </label>
                          <div className="nd-corner-tri nd-focus-line">
                            <input
                              value={currentRole}
                              onChange={(e) => setCurrentRole(e.target.value)}
                              placeholder="e.g. Operations Analyst"
                              className="w-full px-4 py-3 rounded-none border-2 border-[#070707] bg-[#FAFAFA] text-sm focus:outline-none focus:bg-white"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-bold uppercase tracking-wider text-black/60 mb-1.5">
                            Company / Organization
                          </label>
                          <div className="nd-corner-tri nd-focus-line">
                            <input
                              value={currentCompany}
                              onChange={(e) => setCurrentCompany(e.target.value)}
                              placeholder="e.g. Nestle Nigeria"
                              className="w-full px-4 py-3 rounded-none border-2 border-[#070707] bg-[#FAFAFA] text-sm focus:outline-none focus:bg-white"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-bold uppercase tracking-wider text-black/60 mb-1.5">
                            City &amp; Country
                          </label>
                          <div className="nd-corner-tri nd-focus-line">
                            <input
                              value={location}
                              onChange={(e) => setLocation(e.target.value)}
                              placeholder="e.g. Lagos, Nigeria"
                              className="w-full px-4 py-3 rounded-none border-2 border-[#070707] bg-[#FAFAFA] text-sm focus:outline-none focus:bg-white"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-bold uppercase tracking-wider text-black/60 mb-1.5">
                            Monthly Mentorship Cap
                          </label>
                          <div className="nd-corner-tri nd-focus-line">
                            <input
                              type="number"
                              min={1}
                              max={30}
                              value={monthlyCap}
                              onChange={(e) => setMonthlyCap(e.target.value)}
                              className="w-full px-4 py-3 rounded-none border-2 border-[#070707] bg-[#FAFAFA] text-sm focus:outline-none focus:bg-white"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-bold uppercase tracking-wider text-black/60 mb-1.5">
                            Cal.com / Calendar Booking Link
                          </label>
                          <input
                            value={bookingUrl}
                            onChange={(e) => setBookingUrl(e.target.value)}
                            placeholder="https://cal.com/your-name/15min"
                            className="w-full px-4 py-3 rounded-none border-2 border-[#070707] bg-[#FAFAFA] text-sm focus:outline-none focus:bg-white"
                          />
                          <p className="text-[11px] text-black/50 mt-1">
                            Auto-attached when you accept a student request.
                          </p>
                        </div>
                        <div>
                          <label className="block text-xs font-bold uppercase tracking-wider text-black/60 mb-1.5">
                            Skills (comma separated)
                          </label>
                          <div className="nd-corner-tri nd-focus-line">
                            <input
                              value={skillsText}
                              onChange={(e) => setSkillsText(e.target.value)}
                              placeholder="Supply Chain, Python, Lean Six Sigma"
                              className="w-full px-4 py-3 rounded-none border-2 border-[#070707] bg-[#FAFAFA] text-sm focus:outline-none focus:bg-white"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-bold uppercase tracking-wider text-black/60 mb-1.5">
                            LinkedIn Link
                          </label>
                          <input
                            value={linkedinUrl}
                            onChange={(e) => setLinkedinUrl(e.target.value)}
                            placeholder="https://linkedin.com/in/..."
                            className="w-full px-4 py-3 rounded-none border-2 border-[#070707] bg-[#FAFAFA] text-sm focus:outline-none focus:bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold uppercase tracking-wider text-black/60 mb-1.5">
                            Portfolio or Website
                          </label>
                          <input
                            value={portfolioUrl}
                            onChange={(e) => setPortfolioUrl(e.target.value)}
                            placeholder="https://..."
                            className="w-full px-4 py-3 rounded-none border-2 border-[#070707] bg-[#FAFAFA] text-sm focus:outline-none focus:bg-white"
                          />
                        </div>
                      </div>

                      <div className="space-y-3 pt-2">
                        {[
                          {
                            checked: openToMentorship,
                            onChange: setOpenToMentorship,
                            title: "Available for student mentorship",
                            desc: "Let UI IPE students request CV reviews or career guidance up to your monthly cap.",
                            onLabel: "OPEN",
                            offLabel: "PAUSED",
                            accent: "teal" as const,
                          },
                          {
                            checked: openToReferrals,
                            onChange: setOpenToReferrals,
                            title: "Open to giving referrals",
                            desc: "Show that you can refer students for SIWES or graduate openings.",
                            onLabel: "OPEN",
                            offLabel: "OFF",
                            accent: "lime" as const,
                          },
                          {
                            checked: publicSpotlightOptIn,
                            onChange: setPublicSpotlightOptIn,
                            title: "Show me on the public Alumni showcase",
                            desc: "Display your role and LinkedIn (never your email) to visitors and employers.",
                            onLabel: "LISTED",
                            offLabel: "HIDDEN",
                            accent: "lavender" as const,
                          },
                          {
                            checked: showEmailInDirectory,
                            onChange: setShowEmailInDirectory,
                            title: "Show my email address inside the member directory",
                            desc: "Switch off to keep your personal email hidden behind portal chat and LinkedIn.",
                            onLabel: "VISIBLE",
                            offLabel: "PRIVATE",
                            accent: "sunny" as const,
                          },
                          {
                            checked: showOnDonorRoll,
                            onChange: setShowOnDonorRoll,
                            title: "Acknowledge my name on the Donor Roll",
                            desc: "Switch off to give anonymously on the alumni support tracker.",
                            onLabel: "PUBLIC",
                            offLabel: "ANON",
                            accent: "crimson" as const,
                          },
                        ].map((toggle) => (
                          <AlumniToggle
                            key={toggle.title}
                            checked={toggle.checked}
                            onChange={toggle.onChange}
                            title={toggle.title}
                            description={toggle.desc}
                            onLabel={toggle.onLabel}
                            offLabel={toggle.offLabel}
                            accent={toggle.accent}
                          />
                        ))}
                      </div>

                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-black/60 mb-1.5">
                          Short Bio / How Students Can Reach Out
                        </label>
                        <textarea
                          rows={3}
                          value={mentorshipBio}
                          onChange={(e) => setMentorshipBio(e.target.value)}
                          placeholder="Share what kind of career or SIWES advice you are happiest helping students with..."
                          className="w-full px-4 py-3 rounded-none border-2 border-[#070707] bg-[#FAFAFA] text-sm focus:outline-none focus:bg-white"
                        />
                      </div>

                      <div className="pb-2">
                        <button
                          type="submit"
                          data-cursor="button"
                          disabled={saving || !isProfileDirty}
                          className={`px-8 py-4 font-bold text-sm ${TACTILE_CRIMSON}`}
                        >
                          {saving ? "Saving..." : isProfileDirty ? "Save Profile Changes" : "No Unsaved Changes"}
                        </button>
                      </div>
                    </form>
                  </ChamferFrame>
                </div>
              </div>
            </ScrollFocusReveal>
          ) : activeTab === "messages" ? (
            <AlumniMessagesPanel initialPeerId={selectedPeerId} />
          ) : (
            /* ── Student Chat Requests Tab ────────────────────────────── */
            <div className="space-y-5 max-w-4xl">
              {isPendingVerification && (
                <ChamferFrame
                  corner="tr"
                  borderColor="#8E1121"
                  depthColor="#8E1121"
                  surfaceClassName="bg-[#161012] text-white"
                  contentClassName="p-5 pr-10"
                  centeredDepth
                >
                  <p className="text-xs sm:text-sm text-white/85">
                    <strong className="text-[#F02B42]">PENDING VERIFICATION:</strong> Once UI IPE
                    Alumni Relations verifies your alumni status, you can accept student mentorship
                    requests here.
                  </p>
                </ChamferFrame>
              )}

              {loadingInbox ? (
                <div className="h-44 bg-white border-2 border-black/15 animate-pulse" />
              ) : incoming.length === 0 ? (
                <ChamferFrame
                  corner="tl"
                  borderColor="#070707"
                  depthColor="#070707"
                  surfaceClassName="bg-white text-[#070707]"
                  contentClassName="p-10 text-center space-y-2"
                  centeredDepth
                >
                  <p className="font-display font-bold text-2xl text-[#070707]">
                    No student requests yet
                  </p>
                  <p className="text-sm text-black/65">
                    When undergraduates ask you for CV advice or career guidance, they will appear
                    right here.
                  </p>
                </ChamferFrame>
              ) : (
                incoming.map((req, idx) => (
                  <StaggerReveal key={req.id} index={idx}>
                    <ChamferFrame
                      corner="tl"
                      borderColor={req.status === "pending" ? "#8E1121" : "#070707"}
                      depthColor={req.status === "pending" ? "#8E1121" : "#070707"}
                      surfaceClassName="bg-white text-[#070707]"
                      contentClassName="pt-9 pb-6 px-6 sm:px-7 space-y-4"
                      centeredDepth
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <span className="text-xs font-bold uppercase tracking-wider text-[#F02B42]">
                            {req.topic} · {req.preferredFormat}
                          </span>
                          <h3 className="font-display font-bold text-xl text-[#070707] mt-1">
                            {req.studentName}
                            {req.studentLevel ? ` (${req.studentLevel})` : ""}
                          </h3>
                        </div>
                        <span
                          className={`px-3 py-1 rounded-none text-xs font-bold uppercase tracking-wider ${
                            req.status === "pending"
                              ? "bg-[#F02B42] text-white"
                              : req.status === "accepted"
                                ? "bg-emerald-700 text-white"
                                : "bg-black/15 text-black/70"
                          }`}
                        >
                          {req.status}
                        </span>
                      </div>

                      <div className="border-2 border-black/15 bg-[#FAFAFA] p-4 text-sm text-black/80 leading-relaxed">
                        {req.message}
                      </div>

                      {req.status === "pending" ? (
                        respondingId === req.id ? (
                          <div className="space-y-3 border-t border-black/15 pt-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <input
                                value={responseNote}
                                onChange={(e) => setResponseNote(e.target.value)}
                                placeholder="Message to student (e.g. Friday 5pm WAT works)"
                                className="px-4 py-3 rounded-none border-2 border-[#070707] text-sm focus:outline-none bg-[#FAFAFA]"
                              />
                              <input
                                value={meetingLink}
                                onChange={(e) => setMeetingLink(e.target.value)}
                                placeholder="Cal.com, Meet, or Zoom link (auto-filled if saved)"
                                className="px-4 py-3 rounded-none border-2 border-[#070707] text-sm focus:outline-none bg-[#FAFAFA]"
                              />
                            </div>
                            <div className="flex flex-wrap gap-3 pb-2">
                              <button
                                type="button"
                                data-cursor="button"
                                disabled={acting || isPendingVerification}
                                onClick={() => handleInboxAction(req.id, "accepted")}
                                className={`px-5 py-2.5 font-bold text-xs disabled:opacity-50 ${TACTILE_DARK}`}
                              >
                                {acting ? "Sending..." : "Accept & Open Chat ✓"}
                              </button>
                              <button
                                type="button"
                                data-cursor="button"
                                disabled={acting || isPendingVerification}
                                onClick={() => handleInboxAction(req.id, "declined")}
                                className={`px-5 py-2.5 font-bold text-xs disabled:opacity-50 ${TACTILE_LIGHT}`}
                              >
                                Decline
                              </button>
                              <button
                                type="button"
                                onClick={() => setRespondingId(null)}
                                className="px-4 py-2.5 text-xs font-bold text-black/55 hover:text-black"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-wrap gap-3 pt-1 pb-2">
                            <button
                              type="button"
                              data-cursor="button"
                              disabled={isPendingVerification}
                              onClick={() => {
                                setRespondingId(req.id);
                                setMeetingLink(bookingUrl || user?.bookingUrl || "");
                              }}
                              className={`px-5 py-2.5 font-bold text-xs disabled:opacity-50 ${TACTILE_DARK}`}
                            >
                              Reply &amp; Accept →
                            </button>
                            {req.studentEmail && (
                              <a
                                href={`mailto:${req.studentEmail}`}
                                data-cursor="button"
                                className={`px-5 py-2.5 font-bold text-xs ${TACTILE_LIGHT}`}
                              >
                                Email Student ↗
                              </a>
                            )}
                          </div>
                        )
                      ) : (
                        <div className="text-xs text-black/70 space-y-3 border-t border-black/10 pt-3">
                          {req.responseNote && <p>Your reply: &ldquo;{req.responseNote}&rdquo;</p>}
                          {req.meetingLink && (
                            <div className="border border-black/15 bg-[#FAFAFA] p-3 flex flex-wrap items-center justify-between gap-2">
                              <div className="min-w-0">
                                <span className="block text-[10px] font-bold uppercase text-black/50">
                                  Agreed Meeting Link
                                  {req.meetingLinkUpdatedByName ? ` · Set by ${req.meetingLinkUpdatedByName}` : ""}
                                </span>
                                <a
                                  href={req.meetingLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-xs font-bold text-[#F02B42] underline break-all"
                                >
                                  {req.meetingLink} ↗
                                </a>
                                {req.meetingNote && (
                                  <p className="text-[11px] text-black/60 mt-0.5">{req.meetingNote}</p>
                                )}
                              </div>
                            </div>
                          )}

                          {editingLinkId === req.id && (
                            <div className="border-2 border-[#070707] bg-[#FAFAFA] p-3.5 space-y-2.5">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <input
                                  value={sharedLinkInput}
                                  onChange={(e) => setSharedLinkInput(e.target.value)}
                                  placeholder="https://meet.google.com/... or Cal.com link"
                                  className="px-3 py-2.5 rounded-none border-2 border-[#070707] bg-white text-xs"
                                />
                                <input
                                  value={sharedNoteInput}
                                  onChange={(e) => setSharedNoteInput(e.target.value)}
                                  placeholder="Optional time/slot note (e.g. Sat 4pm WAT)"
                                  className="px-3 py-2.5 rounded-none border-2 border-[#070707] bg-white text-xs"
                                />
                              </div>
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  disabled={savingSharedLink || !sharedLinkInput.trim()}
                                  onClick={() => handleSaveSharedLink(req.id)}
                                  className={`px-4 py-2 text-xs font-bold ${TACTILE_DARK}`}
                                >
                                  {savingSharedLink ? "Saving..." : "Save Shared Link ✓"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingLinkId(null)}
                                  className="px-3 py-2 text-xs font-bold text-black/55 hover:text-black"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          )}

                          <div className="flex flex-wrap gap-3 pt-1 pb-2">
                            {req.status === "accepted" && req.studentId && (
                              <button
                                type="button"
                                data-cursor="button"
                                onClick={() => {
                                  setSelectedPeerId(req.studentId);
                                  setActiveTab("messages");
                                }}
                                className={`px-4 py-2 font-bold text-xs ${TACTILE_CRIMSON}`}
                              >
                                Open Portal Chat →
                              </button>
                            )}
                            {req.status === "accepted" && (
                              <>
                                <button
                                  type="button"
                                  data-cursor="button"
                                  onClick={() => {
                                    setEditingLinkId(req.id);
                                    setSharedLinkInput(req.meetingLink || bookingUrl || "");
                                    setSharedNoteInput(req.meetingNote || "");
                                  }}
                                  className={`px-4 py-2 font-bold text-xs ${TACTILE_LIGHT}`}
                                >
                                  {req.meetingLink ? "Update Meeting Link" : "+ Drop Meeting Link"}
                                </button>
                                <button
                                  type="button"
                                  disabled={acting}
                                  onClick={() => handleInboxAction(req.id, "completed")}
                                  className={`px-4 py-2 font-bold text-xs ${TACTILE_LIGHT}`}
                                >
                                  Mark Session Completed ✓
                                </button>
                              </>
                            )}
                            {req.meetingLink && (
                              <a
                                href={req.meetingLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`px-4 py-2 font-bold text-xs ${TACTILE_DARK}`}
                              >
                                Join Call / Book ↗
                              </a>
                            )}
                          </div>
                        </div>
                      )}
                    </ChamferFrame>
                  </StaggerReveal>
                ))
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

export default function AlumniMentorshipPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#070707]" />}>
      <AlumniStudioContent />
    </Suspense>
  );
}
