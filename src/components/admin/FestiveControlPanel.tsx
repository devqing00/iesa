"use client";

import { useCallback, useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { toast } from "sonner";
import { getApiUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useFestive } from "@/context/FestiveContext";
import {
  FESTIVE_PRESETS,
  getFestiveGreeting,
  resolveFestiveSeason,
  type FestiveIconKey,
  type FestiveOverrideConfig,
} from "@/lib/festive";
import { FestiveLogoTagBadge } from "@/components/ui/FestiveLogoTag";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { throwApiError, getErrorMessage } from "@/lib/adminApiError";
import { ADMIN_INPUT, ADMIN_LABEL, ADMIN_PANEL, ADMIN_SELECT } from "@/components/admin/AdminModal";
import { TACTILE_GHOST, TACTILE_SNOW } from "@/components/student/StudentPrimitives";

const ICON_OPTIONS: { value: FestiveIconKey; label: string }[] = [
  { value: "spark", label: "Spark" },
  { value: "star", label: "Star" },
  { value: "gear", label: "Gear (Engineering)" },
  { value: "crescent", label: "Crescent (Eid)" },
  { value: "flag", label: "Nigeria Flag" },
  { value: "crest", label: "Crest (UI / Convocation)" },
  { value: "pine", label: "Pine (Christmas)" },
  { value: "cross", label: "Cross (Easter)" },
  { value: "heart", label: "Heart (Valentine's)" },
];

export function FestiveControlPanel() {
  const { getAccessToken } = useAuth();
  const { refresh } = useFestive();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<FestiveOverrideConfig>({
    mode: "auto",
    presetId: "eid_fitr",
    customLabel: "",
    customGreeting: "",
    customWish: "",
    customAccent: "#E0B434",
    customIcon: "spark",
    confetti: false,
    showInEmails: true,
  });

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(getApiUrl("/api/v1/settings/festive"), { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { config?: FestiveOverrideConfig };
      if (data.config) {
        setForm({
          mode: data.config.mode || "auto",
          presetId: data.config.presetId || "eid_fitr",
          customLabel: data.config.customLabel || "",
          customGreeting: data.config.customGreeting || "",
          customWish: data.config.customWish || "",
          customAccent: data.config.customAccent || "#E0B434",
          customIcon: data.config.customIcon || "spark",
          confetti: Boolean(data.config.confetti),
          showInEmails: data.config.showInEmails !== false,
        });
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const previewSeason = resolveFestiveSeason(form);

  const handleSave = async () => {
    setSaving(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/settings/festive"), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(form),
      });
      if (!res.ok) await throwApiError(res, "update festive settings");
      await refresh();
      toast.success("Festive theme updated across all portals");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to update festive settings"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className={`${ADMIN_PANEL} space-y-4`}>
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-dashed border-white/15">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#E0B434]" />
          <h2 className="font-display font-medium text-lg text-white">Festive &amp; Seasonal Control</h2>
        </div>
        <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-white/45">
          All Portals + Emails (Non-Receipt)
        </span>
      </div>

      {loading ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-white/50">
          <GearSpinner size={16} tone="light" label="Loading festive settings" />
          <span>Loading seasonal config...</span>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Live Preview Strip */}
          <div className="bg-[#0B0B0E] border border-white/12 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="font-display text-lg font-semibold tracking-[-0.04em] text-white">
                  iesaui<sup className="text-[10px]">®</sup>
                </span>
                {previewSeason ? (
                  <FestiveLogoTagBadge season={previewSeason} variant="dark" />
                ) : (
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-white/35">
                    No active stamp
                  </span>
                )}
              </div>
              <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-white/40">
                Live Preview
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-2 border-t border-white/[0.08] text-xs">
              {[
                {
                  label: "Student",
                  text: getFestiveGreeting({
                    audience: "student",
                    name: "Alexander",
                    fallbackGreeting: "Good morning",
                    season: previewSeason,
                  }),
                },
                {
                  label: "Admin",
                  text: getFestiveGreeting({
                    audience: "admin",
                    roleTitle: "Super Admin",
                    fallbackGreeting: "Good morning",
                    season: previewSeason,
                  }),
                },
                {
                  label: "Alumni",
                  text: getFestiveGreeting({
                    audience: "alumni",
                    name: "Engr. Alexander",
                    fallbackGreeting: "Welcome back",
                    season: previewSeason,
                  }),
                },
              ].map((item) => (
                <div key={item.label} className="bg-[#121215] border border-white/[0.08] px-3 py-2">
                  <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-white/40">
                    {item.label}
                  </p>
                  <p className="text-white/90 mt-0.5 truncate">{item.text}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Mode Selector */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(
              [
                { id: "auto", label: "Auto Calendar" },
                { id: "preset", label: "Preset Override" },
                { id: "custom", label: "Custom Season" },
                { id: "off", label: "Off" },
              ] as const
            ).map((opt) => {
              const active = form.mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, mode: opt.id }))}
                  className={`px-3 py-2 border font-mono text-[10px] font-bold uppercase tracking-[0.1em] cursor-pointer transition-colors ${
                    active
                      ? "bg-white text-[#070707] border-white"
                      : "bg-[#0B0B0E] text-white/60 border-white/12 hover:text-white"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Preset Picker */}
          {form.mode === "preset" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className={ADMIN_LABEL}>Select Preset (Shifts Eid / Campus Seasons)</label>
                <select
                  value={form.presetId || "eid_fitr"}
                  onChange={(e) => setForm((prev) => ({ ...prev, presetId: e.target.value }))}
                  className={ADMIN_SELECT}
                >
                  <optgroup label="Calendar Holidays">
                    {FESTIVE_PRESETS.filter((p) => p.group === "Calendar").map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </optgroup>
                  <optgroup label="Department Seasons">
                    {FESTIVE_PRESETS.filter((p) => p.group === "Department").map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </optgroup>
                </select>
              </div>
              <label className="flex items-center gap-2.5 self-end p-3 bg-[#0B0B0E] border border-white/12 text-xs text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form.confetti)}
                  onChange={(e) => setForm((prev) => ({ ...prev, confetti: e.target.checked }))}
                  className="h-4 w-4 accent-[#E0B434] cursor-pointer"
                />
                <span>Enable one-time celebration confetti</span>
              </label>
            </div>
          )}

          {/* Custom Season Inputs */}
          {form.mode === "custom" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              <div>
                <label className={ADMIN_LABEL}>Stamp Label (max 24 chars)</label>
                <input
                  type="text"
                  maxLength={24}
                  value={form.customLabel || ""}
                  onChange={(e) => setForm((prev) => ({ ...prev, customLabel: e.target.value }))}
                  placeholder="e.g. IEPOD '27"
                  className={ADMIN_INPUT}
                />
              </div>
              <div>
                <label className={ADMIN_LABEL}>Greeting Prefix</label>
                <input
                  type="text"
                  maxLength={80}
                  value={form.customGreeting || ""}
                  onChange={(e) => setForm((prev) => ({ ...prev, customGreeting: e.target.value }))}
                  placeholder="e.g. Welcome to IEPOD Week"
                  className={ADMIN_INPUT}
                />
              </div>
              <div>
                <label className={ADMIN_LABEL}>Hover Tooltip Wish</label>
                <input
                  type="text"
                  maxLength={140}
                  value={form.customWish || ""}
                  onChange={(e) => setForm((prev) => ({ ...prev, customWish: e.target.value }))}
                  placeholder="e.g. IEPOD Summit 2027 is live!"
                  className={ADMIN_INPUT}
                />
              </div>
              <div>
                <label className={ADMIN_LABEL}>Icon</label>
                <select
                  value={String(form.customIcon || "spark")}
                  onChange={(e) => setForm((prev) => ({ ...prev, customIcon: e.target.value }))}
                  className={ADMIN_SELECT}
                >
                  {ICON_OPTIONS.map((i) => (
                    <option key={i.value} value={i.value}>{i.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={ADMIN_LABEL}>Accent Color (Hex)</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={/^#[0-9a-fA-F]{6}$/.test(form.customAccent || "") ? form.customAccent || "#E0B434" : "#E0B434"}
                    onChange={(e) => setForm((prev) => ({ ...prev, customAccent: e.target.value.toUpperCase() }))}
                    className="h-10 w-12 bg-transparent border border-white/15 cursor-pointer"
                  />
                  <input
                    type="text"
                    value={form.customAccent || "#E0B434"}
                    onChange={(e) => setForm((prev) => ({ ...prev, customAccent: e.target.value }))}
                    className={ADMIN_INPUT}
                  />
                </div>
              </div>
              <label className="flex items-center gap-2.5 self-end p-3 bg-[#0B0B0E] border border-white/12 text-xs text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form.confetti)}
                  onChange={(e) => setForm((prev) => ({ ...prev, confetti: e.target.checked }))}
                  className="h-4 w-4 accent-[#E0B434] cursor-pointer"
                />
                <span>Fire one-time confetti</span>
              </label>
            </div>
          )}

          {/* Email Toggle & Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.08]">
            <label className="flex items-center gap-2.5 text-xs text-white/80 cursor-pointer">
              <input
                type="checkbox"
                checked={form.showInEmails !== false}
                onChange={(e) => setForm((prev) => ({ ...prev, showInEmails: e.target.checked }))}
                className="h-4 w-4 accent-[#84CC3D] cursor-pointer"
              />
              <span>Show seasonal stamp in non-receipt outbound emails</span>
            </label>

            <div className="flex items-center gap-[6px]">
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({ ...prev, mode: "auto", confetti: false }))
                }
                disabled={saving}
                className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.12em] disabled:opacity-45 cursor-pointer`}
              >
                Reset Auto
              </button>
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={saving}
                className={`${TACTILE_SNOW} nd-tactile-join-right px-5 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.12em] disabled:opacity-45 cursor-pointer`}
              >
                {saving ? "Saving..." : "Save Festive Mode"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
