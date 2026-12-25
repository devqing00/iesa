"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "@/context/AuthContext";
import Link from "next/link";
import { toast } from "sonner";
import {
  getMyNicheAudit,
  createNicheAudit,
  updateNicheAudit,
  listSocieties,
  getMyIepodProfile,
  PHASE_LABELS,
} from "@/lib/api";
import type { NicheAudit, Society } from "@/lib/api";
import { GearSpinner } from "@/components/ui/GearSpinner";
import {
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
} from "@/components/landing/MotionPrimitives";
import { TextReveal } from "@/components/landing/TextReveal";
import {
  TACTILE_DARK,
  TACTILE_LIGHT,
  TACTILE_LIME,
} from "@/components/student/StudentPrimitives";

const SIGNAL = {
  crimson: "#F02B42",
  teal: "#3EA898",
  lavender: "#8E74D1",
  sunny: "#E0B434",
  lime: "#84CC3D",
  obsidian: "#070707",
} as const;

const INPUT_CLS =
  "w-full bg-white border-2 border-[#070707] px-3.5 py-2.5 text-sm font-medium text-[#070707] placeholder:text-black/40 focus:outline-none focus:border-[#F02B42] transition-colors";

const STEPS = [
  { key: "focus", title: "Focus Problem", desc: "What engineering problem do you want to explore?" },
  { key: "audience", title: "Target Audience", desc: "Who are you solving this problem for?" },
  { key: "constraints", title: "Constraints", desc: "What limitations or boundaries exist?" },
  { key: "approach", title: "Proposed Approach", desc: "How would you begin tackling this?" },
  { key: "skills", title: "Relevant Skills", desc: "What do you bring to the table?" },
  { key: "extras", title: "Final Details", desc: "Inspiration and society alignment" },
];

const SKILL_SUGGESTIONS = [
  "Python", "MATLAB", "Data Analysis", "CAD/SolidWorks",
  "Project Management", "Operations Research", "Statistics",
  "Technical Writing", "Public Speaking", "Excel/VBA",
  "Supply Chain", "Quality Control", "Ergonomics",
  "Machine Learning", "Sustainability", "3D Printing",
];

export default function NicheAuditPage() {
  const { user } = useAuth();
  const [audit, setAudit] = useState<NicheAudit | null>(null);
  const [societies, setSocieties] = useState<Society[]>([]);
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const [focusProblem, setFocusProblem] = useState("");
  const [targetAudience, setTargetAudience] = useState("");
  const [constraints, setConstraints] = useState("");
  const [proposedApproach, setProposedApproach] = useState("");
  const [relevantSkills, setRelevantSkills] = useState<string[]>([]);
  const [customSkill, setCustomSkill] = useState("");
  const [relatedSociety, setRelatedSociety] = useState("");
  const [inspirations, setInspirations] = useState("");

  const [editMode, setEditMode] = useState(false);
  const [phaseLocked, setPhaseLocked] = useState(false);
  const [currentPhase, setCurrentPhase] = useState<string>("stimulate");

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const populateForm = useCallback((a: NicheAudit) => {
    setFocusProblem(a.focusProblem);
    setTargetAudience(a.targetAudience);
    setConstraints(a.constraints);
    setProposedApproach(a.proposedApproach);
    setRelevantSkills(a.relevantSkills);
    setRelatedSociety(a.relatedSociety || "");
    setInspirations(a.inspirations || "");
  }, []);

  const fetchData = useCallback(async () => {
    try {
      const [auditData, societyData, profileData] = await Promise.allSettled([
        getMyNicheAudit(),
        listSocieties(),
        getMyIepodProfile(),
      ]);
      if (!mountedRef.current) return;
      if (auditData.status === "fulfilled" && auditData.value) {
        setAudit(auditData.value);
        populateForm(auditData.value);
      }
      if (societyData.status === "fulfilled") setSocieties(societyData.value);
      if (profileData.status === "fulfilled") {
        const phase = profileData.value.registration?.phase || "stimulate";
        setCurrentPhase(phase);
        setPhaseLocked(!(phase === "carve" || phase === "pitch"));
      }
    } catch {
      if (mountedRef.current) toast.error("Failed to load niche audit data");
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [populateForm]);

  useEffect(() => {
    if (user) void fetchData();
  }, [user, fetchData]);

  const isFormValid =
    focusProblem.trim().length > 0 &&
    targetAudience.trim().length > 0 &&
    constraints.trim().length > 0 &&
    proposedApproach.trim().length > 0;

  async function handleSubmit() {
    if (!isFormValid || submitting) return;
    setSubmitting(true);
    try {
      const data = {
        focusProblem: focusProblem.trim(),
        targetAudience: targetAudience.trim(),
        constraints: constraints.trim(),
        proposedApproach: proposedApproach.trim(),
        relevantSkills: relevantSkills.length > 0 ? relevantSkills : undefined,
        relatedSociety: relatedSociety || undefined,
        inspirations: inspirations.trim() || undefined,
      };
      if (audit) {
        const updated = await updateNicheAudit(data);
        setAudit(updated);
        setEditMode(false);
        toast.success("Niche audit updated");
      } else {
        const created = await createNicheAudit(data);
        setAudit(created);
        toast.success("Niche audit submitted! +20 points");
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSubmitting(false);
    }
  }

  function toggleSkill(skill: string) {
    if (relevantSkills.includes(skill)) {
      setRelevantSkills(relevantSkills.filter((s) => s !== skill));
    } else if (relevantSkills.length < 8) {
      setRelevantSkills([...relevantSkills, skill]);
    }
  }

  function addCustomSkill() {
    const trimmed = customSkill.trim();
    if (trimmed && !relevantSkills.includes(trimmed) && relevantSkills.length < 8) {
      setRelevantSkills([...relevantSkills, trimmed]);
      setCustomSkill("");
    }
  }

  if (loading) {
    return (
      <main id="main-content" className="min-h-screen bg-[#F2F2F2] flex flex-col items-center justify-center gap-4 p-6">
        <GearSpinner size={68} className="text-[#070707]" accentColor={SIGNAL.lavender} label="Loading niche audit" />
        <span className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-black/60">
          Loading Niche Audit…
        </span>
      </main>
    );
  }

  const isEditingExisting = Boolean(audit && editMode);

  return (
    <main id="main-content" className="min-h-screen bg-[#F2F2F2] text-[#070707]">
      {/* Compact obsidian hero */}
      <section className="relative bg-[#070707] text-white border-b-2 border-[#070707] overflow-x-clip">
        <HeroToroidalVortexCanvas variant="hero" />
        <FilmGrainOverlay opacity={0.48} />
        <LinedGrid dark withTicks />

        <div className="relative z-10 mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
          <Link
            href="/dashboard/iepod"
            className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-white/65 hover:text-white mb-5 transition-colors"
          >
            ← Back to IEPOD
          </Link>
          <div className="space-y-3">
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/45 block">
              IEPOD · Phase 2 · Carve Your Niche
            </span>
            <TextReveal
              as="h1"
              trigger="onAppear"
              duration={140}
              pause={0}
              delay={0}
              text={audit && !editMode ? "Your Niche Audit." : isEditingExisting ? "Edit Niche Audit." : "Niche Audit."}
              revealColor={SIGNAL.lavender}
              revealColor2="#FFFFFF"
              beforeColor="rgba(255,255,255,0.14)"
              afterColor="#FFFFFF"
              className="font-display font-normal tracking-[-0.035em] text-3xl sm:text-5xl leading-[1.05] text-white"
            />
            <p className="text-sm sm:text-base text-white/65 max-w-xl">
              Define the engineering problem you want to explore, who it serves, and how you plan to approach it.
            </p>
          </div>
        </div>
      </section>

      <div className="mx-auto w-full max-w-4xl min-h-[65vh] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
        {phaseLocked ? (
          <section className="bg-white border-2 border-[#070707] border-t-4 border-t-[#E0B434] p-8 text-center space-y-4">
            <span
              className="inline-block font-mono text-[10px] font-bold uppercase px-2.5 py-0.5"
              style={{ backgroundColor: SIGNAL.sunny, color: SIGNAL.obsidian }}
            >
              Locked
            </span>
            <h2 className="font-display font-bold text-2xl">Unlocks in Phase 2</h2>
            <p className="text-sm text-black/65 max-w-md mx-auto">
              Niche Audit opens in Carve Your Niche. Your current phase is{" "}
              <strong>{PHASE_LABELS[(currentPhase as "stimulate" | "carve" | "pitch") || "stimulate"]}</strong>.
            </p>
            <div className="pt-2">
              <Link href="/dashboard/iepod" className={`${TACTILE_DARK} px-6 py-2.5 font-mono text-xs font-bold uppercase`}>
                Back to IEPOD Hub
              </Link>
            </div>
          </section>
        ) : audit && !editMode ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span
                className="font-mono text-[10px] font-bold uppercase px-3 py-1"
                style={{ backgroundColor: SIGNAL.teal, color: SIGNAL.obsidian }}
              >
                Completed
              </span>
              <button
                onClick={() => setEditMode(true)}
                className={`${TACTILE_LIME} px-5 py-2 font-mono text-xs font-bold uppercase`}
              >
                Edit Audit
              </button>
            </div>

            <article className="bg-white border-2 border-[#070707] border-t-4 border-t-[#3EA898] p-6 space-y-2">
              <h3 className="font-mono text-[11px] font-bold uppercase text-black/50">Focus Problem</h3>
              <p className="text-sm text-[#070707] leading-relaxed whitespace-pre-wrap">{audit.focusProblem}</p>
            </article>

            <div className="grid md:grid-cols-2 gap-4">
              <article className="bg-white border-2 border-[#070707] border-t-4 border-t-[#E0B434] p-6 space-y-2">
                <h3 className="font-mono text-[11px] font-bold uppercase text-black/50">Target Audience</h3>
                <p className="text-sm text-[#070707] leading-relaxed whitespace-pre-wrap">{audit.targetAudience}</p>
              </article>
              <article className="bg-white border-2 border-[#070707] border-t-4 border-t-[#F02B42] p-6 space-y-2">
                <h3 className="font-mono text-[11px] font-bold uppercase text-black/50">Constraints</h3>
                <p className="text-sm text-[#070707] leading-relaxed whitespace-pre-wrap">{audit.constraints}</p>
              </article>
            </div>

            <article
              className="border-2 border-[#070707] p-6 space-y-2 text-white"
              style={{ backgroundColor: SIGNAL.lavender }}
            >
              <h3 className="font-mono text-[11px] font-bold uppercase opacity-85">Proposed Approach</h3>
              <p className="text-sm leading-relaxed whitespace-pre-wrap">{audit.proposedApproach}</p>
            </article>

            {audit.relevantSkills.length > 0 && (
              <article className="bg-white border-2 border-[#070707] border-t-4 border-t-[#84CC3D] p-6 space-y-3">
                <h3 className="font-mono text-[11px] font-bold uppercase text-black/50">Relevant Skills</h3>
                <div className="flex flex-wrap gap-2">
                  {audit.relevantSkills.map((s) => (
                    <span
                      key={s}
                      className="font-mono text-[11px] font-bold uppercase px-2.5 py-1 border border-[#070707]"
                      style={{ backgroundColor: `${SIGNAL.lime}33`, color: SIGNAL.obsidian }}
                    >
                      {s}
                    </span>
                  ))}
                </div>
              </article>
            )}

            {(audit.relatedSociety || audit.inspirations) && (
              <div className="grid md:grid-cols-2 gap-4">
                {audit.relatedSociety && (
                  <article className="bg-white border-2 border-[#070707] p-6 space-y-1.5">
                    <h3 className="font-mono text-[11px] font-bold uppercase text-black/50">Related Society</h3>
                    <p className="text-sm font-bold">{audit.relatedSociety}</p>
                  </article>
                )}
                {audit.inspirations && (
                  <article className="bg-white border-2 border-[#070707] p-6 space-y-1.5">
                    <h3 className="font-mono text-[11px] font-bold uppercase text-black/50">Inspirations</h3>
                    <p className="text-sm text-[#070707] whitespace-pre-wrap">{audit.inspirations}</p>
                  </article>
                )}
              </div>
            )}

            <p className="font-mono text-[10px] uppercase text-black/45 text-right">
              Last updated{" "}
              {new Date(audit.updatedAt).toLocaleDateString("en-GB", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Step progress strip */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              {STEPS.map((s, i) => {
                const active = i === step;
                const done = i < step;
                return (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => setStep(i)}
                    className="px-3 py-2 border-2 font-mono text-[10px] font-bold uppercase whitespace-nowrap shrink-0 transition-colors flex items-center gap-1.5"
                    style={{
                      backgroundColor: active
                        ? SIGNAL.obsidian
                        : done
                          ? SIGNAL.lime
                          : "#FFFFFF",
                      borderColor: SIGNAL.obsidian,
                      color: active ? "#FFFFFF" : SIGNAL.obsidian,
                    }}
                  >
                    <span>{done ? "✓" : `0${i + 1}`}</span>
                    <span className="hidden sm:inline">{s.title}</span>
                  </button>
                );
              })}
            </div>

            <section className="bg-white border-2 border-[#070707] border-t-4 border-t-[#8E74D1] p-6 sm:p-8 space-y-5">
              <div>
                <p className="font-mono text-[10px] font-bold uppercase text-black/45">
                  Step 0{step + 1} of 0{STEPS.length}
                </p>
                <h2 className="font-display font-bold text-2xl mt-0.5">{STEPS[step].title}</h2>
                <p className="text-sm text-black/60 mt-1">{STEPS[step].desc}</p>
              </div>

              {step === 0 && (
                <div>
                  <textarea
                    value={focusProblem}
                    onChange={(e) => setFocusProblem(e.target.value)}
                    rows={6}
                    maxLength={2000}
                    placeholder="Describe an industrial or systems engineering problem that interests you…"
                    className={`${INPUT_CLS} resize-none`}
                  />
                  <p className="font-mono text-[10px] text-black/45 mt-1.5">
                    {focusProblem.length}/2000 characters
                  </p>
                </div>
              )}

              {step === 1 && (
                <div>
                  <textarea
                    value={targetAudience}
                    onChange={(e) => setTargetAudience(e.target.value)}
                    rows={5}
                    maxLength={1000}
                    placeholder="Who benefits from solving this? Stakeholders, end users, communities…"
                    className={`${INPUT_CLS} resize-none`}
                  />
                  <p className="font-mono text-[10px] text-black/45 mt-1.5">
                    {targetAudience.length}/1000 characters
                  </p>
                </div>
              )}

              {step === 2 && (
                <div>
                  <textarea
                    value={constraints}
                    onChange={(e) => setConstraints(e.target.value)}
                    rows={5}
                    maxLength={1000}
                    placeholder="Budget, tech, time, regulation, or environmental boundaries…"
                    className={`${INPUT_CLS} resize-none`}
                  />
                  <p className="font-mono text-[10px] text-black/45 mt-1.5">
                    {constraints.length}/1000 characters
                  </p>
                </div>
              )}

              {step === 3 && (
                <div>
                  <textarea
                    value={proposedApproach}
                    onChange={(e) => setProposedApproach(e.target.value)}
                    rows={6}
                    maxLength={2000}
                    placeholder="Outline your methodology, tools, or starting experiments…"
                    className={`${INPUT_CLS} resize-none`}
                  />
                  <p className="font-mono text-[10px] text-black/45 mt-1.5">
                    {proposedApproach.length}/2000 characters
                  </p>
                </div>
              )}

              {step === 4 && (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-1.5">
                    {SKILL_SUGGESTIONS.map((skill) => {
                      const selected = relevantSkills.includes(skill);
                      return (
                        <button
                          key={skill}
                          type="button"
                          onClick={() => toggleSkill(skill)}
                          className="px-2.5 py-1.5 border-2 font-mono text-[10px] font-bold uppercase transition-colors"
                          style={{
                            backgroundColor: selected ? SIGNAL.lime : "#FFFFFF",
                            borderColor: selected ? SIGNAL.obsidian : "#D4D4D4",
                            color: SIGNAL.obsidian,
                          }}
                        >
                          {selected ? "✓ " : ""}
                          {skill}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-stretch gap-1">
                    <div className="nd-tactile nd-tactile-light nd-tactile-static nd-tactile-join-left flex-1 flex items-center px-3.5 py-2 focus-within:border-[#F02B42]">
                      <input
                        value={customSkill}
                        onChange={(e) => setCustomSkill(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            addCustomSkill();
                          }
                        }}
                        placeholder="Add custom skill…"
                        className="w-full bg-transparent text-sm font-medium text-[#070707] placeholder:text-black/40 focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={addCustomSkill}
                      disabled={!customSkill.trim()}
                      className={`${TACTILE_DARK} nd-tactile-join-right px-5 py-2 font-mono text-xs font-bold uppercase disabled:opacity-40`}
                    >
                      Add
                    </button>
                  </div>

                  {relevantSkills.length > 0 && (
                    <div className="space-y-2 pt-2">
                      <p className="font-mono text-[10px] uppercase text-black/50">
                        Selected ({relevantSkills.length}/8)
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {relevantSkills.map((s) => (
                          <span
                            key={s}
                            className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase px-2.5 py-1 border border-[#070707]"
                            style={{ backgroundColor: `${SIGNAL.lime}33` }}
                          >
                            {s}
                            <button
                              type="button"
                              onClick={() => setRelevantSkills(relevantSkills.filter((sk) => sk !== s))}
                              className="text-[#F02B42] font-bold"
                              aria-label={`Remove ${s}`}
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {step === 5 && (
                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor="related-society"
                      className="font-mono text-[11px] font-bold uppercase text-black/70 mb-1.5 block"
                    >
                      Related Society (optional)
                    </label>
                    <select
                      id="related-society"
                      aria-label="Related Society"
                      value={relatedSociety}
                      onChange={(e) => setRelatedSociety(e.target.value)}
                      className={INPUT_CLS}
                    >
                      <option value="">None</option>
                      {societies.map((s) => (
                        <option key={s._id} value={s.shortName}>
                          {s.name} ({s.shortName})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="font-mono text-[11px] font-bold uppercase text-black/70 mb-1.5 block">
                      Inspirations (optional)
                    </label>
                    <textarea
                      value={inspirations}
                      onChange={(e) => setInspirations(e.target.value)}
                      rows={4}
                      maxLength={1000}
                      placeholder="Papers, talks, or experiences that sparked your idea…"
                      className={`${INPUT_CLS} resize-none`}
                    />
                  </div>
                </div>
              )}

              {/* Bottom step actions */}
              <div className="flex items-center justify-between gap-3 pt-4 border-t border-black/10">
                <button
                  type="button"
                  onClick={() => {
                    if (step > 0) setStep(step - 1);
                    else if (isEditingExisting) setEditMode(false);
                  }}
                  disabled={step === 0 && !isEditingExisting}
                  className={`${TACTILE_LIGHT} px-5 py-2.5 font-mono text-xs font-bold uppercase disabled:opacity-40`}
                >
                  {step === 0 ? "Cancel" : "Previous"}
                </button>

                {step < STEPS.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setStep(step + 1)}
                    className={`${TACTILE_DARK} px-6 py-2.5 font-mono text-xs font-bold uppercase`}
                  >
                    Next →
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleSubmit()}
                    disabled={!isFormValid || submitting}
                    className={`${TACTILE_LIME} px-6 py-2.5 font-mono text-xs font-bold uppercase disabled:opacity-40`}
                  >
                    {submitting ? "Saving…" : isEditingExisting ? "Update Audit" : "Submit Audit"}
                  </button>
                )}
              </div>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
