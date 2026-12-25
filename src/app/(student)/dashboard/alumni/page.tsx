"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { getApiUrl } from "@/lib/api";
import { Modal } from "@/components/ui/Modal";
import {
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
  ScrollFocusReveal,
  StaggerReveal,
} from "@/components/landing/MotionPrimitives";
import { TextReveal } from "@/components/landing/TextReveal";
import {
  TACTILE_CRIMSON,
  TACTILE_DARK,
  TACTILE_LIGHT,
} from "@/components/student/StudentPrimitives";
import { GearSpinner } from "@/components/ui/GearSpinner";

interface AlumniCard {
  id: string;
  firstName: string;
  lastName: string;
  graduationYear?: number | null;
  currentRole?: string | null;
  currentCompany?: string | null;
  industry?: string | null;
  location?: string | null;
  linkedinUrl?: string | null;
  portfolioUrl?: string | null;
  bookingUrl?: string | null;
  openToMentorship?: boolean;
  openToReferrals?: boolean;
  remainingMentorshipSlots?: number;
  mentorshipBio?: string | null;
  skills?: string[];
}

interface StudentOpportunity {
  id: string;
  title: string;
  company: string;
  opportunityType: string;
  location: string;
  workMode: string;
  description: string;
  applyUrl?: string | null;
  deadline?: string | null;
  referralAvailable: boolean;
  postedByName: string;
  postedByRole?: string | null;
  postedByGradYear?: number | null;
  applicantsCount: number;
  hasExpressedInterest: boolean;
}

interface OutgoingRequest {
  id: string;
  alumniId: string;
  alumniName: string;
  alumniCompany?: string | null;
  alumniRole?: string | null;
  topic: string;
  preferredFormat: string;
  message: string;
  status: "pending" | "accepted" | "declined" | "cancelled" | "completed";
  responseNote?: string | null;
  meetingLink?: string | null;
  meetingNote?: string | null;
  meetingLinkUpdatedByName?: string | null;
  createdAt?: string | null;
}

const ALERT_TYPES = ["SIWES / Internship", "Graduate Role", "Referral", "Research", "Scholarship"];
const ALERT_INDUSTRIES = [
  "Manufacturing & Supply Chain",
  "Software & Tech",
  "Energy & Oil/Gas",
  "Consulting",
  "Finance & Operations",
  "Logistics",
];

const TOPICS = [
  "Career Direction & Industry Prep",
  "SIWES & Internship Strategy",
  "CV & Portfolio Review",
  "Graduate School & Scholarships",
  "Company Referral Chat",
] as const;

export default function StudentAlumniBridgePage() {
  const { getAccessToken } = useAuth();
  const [tab, setTab] = useState<"opportunities" | "mentors" | "requests">("opportunities");
  const [opportunities, setOpportunities] = useState<StudentOpportunity[]>([]);
  const [alumni, setAlumni] = useState<AlumniCard[]>([]);
  const [requests, setRequests] = useState<OutgoingRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  // Request Career Chat Modal
  const [targetMentor, setTargetMentor] = useState<AlumniCard | null>(null);
  const [topic, setTopic] = useState<(typeof TOPICS)[number]>("SIWES & Internship Strategy");
  const [preferredFormat, setPreferredFormat] = useState<"Virtual Call" | "WhatsApp / Chat" | "Email Thread">("Virtual Call");
  const [pitch, setPitch] = useState("");
  const [sendingReq, setSendingReq] = useState(false);

  // Express Opportunity Interest Modal
  const [targetOpp, setTargetOpp] = useState<StudentOpportunity | null>(null);
  const [interestNote, setInterestNote] = useState("");
  const [portfolioLink, setPortfolioLink] = useState("");
  const [sendingInterest, setSendingInterest] = useState(false);

  // Saved Search & Industry Alerts
  const [showAlertsPanel, setShowAlertsPanel] = useState(false);
  const [alertTypes, setAlertTypes] = useState<string[]>([]);
  const [alertIndustries, setAlertIndustries] = useState<string[]>([]);
  const [alertEmailEnabled, setAlertEmailEnabled] = useState(true);
  const [alertInAppEnabled, setAlertInAppEnabled] = useState(true);
  const [savingAlerts, setSavingAlerts] = useState(false);

  // Shared Meeting Link Editor on Mentorship Threads
  const [editingReqId, setEditingReqId] = useState<string | null>(null);
  const [reqLinkInput, setReqLinkInput] = useState("");
  const [reqNoteInput, setReqNoteInput] = useState("");
  const [savingReqLink, setSavingReqLink] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const token = await getAccessToken();
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const [oppRes, dirRes, reqRes, alertRes] = await Promise.all([
        fetch(getApiUrl("/api/v1/alumni/opportunities"), { headers }),
        fetch(getApiUrl("/api/v1/alumni/directory"), { headers }),
        fetch(getApiUrl("/api/v1/alumni/mentorship-requests"), { headers }),
        fetch(getApiUrl("/api/v1/alumni/opportunity-alerts"), { headers }),
      ]);
      if (oppRes.ok) setOpportunities(await oppRes.json());
      if (dirRes.ok) setAlumni(await dirRes.json());
      if (reqRes.ok) {
        const d = await reqRes.json();
        setRequests(Array.isArray(d?.outgoing) ? d.outgoing : []);
      }
      if (alertRes.ok) {
        const al = await alertRes.json();
        setAlertTypes(Array.isArray(al?.opportunityTypes) ? al.opportunityTypes : []);
        setAlertIndustries(Array.isArray(al?.industries) ? al.industries : []);
        setAlertEmailEnabled(Boolean(al?.emailEnabled ?? true));
        setAlertInAppEnabled(Boolean(al?.inAppEnabled ?? true));
      }
    } finally {
      setLoading(false);
    }
  }, [getAccessToken]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSendMentorshipRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetMentor || pitch.trim().length < 15) return;
    setSendingReq(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/alumni/mentorship-requests"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          alumniId: targetMentor.id,
          topic,
          preferredFormat,
          message: pitch.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.detail || "Could not send request");
      toast.success(`Career chat request sent to ${targetMentor.firstName} ${targetMentor.lastName}.`);
      setTargetMentor(null);
      setPitch("");
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send request");
    } finally {
      setSendingReq(false);
    }
  };

  const handleExpressInterest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetOpp || interestNote.trim().length < 10) return;
    setSendingInterest(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/alumni/opportunities/${targetOpp.id}/interest`), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          note: interestNote.trim(),
          portfolioUrl: portfolioLink.trim() || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.detail || "Submission failed");
      toast.success("Your interest and referral pitch were sent to the posting alumnus.");
      setTargetOpp(null);
      setInterestNote("");
      setPortfolioLink("");
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not submit interest");
    } finally {
      setSendingInterest(false);
    }
  };

  const handleCancelRequest = async (reqId: string) => {
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/alumni/mentorship-requests/${reqId}`), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ status: "cancelled" }),
      });
      if (!res.ok) throw new Error("Cancel failed");
      toast.success("Request cancelled");
      await loadAll();
    } catch {
      toast.error("Could not cancel request");
    }
  };

  const handleSaveAlerts = async () => {
    setSavingAlerts(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/alumni/opportunity-alerts"), {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          opportunityTypes: alertTypes,
          industries: alertIndustries,
          workModes: [],
          emailEnabled: alertEmailEnabled,
          inAppEnabled: alertInAppEnabled,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      toast.success("Alert preferences saved.");
      setShowAlertsPanel(false);
    } catch {
      toast.error("Could not save alert preferences");
    } finally {
      setSavingAlerts(false);
    }
  };

  const handleSaveSharedReqLink = async (reqId: string) => {
    if (!reqLinkInput.trim()) {
      toast.error("Please enter a valid meeting link.");
      return;
    }
    setSavingReqLink(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/alumni/mentorship-requests/${reqId}/meeting-link`), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          meetingLink: reqLinkInput.trim(),
          meetingNote: reqNoteInput.trim() || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.detail || "Could not update link");
      toast.success("Meeting link shared with your mentor.");
      setEditingReqId(null);
      setReqLinkInput("");
      setReqNoteInput("");
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save meeting link");
    } finally {
      setSavingReqLink(false);
    }
  };

  const handleMarkCompleted = async (reqId: string) => {
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/alumni/mentorship-requests/${reqId}`), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ status: "completed" }),
      });
      if (!res.ok) throw new Error("Failed");
      toast.success("Session marked as completed.");
      await loadAll();
    } catch {
      toast.error("Could not update request");
    }
  };

  const filteredOpps = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return opportunities;
    return opportunities.filter((o) =>
      [o.title, o.company, o.opportunityType, o.location, o.postedByName].join(" ").toLowerCase().includes(q),
    );
  }, [opportunities, search]);

  const filteredMentors = useMemo(() => {
    const q = search.trim().toLowerCase();
    return alumni.filter((a) => {
      if (!q) return true;
      return [
        a.firstName,
        a.lastName,
        a.currentCompany,
        a.currentRole,
        a.industry,
        a.location,
        a.graduationYear ? String(a.graduationYear) : "",
        ...(a.skills || []),
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [alumni, search]);

  const alertCount = alertTypes.length + alertIndustries.length;

  return (
    <div className="min-h-screen bg-[#F2F2F2] text-[#070707]">
      {/* ══════════════════════ FULL-VIEWPORT INITIAL FOLD: CENTERED HERO + 4-TILE STRIP ══════════════════════ */}
      <div className="flex flex-col min-h-[calc(100svh-44px)]">
        <section className="relative flex-1 flex flex-col justify-center bg-[#070707] text-white border-b border-white/[0.12] overflow-x-clip">
          <HeroToroidalVortexCanvas variant="hero" />
          <FilmGrainOverlay opacity={0.48} />
          <LinedGrid dark withTicks />

          <div className="relative z-10 mx-auto w-full max-w-[1440px] px-4 sm:px-8 lg:px-10 py-14 sm:py-20">
            <div className="max-w-3xl mx-auto flex flex-col items-center text-center space-y-4">
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/45">
                Alumni Bridge · UI IPE Graduates
              </span>

              <TextReveal
                as="h1"
                trigger="onAppear"
                duration={140}
                pause={0}
                delay={0}
                text="Alumni Bridge."
                revealColor="#F02B42"
                revealColor2="#FFFFFF"
                beforeColor="rgba(255,255,255,0.14)"
                afterColor="#FFFFFF"
                className="font-display font-normal tracking-[-0.035em] text-4xl sm:text-5xl lg:text-6xl leading-[1.02] text-white"
              />

              <p className="text-sm sm:text-base text-white/65 max-w-lg leading-relaxed">
                Reach UI IPE graduates for SIWES referrals, open roles, and career advice. Looking for student peer mentoring?{" "}
                <Link href="/dashboard/timp" className="underline text-[#3EA898] font-semibold">
                  Open TIMP →
                </Link>
              </p>

              {/* Labeled view switch */}
              <div className="flex flex-col items-center gap-1.5 pt-4 w-full">
                <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-white/45">
                  Switch View
                </span>
                <div
                  role="tablist"
                  aria-label="Alumni Bridge view"
                  className="grid grid-cols-3 sm:inline-flex max-w-full border border-white/20 bg-white/[0.04] p-0.5"
                >
                  {[
                    { id: "opportunities" as const, label: `Roles (${opportunities.length})`, bg: "#F02B42", ink: "#FFFFFF" },
                    { id: "mentors" as const, label: `Alumni (${alumni.length})`, bg: "#8E74D1", ink: "#FFFFFF" },
                    { id: "requests" as const, label: `Chats (${requests.length})`, bg: "#3EA898", ink: "#070707" },
                  ].map((t) => {
                    const active = tab === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setTab(t.id)}
                        data-cursor="button"
                        className="px-3 sm:px-4 py-2 text-[11px] sm:text-xs font-bold whitespace-nowrap transition-colors"
                        style={{
                          backgroundColor: active ? t.bg : "transparent",
                          color: active ? t.ink : "rgba(255,255,255,0.75)",
                        }}
                      >
                        {t.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Full-width 4-tile IESA signal strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-[#070707]">
          {[
            { label: "Open Roles", value: String(opportunities.length), bg: "#F02B42", ink: "#FFFFFF" },
            { label: "Alumni", value: String(alumni.length), bg: "#8E74D1", ink: "#FFFFFF" },
            { label: "My Chats", value: String(requests.length), bg: "#3EA898", ink: "#070707" },
            { label: "Alerts", value: alertCount > 0 ? `${alertCount} active` : "All roles", bg: "#E0B434", ink: "#070707" },
          ].map((tile) => (
            <div
              key={tile.label}
              className="px-4 sm:px-7 py-4 sm:py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-3 border-black/15 border-r [&:nth-child(2n)]:border-r-0 lg:[&:nth-child(2n)]:border-r lg:last:border-r-0 border-b lg:border-b-0 [&:nth-last-child(-n+2)]:border-b-0 min-w-0"
              style={{ backgroundColor: tile.bg, color: tile.ink }}
            >
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-85">
                {tile.label}
              </span>
              <span className="font-display font-bold text-lg sm:text-2xl leading-none truncate">
                {tile.value}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* ── Main Content Canvas ── */}
      <section className="relative overflow-x-clip bg-[#F2F2F2]">
        <LinedGrid withTicks />
        <div className="relative z-10 mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-10 py-8 sm:py-12 space-y-6">
          {/* Inline Search + Alerts Bar */}
          {tab !== "requests" && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                data-cursor="input"
                placeholder={
                  tab === "opportunities"
                    ? "Search role, company, or location…"
                    : "Search mentor, graduation year, or city…"
                }
                className="w-full sm:max-w-md px-4 py-2.5 bg-white border-2 border-[#070707] text-sm text-[#070707] placeholder:text-black/40 focus:outline-none"
              />
              {tab === "opportunities" && (
                <button
                  type="button"
                  onClick={() => setShowAlertsPanel((v) => !v)}
                  data-cursor="button"
                  className={`${
                    showAlertsPanel || alertCount > 0 ? TACTILE_CRIMSON : TACTILE_DARK
                  } px-4 py-2.5 text-xs font-bold self-start sm:self-auto whitespace-nowrap`}
                >
                  {showAlertsPanel ? "Hide Alerts" : `Job Alerts (${alertCount > 0 ? alertCount : "Setup"})`}
                </button>
              )}
            </div>
          )}

          {/* Saved Search & Industry Alerts Panel */}
          {tab === "opportunities" && showAlertsPanel && (
            <ScrollFocusReveal maxBlur={4} maxShift={10}>
              <div className="bg-white border-2 border-[#070707] border-t-4 border-t-[#3EA898] p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 pb-3">
                  <div>
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#15574D] block">
                      Opportunity Alerts
                    </span>
                    <p className="text-xs text-black/60 mt-0.5">
                      Get notified whenever a verified alumnus posts a matching role.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAlertsPanel(false)}
                    className={`${TACTILE_LIGHT} px-3 py-1.5 text-[10px] font-bold`}
                  >
                    Close ×
                  </button>
                </div>

                <div className="space-y-4">
                  <div>
                    <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-black/55 mb-2">
                      Role Types (leave empty for all)
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {ALERT_TYPES.map((t) => {
                        const active = alertTypes.includes(t);
                        return (
                          <button
                            key={t}
                            type="button"
                            onClick={() =>
                              setAlertTypes((prev) =>
                                active ? prev.filter((x) => x !== t) : [...prev, t],
                              )
                            }
                            className={`px-3 py-1.5 border-2 font-mono text-[10px] font-bold uppercase transition-colors ${
                              active
                                ? "border-[#070707] bg-[#0B0B0B] text-white"
                                : "border-black/20 bg-white text-black/65 hover:border-[#070707]"
                            }`}
                          >
                            {t}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-black/55 mb-2">
                      Industries (leave empty for all)
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {ALERT_INDUSTRIES.map((ind) => {
                        const active = alertIndustries.includes(ind);
                        return (
                          <button
                            key={ind}
                            type="button"
                            onClick={() =>
                              setAlertIndustries((prev) =>
                                active ? prev.filter((x) => x !== ind) : [...prev, ind],
                              )
                            }
                            className={`px-3 py-1.5 border-2 font-mono text-[10px] font-bold uppercase transition-colors ${
                              active
                                ? "border-[#070707] bg-[#F02B42] text-white"
                                : "border-black/20 bg-white text-black/65 hover:border-[#070707]"
                            }`}
                          >
                            {ind}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-black/10">
                    <div className="flex flex-wrap gap-5">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={alertInAppEnabled}
                        onClick={() => setAlertInAppEnabled((v) => !v)}
                        className="flex items-center gap-2.5 text-xs font-bold text-[#070707]"
                      >
                        <span
                          className={`relative inline-flex w-10 h-5 border-2 border-[#070707] transition-colors ${
                            alertInAppEnabled ? "bg-[#84CC3D]" : "bg-black/10"
                          }`}
                        >
                          <span
                            className={`absolute top-0.5 w-3 h-3 bg-[#070707] transition-transform ${
                              alertInAppEnabled ? "translate-x-5" : "translate-x-0.5"
                            }`}
                          />
                        </span>
                        In-app alerts
                      </button>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={alertEmailEnabled}
                        onClick={() => setAlertEmailEnabled((v) => !v)}
                        className="flex items-center gap-2.5 text-xs font-bold text-[#070707]"
                      >
                        <span
                          className={`relative inline-flex w-10 h-5 border-2 border-[#070707] transition-colors ${
                            alertEmailEnabled ? "bg-[#3EA898]" : "bg-black/10"
                          }`}
                        >
                          <span
                            className={`absolute top-0.5 w-3 h-3 bg-[#070707] transition-transform ${
                              alertEmailEnabled ? "translate-x-5" : "translate-x-0.5"
                            }`}
                          />
                        </span>
                        Email alerts
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={savingAlerts}
                      onClick={handleSaveAlerts}
                      className={`${TACTILE_CRIMSON} px-5 py-2 text-xs font-bold disabled:opacity-50`}
                    >
                      {savingAlerts ? "Saving…" : "Save Alerts"}
                    </button>
                  </div>
                </div>
              </div>
            </ScrollFocusReveal>
          )}

          {/* Tab Content */}
          {loading ? (
            <div className="bg-white border-2 border-[#070707] py-16 flex flex-col items-center justify-center gap-4">
              <GearSpinner size={34} label="Loading alumni network…" />
            </div>
          ) : tab === "opportunities" ? (
            filteredOpps.length === 0 ? (
              <div className="bg-[#0B0B0B] text-white border-2 border-[#070707] p-10 text-center space-y-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#F02B42]">No Roles</span>
                <h3 className="font-display font-bold text-xl">No open alumni roles yet</h3>
                <p className="text-sm text-white/60 max-w-md mx-auto">
                  When alumni post SIWES placements, graduate roles, or referrals, they show up here.
                </p>
              </div>
            ) : (
              <StaggerReveal className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {filteredOpps.map((opp) => (
                  <div
                    key={opp.id}
                    className="bg-white border-2 border-[#070707] border-t-4 p-5 sm:p-6 flex flex-col justify-between gap-4 h-full min-w-0"
                    style={{ borderTopColor: opp.referralAvailable ? "#F02B42" : "#070707" }}
                  >
                    <div className="space-y-2.5 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 pb-2.5">
                        <span className="px-2 py-0.5 bg-[#0B0B0B] text-white font-mono text-[9px] font-bold uppercase tracking-wider">
                          {opp.opportunityType}
                        </span>
                        {opp.referralAvailable && (
                          <span className="px-2 py-0.5 bg-[#3EA898] text-[#070707] font-mono text-[9px] font-bold uppercase">
                            Referral Available
                          </span>
                        )}
                      </div>
                      <h3 className="font-display font-bold text-xl text-[#070707] break-words">{opp.title}</h3>
                      <p className="font-mono text-[11px] font-bold text-black/60 uppercase break-words">
                        {opp.company} · {opp.workMode} · {opp.location}
                      </p>
                      <p className="text-sm text-black/75 line-clamp-3 leading-relaxed break-words">{opp.description}</p>
                      <p className="font-mono text-[11px] text-black/50 pt-1 break-words">
                        Posted by {opp.postedByName}
                        {opp.postedByGradYear ? ` (Class of ${opp.postedByGradYear})` : ""}
                        {opp.deadline ? ` · Closes ${opp.deadline}` : ""}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-3 border-t border-black/10">
                      {opp.hasExpressedInterest ? (
                        <span className="px-4 py-2 bg-[#EAF6DE] border border-[#84CC3D] text-[#356112] font-mono text-xs font-bold uppercase">
                          Interest Sent ✓
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setTargetOpp(opp)}
                          className={`${TACTILE_CRIMSON} flex-1 px-4 py-2 text-xs font-bold justify-center`}
                        >
                          Request Referral →
                        </button>
                      )}
                      {opp.applyUrl && (
                        <a
                          href={opp.applyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`${TACTILE_LIGHT} px-4 py-2 text-xs font-bold`}
                        >
                          Apply ↗
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </StaggerReveal>
            )
          ) : tab === "mentors" ? (
            filteredMentors.length === 0 ? (
              <div className="bg-[#0B0B0B] text-white border-2 border-[#070707] p-10 text-center space-y-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#8E74D1]">No Matches</span>
                <h3 className="font-display font-bold text-xl">No alumni match that search</h3>
                <p className="text-sm text-white/60">Try a different graduation year, company, or city.</p>
              </div>
            ) : (
              <StaggerReveal className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredMentors.map((mentor) => {
                  const slotsLeft =
                    typeof mentor.remainingMentorshipSlots === "number"
                      ? mentor.remainingMentorshipSlots
                      : 4;
                  const canRequest =
                    Boolean(mentor.openToMentorship || mentor.openToReferrals) && slotsLeft > 0;
                  return (
                    <div
                      key={mentor.id}
                      className="bg-white border-2 border-[#070707] border-t-4 p-5 sm:p-6 flex flex-col justify-between gap-4 h-full min-w-0"
                      style={{ borderTopColor: canRequest ? "#3EA898" : "#8E74D1" }}
                    >
                      <div className="space-y-2.5 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="w-11 h-11 bg-[#0B0B0B] text-white flex items-center justify-center font-display font-bold text-sm shrink-0">
                            {mentor.firstName?.[0]}
                            {mentor.lastName?.[0]}
                          </div>
                          <div className="flex flex-wrap justify-end gap-1">
                            {mentor.openToMentorship && (
                              <span className="px-2 py-0.5 bg-[#3EA898] text-[#070707] font-mono text-[9px] font-bold uppercase">
                                Mentor
                              </span>
                            )}
                            {mentor.openToReferrals && (
                              <span className="px-2 py-0.5 bg-[#F02B42] text-white font-mono text-[9px] font-bold uppercase">
                                Referrals
                              </span>
                            )}
                          </div>
                        </div>

                        <h3 className="font-display font-bold text-lg text-[#070707] break-words">
                          {mentor.firstName} {mentor.lastName}
                        </h3>
                        <p className="text-xs font-bold text-black/75 break-words">
                          {mentor.currentRole || mentor.industry || "UI IPE Graduate"}
                          {mentor.currentCompany ? ` @ ${mentor.currentCompany}` : ""}
                        </p>
                        <p className="font-mono text-[10px] text-black/50 uppercase">
                          {mentor.graduationYear ? `Class of ${mentor.graduationYear}` : "Verified Alumni"}
                          {mentor.location ? ` · ${mentor.location}` : ""}
                        </p>
                        {mentor.openToMentorship && (
                          <p className="font-mono text-[10px] font-bold text-[#15574D]">
                            {slotsLeft > 0
                              ? `${slotsLeft} slot${slotsLeft === 1 ? "" : "s"} left this month`
                              : "Monthly slots filled"}
                          </p>
                        )}
                        {mentor.mentorshipBio && (
                          <p className="text-xs text-black/65 line-clamp-2 leading-relaxed pt-1">
                            {mentor.mentorshipBio}
                          </p>
                        )}
                      </div>

                      <div className="pt-3 border-t border-black/10 flex flex-wrap items-center gap-2">
                        {canRequest ? (
                          <button
                            type="button"
                            onClick={() => setTargetMentor(mentor)}
                            className={`${TACTILE_DARK} flex-1 px-3 py-2 text-xs font-bold justify-center whitespace-nowrap`}
                          >
                            Request Chat
                          </button>
                        ) : (
                          <span className="flex-1 text-center py-2 bg-[#FAFAFA] border border-black/15 text-black/45 font-mono text-[10px] font-bold uppercase">
                            {slotsLeft <= 0 && (mentor.openToMentorship || mentor.openToReferrals)
                              ? "Slots Full"
                              : "View Only"}
                          </span>
                        )}
                        {mentor.bookingUrl && (
                          <a
                            href={mentor.bookingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`${TACTILE_CRIMSON} px-3 py-2 text-xs font-bold`}
                          >
                            Book ↗
                          </a>
                        )}
                        {mentor.linkedinUrl && (
                          <a
                            href={mentor.linkedinUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`${TACTILE_LIGHT} px-3 py-2 text-xs font-bold`}
                          >
                            in ↗
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </StaggerReveal>
            )
          ) : requests.length === 0 ? (
            <div className="bg-[#0B0B0B] text-white border-2 border-[#070707] p-10 text-center space-y-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#3EA898]">No Chats</span>
              <h3 className="font-display font-bold text-xl">No chat requests sent yet</h3>
              <p className="text-sm text-white/60 max-w-md mx-auto">
                Open the Alumni tab to ask for a CV review, SIWES tips, or a referral chat.
              </p>
            </div>
          ) : (
            <StaggerReveal className="space-y-4">
              {requests.map((r) => (
                <div
                  key={r.id}
                  className="bg-white border-2 border-[#070707] border-t-4 p-5 sm:p-6 space-y-3.5"
                  style={{
                    borderTopColor:
                      r.status === "accepted" ? "#3EA898" : r.status === "pending" ? "#E0B434" : "#8E74D1",
                  }}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-black/10 pb-3">
                    <div className="min-w-0">
                      <h3 className="font-display font-bold text-lg text-[#070707] break-words">
                        {r.alumniName} {r.alumniCompany ? `· ${r.alumniCompany}` : ""}
                      </h3>
                      <p className="font-mono text-[10px] font-bold text-black/55 uppercase">
                        {r.topic} · {r.preferredFormat}
                      </p>
                    </div>
                    <span
                      className="self-start px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider shrink-0"
                      style={{
                        backgroundColor:
                          r.status === "accepted"
                            ? "#84CC3D"
                            : r.status === "pending"
                              ? "#E0B434"
                              : "#EFEFEF",
                        color: "#070707",
                      }}
                    >
                      {r.status}
                    </span>
                  </div>

                  <p className="text-sm text-black/80 bg-[#FAFAFA] border border-black/10 p-3.5 leading-relaxed break-words">
                    {r.message}
                  </p>

                  {r.responseNote && (
                    <div className="bg-[#ECF6F4] border border-[#3EA898]/50 border-l-4 border-l-[#3EA898] p-3.5 text-sm text-[#070707]">
                      <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-[#15574D] block mb-0.5">
                        Mentor Note
                      </span>
                      {r.responseNote}
                    </div>
                  )}

                  {r.meetingLink && (
                    <div className="bg-[#0B0B0B] text-white p-3.5 text-xs">
                      <span className="font-mono font-bold uppercase text-white/50 block text-[10px]">
                        Shared Meeting Link
                        {r.meetingLinkUpdatedByName ? ` · Dropped by ${r.meetingLinkUpdatedByName}` : ""}
                      </span>
                      <a
                        href={r.meetingLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-bold text-[#3EA898] underline break-all"
                      >
                        {r.meetingLink} ↗
                      </a>
                      {r.meetingNote && <p className="text-white/60 mt-0.5">{r.meetingNote}</p>}
                    </div>
                  )}

                  {editingReqId === r.id && (
                    <div className="bg-[#FAFAFA] border border-[#070707] p-4 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          value={reqLinkInput}
                          onChange={(e) => setReqLinkInput(e.target.value)}
                          placeholder="https://meet.google.com/... or Zoom link"
                          className="px-3.5 py-2 border border-black/25 bg-white text-xs text-[#070707] focus:border-[#070707] focus:outline-none"
                        />
                        <input
                          value={reqNoteInput}
                          onChange={(e) => setReqNoteInput(e.target.value)}
                          placeholder="Agreed time note (optional)"
                          className="px-3.5 py-2 border border-black/25 bg-white text-xs text-[#070707] focus:border-[#070707] focus:outline-none"
                        />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={savingReqLink || !reqLinkInput.trim()}
                          onClick={() => handleSaveSharedReqLink(r.id)}
                          className={`${TACTILE_DARK} px-4 py-2 text-xs font-bold disabled:opacity-45`}
                        >
                          {savingReqLink ? "Saving…" : "Save Link"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingReqId(null)}
                          className={`${TACTILE_LIGHT} px-4 py-2 text-xs font-bold`}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {r.status === "accepted" && r.alumniId && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Link
                        href={`/dashboard/messages?dmUserId=${encodeURIComponent(r.alumniId)}&dmName=${encodeURIComponent(r.alumniName)}&contextLabel=Alumni+Mentorship`}
                        className={`${TACTILE_DARK} px-4 py-2 text-xs font-bold`}
                      >
                        Open in Messages →
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingReqId(r.id);
                          setReqLinkInput(r.meetingLink || "");
                          setReqNoteInput(r.meetingNote || "");
                        }}
                        className={`${TACTILE_LIGHT} px-4 py-2 text-xs font-bold`}
                      >
                        {r.meetingLink ? "Edit Meeting Link" : "+ Drop Meeting Link"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMarkCompleted(r.id)}
                        className={`${TACTILE_LIGHT} px-4 py-2 text-xs font-bold`}
                      >
                        Mark Done
                      </button>
                    </div>
                  )}

                  {r.status === "pending" && (
                    <button
                      type="button"
                      onClick={() => handleCancelRequest(r.id)}
                      className="font-mono text-[10px] font-bold text-[#F02B42] hover:underline uppercase"
                    >
                      Cancel Request
                    </button>
                  )}
                </div>
              ))}
            </StaggerReveal>
          )}
        </div>
      </section>

      {/* Sharp Modal: Request Career Chat */}
      <Modal
        isOpen={Boolean(targetMentor)}
        onClose={() => setTargetMentor(null)}
        title={targetMentor ? `Chat with ${targetMentor.firstName}` : "Request Career Chat"}
        size="md"
      >
        {targetMentor && (
          <form onSubmit={handleSendMentorshipRequest} className="space-y-4">
            <label className="block space-y-1">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-black/55">Topic</span>
              <select
                value={topic}
                onChange={(e) => setTopic(e.target.value as typeof topic)}
                className="w-full px-3.5 py-2.5 bg-[#FAFAFA] border border-black/25 text-sm text-[#070707] focus:border-[#070707] focus:outline-none"
              >
                {TOPICS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-black/55">Preferred Format</span>
              <select
                value={preferredFormat}
                onChange={(e) => setPreferredFormat(e.target.value as typeof preferredFormat)}
                className="w-full px-3.5 py-2.5 bg-[#FAFAFA] border border-black/25 text-sm text-[#070707] focus:border-[#070707] focus:outline-none"
              >
                <option value="Virtual Call">Virtual Call</option>
                <option value="WhatsApp / Chat">WhatsApp / Chat</option>
                <option value="Email Thread">Email Thread</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-black/55">
                Your Context & Questions (min 15 chars)
              </span>
              <textarea
                required
                minLength={15}
                rows={4}
                value={pitch}
                onChange={(e) => setPitch(e.target.value)}
                placeholder="Share your level, goals, and 1–2 specific questions…"
                className="w-full px-3.5 py-2.5 bg-[#FAFAFA] border border-black/25 text-sm text-[#070707] resize-none focus:border-[#070707] focus:outline-none"
              />
            </label>
            <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2 border-t border-black/10">
              <button type="button" onClick={() => setTargetMentor(null)} className={`${TACTILE_LIGHT} flex-1 py-2.5 text-xs font-bold justify-center`}>
                Cancel
              </button>
              <button
                type="submit"
                disabled={sendingReq || pitch.trim().length < 15}
                className={`${TACTILE_CRIMSON} flex-1 py-2.5 text-xs font-bold justify-center disabled:opacity-45 disabled:cursor-not-allowed`}
              >
                {sendingReq ? "Sending…" : "Send Request →"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Sharp Modal: Express Opportunity Interest */}
      <Modal
        isOpen={Boolean(targetOpp)}
        onClose={() => setTargetOpp(null)}
        title={targetOpp ? `Pitch for ${targetOpp.company}` : "Request Referral"}
        size="md"
      >
        {targetOpp && (
          <form onSubmit={handleExpressInterest} className="space-y-4">
            <p className="font-mono text-xs text-black/60 -mt-1">{targetOpp.title}</p>
            <label className="block space-y-1">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-black/55">
                Short Pitch (min 10 chars)
              </span>
              <textarea
                required
                minLength={10}
                rows={4}
                value={interestNote}
                onChange={(e) => setInterestNote(e.target.value)}
                placeholder="Highlight relevant coursework, projects, or tools…"
                className="w-full px-3.5 py-2.5 bg-[#FAFAFA] border border-black/25 text-sm text-[#070707] resize-none focus:border-[#070707] focus:outline-none"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-black/55">
                CV / LinkedIn / GitHub (optional)
              </span>
              <input
                value={portfolioLink}
                onChange={(e) => setPortfolioLink(e.target.value)}
                placeholder="https://..."
                className="w-full px-3.5 py-2.5 bg-[#FAFAFA] border border-black/25 text-sm text-[#070707] focus:border-[#070707] focus:outline-none"
              />
            </label>
            <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2 border-t border-black/10">
              <button type="button" onClick={() => setTargetOpp(null)} className={`${TACTILE_LIGHT} flex-1 py-2.5 text-xs font-bold justify-center`}>
                Cancel
              </button>
              <button
                type="submit"
                disabled={sendingInterest || interestNote.trim().length < 10}
                className={`${TACTILE_DARK} flex-1 py-2.5 text-xs font-bold justify-center disabled:opacity-45 disabled:cursor-not-allowed`}
              >
                {sendingInterest ? "Submitting…" : "Send Pitch →"}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
