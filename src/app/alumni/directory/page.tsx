"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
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
  ChamferFrame,
  TACTILE_CRIMSON,
  TACTILE_DARK,
  TACTILE_GHOST,
  TACTILE_LIGHT,
  TACTILE_TEAL,
} from "@/components/alumni/AlumniPrimitives";

interface DirectoryAlumni {
  id: string;
  firstName: string;
  lastName: string;
  email?: string;
  graduationYear?: number | null;
  currentRole?: string | null;
  currentCompany?: string | null;
  industry?: string | null;
  location?: string | null;
  linkedinUrl?: string | null;
  portfolioUrl?: string | null;
  bookingUrl?: string | null;
  openToMentorship: boolean;
  openToReferrals: boolean;
  showEmailInDirectory?: boolean;
  monthlyMentorshipCap?: number;
  remainingMentorshipSlots?: number;
  mentorshipBio?: string | null;
  bio?: string | null;
  skills: string[];
}

export default function AlumniDirectoryPage() {
  const { user, getAccessToken } = useAuth();
  const [members, setMembers] = useState<DirectoryAlumni[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filterMode, setFilterMode] = useState<"all" | "mentors" | "referrals">("all");
  const [selectedYear, setSelectedYear] = useState<string>("ALL");
  const [selectedIndustry, setSelectedIndustry] = useState<string>("ALL");
  const [selectedMember, setSelectedMember] = useState<DirectoryAlumni | null>(null);
  const [knownYears, setKnownYears] = useState<number[]>([]);
  const [knownIndustries, setKnownIndustries] = useState<string[]>([]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const fetchDirectory = useCallback(
    async (signal?: AbortSignal) => {
      if (!user?.id) return;
      setLoading(true);
      setErrorMsg(null);
      try {
        const token = await getAccessToken();
        const params = new URLSearchParams();
        if (debouncedSearch) params.set("search", debouncedSearch);
        if (filterMode === "mentors") params.set("open_to_mentorship", "true");
        if (filterMode === "referrals") params.set("open_to_referrals", "true");
        if (selectedYear !== "ALL") params.set("graduation_year", selectedYear);
        if (selectedIndustry !== "ALL") params.set("industry", selectedIndustry);

        const res = await fetch(getApiUrl(`/api/v1/alumni/directory?${params.toString()}`), {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          signal,
        });
        if (!res.ok) {
          throw new Error("Could not load the alumni directory right now.");
        }
        const data = await res.json();
        const list: DirectoryAlumni[] = Array.isArray(data) ? data : [];
        setMembers(list);

        // Accumulate facet options so selecting one filter never hides the others
        const incomingYears = list
          .map((m) => m.graduationYear)
          .filter((y): y is number => Boolean(y));
        if (incomingYears.length > 0) {
          setKnownYears((prev) => Array.from(new Set([...prev, ...incomingYears])).sort((a, b) => b - a));
        }
        const incomingIndustries = list
          .map((m) => (m.industry || "").trim())
          .filter(Boolean);
        if (incomingIndustries.length > 0) {
          setKnownIndustries((prev) =>
            Array.from(new Set([...prev, ...incomingIndustries])).sort()
          );
        }
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
        setErrorMsg(
          err instanceof Error ? err.message : "Could not load the alumni directory right now."
        );
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [user?.id, getAccessToken, debouncedSearch, filterMode, selectedYear, selectedIndustry]
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchDirectory(controller.signal);
    return () => controller.abort();
  }, [fetchDirectory]);

  const yearOptions = useMemo(() => {
    if (user?.graduationYear && !knownYears.includes(user.graduationYear)) {
      return [user.graduationYear, ...knownYears].sort((a, b) => b - a);
    }
    return knownYears;
  }, [knownYears, user?.graduationYear]);

  const industryOptions = knownIndustries;

  return (
    <div className="min-h-screen bg-[#F2F2F2] text-[#070707]">
      {/* ── Architectural Obsidian Header + Big Highlighted 3D Gear Network ── */}
      <section className="relative bg-[#070707] text-white border-b border-white/[0.12] overflow-x-clip">
        <FilmGrainOverlay opacity={0.48} />
        <LinedGrid dark withTicks />

        <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10 py-10 sm:py-14 space-y-7 group">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="space-y-3">
              <ChevronEyebrow tag="ALUMNI DIRECTORY" sub="卒業生名簿" dark />
              <TextReveal
                as="h1"
                trigger="onAppear"
                duration={140}
                pause={0}
                delay={0}
                text="Alumni Directory"
                revealColor="#3EA898"
                revealColor2="#FFFFFF"
                beforeColor="rgba(255,255,255,0.12)"
                afterColor="#FFFFFF"
                className="font-display font-bold tracking-[-0.04em] text-4xl sm:text-5xl text-white"
              />
              <p className="text-sm text-white/70 max-w-2xl">
                Search UI Industrial Engineering graduates by name, company, industry, city,
                graduation year, or mentorship availability.
              </p>
            </div>
            <Alumni3DIcon kind="network" size={132} highlight="crimson" className="hidden sm:flex" />
          </div>

          <div className="space-y-3 pb-2">
            <div className="flex flex-col lg:flex-row gap-3">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, company, industry, city, or year (e.g. 2024)..."
                className="flex-1 px-4 py-3.5 rounded-none bg-white text-[#070707] text-sm font-medium border-2 border-[#070707] placeholder:text-black/45 focus:outline-none"
              />
              <div className="flex flex-wrap gap-2.5">
                {[
                  { key: "all", label: "Everyone" },
                  { key: "mentors", label: "Mentors" },
                  { key: "referrals", label: "Can Refer" },
                ].map((tab) => {
                  const active = filterMode === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      data-cursor="button"
                      onClick={() => setFilterMode(tab.key as "all" | "mentors" | "referrals")}
                      className={`px-4 py-3.5 text-xs font-bold ${
                        active ? TACTILE_TEAL : TACTILE_GHOST
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
                {user?.graduationYear && (
                  <button
                    type="button"
                    data-cursor="button"
                    onClick={() =>
                      setSelectedYear((prev) =>
                        prev === String(user.graduationYear) ? "ALL" : String(user.graduationYear)
                      )
                    }
                    className={`px-4 py-3.5 text-xs font-bold ${
                      selectedYear === String(user.graduationYear) ? TACTILE_TEAL : TACTILE_GHOST
                    }`}
                  >
                    My Set ({user.graduationYear})
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                aria-label="Filter by graduation year"
                className="px-3.5 py-2 rounded-none bg-[#121212] text-white border border-white/25 text-xs font-bold focus:outline-none"
              >
                <option value="ALL">All Graduating Years</option>
                {yearOptions.map((yr) => (
                  <option key={yr} value={String(yr)}>
                    Class of {yr}
                  </option>
                ))}
              </select>

              <select
                value={selectedIndustry}
                onChange={(e) => setSelectedIndustry(e.target.value)}
                aria-label="Filter by industry"
                className="px-3.5 py-2 rounded-none bg-[#121212] text-white border border-white/25 text-xs font-bold focus:outline-none"
              >
                <option value="ALL">All Industries</option>
                {industryOptions.map((ind) => (
                  <option key={ind} value={ind}>
                    {ind}
                  </option>
                ))}
              </select>

              {(selectedYear !== "ALL" || selectedIndustry !== "ALL" || filterMode !== "all" || search) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setFilterMode("all");
                    setSelectedYear("ALL");
                    setSelectedIndustry("ALL");
                  }}
                  className="text-xs font-bold text-[#F02B42] hover:underline ml-1"
                >
                  Clear filters
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ── Chamfered Bento Directory Grid on Architectural Gridlines ── */}
      <section className="relative overflow-x-clip">
        <LinedGrid withTicks />
        <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10 py-12 sm:py-14">
          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
              {[0, 1, 2, 3, 4, 5].map((n) => (
                <div key={n} className="h-64 bg-white border-2 border-black/15 animate-pulse" />
              ))}
            </div>
          ) : errorMsg ? (
            <ChamferFrame
              corner="tl"
              borderColor="#8E1121"
              depthColor="#8E1121"
              surfaceClassName="bg-white"
              contentClassName="p-10 text-center space-y-4"
              centeredDepth
            >
              <p className="font-display font-bold text-xl text-[#070707]">{errorMsg}</p>
              <div className="pb-1">
                <button
                  type="button"
                  data-cursor="button"
                  onClick={() => fetchDirectory()}
                  className={`px-5 py-2.5 text-xs font-bold ${TACTILE_DARK}`}
                >
                  Try Again ↻
                </button>
              </div>
            </ChamferFrame>
          ) : members.length === 0 ? (
            <ChamferFrame
              corner="tl"
              borderColor="#070707"
              depthColor="#070707"
              surfaceClassName="bg-white"
              contentClassName="p-10 text-center space-y-4"
              centeredDepth
            >
              <p className="font-display font-bold text-xl text-[#070707]">
                No matching graduates found
              </p>
              <p className="text-sm text-black/60">Try clearing your search or switching filters.</p>
            </ChamferFrame>
          ) : (
            <ScrollFocusReveal maxBlur={4} maxShift={14}>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
                {members.map((member, idx) => {
                  const isSelf = member.id === user?.id;
                  const initials = `${member.firstName?.charAt(0) ?? "A"}${
                    member.lastName?.charAt(0) ?? ""
                  }`.toUpperCase();

                  return (
                    <StaggerReveal key={member.id} index={idx} className="h-full">
                      <ChamferFrame
                        corner="tl"
                        borderColor={isSelf ? "#8E1121" : "#070707"}
                        depthColor={isSelf ? "#8E1121" : "#070707"}
                        surfaceClassName={isSelf ? "bg-[#0E0E0E] text-white" : "bg-white text-[#070707]"}
                        contentClassName="pt-9 pb-7 px-6 flex flex-col justify-between gap-5 h-full"
                        className="h-full"
                        centeredDepth
                      >
                        <div className="space-y-4">
                          <div className="flex items-start justify-between gap-3">
                            <div
                              className={`h-11 w-11 rounded-none font-display font-bold text-sm flex items-center justify-center border-2 ${
                                isSelf
                                  ? "bg-[#F02B42] text-white border-[#8E1121]"
                                  : "bg-[#070707] text-white border-[#070707]"
                              }`}
                            >
                              {initials}
                            </div>
                            <span
                              className={`text-xs font-bold uppercase tracking-wider ${
                                isSelf ? "text-[#F02B42]" : "text-black/55"
                              }`}
                            >
                              {member.graduationYear ? `Class of ${member.graduationYear}` : "Alumni"}
                              {isSelf ? " · You" : ""}
                            </span>
                          </div>

                          <div>
                            <h2
                              className={`font-display font-bold text-xl ${
                                isSelf ? "text-white" : "text-[#070707]"
                              }`}
                            >
                              {member.firstName} {member.lastName}
                            </h2>
                            <p
                              className={`text-sm font-medium mt-0.5 ${
                                isSelf ? "text-white/80" : "text-black/75"
                              }`}
                            >
                              {member.currentRole || member.industry || "UI IPE Graduate"}
                              {member.currentCompany ? ` at ${member.currentCompany}` : ""}
                            </p>
                            {member.location && (
                              <p
                                className={`text-xs mt-1 ${
                                  isSelf ? "text-white/50" : "text-black/55"
                                }`}
                              >
                                {member.location}
                              </p>
                            )}
                          </div>

                          {(member.openToMentorship || member.openToReferrals) && (
                            <div className="space-y-1">
                              <p className="text-xs font-bold text-[#F02B42]">
                                {[
                                  member.openToMentorship ? "Open to mentor" : "",
                                  member.openToReferrals ? "Can refer students" : "",
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                              {member.openToMentorship &&
                                typeof member.remainingMentorshipSlots === "number" && (
                                  <p
                                    className={`text-[11px] font-medium ${
                                      isSelf ? "text-white/55" : "text-black/55"
                                    }`}
                                  >
                                    {member.remainingMentorshipSlots > 0
                                      ? `${member.remainingMentorshipSlots} mentorship slot${member.remainingMentorshipSlots === 1 ? "" : "s"} left this month`
                                      : "Monthly mentorship slots filled"}
                                  </p>
                                )}
                            </div>
                          )}

                          {(member.mentorshipBio || member.bio) && (
                            <p
                              className={`text-sm line-clamp-2 leading-relaxed ${
                                isSelf ? "text-white/65" : "text-black/65"
                              }`}
                            >
                              {member.mentorshipBio || member.bio}
                            </p>
                          )}
                        </div>

                        <div className="pb-2">
                          <button
                            type="button"
                            data-cursor="button"
                            onClick={() => setSelectedMember(member)}
                            className={`w-full py-3 font-bold text-xs ${
                              isSelf ? TACTILE_LIGHT : TACTILE_DARK
                            }`}
                          >
                            {isSelf ? "View My Profile" : "View Profile & Contact"}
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

      {/* ── Sharp 0px Chamfered Modal ──────────────────────────────── */}
      {selectedMember && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="w-full max-w-lg nd-modal-in">
            <ChamferFrame
              corner="tl"
              borderColor="#070707"
              depthColor="#070707"
              surfaceClassName="bg-white text-[#070707]"
              contentClassName="pt-9 pb-7 px-7 space-y-5 max-h-[90vh] overflow-y-auto"
              centeredDepth
            >
              <div className="flex items-start justify-between gap-4 border-b-2 border-black/15 pb-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[#F02B42]">
                    {selectedMember.graduationYear
                      ? `Class of ${selectedMember.graduationYear}`
                      : "Verified Alumnus"}
                    {selectedMember.id === user?.id ? " · Your Profile" : ""}
                  </p>
                  <h3 className="font-display font-bold text-2xl text-[#070707] mt-1">
                    {selectedMember.firstName} {selectedMember.lastName}
                  </h3>
                  <p className="text-sm font-medium text-black/70">
                    {selectedMember.currentRole || selectedMember.industry || "UI IPE Graduate"}
                    {selectedMember.currentCompany ? ` at ${selectedMember.currentCompany}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  data-cursor="button"
                  onClick={() => setSelectedMember(null)}
                  className={`shrink-0 whitespace-nowrap px-3.5 py-2 text-xs font-bold ${TACTILE_LIGHT}`}
                >
                  Close ×
                </button>
              </div>

              {selectedMember.location && (
                <p className="text-xs font-bold text-black/60">Location: {selectedMember.location}</p>
              )}

              {(selectedMember.mentorshipBio || selectedMember.bio) && (
                <div className="border-2 border-black/15 bg-[#FAFAFA] p-4 text-sm text-black/80 leading-relaxed">
                  {selectedMember.mentorshipBio || selectedMember.bio}
                </div>
              )}

              {selectedMember.skills?.length > 0 && (
                <p className="text-xs text-black/65">
                  <strong className="text-[#070707]">Areas of expertise:</strong>{" "}
                  {selectedMember.skills.join(", ")}
                </p>
              )}

              {selectedMember.id !== user?.id && !selectedMember.email && (
                <p className="text-xs text-black/55 bg-[#FAFAFA] border border-black/15 p-3">
                  Direct email is kept private. Connect via portal message, LinkedIn, or booking link.
                </p>
              )}

              <div className="flex flex-wrap gap-3 pt-3 pb-2 border-t border-black/15">
                {selectedMember.id === user?.id ? (
                  <Link
                    href="/alumni/mentorship"
                    data-cursor="button"
                    className={`flex-1 py-3 px-4 font-bold text-xs ${TACTILE_DARK}`}
                  >
                    Edit My Profile →
                  </Link>
                ) : (
                  <>
                    <Link
                      href={`/alumni/mentorship?tab=messages&peer=${encodeURIComponent(selectedMember.id)}`}
                      data-cursor="button"
                      className={`flex-1 py-3 px-4 font-bold text-xs ${TACTILE_CRIMSON}`}
                    >
                      Message in Portal →
                    </Link>
                    {selectedMember.email && (
                      <a
                        href={`mailto:${selectedMember.email}`}
                        data-cursor="button"
                        className={`py-3 px-4 font-bold text-xs ${TACTILE_DARK}`}
                      >
                        Send Email ↗
                      </a>
                    )}
                    {selectedMember.bookingUrl && (
                      <a
                        href={selectedMember.bookingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-cursor="button"
                        className={`py-3 px-4 font-bold text-xs ${TACTILE_LIGHT}`}
                      >
                        Book Time ↗
                      </a>
                    )}
                  </>
                )}

                {selectedMember.linkedinUrl && (
                  <a
                    href={selectedMember.linkedinUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-cursor="button"
                    className={`py-3 px-4 font-bold text-xs ${TACTILE_LIGHT}`}
                  >
                    LinkedIn ↗
                  </a>
                )}

                {selectedMember.portfolioUrl && (
                  <a
                    href={selectedMember.portfolioUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-cursor="button"
                    className={`py-3 px-4 font-bold text-xs ${TACTILE_LIGHT}`}
                  >
                    Website ↗
                  </a>
                )}
              </div>
            </ChamferFrame>
          </div>
        </div>
      )}
    </div>
  );
}
