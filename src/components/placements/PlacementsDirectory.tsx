"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Briefcase,
  ChevronDown,
  ChevronUp,
  MapPin,
  Plus,
  Search,
  Trash2,
  Users,
  X,
  Info,
  Lock,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import {
  APPLICATION_METHODS,
  NIGERIAN_STATES,
  PLACEMENT_SPECIALIZATIONS,
  PROGRAM_TYPES,
  STIPEND_BANDS,
  deleteOwnPlacement,
  fetchMyPlacements,
  fetchPlacements,
  fetchPlacementsMeta,
  submitPlacement,
  type PlacementCompanyGroup,
  type PlacementEntry,
  type PlacementsMetaResponse,
  type ProgramType,
} from "@/lib/api/placements";
import {
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
} from "@/components/landing/MotionPrimitives";
import { TextReveal } from "@/components/landing/TextReveal";
import {
  TACTILE_CRIMSON,
  TACTILE_DARK,
  TACTILE_LIGHT,
} from "@/components/student/StudentPrimitives";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { Modal } from "@/components/ui/Modal";

interface PlacementsDirectoryProps {
  variant?: "public" | "student" | "alumni";
}

const PROGRAM_BADGE_STYLE: Record<string, string> = {
  "IT 400L": "bg-[#F02B42] text-white",
  "SIWES 300L": "bg-[#3EA898] text-[#070707]",
  "SWEP 200L": "bg-[#E0B434] text-[#070707]",
};

export function PlacementsDirectory({ variant = "public" }: PlacementsDirectoryProps) {
  const { user, userProfile, getAccessToken } = useAuth();
  const isSignedIn = Boolean(user);

  const [meta, setMeta] = useState<PlacementsMetaResponse | null>(null);
  const [companies, setCompanies] = useState<PlacementCompanyGroup[]>([]);
  const [entries, setEntries] = useState<PlacementEntry[]>([]);
  const [mySubmissions, setMySubmissions] = useState<PlacementEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState("");
  const [stateFilter, setStateFilter] = useState("all");
  const [specFilter, setSpecFilter] = useState("all");
  const [programFilter, setProgramFilter] = useState("all");
  const [viewMode, setViewMode] = useState<"companies" | "reports">("companies");
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  // Submit modal
  const [showSubmit, setShowSubmit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showMySubs, setShowMySubs] = useState(false);
  const [form, setForm] = useState({
    companyName: "",
    state: "Lagos",
    area: "",
    specialization: "Manufacturing & Production",
    programType: "IT 400L" as ProgramType,
    roleTitle: "",
    sessionCompleted: "2025/2026",
    applicationMethod: "Company Portal",
    applicationWindow: "",
    stipendBand: "Prefer not to say",
    tips: "",
    shareContact: false,
    contactName: "",
    contactInfo: "",
  });

  const loadMeta = useCallback(async () => {
    try {
      const m = await fetchPlacementsMeta();
      setMeta(m);
    } catch {
      // non-critical
    }
  }, []);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let token: string | null = null;
      if (isSignedIn) {
        token = await getAccessToken().catch(() => null);
      }
      const data = await fetchPlacements(
        {
          q: search,
          state: stateFilter,
          specialization: specFilter,
          programType: programFilter,
        },
        token,
      );
      setCompanies(data.companies || []);
      setEntries(data.entries || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load placements");
    } finally {
      setLoading(false);
    }
  }, [isSignedIn, getAccessToken, search, stateFilter, specFilter, programFilter]);

  const loadMine = useCallback(async () => {
    if (!isSignedIn) return;
    try {
      const token = await getAccessToken();
      if (!token) return;
      setMySubmissions(await fetchMyPlacements(token));
    } catch {
      // non-critical
    }
  }, [isSignedIn, getAccessToken]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadList(), search ? 240 : 0);
    return () => window.clearTimeout(t);
  }, [loadList, search]);

  useEffect(() => {
    if (isSignedIn) void loadMine();
  }, [isSignedIn, loadMine]);

  const openSubmitModal = () => {
    if (!isSignedIn) {
      toast.info("Sign in first to share a placement record.");
      return;
    }
    const levelStr = String(userProfile?.currentLevel || "").toUpperCase();
    const defaultProg: ProgramType = levelStr.startsWith("300")
      ? "SIWES 300L"
      : levelStr.startsWith("200")
        ? "SWEP 200L"
        : "IT 400L";
    const fullName = `${userProfile?.firstName || ""} ${userProfile?.lastName || ""}`.trim();
    setForm((prev) => ({
      ...prev,
      programType: defaultProg,
      contactName: prev.contactName || fullName,
    }));
    setShowSubmit(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.companyName.trim() || !form.state.trim() || !form.specialization.trim()) {
      toast.error("Company name, state, and specialization are required.");
      return;
    }
    if (form.shareContact && !form.contactInfo.trim()) {
      toast.error("Add a contact email, phone, or LinkedIn link—or uncheck contact sharing.");
      return;
    }
    setSubmitting(true);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("Please sign in again.");
      const res = await submitPlacement(
        {
          companyName: form.companyName.trim(),
          state: form.state.trim(),
          area: form.area.trim(),
          specialization: form.specialization,
          programType: form.programType,
          roleTitle: form.roleTitle.trim(),
          sessionCompleted: form.sessionCompleted.trim() || "2025/2026",
          applicationMethod: form.applicationMethod,
          applicationWindow: form.applicationWindow.trim(),
          stipendBand: form.stipendBand,
          tips: form.tips.trim(),
          shareContact: form.shareContact,
          contactName: form.shareContact ? form.contactName.trim() : "",
          contactInfo: form.shareContact ? form.contactInfo.trim() : "",
        },
        token,
      );
      toast.success(res.message || "Placement submitted for review.");
      setShowSubmit(false);
      setForm({
        companyName: "",
        state: "Lagos",
        area: "",
        specialization: "Manufacturing & Production",
        programType: "IT 400L",
        roleTitle: "",
        sessionCompleted: "2025/2026",
        applicationMethod: "Company Portal",
        applicationWindow: "",
        stipendBand: "Prefer not to say",
        tips: "",
        shareContact: false,
        contactName: "",
        contactInfo: "",
      });
      await Promise.all([loadMeta(), loadList(), loadMine()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Submission failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteMine = async (id: string) => {
    try {
      const token = await getAccessToken();
      if (!token) return;
      await deleteOwnPlacement(id, token);
      toast.success("Pending submission removed");
      await loadMine();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete submission");
    }
  };

  const hasActiveFilters = Boolean(
    search.trim() || stateFilter !== "all" || specFilter !== "all" || programFilter !== "all",
  );

  const clearFilters = () => {
    setSearch("");
    setStateFilter("all");
    setSpecFilter("all");
    setProgramFilter("all");
  };

  const stateOptions = useMemo(() => {
    const merged = new Set<string>([...(meta?.filters.states || [])]);
    return Array.from(merged).sort();
  }, [meta]);

  const specOptions = useMemo(() => {
    const merged = new Set<string>([...PLACEMENT_SPECIALIZATIONS, ...(meta?.filters.specializations || [])]);
    return Array.from(merged).sort();
  }, [meta]);

  const loginHref = variant === "public" ? "/login?next=/dashboard/placements" : "/login";

  return (
    <div className="min-h-screen bg-[#F2F2F2] text-[#070707]">
      {/* ═══ FULL-VIEWPORT INITIAL FOLD: HERO + 4-TILE STRIP ═══ */}
      <div className={`flex flex-col ${variant === "public" ? "min-h-[82svh]" : "min-h-[calc(100svh-44px)]"}`}>
        <section className="relative flex-1 flex flex-col justify-center bg-[#070707] text-white border-b border-white/[0.12] overflow-x-clip">
          <HeroToroidalVortexCanvas variant="hero" />
          <FilmGrainOverlay opacity={0.46} />
          <LinedGrid dark withTicks />

          <div className="relative z-10 mx-auto w-full max-w-[1440px] px-4 sm:px-8 lg:px-10 py-16 sm:py-24">
            <div className="max-w-3xl mx-auto flex flex-col items-center text-center space-y-5">
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/50">
                UI IPE · 300L &amp; 400L Reference Guide
              </span>

              <TextReveal
                as="h1"
                trigger="onAppear"
                duration={140}
                pause={0}
                delay={0}
                text="IT & SIWES Directory."
                revealColor="#F02B42"
                revealColor2="#FFFFFF"
                beforeColor="rgba(255,255,255,0.14)"
                afterColor="#FFFFFF"
                className="font-display font-normal tracking-[-0.035em] text-4xl sm:text-5xl lg:text-6xl leading-[1.02] text-white"
              />

              <p className="text-sm sm:text-base text-white/65 max-w-xl leading-relaxed">
                See where seniors completed their <span className="text-white font-medium">400L Industrial Training (IT)</span> and{" "}
                <span className="text-white font-medium">300L SIWES</span> — searchable by state, area, and specialization so you never start from scratch.
              </p>

              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                {isSignedIn ? (
                  <button
                    type="button"
                    onClick={openSubmitModal}
                    className={`${TACTILE_CRIMSON} px-5 py-2.5 text-xs font-bold gap-2 cursor-pointer`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Your Placement</span>
                  </button>
                ) : (
                  <Link href={loginHref} className={`${TACTILE_CRIMSON} px-5 py-2.5 text-xs font-bold`}>
                    Sign In to Contribute →
                  </Link>
                )}

                {isSignedIn && mySubmissions.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowMySubs((s) => !s)}
                    className="px-4 py-2.5 border border-white/25 bg-white/[0.06] hover:border-white font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] text-white transition-colors cursor-pointer"
                  >
                    My Submissions ({mySubmissions.length})
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 4-tile signal palette strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-[#070707]">
          {[
            { label: "Companies", value: String(meta?.stats.totalCompanies ?? 0), bg: "#F02B42", ink: "#FFFFFF" },
            { label: "Placement Reports", value: String(meta?.stats.totalRecords ?? 0), bg: "#84CC3D", ink: "#070707" },
            { label: "States Covered", value: String(meta?.stats.totalStates ?? 0), bg: "#E0B434", ink: "#070707" },
            { label: "400L IT Records", value: String(meta?.stats.it400Count ?? 0), bg: "#8E74D1", ink: "#FFFFFF" },
          ].map((tile) => (
            <div
              key={tile.label}
              className="px-4 sm:px-7 py-4 sm:py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-3 border-black/15 border-r [&:nth-child(2n)]:border-r-0 lg:[&:nth-child(2n)]:border-r lg:last:border-r-0 border-b lg:border-b-0 [&:nth-last-child(-n+2)]:border-b-0 min-w-0"
              style={{ backgroundColor: tile.bg, color: tile.ink }}
            >
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-85">
                {tile.label}
              </span>
              <span className="font-display font-bold text-xl sm:text-2xl leading-none truncate">
                {tile.value}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* ═══ DIRECTORY BODY ═══ */}
      <section className="relative overflow-x-clip bg-[#F2F2F2]">
        <LinedGrid withTicks />
        <div className="relative z-10 mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-10 py-10 sm:py-14 space-y-6">
          {/* Reference-Only Disclaimer Banner */}
          <div className="bg-[#FBF6E6] border-2 border-[#070707] border-l-4 border-l-[#E0B434] px-4 sm:px-5 py-3.5 flex items-start gap-3">
            <Info className="h-4 w-4 text-[#6E5409] shrink-0 mt-0.5" />
            <p className="text-xs sm:text-[13px] text-[#070707] leading-relaxed">
              <strong>Reference guide only:</strong> Listed companies reflect where past UI IPE students completed IT, SIWES, or SWEP.
              A listing <strong>does not guarantee current openings or admission</strong> — always confirm directly with the company.
            </p>
          </div>

          {/* My Submissions Strip (signed-in contributors) */}
          {isSignedIn && showMySubs && mySubmissions.length > 0 && (
            <div className="bg-[#0B0B0B] text-white border-2 border-[#070707] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#84CC3D]">
                  My Submissions ({mySubmissions.length})
                </span>
                <button
                  type="button"
                  onClick={() => setShowMySubs(false)}
                  className="text-white/60 hover:text-white cursor-pointer"
                  aria-label="Hide submissions"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="divide-y divide-white/10">
                {mySubmissions.map((s) => (
                  <div key={s.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white">
                        {s.companyName}{" "}
                        <span className="font-mono text-[10px] text-white/50">· {s.programType} · {s.state}</span>
                      </p>
                      {s.adminNote && (
                        <p className="text-xs text-white/60 mt-0.5">Reviewer note: {s.adminNote}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase ${
                          s.status === "approved"
                            ? "bg-[#84CC3D] text-[#070707]"
                            : s.status === "rejected"
                              ? "bg-[#F02B42] text-white"
                              : "bg-[#E0B434] text-[#070707]"
                        }`}
                      >
                        {s.status}
                      </span>
                      {s.status === "pending" && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteMine(s.id)}
                          className="h-7 w-7 border border-white/20 hover:border-[#F02B42] text-white/65 hover:text-[#F02B42] inline-flex items-center justify-center cursor-pointer"
                          aria-label="Delete pending submission"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Search & Filter Control Bar */}
          <div className="bg-white border-2 border-[#070707] p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-5 relative">
                <Search className="h-4 w-4 text-black/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search company, city, area, role, or tips..."
                  className="w-full bg-[#FAFAFA] border border-black/25 pl-10 pr-3.5 py-2.5 text-sm text-[#070707] placeholder:text-black/40 focus:border-[#070707] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="md:col-span-2">
                <select
                  aria-label="Filter by state"
                  value={stateFilter}
                  onChange={(e) => setStateFilter(e.target.value)}
                  className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-2.5 text-xs font-medium text-[#070707] focus:border-[#070707] focus:outline-none"
                >
                  <option value="all">All States</option>
                  {stateOptions.map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3">
                <select
                  aria-label="Filter by specialization"
                  value={specFilter}
                  onChange={(e) => setSpecFilter(e.target.value)}
                  className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-2.5 text-xs font-medium text-[#070707] focus:border-[#070707] focus:outline-none"
                >
                  <option value="all">All Specializations</option>
                  {specOptions.map((sp) => (
                    <option key={sp} value={sp}>{sp}</option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <select
                  aria-label="Filter by program"
                  value={programFilter}
                  onChange={(e) => setProgramFilter(e.target.value)}
                  className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-2.5 text-xs font-medium text-[#070707] focus:border-[#070707] focus:outline-none"
                >
                  <option value="all">All Programs</option>
                  {PROGRAM_TYPES.map((pt) => (
                    <option key={pt} value={pt}>{pt}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-black/10">
              <div className="inline-flex border-2 border-[#070707] bg-white">
                <button
                  type="button"
                  onClick={() => setViewMode("companies")}
                  className={`px-3.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] cursor-pointer ${
                    viewMode === "companies" ? "bg-[#070707] text-white" : "text-black/65 hover:bg-black/5"
                  }`}
                >
                  By Company ({companies.length})
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("reports")}
                  className={`px-3.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] border-l-2 border-[#070707] cursor-pointer ${
                    viewMode === "reports" ? "bg-[#070707] text-white" : "text-black/65 hover:bg-black/5"
                  }`}
                >
                  All Reports ({entries.length})
                </button>
              </div>

              <div className="flex items-center gap-3">
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#F02B42] hover:underline cursor-pointer"
                  >
                    Reset Filters
                  </button>
                )}
                {isSignedIn && (
                  <button
                    type="button"
                    onClick={openSubmitModal}
                    className={`${TACTILE_DARK} px-3.5 py-1.5 text-[11px] font-bold gap-1.5 cursor-pointer`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Record</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Results */}
          {loading ? (
            <div className="py-20 flex flex-col items-center gap-3">
              <GearSpinner size={34} className="text-[#070707]" label="Loading directory" />
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-black/55">
                Loading placements...
              </p>
            </div>
          ) : error ? (
            <div className="bg-white border-2 border-[#F02B42] p-8 text-center space-y-3">
              <p className="font-display font-bold text-xl text-[#070707]">Could not load directory</p>
              <p className="text-sm text-black/60">{error}</p>
              <button type="button" onClick={() => void loadList()} className={`${TACTILE_DARK} px-5 py-2 text-xs font-bold`}>
                Retry
              </button>
            </div>
          ) : entries.length === 0 ? (
            <div className="bg-[#0B0B0B] text-white border-2 border-[#070707] border-t-4 border-t-[#3EA898] p-10 sm:p-14 text-center space-y-3">
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#3EA898]">
                {hasActiveFilters ? "No Matches" : "Directory Ready"}
              </span>
              <h3 className="font-display font-bold text-2xl sm:text-3xl text-white">
                {hasActiveFilters ? "No placements match those filters." : "Be the first to list a placement."}
              </h3>
              <p className="text-sm text-white/60 max-w-md mx-auto">
                {hasActiveFilters
                  ? "Try clearing a filter or searching by a broader city or specialization."
                  : "Finished your 400L IT or 300L SIWES? Add a 60-second note to help the next set of students."}
              </p>
              <div className="pt-2 flex flex-wrap justify-center gap-2.5">
                {hasActiveFilters && (
                  <button type="button" onClick={clearFilters} className={`${TACTILE_LIGHT} px-5 py-2.5 text-xs font-bold`}>
                    Clear Filters
                  </button>
                )}
                {isSignedIn ? (
                  <button type="button" onClick={openSubmitModal} className={`${TACTILE_CRIMSON} px-5 py-2.5 text-xs font-bold`}>
                    Submit Placement →
                  </button>
                ) : (
                  <Link href={loginHref} className={`${TACTILE_CRIMSON} px-5 py-2.5 text-xs font-bold`}>
                    Sign In to Submit →
                  </Link>
                )}
              </div>
            </div>
          ) : viewMode === "companies" ? (
            <div className="grid grid-cols-1 gap-4">
              {companies.map((comp) => {
                const isOpen = expandedKey === comp.companyNormalized;
                return (
                  <div
                    key={comp.companyNormalized}
                    className="bg-white border-2 border-[#070707] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedKey(isOpen ? null : comp.companyNormalized)}
                      className="w-full text-left p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#FAFAFA] transition-colors cursor-pointer"
                    >
                      <div className="space-y-2 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display font-bold text-xl sm:text-2xl text-[#070707] tracking-[-0.025em]">
                            {comp.companyName}
                          </h3>
                          <span className="px-2 py-0.5 bg-[#070707] text-[#84CC3D] font-mono text-[10px] font-bold uppercase tracking-[0.08em]">
                            {comp.placementCount} {comp.placementCount === 1 ? "past student" : "past students"}
                          </span>
                          {comp.verifiedAlumniCount > 0 && (
                            <Link
                              href={isSignedIn ? "/dashboard/alumni" : "/alumni-network"}
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 px-2 py-0.5 border border-[#8E74D1] text-[#5B3CA8] bg-[#F5F2FC] font-mono text-[9.5px] font-bold uppercase hover:bg-[#8E74D1] hover:text-white transition-colors"
                            >
                              <Users className="h-3 w-3" />
                              {comp.verifiedAlumniCount} {comp.verifiedAlumniCount === 1 ? "alumnus" : "alumni"} here
                            </Link>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-black/65">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-[#F02B42]" />
                            {comp.areas.slice(0, 3).join(" · ")}
                            {comp.areas.length > 3 ? ` +${comp.areas.length - 3}` : ""}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Briefcase className="h-3.5 w-3.5 text-[#3EA898]" />
                            {comp.specializations.slice(0, 2).join(" · ")}
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {comp.programTypes.map((pt) => (
                            <span
                              key={pt}
                              className={`px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.08em] ${PROGRAM_BADGE_STYLE[pt] || "bg-black text-white"}`}
                            >
                              {pt}
                            </span>
                          ))}
                          {comp.sessions.slice(0, 3).map((ss) => (
                            <span key={ss} className="px-2 py-0.5 border border-black/20 font-mono text-[9.5px] text-black/60">
                              {ss}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="shrink-0 inline-flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-black/60">
                        <span>{isOpen ? "Hide notes" : "View notes"}</span>
                        {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                      </div>
                    </button>

                    {isOpen && (
                      <div className="border-t-2 border-dashed border-black/20 bg-[#FAFAFA] divide-y divide-black/10">
                        {comp.entries.map((entry) => (
                          <div key={entry.id} className="p-5 sm:p-6 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className={`px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase ${PROGRAM_BADGE_STYLE[entry.programType] || "bg-black text-white"}`}>
                                  {entry.programType}
                                </span>
                                <span className="font-mono text-[10px] font-bold uppercase text-black/60">
                                  {entry.sessionCompleted}
                                </span>
                                {entry.roleTitle && (
                                  <span className="text-xs font-bold text-[#070707]">· {entry.roleTitle}</span>
                                )}
                              </div>
                              {entry.stipendBand && entry.stipendBand !== "Prefer not to say" && (
                                <span className="px-2 py-0.5 bg-[#ECF6F4] border border-[#3EA898] font-mono text-[9.5px] font-bold text-[#15574D]">
                                  Stipend: {entry.stipendBand}
                                </span>
                              )}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono text-[10.5px] text-black/60">
                              <span>Location: <strong className="text-[#070707]">{entry.area ? `${entry.area}, ` : ""}{entry.state}</strong></span>
                              {entry.applicationMethod && (
                                <span>Applied via: <strong className="text-[#070707]">{entry.applicationMethod}</strong></span>
                              )}
                              {entry.applicationWindow && (
                                <span>Window: <strong className="text-[#070707]">{entry.applicationWindow}</strong></span>
                              )}
                            </div>

                            {entry.tips && (
                              <p className="text-sm text-black/80 leading-relaxed bg-white border border-black/15 border-l-4 border-l-[#070707] px-4 py-3">
                                {entry.tips}
                              </p>
                            )}

                            {entry.shareContact && (
                              isSignedIn && entry.contactInfo ? (
                                <div className="inline-flex flex-wrap items-center gap-2 bg-[#F5F9EE] border border-[#84CC3D] px-3 py-1.5 text-xs text-[#070707]">
                                  <span className="font-mono text-[9.5px] font-bold uppercase text-[#3B6B0D]">Opt-in contact:</span>
                                  <strong>{entry.contactName || "Senior"}</strong>
                                  <span>— {entry.contactInfo}</span>
                                </div>
                              ) : (
                                <Link
                                  href={loginHref}
                                  className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-black/55 hover:text-[#F02B42]"
                                >
                                  <Lock className="h-3 w-3" />
                                  Sign in to view opt-in senior contact
                                </Link>
                              )
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {entries.map((entry) => (
                <div key={entry.id} className="bg-white border-2 border-[#070707] border-t-4 border-t-[#070707] p-5 space-y-3 flex flex-col">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className={`px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase ${PROGRAM_BADGE_STYLE[entry.programType] || "bg-black text-white"}`}>
                      {entry.programType}
                    </span>
                    <span className="font-mono text-[10px] text-black/55">{entry.sessionCompleted}</span>
                  </div>
                  <div>
                    <h3 className="font-display font-bold text-xl text-[#070707]">{entry.companyName}</h3>
                    <p className="text-xs text-black/60 mt-0.5">
                      {entry.area ? `${entry.area}, ` : ""}{entry.state} · {entry.specialization}
                    </p>
                  </div>
                  {entry.roleTitle && <p className="text-xs font-bold text-[#070707]">Role: {entry.roleTitle}</p>}
                  {entry.tips && <p className="text-sm text-black/75 leading-relaxed flex-1">{entry.tips}</p>}
                  <div className="pt-2 border-t border-black/10 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-black/55">
                    <span>{entry.applicationMethod || "General"}</span>
                    {entry.stipendBand && entry.stipendBand !== "Prefer not to say" && (
                      <span className="text-[#15574D] font-bold">{entry.stipendBand}</span>
                    )}
                  </div>
                  {entry.shareContact && (
                    isSignedIn && entry.contactInfo ? (
                      <div className="bg-[#F5F9EE] border border-[#84CC3D] px-3 py-1.5 text-xs text-[#070707]">
                        <strong>{entry.contactName || "Senior"}:</strong> {entry.contactInfo}
                      </div>
                    ) : (
                      <Link href={loginHref} className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-black/55 hover:text-[#F02B42]">
                        <Lock className="h-3 w-3" /> Sign in for opt-in contact
                      </Link>
                    )
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ═══ 60-SECOND SUBMIT MODAL ═══ */}
      <Modal
        isOpen={showSubmit}
        onClose={() => setShowSubmit(false)}
        title="Add an IT / SIWES Placement"
        size="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <p className="text-xs text-black/60 -mt-1 pb-2 border-b border-black/10">
            Help 300L and younger students know where to apply. Submissions are reviewed briefly before appearing publicly.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1">
              <label className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-black/60">
                Company Name *
              </label>
              <input
                required
                value={form.companyName}
                onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                placeholder="e.g. Nestlé Nigeria PLC"
                className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-2 text-sm text-[#070707] focus:border-[#070707] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-black/60">
                Program *
              </label>
              <select
                value={form.programType}
                onChange={(e) => setForm({ ...form, programType: e.target.value as ProgramType })}
                className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-2 text-sm text-[#070707] focus:border-[#070707] focus:outline-none"
              >
                {PROGRAM_TYPES.map((pt) => (
                  <option key={pt} value={pt}>{pt}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="space-y-1">
              <label className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-black/60">
                State *
              </label>
              <select
                value={form.state}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
                className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-2 text-sm text-[#070707] focus:border-[#070707] focus:outline-none"
              >
                {NIGERIAN_STATES.map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-black/60">
                City / Area
              </label>
              <input
                value={form.area}
                onChange={(e) => setForm({ ...form, area: e.target.value })}
                placeholder="e.g. Ikeja, Agbara"
                className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-2 text-sm text-[#070707] focus:border-[#070707] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-black/60">
                Session *
              </label>
              <input
                required
                value={form.sessionCompleted}
                onChange={(e) => setForm({ ...form, sessionCompleted: e.target.value })}
                placeholder="e.g. 2025/2026"
                className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-2 text-sm text-[#070707] focus:border-[#070707] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1">
              <label className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-black/60">
                Specialization / Sector *
              </label>
              <select
                value={form.specialization}
                onChange={(e) => setForm({ ...form, specialization: e.target.value })}
                className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-2 text-sm text-[#070707] focus:border-[#070707] focus:outline-none"
              >
                {PLACEMENT_SPECIALIZATIONS.map((sp) => (
                  <option key={sp} value={sp}>{sp}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-black/60">
                Role / Department
              </label>
              <input
                value={form.roleTitle}
                onChange={(e) => setForm({ ...form, roleTitle: e.target.value })}
                placeholder="e.g. Supply Chain Intern"
                className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-2 text-sm text-[#070707] focus:border-[#070707] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="space-y-1">
              <label className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-black/60">
                How You Applied
              </label>
              <select
                value={form.applicationMethod}
                onChange={(e) => setForm({ ...form, applicationMethod: e.target.value })}
                className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-2 text-sm text-[#070707] focus:border-[#070707] focus:outline-none"
              >
                {APPLICATION_METHODS.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-black/60">
                Application Window
              </label>
              <input
                value={form.applicationWindow}
                onChange={(e) => setForm({ ...form, applicationWindow: e.target.value })}
                placeholder="e.g. Oct – Dec"
                className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-2 text-sm text-[#070707] focus:border-[#070707] focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-black/60">
                Stipend (optional)
              </label>
              <select
                value={form.stipendBand}
                onChange={(e) => setForm({ ...form, stipendBand: e.target.value })}
                className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-2 text-sm text-[#070707] focus:border-[#070707] focus:outline-none"
              >
                {STIPEND_BANDS.map((sb) => (
                  <option key={sb} value={sb}>{sb}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-black/60">
              Tips for Younger Students
            </label>
            <textarea
              rows={3}
              value={form.tips}
              onChange={(e) => setForm({ ...form, tips: e.target.value })}
              placeholder="What was the interview/application like? Who to address the letter to? What did you learn?"
              className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-2 text-sm text-[#070707] focus:border-[#070707] focus:outline-none resize-none"
            />
          </div>

          {/* Strict Opt-In Contact Toggle */}
          <div className="border-2 border-[#070707] bg-[#FAFAFA] p-4 space-y-3">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={form.shareContact}
                onChange={(e) => setForm({ ...form, shareContact: e.target.checked })}
                className="mt-1 accent-[#070707]"
              />
              <span className="text-xs text-[#070707] leading-relaxed">
                <strong>Optional:</strong> Share my contact with <strong>signed-in UI IPE students only</strong> so they can ask quick questions. Leave unchecked to stay anonymous.
              </span>
            </label>

            {form.shareContact && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <input
                  value={form.contactName}
                  onChange={(e) => setForm({ ...form, contactName: e.target.value })}
                  placeholder="Your display name"
                  className="w-full bg-white border border-black/25 px-3 py-2 text-xs text-[#070707]"
                />
                <input
                  required={form.shareContact}
                  value={form.contactInfo}
                  onChange={(e) => setForm({ ...form, contactInfo: e.target.value })}
                  placeholder="Email, phone, or LinkedIn URL"
                  className="w-full bg-white border border-black/25 px-3 py-2 text-xs text-[#070707]"
                />
              </div>
            )}
          </div>

          <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2 border-t border-black/10">
            <button
              type="button"
              onClick={() => setShowSubmit(false)}
              className={`flex-1 justify-center py-2.5 text-xs font-bold ${TACTILE_LIGHT}`}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`flex-1 justify-center py-2.5 text-xs font-bold disabled:opacity-50 ${TACTILE_CRIMSON}`}
            >
              {submitting ? "Submitting..." : "Submit Placement"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
