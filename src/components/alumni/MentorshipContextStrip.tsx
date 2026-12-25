"use client";

import React, { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { getApiUrl } from "@/lib/api";

export interface MentorshipContextData {
  id: string;
  studentId?: string | null;
  studentName?: string | null;
  alumniId?: string | null;
  alumniName?: string | null;
  topic?: string | null;
  preferredFormat?: string | null;
  status: "pending" | "accepted" | "declined" | "cancelled" | "completed";
  responseNote?: string | null;
  meetingLink?: string | null;
  meetingNote?: string | null;
  meetingLinkUpdatedByName?: string | null;
  isMentor?: boolean;
}

interface MentorshipContextStripProps {
  peerId: string;
  onUpdated?: () => void;
}

export function MentorshipContextStrip({ peerId, onUpdated }: MentorshipContextStripProps) {
  const { getAccessToken } = useAuth();
  const [ctx, setCtx] = useState<MentorshipContextData | null>(null);
  const [editing, setEditing] = useState(false);
  const [linkInput, setLinkInput] = useState("");
  const [noteInput, setNoteInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [markingDone, setMarkingDone] = useState(false);

  const loadContext = useCallback(async () => {
    if (!peerId) {
      setCtx(null);
      return;
    }
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/alumni/mentorship-requests/with/${encodeURIComponent(peerId)}`), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        setCtx(null);
        return;
      }
      const data = await res.json();
      setCtx(data?.request ?? null);
    } catch {
      setCtx(null);
    }
  }, [peerId, getAccessToken]);

  useEffect(() => {
    loadContext();
    setEditing(false);
  }, [loadContext]);

  const handleSaveLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ctx || !linkInput.trim()) return;
    setSaving(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/alumni/mentorship-requests/${ctx.id}/meeting-link`), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          meetingLink: linkInput.trim(),
          meetingNote: noteInput.trim() || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.detail || "Could not save meeting link");
      toast.success("Meeting link shared in chat.");
      setEditing(false);
      await loadContext();
      onUpdated?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save link");
    } finally {
      setSaving(false);
    }
  };

  const handleCopyLink = async () => {
    if (!ctx?.meetingLink) return;
    try {
      await navigator.clipboard.writeText(ctx.meetingLink);
      toast.success("Meeting link copied.");
    } catch {
      toast.error("Could not copy link.");
    }
  };

  const handleMarkCompleted = async () => {
    if (!ctx) return;
    setMarkingDone(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/alumni/mentorship-requests/${ctx.id}`), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ status: "completed" }),
      });
      if (!res.ok) throw new Error("Failed");
      toast.success("Mentorship chat marked completed.");
      await loadContext();
      onUpdated?.();
    } catch {
      toast.error("Could not update status.");
    } finally {
      setMarkingDone(false);
    }
  };

  if (!ctx) return null;

  const isAccepted = ctx.status === "accepted";

  return (
    <div className="bg-[#0B0B0B] text-white border-b-2 border-[#070707] px-4 py-3 space-y-2.5 shrink-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span
            className="px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider shrink-0"
            style={{
              backgroundColor: isAccepted ? "#3EA898" : ctx.status === "completed" ? "#84CC3D" : "#E0B434",
              color: "#070707",
            }}
          >
            {ctx.status === "accepted" ? "Mentorship Active" : ctx.status === "completed" ? "Completed" : "Pending"}
          </span>
          {ctx.topic && (
            <span className="text-xs font-bold text-white truncate max-w-[260px]">
              {ctx.topic}
            </span>
          )}
          {ctx.preferredFormat && (
            <span className="font-mono text-[10px] text-white/50 uppercase">
              · {ctx.preferredFormat}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {ctx.meetingLink && (
            <>
              <a
                href={ctx.meetingLink}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 bg-[#F02B42] text-white font-mono text-[10px] font-bold uppercase hover:brightness-110 transition"
              >
                Join Call ↗
              </a>
              <button
                type="button"
                onClick={handleCopyLink}
                className="px-2 py-1 border border-white/25 text-white/80 font-mono text-[10px] font-bold uppercase hover:text-white hover:border-white transition"
              >
                Copy
              </button>
            </>
          )}
          {isAccepted && (
            <>
              <button
                type="button"
                onClick={() => {
                  setLinkInput(ctx.meetingLink || "");
                  setNoteInput(ctx.meetingNote || "");
                  setEditing((v) => !v);
                }}
                className="px-2.5 py-1 border border-white/25 text-white/85 font-mono text-[10px] font-bold uppercase hover:bg-white/10 transition"
              >
                {editing ? "Close" : ctx.meetingLink ? "Edit Link" : "+ Meeting Link"}
              </button>
              <button
                type="button"
                disabled={markingDone}
                onClick={handleMarkCompleted}
                className="px-2.5 py-1 border border-[#84CC3D]/60 text-[#84CC3D] font-mono text-[10px] font-bold uppercase hover:bg-[#84CC3D] hover:text-[#070707] transition disabled:opacity-45"
              >
                {markingDone ? "…" : "Done ✓"}
              </button>
            </>
          )}
        </div>
      </div>

      {ctx.meetingNote && !editing && (
        <p className="font-mono text-[10px] text-white/60">
          Schedule note: <span className="text-white/85">{ctx.meetingNote}</span>
          {ctx.meetingLinkUpdatedByName ? ` · updated by ${ctx.meetingLinkUpdatedByName}` : ""}
        </p>
      )}

      {editing && (
        <form onSubmit={handleSaveLink} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 pt-1">
          <input
            type="url"
            required
            value={linkInput}
            onChange={(e) => setLinkInput(e.target.value)}
            placeholder="https://meet.google.com/... or Zoom link"
            className="bg-[#161616] border border-white/25 px-3 py-1.5 text-xs text-white placeholder:text-white/35 focus:border-[#3EA898] focus:outline-none"
          />
          <input
            type="text"
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            placeholder="Agreed time note (optional)"
            className="bg-[#161616] border border-white/25 px-3 py-1.5 text-xs text-white placeholder:text-white/35 focus:border-[#3EA898] focus:outline-none"
          />
          <button
            type="submit"
            disabled={saving || !linkInput.trim()}
            className="px-4 py-1.5 bg-[#3EA898] text-[#070707] font-mono text-[10px] font-bold uppercase disabled:opacity-45"
          >
            {saving ? "Saving…" : "Share"}
          </button>
        </form>
      )}
    </div>
  );
}
