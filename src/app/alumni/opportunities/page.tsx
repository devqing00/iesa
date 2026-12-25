"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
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
  TACTILE_LIGHT,
  TACTILE_LIME,
} from "@/components/alumni/AlumniPrimitives";

interface Opportunity {
  id: string;
  title: string;
  company: string;
  opportunityType: "SIWES / Internship" | "Graduate Role" | "Referral" | "Research" | "Scholarship";
  location: string;
  workMode: "Remote" | "Hybrid" | "On-site";
  description: string;
  applyUrl?: string | null;
  deadline?: string | null;
  referralAvailable: boolean;
  isOpen: boolean;
  isExpired?: boolean;
  postedById: string;
  postedByName: string;
  postedByGradYear?: number | null;
  applicantsCount: number;
}

interface ApplicantInterest {
  id: string;
  studentName: string;
  studentEmail?: string | null;
  studentLevel?: string | null;
  note: string;
  portfolioUrl?: string | null;
}

const TYPES = [
  "ALL",
  "SIWES / Internship",
  "Graduate Role",
  "Referral",
  "Research",
  "Scholarship",
] as const;

export default function AlumniOpportunitiesPage() {
  const { user, getAccessToken } = useAuth();
  const [items, setItems] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [mineOnly, setMineOnly] = useState(false);

  const [selectedOpp, setSelectedOpp] = useState<Opportunity | null>(null);
  const [interests, setInterests] = useState<ApplicantInterest[]>([]);
  const [loadingInterests, setLoadingInterests] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [editingOppId, setEditingOppId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [title, setTitle] = useState("");
  const [company, setCompany] = useState(user?.currentCompany || "");
  const [opportunityType, setOpportunityType] =
    useState<Opportunity["opportunityType"]>("SIWES / Internship");
  const [location, setLocation] = useState(user?.location || "Lagos / Remote");
  const [workMode, setWorkMode] = useState<Opportunity["workMode"]>("Hybrid");
  const [deadline, setDeadline] = useState("");
  const [applyUrl, setApplyUrl] = useState("");
  const [referralAvailable, setReferralAvailable] = useState(true);
  const [description, setDescription] = useState("");
  const isPendingVerification = user?.alumniVerificationStatus === "pending";

  const openCreateModal = () => {
    setEditingOppId(null);
    setTitle("");
    setCompany(user?.currentCompany || "");
    setOpportunityType("SIWES / Internship");
    setLocation(user?.location || "Lagos / Remote");
    setWorkMode("Hybrid");
    setDeadline("");
    setApplyUrl("");
    setReferralAvailable(true);
    setDescription("");
    setShowCreate(true);
  };

  const openEditModal = (opp: Opportunity) => {
    setEditingOppId(opp.id);
    setTitle(opp.title);
    setCompany(opp.company);
    setOpportunityType(opp.opportunityType);
    setLocation(opp.location);
    setWorkMode(opp.workMode);
    setDeadline(opp.deadline ? opp.deadline.slice(0, 10) : "");
    setApplyUrl(opp.applyUrl || "");
    setReferralAvailable(Boolean(opp.referralAvailable));
    setDescription(opp.description);
    setSelectedOpp(null);
    setShowCreate(true);
  };

  const fetchOpportunities = useCallback(async () => {
    if (!user?.id) return;
    setErrorMsg(null);
    try {
      const token = await getAccessToken();
      const params = new URLSearchParams({ open_only: "false" });
      if (mineOnly) params.set("mine_only", "true");
      const res = await fetch(getApiUrl(`/api/v1/alumni/opportunities?${params.toString()}`), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        throw new Error("Could not load job and SIWES listings right now.");
      }
      const data = await res.json();
      setItems(Array.isArray(data) ? data : []);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not load job and SIWES listings right now."
      );
    } finally {
      setLoading(false);
    }
  }, [user?.id, getAccessToken, mineOnly]);

  useEffect(() => {
    fetchOpportunities();
  }, [fetchOpportunities]);

  const openDetail = async (opp: Opportunity) => {
    setSelectedOpp(opp);
    setInterests([]);
    if (opp.postedById !== user?.id) return;
    setLoadingInterests(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/alumni/opportunities/${opp.id}/interests`), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) setInterests(await res.json());
    } finally {
      setLoadingInterests(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const token = await getAccessToken();
      const isEditing = Boolean(editingOppId);
      const endpoint = isEditing
        ? `/api/v1/alumni/opportunities/${editingOppId}`
        : "/api/v1/alumni/opportunities";

      const res = await fetch(getApiUrl(endpoint), {
        method: isEditing ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          title,
          company,
          opportunityType,
          location,
          workMode,
          description,
          applyUrl: applyUrl.trim() || (isEditing ? "" : undefined),
          deadline: deadline.trim() || (isEditing ? "" : undefined),
          referralAvailable,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.detail || "Could not save opening");
      }
      toast.success(
        isEditing ? "Opening updated." : "Job / internship published to students."
      );
      setTitle("");
      setDescription("");
      setDeadline("");
      setApplyUrl("");
      setEditingOppId(null);
      setShowCreate(false);
      await fetchOpportunities();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save listing");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleOpen = async (opp: Opportunity) => {
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/alumni/opportunities/${opp.id}`), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ isOpen: !opp.isOpen }),
      });
      if (!res.ok) throw new Error("Update failed");
      toast.success(opp.isOpen ? "Listing closed" : "Listing reopened");
      setSelectedOpp((prev) => (prev && prev.id === opp.id ? { ...prev, isOpen: !opp.isOpen } : prev));
      await fetchOpportunities();
    } catch {
      toast.error("Could not update status");
    }
  };

  const handleDelete = async (oppId: string) => {
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/alumni/opportunities/${oppId}`), {
        method: "DELETE",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error("Delete failed");
      toast.success("Listing removed");
      setSelectedOpp(null);
      await fetchOpportunities();
    } catch {
      toast.error("Could not remove listing");
    }
  };

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (typeFilter !== "ALL" && item.opportunityType !== typeFilter) return false;
      if (!q) return true;
      return `${item.title} ${item.company} ${item.location} ${item.workMode} ${item.description}`
        .toLowerCase()
        .includes(q);
    });
  }, [items, typeFilter, searchQuery]);

  const exportApplicantsCsv = (opp: Opportunity) => {
    if (interests.length === 0) return;
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const headers = ["Name", "Email", "Level", "Portfolio URL", "Note"];
    const rows = interests.map((app) =>
      [app.studentName, app.studentEmail || "", app.studentLevel || "", app.portfolioUrl || "", app.note]
        .map(esc)
        .join(","),
    );
    const csv = [headers.map(esc).join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `iesa-applicants-${opp.title.replace(/[^a-z0-9]+/gi, "_").slice(0, 40)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${interests.length} applicant(s) to CSV`);
  };

  return (
    <div className="min-h-screen bg-[#F2F2F2] text-[#070707]">
      {/* ── Architectural Obsidian Header + Big Spotlight 3D Briefcase ── */}
      <section className="relative bg-[#070707] text-white border-b border-white/[0.12] overflow-x-clip">
        <FilmGrainOverlay opacity={0.48} />
        <LinedGrid dark withTicks />

        <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10 py-10 sm:py-14 flex flex-col md:flex-row md:items-end justify-between gap-6 group">
          <div className="space-y-3">
            <ChevronEyebrow tag="OPEN ROLES" sub="求人・インターン" dark />
            <TextReveal
              as="h1"
              trigger="onAppear"
              duration={140}
              pause={0}
              delay={0}
              text="Jobs & Openings"
              revealColor="#84CC3D"
              revealColor2="#FFFFFF"
              beforeColor="rgba(255,255,255,0.12)"
              afterColor="#FFFFFF"
              className="font-display font-bold tracking-[-0.04em] text-4xl sm:text-5xl text-white"
            />
            <p className="text-sm sm:text-base text-white/70 max-w-xl">
              Post SIWES internships, entry-level roles, or referrals so qualified UI IPE students
              can apply directly to you.
            </p>
          </div>

          <div className="flex items-center gap-6 pb-2">
            <Alumni3DIcon kind="briefcase" size={128} highlight="crimson" className="hidden sm:flex" />
            <button
              type="button"
              data-cursor="button"
              disabled={isPendingVerification}
              onClick={openCreateModal}
              className={`px-6 py-4 font-display font-bold text-sm shrink-0 disabled:opacity-50 ${TACTILE_LIME}`}
            >
              {isPendingVerification ? "Awaiting Verification" : "+ Post Job or SIWES"}
            </button>
          </div>
        </div>
      </section>

      {/* ── Openings Section on Architectural Blueprint Gridlines ──── */}
      <section className="relative overflow-x-clip">
        <LinedGrid withTicks />
        <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10 py-10 sm:py-12 space-y-8">
          <div className="space-y-4 border-b border-black/15 pb-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, company, location, or keyword..."
                aria-label="Search opportunities"
                className="w-full sm:max-w-md px-4 py-2.5 rounded-none bg-white text-[#070707] text-sm font-medium border-2 border-[#070707] placeholder:text-black/45 focus:outline-none focus:border-[#F02B42]"
              />
              <div className="pb-0.5 shrink-0">
                <button
                  type="button"
                  data-cursor="button"
                  onClick={() => setMineOnly((v) => !v)}
                  className={`px-4 py-2 text-xs font-bold ${
                    mineOnly ? TACTILE_CRIMSON : TACTILE_LIGHT
                  }`}
                >
                  {mineOnly ? "Showing My Postings ✓" : "My Postings Only"}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5 pb-1">
              {TYPES.map((t) => {
                const active = typeFilter === t;
                return (
                  <button
                    key={t}
                    type="button"
                    data-cursor="button"
                    onClick={() => setTypeFilter(t)}
                    className={`px-4 py-2 text-xs font-bold ${
                      active ? TACTILE_DARK : TACTILE_LIGHT
                    }`}
                  >
                    {t === "ALL" ? "All Openings" : t}
                  </button>
                );
              })}
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-56 bg-white border-2 border-black/15 animate-pulse" />
              ))}
            </div>
          ) : errorMsg ? (
            <ChamferFrame
              corner="tl"
              borderColor="#8E1121"
              depthColor="#8E1121"
              surfaceClassName="bg-white text-[#070707]"
              contentClassName="p-10 text-center space-y-4"
              centeredDepth
            >
              <p className="font-display font-bold text-xl text-[#070707]">{errorMsg}</p>
              <div className="pb-1">
                <button
                  type="button"
                  data-cursor="button"
                  onClick={() => fetchOpportunities()}
                  className={`px-5 py-2.5 text-xs font-bold ${TACTILE_DARK}`}
                >
                  Try Again ↻
                </button>
              </div>
            </ChamferFrame>
          ) : filtered.length === 0 ? (
            <ScrollFocusReveal maxBlur={4} maxShift={12}>
              <ChamferFrame
                corner="tl"
                borderColor="#070707"
                depthColor="#070707"
                surfaceClassName="bg-white text-[#070707]"
                contentClassName="p-10 text-center space-y-5"
                centeredDepth
              >
                <p className="font-display font-bold text-2xl text-[#070707]">
                  No job or SIWES openings yet
                </p>
                <p className="text-sm text-black/65 max-w-md mx-auto">
                  Share your first internship, referral, or graduate opening so UI IPE students can apply
                  right from their dashboard.
                </p>
                <div className="pb-2">
                  <button
                    type="button"
                    data-cursor="button"
                    disabled={isPendingVerification}
                    onClick={openCreateModal}
                    className={`px-6 py-3.5 font-bold text-sm disabled:opacity-50 ${TACTILE_LIME}`}
                  >
                    {isPendingVerification ? "Awaiting Alumni Verification" : "Post First Opening +"}
                  </button>
                </div>
              </ChamferFrame>
            </ScrollFocusReveal>
          ) : (
            <ScrollFocusReveal maxBlur={4} maxShift={14}>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-7">
                {filtered.map((opp, idx) => {
                  const isMine = opp.postedById === user?.id;
                  return (
                    <StaggerReveal key={opp.id} index={idx} className="h-full">
                      <ChamferFrame
                        corner="tl"
                        borderColor={isMine ? "#8E1121" : "#070707"}
                        depthColor={isMine ? "#8E1121" : "#070707"}
                        surfaceClassName="bg-white text-[#070707]"
                        contentClassName="pt-9 pb-7 px-6 sm:px-7 flex flex-col justify-between gap-5 h-full"
                        className="h-full"
                        centeredDepth
                      >
                        <div className="space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="px-2.5 py-1 rounded-none bg-[#070707] text-white text-[11px] font-bold uppercase tracking-wider">
                              {opp.opportunityType}
                            </span>
                            <span
                              className={`text-xs font-bold uppercase tracking-wider px-2 py-0.5 ${
                                opp.isExpired
                                  ? "bg-[#FBF7EA] text-[#6F5300]"
                                  : opp.isOpen
                                    ? "bg-[#F2F7EB] text-[#375B10]"
                                    : "bg-black/5 text-black/45"
                              }`}
                            >
                              {opp.isExpired ? "Expired" : opp.isOpen ? "● Open" : "Closed"}
                            </span>
                          </div>

                          <div>
                            <h2 className="font-display font-bold text-2xl text-[#070707]">{opp.title}</h2>
                            <p className="text-sm font-medium text-black/70 mt-0.5">
                              {opp.company} · {opp.location} ({opp.workMode})
                            </p>
                            {opp.deadline && (
                              <p className="text-xs font-bold text-black/50 mt-1">
                                Deadline: {opp.deadline}
                              </p>
                            )}
                          </div>

                          <p className="text-sm text-black/75 line-clamp-2 leading-relaxed">
                            {opp.description}
                          </p>
                        </div>

                        <div className="flex items-center justify-between gap-3 pt-4 pb-2 border-t border-black/15">
                          <span className="text-xs font-bold text-black/60">
                            {opp.applicantsCount} student applicant{opp.applicantsCount === 1 ? "" : "s"}
                          </span>
                          <button
                            type="button"
                            data-cursor="button"
                            onClick={() => openDetail(opp)}
                            className={`px-4 py-2.5 font-bold text-xs ${TACTILE_DARK}`}
                          >
                            {isMine ? "View & Review Applicants" : "View Details"}
                          </button>
                        </div>
                      </ChamferFrame>
                    </StaggerReveal>
                  );
                })}
              </div>
            </ScrollFocusReveal>
          )}
        </div>
      </section>

      {/* ── Create Opening Modal ──────────────────────────────────── */}
      {showCreate && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="w-full max-w-xl nd-modal-in">
            <ChamferFrame
              corner="tl"
              borderColor="#070707"
              depthColor="#070707"
              surfaceClassName="bg-white text-[#070707]"
              contentClassName="pt-9 pb-7 px-7 space-y-5 max-h-[92vh] overflow-y-auto"
              centeredDepth
            >
              <div className="flex items-center justify-between border-b border-black/15 pb-4">
                <h2 className="font-display font-bold text-2xl text-[#070707]">
                  {editingOppId ? "Edit Job or SIWES Listing" : "Post a Job or SIWES Slot"}
                </h2>
                <button
                  type="button"
                  data-cursor="button"
                  onClick={() => {
                    setShowCreate(false);
                    setEditingOppId(null);
                  }}
                  className={`px-3.5 py-1.5 text-xs font-bold ${TACTILE_LIGHT}`}
                >
                  Close ×
                </button>
              </div>

              <form onSubmit={handleCreate} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-black/60 mb-1.5">
                      Role Title *
                    </label>
                    <input
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g. Operations SIWES Intern"
                      className="w-full px-4 py-3 rounded-none border-2 border-[#070707] text-sm focus:outline-none bg-[#FAFAFA] focus:bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-black/60 mb-1.5">
                      Company *
                    </label>
                    <input
                      required
                      value={company}
                      onChange={(e) => setCompany(e.target.value)}
                      placeholder="e.g. Nigerian Breweries Plc"
                      className="w-full px-4 py-3 rounded-none border-2 border-[#070707] text-sm focus:outline-none bg-[#FAFAFA] focus:bg-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-black/60 mb-1.5">
                      Category
                    </label>
                    <select
                      value={opportunityType}
                      onChange={(e) =>
                        setOpportunityType(e.target.value as Opportunity["opportunityType"])
                      }
                      className="w-full px-3 py-3 rounded-none border-2 border-[#070707] text-sm bg-white focus:outline-none"
                    >
                      {TYPES.filter((t) => t !== "ALL").map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-black/60 mb-1.5">
                      Location
                    </label>
                    <input
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="Lagos / Remote"
                      className="w-full px-3 py-3 rounded-none border-2 border-[#070707] text-sm focus:outline-none bg-[#FAFAFA]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-black/60 mb-1.5">
                      Work Mode
                    </label>
                    <select
                      value={workMode}
                      onChange={(e) => setWorkMode(e.target.value as Opportunity["workMode"])}
                      className="w-full px-3 py-3 rounded-none border-2 border-[#070707] text-sm bg-white focus:outline-none"
                    >
                      <option value="Hybrid">Hybrid</option>
                      <option value="Remote">Remote</option>
                      <option value="On-site">On-site</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-black/60 mb-1.5">
                      Application Link (Optional)
                    </label>
                    <input
                      value={applyUrl}
                      onChange={(e) => setApplyUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full px-4 py-3 rounded-none border-2 border-[#070707] text-sm focus:outline-none bg-[#FAFAFA]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-black/60 mb-1.5">
                      Deadline (Optional)
                    </label>
                    <input
                      type="date"
                      value={deadline}
                      onChange={(e) => setDeadline(e.target.value)}
                      className="w-full px-4 py-3 rounded-none border-2 border-[#070707] text-sm focus:outline-none bg-[#FAFAFA]"
                    />
                  </div>
                </div>

                <AlumniToggle
                  checked={referralAvailable}
                  onChange={setReferralAvailable}
                  title="Direct referrals available"
                  description="I can refer strong UI IPE candidates for this role."
                  onLabel="YES"
                  offLabel="NO"
                  accent="lime"
                  compact
                />

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-black/60 mb-1.5">
                    Role Details &amp; Requirements *
                  </label>
                  <textarea
                    required
                    rows={4}
                    minLength={10}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="What should UI IPE students know before applying?"
                    className="w-full px-4 py-3 rounded-none border-2 border-[#070707] text-sm focus:outline-none bg-[#FAFAFA] focus:bg-white"
                  />
                </div>

                <div className="pb-2">
                  <button
                    type="submit"
                    data-cursor="button"
                    disabled={
                      submitting ||
                      title.trim().length < 3 ||
                      company.trim().length < 2 ||
                      description.trim().length < 15
                    }
                    className={`w-full py-4 font-bold text-sm ${TACTILE_CRIMSON}`}
                  >
                    {submitting
                      ? "Saving..."
                      : editingOppId
                        ? "Save Listing Updates →"
                        : "Publish Opening to Students →"}
                  </button>
                </div>
              </form>
            </ChamferFrame>
          </div>
        </div>
      )}

      {/* ── Detail & Applicants Modal ──────────────────────────────── */}
      {selectedOpp && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="w-full max-w-2xl nd-modal-in">
            <ChamferFrame
              corner="tl"
              borderColor="#070707"
              depthColor="#070707"
              surfaceClassName="bg-white text-[#070707]"
              contentClassName="pt-9 pb-7 px-7 space-y-5 max-h-[90vh] overflow-y-auto"
              centeredDepth
            >
              <div className="flex items-start justify-between gap-4 border-b border-black/15 pb-4">
                <div>
                  <span className="px-2.5 py-1 rounded-none bg-[#070707] text-white text-[10px] font-bold uppercase tracking-wider">
                    {selectedOpp.opportunityType}
                  </span>
                  <h2 className="font-display font-bold text-2xl text-[#070707] mt-2">
                    {selectedOpp.title}
                  </h2>
                  <p className="text-sm text-black/65">
                    {selectedOpp.company} · {selectedOpp.location} ({selectedOpp.workMode})
                  </p>
                </div>
                <button
                  type="button"
                  data-cursor="button"
                  onClick={() => setSelectedOpp(null)}
                  className={`shrink-0 whitespace-nowrap px-3.5 py-1.5 text-xs font-bold ${TACTILE_LIGHT}`}
                >
                  Close ×
                </button>
              </div>

              <div className="border-2 border-black/15 bg-[#FAFAFA] p-4 text-sm text-black/80 whitespace-pre-wrap leading-relaxed">
                {selectedOpp.description}
              </div>

              {selectedOpp.postedById === user?.id && (
                <div className="space-y-4 pt-2">
                  <div className="flex flex-wrap gap-3 pb-2">
                    <button
                      type="button"
                      data-cursor="button"
                      onClick={() => openEditModal(selectedOpp)}
                      className={`px-4 py-2.5 font-bold text-xs ${TACTILE_DARK}`}
                    >
                      Edit Details
                    </button>
                    <button
                      type="button"
                      data-cursor="button"
                      onClick={() => handleToggleOpen(selectedOpp)}
                      className={`px-4 py-2.5 font-bold text-xs ${TACTILE_LIGHT}`}
                    >
                      {selectedOpp.isOpen ? "Close Applications" : "Reopen Applications"}
                    </button>
                    <button
                      type="button"
                      data-cursor="button"
                      onClick={() => handleDelete(selectedOpp.id)}
                      className={`px-4 py-2.5 font-bold text-xs ${TACTILE_CRIMSON}`}
                    >
                      Delete Listing
                    </button>
                  </div>

                  <div className="border-t border-black/15 pt-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-display font-bold text-base text-[#070707]">
                        Student Applicants ({interests.length})
                      </h3>
                      {interests.length > 0 && selectedOpp && (
                        <button
                          type="button"
                          onClick={() => exportApplicantsCsv(selectedOpp)}
                          className={`px-3 py-1.5 text-[11px] font-bold ${TACTILE_LIGHT}`}
                        >
                          Export CSV
                        </button>
                      )}
                    </div>
                    {loadingInterests ? (
                      <p className="text-xs text-black/55">Loading applicants...</p>
                    ) : interests.length === 0 ? (
                      <p className="text-xs text-black/55">No student applications received yet.</p>
                    ) : (
                      <div className="space-y-2.5">
                        {interests.map((app) => (
                          <div
                            key={app.id}
                            className="border-2 border-[#070707] bg-[#FAFAFA] p-4 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-sm text-[#070707]">
                                {app.studentName}
                                {app.studentLevel ? ` (${app.studentLevel})` : ""}
                              </span>
                              {app.studentEmail && (
                                <a
                                  href={`mailto:${app.studentEmail}`}
                                  className="text-xs font-bold text-[#F02B42] hover:underline"
                                >
                                  Email Student ↗
                                </a>
                              )}
                            </div>
                            <p className="text-xs text-black/75">{app.note}</p>
                            {app.portfolioUrl && (
                              <a
                                href={app.portfolioUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-block text-xs font-bold text-[#070707] underline"
                              >
                                View CV / Portfolio ↗
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </ChamferFrame>
          </div>
        </div>
      )}
    </div>
  );
}
