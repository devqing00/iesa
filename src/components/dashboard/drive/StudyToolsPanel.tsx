"use client";

import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { getApiUrl } from "@/lib/api";
import type { SharedErrataNote } from "@/lib/readerIntelligence";

type TabKey = "listen" | "errata";

interface StudyToolsPanelProps {
  open: boolean;
  fileId: string;
  fileName: string;
  page: number;
  authorName: string;
  extractCurrentPageText: () => Promise<string>;
  getCurrentPageCanvas: () => HTMLCanvasElement | null;
  onOcrComplete: (page: number, text: string) => void;
  ocrCache: Record<number, string>;
  errataList: SharedErrataNote[];
  onErrataListChange: (next: SharedErrataNote[]) => void;
  onClose: () => void;
}

const SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;

export default function StudyToolsPanel({
  open,
  fileId,
  page,
  authorName,
  extractCurrentPageText,
  getCurrentPageCanvas,
  onOcrComplete,
  ocrCache,
  errataList,
  onErrataListChange,
  onClose,
}: StudyToolsPanelProps) {
  const { getAccessToken } = useAuth();
  const [tab, setTab] = useState<TabKey>("listen");

  // Shared page text / OCR state (local Tesseract.js synced across classmates via MongoDB)
  const [pageText, setPageText] = useState("");
  const [ocrSource, setOcrSource] = useState<"tesseract" | "pdf" | null>(null);
  const [loadingText, setLoadingText] = useState(false);
  const [ocrRunning, setOcrRunning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);

  // Web Speech API TTS + deduplicated voice picker (preferring Natural / Enhanced English voices)
  const [ttsRate, setTtsRate] = useState<number>(1);
  const [ttsVoices, setTtsVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceUri, setSelectedVoiceUri] = useState<string>("");
  const [ttsState, setTtsState] = useState<"idle" | "speaking" | "paused">("idle");
  const ttsSupported = typeof window !== "undefined" && "speechSynthesis" in window;

  useEffect(() => {
    if (!ttsSupported) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      const english = list.filter((v) => v.lang.toLowerCase().startsWith("en"));
      const seen = new Set<string>();
      const unique = (english.length > 0 ? english : list).filter((v) => {
        if (seen.has(v.voiceURI)) return false;
        seen.add(v.voiceURI);
        return true;
      });
      const ordered = unique.sort((a, b) => {
        const aScore = /natural|online|enhanced|neural|google/i.test(a.name) ? 1 : 0;
        const bScore = /natural|online|enhanced|neural|google/i.test(b.name) ? 1 : 0;
        return bScore - aScore;
      });
      setTtsVoices(ordered.slice(0, 12));
      setSelectedVoiceUri((prev) => prev || ordered[0]?.voiceURI || "");
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, [ttsSupported]);

  // Opt-in Shared Course Corrections / Tips state (synced with MongoDB via parent)
  const [showCommunity, setShowCommunity] = useState(true);
  const [errataDraft, setErrataDraft] = useState("");
  const [errataKind, setErrataKind] = useState<SharedErrataNote["kind"]>("errata");
  const [savingErrata, setSavingErrata] = useState(false);

  // Stop speech when closing panel or switching page
  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [page, open]);

  const ensurePageText = async (): Promise<string> => {
    if (ocrCache[page]) {
      setPageText(ocrCache[page]);
      return ocrCache[page];
    }
    setLoadingText(true);
    try {
      const extracted = await extractCurrentPageText();
      setPageText(extracted);
      setOcrSource("pdf");
      return extracted;
    } finally {
      setLoadingText(false);
    }
  };

  const handleRunOcr = async () => {
    const canvas = getCurrentPageCanvas();
    if (!canvas) {
      toast.error("Wait for the page to render first.");
      return;
    }
    setOcrRunning(true);
    setOcrProgress(8);
    setPageText("");
    setOcrSource(null);
    try {
      const Tesseract = await import("tesseract.js");
      const result = await Tesseract.recognize(canvas, "eng", {
        logger: (m) => {
          if (typeof m.progress === "number") {
            setOcrProgress(Math.max(10, Math.round(m.progress * 100)));
          }
        },
      });
      const text = (result?.data?.text || "").trim();
      if (!text) {
        toast.warning("No readable text detected on this page.");
        return;
      }
      setPageText(text);
      setOcrSource("tesseract");
      onOcrComplete(page, text);
      toast.success(`Extracted ${text.split(/\s+/).length} words from page ${page}.`);
    } catch {
      toast.error("OCR failed on this device.");
    } finally {
      setOcrRunning(false);
      setOcrProgress(0);
    }
  };

  const speakWithBrowser = (text: string) => {
    if (!ttsSupported) {
      toast.error("Read Aloud is not supported in this browser.");
      return;
    }
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = ttsRate;
    const chosenVoice = ttsVoices.find((v) => v.voiceURI === selectedVoiceUri);
    if (chosenVoice) utterance.voice = chosenVoice;
    utterance.onend = () => setTtsState("idle");
    utterance.onerror = () => setTtsState("idle");
    synth.speak(utterance);
    setTtsState("speaking");
  };

  const handleSpeak = async () => {
    if (ttsState === "paused") {
      if (ttsSupported) window.speechSynthesis.resume();
      setTtsState("speaking");
      return;
    }
    const text = (pageText || (await ensurePageText())).trim();
    if (!text) {
      toast.warning("No text layer found on this page. Run OCR first.");
      return;
    }
    speakWithBrowser(text);
  };

  const handlePause = () => {
    if (ttsSupported) window.speechSynthesis.pause();
    setTtsState("paused");
  };

  const handleStop = () => {
    if (ttsSupported) window.speechSynthesis.cancel();
    setTtsState("idle");
  };

  const handleAddErrata = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = errataDraft.trim();
    if (!clean || savingErrata) return;
    setSavingErrata(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/drive/annotations/${encodeURIComponent(fileId)}/errata`), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ page, text: clean, kind: errataKind }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.item) {
          onErrataListChange([data.item, ...errataList]);
          setErrataDraft("");
          toast.success(`Shared note pinned to page ${page}`);
          return;
        }
      }
      // Fallback local save if offline
      const localItem: SharedErrataNote = {
        id: `local-${Date.now()}`,
        page,
        authorName,
        text: clean,
        kind: errataKind,
        createdAt: new Date().toISOString(),
        upvotes: 0,
      };
      onErrataListChange([localItem, ...errataList]);
      setErrataDraft("");
      toast.success(`Saved locally to page ${page} (will sync later)`);
    } catch {
      const localItem: SharedErrataNote = {
        id: `local-${Date.now()}`,
        page,
        authorName,
        text: clean,
        kind: errataKind,
        createdAt: new Date().toISOString(),
        upvotes: 0,
      };
      onErrataListChange([localItem, ...errataList]);
      setErrataDraft("");
    } finally {
      setSavingErrata(false);
    }
  };

  const handleUpvoteErrata = async (id: string) => {
    if (id.startsWith("local-")) {
      onErrataListChange(
        errataList.map((item) =>
          item.id === id ? { ...item, upvotes: item.upvotes + 1 } : item
        )
      );
      return;
    }
    try {
      const token = await getAccessToken();
      const res = await fetch(
        getApiUrl(`/api/v1/drive/annotations/${encodeURIComponent(fileId)}/errata/${encodeURIComponent(id)}/upvote`),
        {
          method: "POST",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }
      );
      if (res.ok) {
        const data = await res.json();
        onErrataListChange(
          errataList.map((item) =>
            item.id === id ? { ...item, upvotes: Number(data.upvotes ?? item.upvotes) } : item
          )
        );
      }
    } catch {
      // non-fatal
    }
  };

  if (!open) return null;

  const pageErrata = errataList.filter((item) => item.page === page);

  return (
    <aside
      data-lenis-prevent
      aria-label="Study Tools"
      className="fixed inset-y-0 right-0 sm:static sm:inset-auto w-[min(92vw,340px)] shrink-0 flex flex-col bg-[#0B0B0B] text-white border-l border-white/15 z-40 overscroll-contain"
    >
      {/* Header */}
      <div className="px-4 py-2.5 border-b border-white/15 flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white/85">
          Tools · Page {page}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close study tools"
          className="w-6 h-6 border border-white/15 text-white/65 hover:text-white hover:border-white flex items-center justify-center"
        >
          ×
        </button>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-2 border-b border-white/15 font-mono text-[10px] font-bold uppercase">
        {(
          [
            { key: "listen", label: "Audio / OCR", active: "bg-[#3EA898] text-[#070707]" },
            { key: "errata", label: `Tips${pageErrata.length > 0 ? ` (${pageErrata.length})` : ""}`, active: "bg-[#E0B434] text-[#070707]" },
          ] as const
        ).map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`py-2 transition-colors ${
              tab === t.key ? t.active : "text-white/55 hover:text-white"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-5">
        {tab === "listen" && (
          <>
            <div className="space-y-3 pb-4 border-b border-white/10">
              <div className="flex items-center justify-between">
                <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-white/75">
                  Read Aloud
                </p>
                <span className="font-mono text-[9px] text-white/40 uppercase">
                  {ttsSupported ? ttsState : "Off"}
                </span>
              </div>

              {ttsVoices.length > 0 && (
                <select
                  value={selectedVoiceUri}
                  onChange={(e) => setSelectedVoiceUri(e.target.value)}
                  aria-label="Choose voice"
                  className="w-full bg-[#141414] border border-white/15 px-2.5 py-1.5 text-[11px] text-white focus:outline-none focus:border-[#3EA898]"
                >
                  {ttsVoices.map((v, idx) => (
                    <option key={`${v.voiceURI}-${idx}`} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </select>
              )}

              <div className="flex gap-1">
                {SPEEDS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setTtsRate(s)}
                    className={`flex-1 py-1 font-mono text-[10px] font-bold border transition-colors ${
                      ttsRate === s
                        ? "bg-white/15 text-white border-white/50"
                        : "text-white/50 border-white/10 hover:border-white/30"
                    }`}
                  >
                    {s}×
                  </button>
                ))}
              </div>

              <div className="flex gap-2">
                {ttsState === "speaking" ? (
                  <button
                    type="button"
                    onClick={handlePause}
                    className="flex-1 py-2 bg-[#E0B434] text-[#070707] font-mono text-[10px] font-bold uppercase"
                  >
                    Pause
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleSpeak()}
                    disabled={!ttsSupported || loadingText}
                    className="flex-1 py-2 bg-[#84CC3D] text-[#070707] font-mono text-[10px] font-bold uppercase disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {ttsState === "paused" ? "Resume" : loadingText ? "Reading…" : "Play"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleStop}
                  disabled={ttsState === "idle"}
                  className="px-3 py-2 border border-white/20 text-white/80 font-mono text-[10px] font-bold uppercase disabled:opacity-30 disabled:cursor-not-allowed"
                >
                  Stop
                </button>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-white/75">
                  Scan Text (OCR)
                </p>
                <span className="font-mono text-[9px] text-white/40 uppercase">Shared</span>
              </div>

              <button
                type="button"
                onClick={() => void handleRunOcr()}
                disabled={ocrRunning}
                className="w-full py-2 bg-[#F02B42] text-white font-mono text-[10px] font-bold uppercase tracking-wider hover:bg-white hover:text-[#070707] transition-colors disabled:opacity-50"
              >
                {ocrRunning ? `Scanning… ${ocrProgress}%` : "Scan Page"}
              </button>
              {ocrRunning && (
                <div className="w-full h-1 bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-[#84CC3D] transition-[width] duration-150"
                    style={{ width: `${ocrProgress}%` }}
                  />
                </div>
              )}
              {(pageText || ocrCache[page]) && !ocrRunning && (
                <div className="space-y-1.5 pt-2 border-t border-white/10">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[9px] uppercase text-white/45">
                      {ocrSource === "tesseract"
                        ? "Tesseract"
                        : ocrSource === "pdf"
                          ? "PDF Layer"
                          : "Cached"}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(ocrCache[page] || pageText);
                        toast.success("Copied page text");
                      }}
                      className="font-mono text-[9px] uppercase text-[#84CC3D] hover:underline"
                    >
                      Copy
                    </button>
                  </div>
                  <p className="text-[11px] text-white/75 max-h-40 overflow-y-auto whitespace-pre-wrap leading-relaxed bg-[#0B0B0B] p-2 border border-white/10">
                    {(ocrCache[page] || pageText).slice(0, 1400)}
                  </p>
                </div>
              )}
            </div>
          </>
        )}

        {tab === "errata" && (
          <div className="space-y-3">
            <label className="flex items-center justify-between gap-2 text-xs text-white/75 border border-white/15 bg-[#141414] px-3 py-2 cursor-pointer">
              <span>Show class tips &amp; corrections</span>
              <input
                type="checkbox"
                checked={showCommunity}
                onChange={(e) => setShowCommunity(e.target.checked)}
                className="accent-[#E0B434]"
              />
            </label>

            <form onSubmit={handleAddErrata} className="space-y-2 border border-white/15 bg-[#141414] p-3">
              <div className="grid grid-cols-3 gap-1 font-mono text-[9px] font-bold uppercase">
                {(
                  [
                    { key: "errata", label: "Fix" },
                    { key: "tip", label: "Tip" },
                    { key: "formula", label: "Formula" },
                  ] as const
                ).map((k) => (
                  <button
                    key={k.key}
                    type="button"
                    onClick={() => setErrataKind(k.key)}
                    className={`py-1.5 border ${
                      errataKind === k.key
                        ? k.key === "errata"
                          ? "bg-[#F02B42] text-white border-[#F02B42]"
                          : k.key === "tip"
                            ? "bg-[#3EA898] text-[#070707] border-[#3EA898]"
                            : "bg-[#E0B434] text-[#070707] border-[#E0B434]"
                        : "bg-white/[0.04] text-white/60 border-white/15"
                    }`}
                  >
                    {k.label}
                  </button>
                ))}
              </div>
              <textarea
                value={errataDraft}
                onChange={(e) => setErrataDraft(e.target.value)}
                placeholder={`Spot a typo or helpful tip on page ${page}?`}
                rows={2}
                className="w-full bg-[#0B0B0B] border border-white/20 px-2.5 py-2 text-xs text-white placeholder:text-white/40 focus:outline-none focus:border-[#E0B434] resize-none"
              />
              <button
                type="submit"
                disabled={!errataDraft.trim() || savingErrata}
                className="w-full py-1.5 bg-[#E0B434] text-[#070707] font-mono text-[10px] font-bold uppercase tracking-wider disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {savingErrata ? "Pinning…" : `Pin to Page ${page}`}
              </button>
            </form>

            {showCommunity && (
              <div className="space-y-2">
                {pageErrata.length === 0 ? (
                  <p className="text-[11px] text-white/45 text-center py-4">
                    No tips or corrections on page {page} yet.
                  </p>
                ) : (
                  pageErrata.map((item) => (
                    <div
                      key={item.id}
                      className="border border-white/15 bg-[#141414] p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${
                            item.kind === "errata"
                              ? "bg-[#F02B42] text-white"
                              : item.kind === "tip"
                                ? "bg-[#3EA898] text-[#070707]"
                                : "bg-[#E0B434] text-[#070707]"
                          }`}
                        >
                          {item.kind === "errata" ? "Correction" : item.kind}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleUpvoteErrata(item.id)}
                          className="font-mono text-[10px] text-white/65 hover:text-[#84CC3D]"
                        >
                          ▲ {item.upvotes}
                        </button>
                      </div>
                      <p className="text-xs text-white/85 leading-relaxed">{item.text}</p>
                      <p className="font-mono text-[9px] text-white/40">{item.authorName}</p>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
