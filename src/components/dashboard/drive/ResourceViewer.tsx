"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import { toast } from "sonner";
import {
  type FileMetaResponse,
  type FilePageNote,
  type ViewerTelemetryPayload,
  getDriveStreamUrl,
  getDrivePdfExportUrl,
  saveDriveProgress,
  saveDriveViewerTelemetry,
  upsertDrivePageNote,
  formatFileSize,
  getFileTypeColor,
  getFileTypeLabel,
} from "@/lib/api/drive";
import { useAuth } from "@/context/AuthContext";
import { getApiUrl } from "@/lib/api";
import { useScrollLock } from "@/hooks/useScrollLock";
import { getCachedFile, cacheFile, evictCachedFile } from "@/lib/driveCache";
import LatexNotePreview from "@/components/dashboard/drive/LatexNotePreview";
import HighlightOverlay from "@/components/dashboard/drive/HighlightOverlay";
import StudyToolsPanel from "@/components/dashboard/drive/StudyToolsPanel";
import type { SharedErrataNote, StudyHighlight } from "@/lib/readerIntelligence";

// Configure PDF.js worker
pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url
).toString();

// ── Icons ──────────────────────────────────────────────────

function BackIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5 3 12m0 0 7.5-7.5M3 12h18" />
    </svg>
  );
}

function ExternalLinkIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 6H5.25A2.25 2.25 0 0 0 3 8.25v10.5A2.25 2.25 0 0 0 5.25 21h10.5A2.25 2.25 0 0 0 18 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />
    </svg>
  );
}

function EllipsisVerticalIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="currentColor">
      <path fillRule="evenodd" d="M10.5 6a1.5 1.5 0 1 1 3 0 1.5 1.5 0 0 1-3 0Zm0 6a1.5 1.5 0 1 1 3 0 1.5 1.5 0 0 1-3 0Zm0 6a1.5 1.5 0 1 1 3 0 1.5 1.5 0 0 1-3 0Z" clipRule="evenodd" />
    </svg>
  );
}

function ChevronLeftIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" />
    </svg>
  );
}

function ChevronRightIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
    </svg>
  );
}

function ZoomInIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607ZM10.5 7.5v6m3-3h-6" />
    </svg>
  );
}

function ZoomOutIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607ZM13.5 10.5h-6" />
    </svg>
  );
}

function TrashIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="currentColor">
      <path fillRule="evenodd" d="M16.5 4.478v.227a48.816 48.816 0 0 1 3.878.512.75.75 0 1 1-.256 1.478l-.209-.035-1.005 13.07a3 3 0 0 1-2.991 2.77H8.084a3 3 0 0 1-2.991-2.77L4.087 6.66l-.209.035a.75.75 0 0 1-.256-1.478A48.567 48.567 0 0 1 7.5 4.705v-.227c0-1.564 1.213-2.9 2.816-2.951a52.662 52.662 0 0 1 3.369 0c1.603.051 2.815 1.387 2.815 2.951Zm-6.136-1.452a51.196 51.196 0 0 1 3.273 0C14.39 3.05 15 3.684 15 4.478v.113a49.488 49.488 0 0 0-6 0v-.113c0-.794.609-1.428 1.364-1.452Zm-.355 5.945a.75.75 0 1 0-1.5.058l.347 9a.75.75 0 1 0 1.499-.058l-.346-9Zm5.48.058a.75.75 0 1 0-1.498-.058l-.347 9a.75.75 0 0 0 1.5.058l.345-9Z" clipRule="evenodd" />
    </svg>
  );
}

function NoteIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487a2.1 2.1 0 0 1 2.97 2.97L9.525 17.763a4.5 4.5 0 0 1-1.9 1.12l-2.63.73a.75.75 0 0 1-.924-.924l.73-2.63a4.5 4.5 0 0 1 1.12-1.9L16.862 4.487Zm-1.258 1.258 2.97 2.97" />
    </svg>
  );
}

function ProgressLoader({
  title,
  subtitle,
  progress,
  className = "",
  tone = "dark",
}: {
  title: string;
  subtitle?: string;
  progress: number;
  className?: string;
  tone?: "dark" | "light";
}) {
  const safeProgress = Math.max(0, Math.min(100, Math.round(progress)));
  const titleClass = tone === "dark" ? "text-white" : "text-[#070707]";
  const subtitleClass = tone === "dark" ? "text-white/55" : "text-black/55";
  const trackClass = tone === "dark" ? "bg-white/10" : "bg-black/10";
  const fillClass = tone === "dark" ? "bg-[#84CC3D]" : "bg-[#F02B42]";
  const percentClass = tone === "dark" ? "text-[#84CC3D]" : "text-[#F02B42]";
  return (
    <div className={`text-center w-full max-w-xs space-y-2.5 ${className}`}>
      <p className={`font-display text-sm font-bold ${titleClass}`}>{title}</p>
      {subtitle && <p className={`font-mono text-[10px] uppercase tracking-[0.14em] ${subtitleClass}`}>{subtitle}</p>}
      <div
        role="progressbar"
        aria-valuenow={safeProgress}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${safeProgress}% loaded`}
        className={`w-full h-1.5 overflow-hidden ${trackClass}`}
      >
        <div
          className={`h-full transition-[width] duration-200 ${fillClass}`}
          style={{ width: `${safeProgress}%` }}
        />
      </div>
      <p className={`font-mono text-[10px] font-bold tracking-wider ${percentClass}`}>{safeProgress}%</p>
    </div>
  );
}

// ── PDF Viewer (react-pdf based — real page tracking) ───────

interface PDFViewerProps {
  fileId: string;
  meta: FileMetaResponse;
  token: string | null;
  onProgressUpdate: (page: number, total: number) => void;
  onTelemetry: (event: Omit<ViewerTelemetryPayload, "fileId" | "fileName" | "fileMimeType">) => void;
}

type CacheStatus = "checking" | "cached" | "downloading" | "ready";

function PDFViewer({ fileId, meta, token, onProgressUpdate, onTelemetry }: PDFViewerProps) {
  const { getAccessToken } = useAuth();
  const WINDOW_RADIUS = 2;
  const KEEP_RADIUS = 6;
  const initialPage = meta.progress?.currentPage || 1;
  const [currentPage, setCurrentPage] = useState(meta.progress?.currentPage || 1);
  const [totalPages, setTotalPages] = useState(meta.progress?.totalPages || 0);
  const [zoom, setZoom] = useState(1);
  const [fitMode, setFitMode] = useState<"width" | "actual">("width");
  const [pageWidth, setPageWidth] = useState(0);
  const [renderedPages, setRenderedPages] = useState<Set<number>>(new Set([Math.max(1, initialPage)]));
  const [isLowMemoryDevice, setIsLowMemoryDevice] = useState(false);
  const [effectiveDpr, setEffectiveDpr] = useState(1.5);
  const [pdfLoading, setPdfLoading] = useState(true);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [cacheStatus, setCacheStatus] = useState<CacheStatus>("checking");
  const [loadingProgress, setLoadingProgress] = useState(8);
  const [pageRatios, setPageRatios] = useState<Record<number, number>>({});
  const [readingMode, setReadingMode] = useState<"normal" | "sepia" | "invert">("normal");
  const [spreadMode, setSpreadMode] = useState<"single" | "double">("single");
  const [errataList, setErrataList] = useState<SharedErrataNote[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<"pages" | "pins">("pages");
  const [pinnedPages, setPinnedPages] = useState<number[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem(`iesaui_pdf_pins_${fileId}`);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((n): n is number => typeof n === "number") : [];
    } catch {
      return [];
    }
  });
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchMatches, setSearchMatches] = useState<Array<{ page: number; count: number }>>([]);
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [viewMenuOpen, setViewMenuOpen] = useState(false);
  const [highlightMode, setHighlightMode] = useState(false);
  const [highlightColor, setHighlightColor] = useState<StudyHighlight["color"]>("#E0B434");
  const [highlights, setHighlights] = useState<StudyHighlight[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem(`iesaui_highlights_${fileId}`);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [ocrCache, setOcrCache] = useState<Record<number, string>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = window.localStorage.getItem(`iesaui_ocr_${fileId}`);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  });
  const findInputRef = useRef<HTMLInputElement>(null);
  const { userProfile } = useAuth();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pdfDocRef = useRef<any>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  // Refs for scroll-on-resume logic — must not be reactive state
  const initialPageRef = useRef(initialPage);
  const scrolledToInitialRef = useRef(initialPage <= 1); // no scroll needed if already at p1
  const currentPageRef = useRef(currentPage);
  const zoomRef = useRef(zoom);
  const urlToRevokeRef = useRef<string | null>(null);
  const hasRetriedAfterEmptyRef = useRef(false);
  const loadStartedAtRef = useRef<number>(0);
  const peakRenderedPagesRef = useRef(1);
  const didLoadRef = useRef(false);
  const pinchStateRef = useRef<{
    startDistance: number;
    startZoom: number;
  } | null>(null);
  const panStateRef = useRef<{
    startX: number;
    startY: number;
    startScrollLeft: number;
    startScrollTop: number;
  } | null>(null);
  useEffect(() => { currentPageRef.current = currentPage; }, [currentPage]);
  useEffect(() => { zoomRef.current = zoom; }, [zoom]);

  useEffect(() => {
    loadStartedAtRef.current = typeof performance !== "undefined" ? performance.now() : Date.now();
    peakRenderedPagesRef.current = 1;
    didLoadRef.current = false;
  }, [fileId]);

  useEffect(() => {
    if (renderedPages.size > peakRenderedPagesRef.current) {
      peakRenderedPagesRef.current = renderedPages.size;
    }
  }, [renderedPages]);

  const maxZoom = isLowMemoryDevice ? 2 : 3;
  const minZoom = isLowMemoryDevice ? 0.5 : 0.25;
  const showDetailedLayers = !isLowMemoryDevice && totalPages <= 120 && zoom <= 1.5;

  const pdfOptions = useMemo(
    () => ({
      disableAutoFetch: isLowMemoryDevice,
      disableStream: false,
      useSystemFonts: true,
    }),
    [isLowMemoryDevice]
  );

  const updateRenderedWindow = useCallback((centerPage: number) => {
    if (totalPages <= 0) return;

    setRenderedPages((prev) => {
      const next = new Set<number>();
      const start = Math.max(1, centerPage - WINDOW_RADIUS);
      const end = Math.min(totalPages, centerPage + WINDOW_RADIUS);

      for (let page = start; page <= end; page += 1) {
        next.add(page);
      }

      for (const page of prev) {
        if (Math.abs(page - centerPage) <= KEEP_RADIUS) {
          next.add(page);
        }
      }

      return next;
    });
  }, [totalPages, WINDOW_RADIUS, KEEP_RADIUS]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const updateDeviceMode = () => {
      const mobileViewport = window.matchMedia("(max-width: 900px)").matches;
      const reportedMemory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
      const lowMemory = typeof reportedMemory === "number" && reportedMemory <= 4;
      const dpr = window.devicePixelRatio || 1;

      setIsLowMemoryDevice(mobileViewport || lowMemory);
      setEffectiveDpr(mobileViewport || lowMemory ? Math.min(dpr, 1.25) : Math.min(dpr, 2));
    };

    updateDeviceMode();
    window.addEventListener("resize", updateDeviceMode);
    return () => window.removeEventListener("resize", updateDeviceMode);
  }, []);

  const streamUrl = getDriveStreamUrl(fileId);
  const streamSrc = `${streamUrl}${token ? `?token=${encodeURIComponent(token)}` : ""}`;

  // Cache-aware file loader:
  // 1. Check IndexedDB — if HIT, create object URL immediately (instant load)
  // 2. If MISS, stream with auth token directly for faster first paint
  useEffect(() => {
    let cancelled = false;
    hasRetriedAfterEmptyRef.current = false;

    (async () => {
      // 1 — try cache
      const cached = await getCachedFile(fileId);
      if (cached && !cancelled) {
        if (cached.size === 0) {
          await evictCachedFile(fileId);
        } else {
          const url = URL.createObjectURL(cached);
          urlToRevokeRef.current = url;
          setPdfUrl(url);
          setCacheStatus("cached");
          return;
        }
      }

      if (cancelled) return;

      // 2 — stream immediately (faster first paint), skip blocking full-blob download
      setCacheStatus("ready");
      try {
        const authToken = token || await getAccessToken();
        if (cancelled) return;
        setPdfUrl(`${streamUrl}${authToken ? `?token=${encodeURIComponent(authToken)}` : ""}`);
      } catch {
        if (!cancelled) {
          setPdfLoading(false);
          setPdfError("Failed to load PDF. Check your connection or open in Google Drive.");
          setCacheStatus("ready");
        }
      }
    })();

    return () => {
      cancelled = true;
      if (urlToRevokeRef.current) {
        URL.revokeObjectURL(urlToRevokeRef.current);
        urlToRevokeRef.current = null;
      }
    };
  }, [fileId, streamUrl, streamSrc, token, getAccessToken]);

  useEffect(() => {
    if (!pdfLoading) return;

    const target =
      cacheStatus === "checking" ? 35 : cacheStatus === "downloading" ? 70 : 92;

    const timer = window.setInterval(() => {
      setLoadingProgress((prev) => {
        if (prev >= target) return prev;
        const step = target <= 40 ? 3 : target <= 75 ? 2 : 1;
        return Math.min(target, prev + step);
      });
    }, 180);

    return () => window.clearInterval(timer);
  }, [cacheStatus, pdfLoading]);

  const fetchPdfBlobFallback = useCallback(async (): Promise<boolean> => {
    try {
      const accessToken = token || await getAccessToken();
      const res = await fetch(streamUrl, {
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
        credentials: "include",
        cache: "no-store",
      });
      if (!res.ok) return false;
      const blob = await res.blob();
      if (!blob || blob.size === 0) return false;
      await cacheFile(fileId, blob, meta.name, meta.mimeType || "application/pdf");
      if (urlToRevokeRef.current) {
        URL.revokeObjectURL(urlToRevokeRef.current);
      }
      const blobUrl = URL.createObjectURL(blob);
      urlToRevokeRef.current = blobUrl;
      setPdfUrl(blobUrl);
      setPdfLoading(true);
      setPdfError(null);
      setCacheStatus("cached");
      return true;
    } catch {
      return false;
    }
  }, [fileId, getAccessToken, meta.mimeType, meta.name, streamUrl, token]);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const handleDocumentLoadSuccess = useCallback((pdfProxy: any) => {
    const numPages = Number(pdfProxy?.numPages || 0);
    pdfDocRef.current = pdfProxy;
    setLoadingProgress(100);
    setTotalPages(numPages);
    setPdfLoading(false);
    setPdfError(null);
    const startPage = initialPageRef.current;
    const firstWindowStart = Math.max(1, startPage - WINDOW_RADIUS);
    const firstWindowEnd = Math.min(numPages, startPage + WINDOW_RADIUS);
    setRenderedPages(() => {
      const next = new Set<number>();
      for (let page = firstWindowStart; page <= firstWindowEnd; page += 1) {
        next.add(page);
      }
      return next;
    });
    onProgressUpdate(startPage, numPages);
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    didLoadRef.current = true;
    onTelemetry({
      eventType: "loaded",
      totalPages: numPages,
      currentPage: startPage,
      renderedPagesCount: firstWindowEnd - firstWindowStart + 1,
      peakRenderedPages: Math.max(peakRenderedPagesRef.current, firstWindowEnd - firstWindowStart + 1),
      zoom,
      devicePixelRatio: effectiveDpr,
      lowMemoryMode: isLowMemoryDevice,
      cacheStatus,
      loadDurationMs: Math.max(0, Math.round(now - loadStartedAtRef.current)),
    });
    // Scroll to the saved page after the page divs are in the DOM
    if (startPage > 1) {
      setTimeout(() => {
        const el = pageRefs.current.get(startPage);
        if (el) {
          el.scrollIntoView({ behavior: "auto", block: "start" });
        }
        scrolledToInitialRef.current = true;
      }, 150);
    } else {
      scrolledToInitialRef.current = true;
    }
  }, [onProgressUpdate, WINDOW_RADIUS, onTelemetry, zoom, effectiveDpr, isLowMemoryDevice, cacheStatus]);

  const handleDocumentLoadError = useCallback((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err || "");
    const isEmptyPdf = message.toLowerCase().includes("empty") || message.toLowerCase().includes("zerobytes") || message.toLowerCase().includes("zero bytes");

    if (isEmptyPdf && !hasRetriedAfterEmptyRef.current) {
      hasRetriedAfterEmptyRef.current = true;
      setPdfLoading(true);
      setPdfError(null);
      setCacheStatus("downloading");
      void (async () => {
        await evictCachedFile(fileId);
        const recovered = await fetchPdfBlobFallback();
        if (!recovered) {
          setPdfLoading(false);
          setPdfError("Failed to load PDF. The file appears empty right now. Please retry.");
          setCacheStatus("ready");
        }
      })();
      return;
    }

    setPdfLoading(false);
    setPdfError("Failed to load PDF. The file may be too large or inaccessible.");
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    onTelemetry({
      eventType: "error",
      currentPage: currentPageRef.current,
      renderedPagesCount: renderedPages.size,
      peakRenderedPages: peakRenderedPagesRef.current,
      zoom,
      devicePixelRatio: effectiveDpr,
      lowMemoryMode: isLowMemoryDevice,
      cacheStatus,
      loadDurationMs: Math.max(0, Math.round(now - loadStartedAtRef.current)),
      errorMessage: message.slice(0, 240),
    });
  }, [fetchPdfBlobFallback, fileId, onTelemetry, renderedPages.size, zoom, effectiveDpr, isLowMemoryDevice, cacheStatus]);

  useEffect(() => {
    return () => {
      if (!didLoadRef.current && !pdfError) return;
      const now = typeof performance !== "undefined" ? performance.now() : Date.now();
      onTelemetry({
        eventType: "session_end",
        totalPages,
        currentPage: currentPageRef.current,
        renderedPagesCount: renderedPages.size,
        peakRenderedPages: peakRenderedPagesRef.current,
        zoom,
        devicePixelRatio: effectiveDpr,
        lowMemoryMode: isLowMemoryDevice,
        cacheStatus,
        loadDurationMs: Math.max(0, Math.round(now - loadStartedAtRef.current)),
      });
    };
  }, [onTelemetry, totalPages, renderedPages.size, zoom, effectiveDpr, isLowMemoryDevice, cacheStatus, pdfError]);

  // Navigate to a specific page by scrolling to it
  const goToPage = useCallback((page: number) => {
    const p = Math.max(1, Math.min(page, totalPages || 1));
    setCurrentPage(p);
    currentPageRef.current = p;
    updateRenderedWindow(p);
    if (totalPages > 0) onProgressUpdate(p, totalPages);
    const el = pageRefs.current.get(p);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [totalPages, onProgressUpdate, updateRenderedWindow]);

  const resolveCurrentPageFromScroll = useCallback(() => {
    if (totalPages === 0 || !containerRef.current || !scrolledToInitialRef.current) return;
    const container = containerRef.current;
    const mountedPages = Array.from(pageRefs.current.entries())
      .sort((a, b) => a[0] - b[0]);
    if (mountedPages.length === 0) return;

    const target = container.scrollTop + container.clientHeight * 0.35;
    let bestPage = mountedPages[0][0];

    for (const [pageNum, el] of mountedPages) {
      if (el.offsetTop <= target) {
        bestPage = pageNum;
      } else {
        break;
      }
    }

    if (bestPage !== currentPageRef.current) {
      currentPageRef.current = bestPage;
      setCurrentPage(bestPage);
      onProgressUpdate(bestPage, totalPages);
    }
  }, [onProgressUpdate, totalPages]);

  // Track current page via scroll using measured page offsets (robust to rerenders/zoom).
  useEffect(() => {
    if (totalPages === 0 || !containerRef.current) return;
    const container = containerRef.current;

    let rafId: number | null = null;

    const handleScroll = () => {
      if (!scrolledToInitialRef.current) return;
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        resolveCurrentPageFromScroll();
      });
    };

    const initTimer = setTimeout(resolveCurrentPageFromScroll, 250);
    container.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      container.removeEventListener("scroll", handleScroll);
      clearTimeout(initTimer);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [totalPages, resolveCurrentPageFromScroll]);

  // Re-evaluate page indicator after zoom/layout changes.
  useEffect(() => {
    if (totalPages === 0) return;
    const timer = setTimeout(resolveCurrentPageFromScroll, 350);
    return () => clearTimeout(timer);
  }, [zoom, totalPages, resolveCurrentPageFromScroll]);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      updateRenderedWindow(currentPage);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [currentPage, totalPages, updateRenderedWindow]);

  const togglePinPage = useCallback((pageNum: number) => {
    setPinnedPages((prev) => {
      const next = prev.includes(pageNum)
        ? prev.filter((p) => p !== pageNum)
        : [...prev, pageNum].sort((a, b) => a - b);
      try {
        window.localStorage.setItem(`iesaui_pdf_pins_${fileId}`, JSON.stringify(next));
      } catch {
        // non-fatal
      }
      return next;
    });
  }, [fileId]);

  // Cross-device MongoDB sync: hydrate highlights, shared OCR text, and community errata
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const authToken = token || (await getAccessToken());
        const res = await fetch(getApiUrl(`/api/v1/drive/annotations/${encodeURIComponent(fileId)}`), {
          headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (cancelled) return;
        if (Array.isArray(data?.highlights) && data.highlights.length > 0) {
          setHighlights(data.highlights);
          try {
            window.localStorage.setItem(`iesaui_highlights_${fileId}`, JSON.stringify(data.highlights));
          } catch { /* ignore */ }
        }
        if (data?.ocrPages && typeof data.ocrPages === "object") {
          setOcrCache((prev) => {
            const merged: Record<number, string> = { ...prev };
            for (const [k, v] of Object.entries(data.ocrPages as Record<string, string>)) {
              const pNum = Number(k);
              if (pNum > 0 && typeof v === "string" && v.trim()) merged[pNum] = v;
            }
            try {
              window.localStorage.setItem(`iesaui_ocr_${fileId}`, JSON.stringify(merged));
            } catch { /* ignore */ }
            return merged;
          });
        }
        if (Array.isArray(data?.errata)) {
          setErrataList(data.errata);
        }
      } catch {
        // offline fallback stays on localStorage
      }
    })();
    return () => { cancelled = true; };
  }, [fileId, getAccessToken, token]);

  const syncHighlightsRemote = useCallback(async (next: StudyHighlight[]) => {
    try {
      const authToken = token || (await getAccessToken());
      await fetch(getApiUrl(`/api/v1/drive/annotations/${encodeURIComponent(fileId)}/highlights`), {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({ highlights: next }),
      });
    } catch {
      // offline fallback remains in localStorage
    }
  }, [fileId, getAccessToken, token]);

  const addHighlight = useCallback((h: StudyHighlight) => {
    setHighlights((prev) => {
      const next = [...prev, h];
      try {
        window.localStorage.setItem(`iesaui_highlights_${fileId}`, JSON.stringify(next));
      } catch {
        // non-fatal
      }
      void syncHighlightsRemote(next);
      return next;
    });
  }, [fileId, syncHighlightsRemote]);

  const undoLastHighlight = useCallback(() => {
    setHighlights((prev) => {
      const pageIdx = [...prev].reverse().findIndex((h) => h.page === currentPage);
      if (pageIdx < 0) return prev;
      const removeIdx = prev.length - 1 - pageIdx;
      const next = prev.filter((_, idx) => idx !== removeIdx);
      try {
        window.localStorage.setItem(`iesaui_highlights_${fileId}`, JSON.stringify(next));
      } catch {
        // non-fatal
      }
      void syncHighlightsRemote(next);
      return next;
    });
  }, [currentPage, fileId, syncHighlightsRemote]);

  const saveOcrPage = useCallback((pageNum: number, text: string) => {
    setOcrCache((prev) => {
      const next = { ...prev, [pageNum]: text };
      try {
        window.localStorage.setItem(`iesaui_ocr_${fileId}`, JSON.stringify(next));
      } catch {
        // non-fatal
      }
      return next;
    });
    // Share extracted OCR text across classmates via MongoDB
    void (async () => {
      try {
        const authToken = token || (await getAccessToken());
        await fetch(getApiUrl(`/api/v1/drive/annotations/${encodeURIComponent(fileId)}/ocr`), {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          body: JSON.stringify({ page: pageNum, text }),
        });
      } catch {
        // offline fallback remains in localStorage
      }
    })();
  }, [fileId, getAccessToken, token]);

  const extractCurrentPageText = useCallback(async (): Promise<string> => {
    if (ocrCache[currentPage]) return ocrCache[currentPage];
    const doc = pdfDocRef.current;
    if (!doc) return "";
    try {
      const page = await doc.getPage(currentPage);
      const content = await page.getTextContent();
      return (content.items as Array<{ str?: string }>)
        .map((item) => item.str || "")
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
    } catch {
      return "";
    }
  }, [currentPage, ocrCache]);

  const getCurrentPageCanvas = useCallback((): HTMLCanvasElement | null => {
    const el = pageRefs.current.get(currentPage);
    if (!el) return null;
    return el.querySelector("canvas");
  }, [currentPage]);

  const runPdfSearch = useCallback(async (query: string) => {
    const q = query.trim().toLowerCase();
    const doc = pdfDocRef.current;
    if (!q || !doc) {
      setSearchMatches([]);
      setActiveMatchIdx(0);
      return;
    }
    setSearching(true);
    try {
      const found: Array<{ page: number; count: number }> = [];
      for (let p = 1; p <= doc.numPages; p += 1) {
        let text = "";
        if (ocrCache[p]) {
          text = ocrCache[p].toLowerCase();
        } else {
          const page = await doc.getPage(p);
          const content = await page.getTextContent();
          text = (content.items as Array<{ str?: string }>)
            .map((item) => item.str || "")
            .join(" ")
            .toLowerCase();
        }
        if (text.includes(q)) {
          const count = text.split(q).length - 1;
          found.push({ page: p, count: Math.max(1, count) });
        }
      }
      setSearchMatches(found);
      setActiveMatchIdx(0);
      if (found.length > 0) {
        const target = found[0].page;
        setCurrentPage(target);
        pageRefs.current.get(target)?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    } catch {
      // non-fatal search failure
    } finally {
      setSearching(false);
    }
  }, [ocrCache]);

  const jumpSearchMatch = useCallback((dir: -1 | 1) => {
    if (searchMatches.length === 0) return;
    const nextIdx = (activeMatchIdx + dir + searchMatches.length) % searchMatches.length;
    setActiveMatchIdx(nextIdx);
    const target = searchMatches[nextIdx].page;
    setCurrentPage(target);
    pageRefs.current.get(target)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [activeMatchIdx, searchMatches]);

  // Scoped keyboard shortcuts for PDF reading
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = Boolean(
        target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
      );

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setFindOpen(true);
        requestAnimationFrame(() => findInputRef.current?.focus());
        return;
      }

      if (e.key === "Escape") {
        if (findOpen) {
          e.stopPropagation();
          setFindOpen(false);
          return;
        }
        if (sidebarOpen) {
          e.stopPropagation();
          setSidebarOpen(false);
        }
        return;
      }

      if (inInput) return;

      if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        setCurrentPage((prev) => {
          const next = Math.max(1, prev - 1);
          pageRefs.current.get(next)?.scrollIntoView({ behavior: "smooth", block: "start" });
          return next;
        });
      } else if (e.key === "ArrowRight" || e.key === "PageDown") {
        e.preventDefault();
        setCurrentPage((prev) => {
          const max = totalPages > 0 ? totalPages : prev;
          const next = Math.min(max, prev + 1);
          pageRefs.current.get(next)?.scrollIntoView({ behavior: "smooth", block: "start" });
          return next;
        });
      } else if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)));
      } else if (e.key === "-") {
        e.preventDefault();
        setZoom((z) => Math.max(0.6, +(z - 0.25).toFixed(2)));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [findOpen, sidebarOpen, totalPages]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const syncWidth = () => {
      const containerWidth = Math.max(280, container.clientWidth - 20);
      setPageWidth(containerWidth);
    };

    syncWidth();

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(syncWidth);
      observer.observe(container);
      return () => observer.disconnect();
    }

    window.addEventListener("resize", syncWidth);
    return () => window.removeEventListener("resize", syncWidth);
  }, []);

  // Register page ref callback
  const setPageRef = useCallback((pageNum: number, el: HTMLDivElement | null) => {
    if (el) {
      pageRefs.current.set(pageNum, el);
    } else {
      pageRefs.current.delete(pageNum);
    }
  }, []);

  const getTouchDistance = useCallback((touches: React.TouchList) => {
    if (touches.length < 2) return 0;
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.sqrt(dx * dx + dy * dy);
  }, []);

  const handleTouchStart = useCallback((event: React.TouchEvent<HTMLDivElement>) => {
    const container = containerRef.current;
    if (!container) return;

    if (event.touches.length === 2) {
      const distance = getTouchDistance(event.touches);
      if (!distance) return;
      pinchStateRef.current = {
        startDistance: distance,
        startZoom: zoomRef.current,
      };
      panStateRef.current = null;
      return;
    }

    if (event.touches.length === 1 && zoomRef.current > 1) {
      const touch = event.touches[0];
      panStateRef.current = {
        startX: touch.clientX,
        startY: touch.clientY,
        startScrollLeft: container.scrollLeft,
        startScrollTop: container.scrollTop,
      };
    }
  }, [getTouchDistance]);

  const handleTouchMove = useCallback((event: React.TouchEvent<HTMLDivElement>) => {
    const container = containerRef.current;
    if (!container) return;

    if (event.touches.length === 2 && pinchStateRef.current) {
      event.preventDefault();

      const currentDistance = getTouchDistance(event.touches);
      if (!currentDistance) return;

      const midX = (event.touches[0].clientX + event.touches[1].clientX) / 2;
      const midY = (event.touches[0].clientY + event.touches[1].clientY) / 2;

      const nextZoom = Math.max(minZoom, Math.min(maxZoom, pinchStateRef.current.startZoom * (currentDistance / pinchStateRef.current.startDistance)));
      const previousZoom = zoomRef.current;
      if (Math.abs(nextZoom - previousZoom) < 0.01) return;

      const rect = container.getBoundingClientRect();
      const originX = midX - rect.left;
      const originY = midY - rect.top;
      const focalX = container.scrollLeft + originX;
      const focalY = container.scrollTop + originY;
      const ratio = nextZoom / previousZoom;

      setZoom(nextZoom);
      zoomRef.current = nextZoom;

      container.scrollLeft = focalX * ratio - originX;
      container.scrollTop = focalY * ratio - originY;
      return;
    }

    if (event.touches.length === 1 && panStateRef.current && zoomRef.current > 1) {
      event.preventDefault();
      const touch = event.touches[0];
      const dx = touch.clientX - panStateRef.current.startX;
      const dy = touch.clientY - panStateRef.current.startY;

      container.scrollLeft = panStateRef.current.startScrollLeft - dx;
      container.scrollTop = panStateRef.current.startScrollTop - dy;
    }
  }, [getTouchDistance, maxZoom, minZoom]);

  const handleTouchEnd = useCallback((event: React.TouchEvent<HTMLDivElement>) => {
    if (event.touches.length < 2) {
      pinchStateRef.current = null;
    }

    if (event.touches.length === 0) {
      panStateRef.current = null;
      return;
    }

    if (event.touches.length === 1 && zoomRef.current > 1 && containerRef.current) {
      const touch = event.touches[0];
      panStateRef.current = {
        startX: touch.clientX,
        startY: touch.clientY,
        startScrollLeft: containerRef.current.scrollLeft,
        startScrollTop: containerRef.current.scrollTop,
      };
    }
  }, []);

  return (
    <div className="flex flex-col h-full">
      {/* Controls bar */}
      <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2 bg-[#FAFAFA] border-b border-black/15">
        {/* Left: Sidebar toggle + Page navigation */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            title={sidebarOpen ? "Hide pages panel" : "Show pages & pins"}
            className={`hidden sm:inline-flex px-2.5 h-7 border font-mono text-[10px] font-bold uppercase tracking-wider items-center justify-center transition-colors ${
              sidebarOpen
                ? "bg-[#0B0B0B] text-white border-[#0B0B0B]"
                : "bg-white text-[#070707] border-black/20 hover:border-[#070707]"
            }`}
          >
            Pages
          </button>

          <button
            type="button"
            onClick={() => goToPage(currentPage - 1)}
            disabled={currentPage <= 1}
            title="Previous page (←)"
            className="w-7 h-7 border border-black/20 bg-white text-[#070707] flex items-center justify-center disabled:opacity-30 hover:bg-[#0B0B0B] hover:text-white hover:border-[#0B0B0B] transition-colors"
          >
            <ChevronLeftIcon className="w-3.5 h-3.5" />
          </button>

          <div className="flex items-center gap-1 text-xs font-mono">
            {spreadMode === "double" && totalPages > 1 ? (
              <>
                <span className="px-2 py-1 bg-white border border-black/25 font-bold text-[#070707]">
                  {(() => {
                    const left = currentPage % 2 === 0 ? Math.max(1, currentPage - 1) : currentPage;
                    const right = Math.min(totalPages, left + 1);
                    return left === right ? `${left}` : `${left}–${right}`;
                  })()}
                </span>
                <span className="text-black/40">/</span>
                <span className="text-xs text-[#070707] font-bold">{totalPages}</span>
              </>
            ) : (
              <>
                <input
                  type="number"
                  value={currentPage}
                  onChange={(e) => goToPage(parseInt(e.target.value) || 1)}
                  className="w-12 text-center bg-white border border-black/25 py-1 text-xs font-mono font-bold text-[#070707] focus:outline-none focus:border-[#070707]"
                  min={1}
                  max={totalPages || undefined}
                  title="Current page"
                  placeholder="Page"
                />
                <span className="text-black/40">/</span>
                <span className="text-xs text-[#070707] font-bold">{totalPages || "..."}</span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => goToPage(currentPage + 1)}
            disabled={totalPages > 0 && currentPage >= totalPages}
            title="Next page (→)"
            className="w-7 h-7 border border-black/20 bg-white text-[#070707] flex items-center justify-center disabled:opacity-30 hover:bg-[#0B0B0B] hover:text-white hover:border-[#0B0B0B] transition-colors"
          >
            <ChevronRightIcon className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => togglePinPage(currentPage)}
            title={pinnedPages.includes(currentPage) ? "Unpin this page" : "Pin this page"}
            aria-label={pinnedPages.includes(currentPage) ? "Unpin this page" : "Pin this page"}
            className={`w-7 h-7 border font-mono text-xs flex items-center justify-center transition-colors ${
              pinnedPages.includes(currentPage)
                ? "bg-[#E0B434] text-[#070707] border-[#070707]"
                : "bg-white text-black/60 border-black/20 hover:border-[#070707] hover:text-[#070707]"
            }`}
          >
            {pinnedPages.includes(currentPage) ? "★" : "☆"}
          </button>
        </div>

        {/* Right: Clean essential tools + unified View menu */}
        <div className="flex items-center gap-1.5 relative">
          <button
            type="button"
            onClick={() => setHighlightMode((v) => !v)}
            title="Freehand highlighter"
            className={`hidden sm:inline-flex px-2.5 h-7 border font-mono text-[10px] font-bold uppercase tracking-wider items-center justify-center transition-colors ${
              highlightMode
                ? "bg-[#E0B434] text-[#070707] border-[#070707]"
                : "bg-white text-[#070707] border-black/20 hover:border-[#070707]"
            }`}
          >
            Mark
          </button>
          {highlightMode && (
            <div className="hidden md:inline-flex items-center gap-1 px-1.5 h-7 border border-black/20 bg-white">
              {(["#E0B434", "#F02B42", "#84CC3D", "#3EA898"] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setHighlightColor(c)}
                  aria-label={`Highlight color ${c}`}
                  className={`w-3.5 h-3.5 border ${highlightColor === c ? "border-[#070707] scale-110" : "border-black/20"}`}
                  style={{ backgroundColor: c }}
                />
              ))}
              <button
                type="button"
                onClick={undoLastHighlight}
                title="Undo last highlight on this page"
                className="px-1 font-mono text-[9px] font-bold text-black/65 hover:text-[#F02B42]"
              >
                Undo
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setFindOpen((v) => !v);
              requestAnimationFrame(() => findInputRef.current?.focus());
            }}
            title="Find in PDF (Ctrl+F)"
            className={`px-2.5 h-7 border font-mono text-[10px] font-bold uppercase tracking-wider flex items-center justify-center transition-colors ${
              findOpen
                ? "bg-[#F02B42] text-white border-[#F02B42]"
                : "bg-white text-[#070707] border-black/20 hover:border-[#070707]"
            }`}
          >
            Find
          </button>

          <button
            type="button"
            onClick={() => {
              setViewMenuOpen(false);
              setToolsOpen((v) => !v);
            }}
            title="Audio, OCR, Study tools & Tips"
            className={`px-2.5 h-7 border font-mono text-[10px] font-bold uppercase tracking-wider flex items-center justify-center transition-colors ${
              toolsOpen
                ? "bg-[#8E74D1] text-white border-[#8E74D1]"
                : "bg-white text-[#070707] border-black/20 hover:border-[#070707]"
            }`}
          >
            Tools
          </button>

          <div className="relative hidden sm:block">
            <button
              type="button"
              onClick={() => setViewMenuOpen((v) => !v)}
              aria-expanded={viewMenuOpen}
              className={`px-2.5 h-7 border font-mono text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1 transition-colors ${
                viewMenuOpen
                  ? "bg-[#0B0B0B] text-white border-[#0B0B0B]"
                  : "bg-white text-[#070707] border-black/20 hover:border-[#070707]"
              }`}
            >
              <span>View</span>
              <span className="text-[9px] opacity-60">▾</span>
            </button>

            {viewMenuOpen && (
              <div className="absolute right-0 top-[calc(100%+6px)] w-56 bg-white border-2 border-[#070707] p-3 shadow-[0_12px_28px_rgba(0,0,0,0.2)] z-40 space-y-3">
                {/* Layout */}
                <div className="space-y-1">
                  <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-black/45 block">Layout</span>
                  <div className="grid grid-cols-2 gap-1 font-mono text-[10px] font-bold uppercase">
                    <button
                      type="button"
                      onClick={() => setSpreadMode("single")}
                      className={`py-1.5 border ${spreadMode === "single" ? "bg-[#0B0B0B] text-white border-[#0B0B0B]" : "border-black/20 text-black/70 hover:border-black"}`}
                    >
                      1 Page
                    </button>
                    <button
                      type="button"
                      onClick={() => setSpreadMode("double")}
                      className={`py-1.5 border ${spreadMode === "double" ? "bg-[#3EA898] text-[#070707] border-[#070707]" : "border-black/20 text-black/70 hover:border-black"}`}
                    >
                      2 Pages
                    </button>
                  </div>
                </div>

                {/* Tone */}
                <div className="space-y-1">
                  <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-black/45 block">Tone</span>
                  <div className="grid grid-cols-3 gap-1 font-mono text-[10px] font-bold uppercase">
                    {(
                      [
                        { key: "normal", label: "Day" },
                        { key: "sepia", label: "Sepia" },
                        { key: "invert", label: "Night" },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() => setReadingMode(m.key)}
                        className={`py-1.5 border ${readingMode === m.key ? "bg-[#0B0B0B] text-white border-[#0B0B0B]" : "border-black/20 text-black/70 hover:border-black"}`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Zoom */}
                <div className="space-y-1">
                  <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-black/45 block">Zoom</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setZoom(Math.max(minZoom, zoom - 0.25))}
                      className="w-8 h-7 border border-black/20 flex items-center justify-center hover:bg-[#0B0B0B] hover:text-white"
                    >
                      <ZoomOutIcon className="w-3.5 h-3.5" />
                    </button>
                    <span className="flex-1 text-center font-mono text-[10px] font-bold text-[#070707]">{Math.round(zoom * 100)}%</span>
                    <button
                      type="button"
                      onClick={() => setZoom(Math.min(maxZoom, zoom + 0.25))}
                      className="w-8 h-7 border border-black/20 flex items-center justify-center hover:bg-[#0B0B0B] hover:text-white"
                    >
                      <ZoomInIcon className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFitMode((prev) => (prev === "width" ? "actual" : "width"));
                        setZoom(1);
                      }}
                      className="px-2 h-7 border border-black/20 font-mono text-[9px] font-bold uppercase hover:bg-[#0B0B0B] hover:text-white"
                    >
                      {fitMode === "width" ? "Fit" : "1:1"}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* In-PDF Find Bar */}
      {findOpen && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runPdfSearch(findQuery);
          }}
          className="flex flex-wrap items-center gap-2 px-3 sm:px-4 py-2 bg-[#0B0B0B] text-white border-b border-white/15"
        >
          <input
            ref={findInputRef}
            type="text"
            value={findQuery}
            onChange={(e) => setFindQuery(e.target.value)}
            placeholder="Search text in this PDF…"
            className="flex-1 min-w-[160px] px-3 py-1.5 bg-[#191919] border border-white/25 text-xs text-white placeholder:text-white/40 focus:outline-none focus:border-[#84CC3D]"
          />
          <button
            type="submit"
            disabled={!findQuery.trim() || searching}
            className="px-3 py-1.5 bg-[#84CC3D] text-[#070707] font-mono text-[10px] font-bold uppercase tracking-wider disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {searching ? "Scanning…" : "Search"}
          </button>
          {searchMatches.length > 0 && (
            <div className="inline-flex items-center gap-1 font-mono text-[10px]">
              <span className="text-white/75 px-1">
                {activeMatchIdx + 1}/{searchMatches.length} pages (p.{searchMatches[activeMatchIdx]?.page})
              </span>
              <button type="button" onClick={() => jumpSearchMatch(-1)} className="px-2 py-1 border border-white/25 hover:bg-white hover:text-[#070707]">‹</button>
              <button type="button" onClick={() => jumpSearchMatch(1)} className="px-2 py-1 border border-white/25 hover:bg-white hover:text-[#070707]">›</button>
            </div>
          )}
          {!searching && findQuery.trim() && searchMatches.length === 0 && (
            <span className="font-mono text-[10px] text-[#F02B42]">No matches</span>
          )}
          <button
            type="button"
            onClick={() => setFindOpen(false)}
            aria-label="Close search bar"
            className="px-2 py-1 border border-white/20 text-white/70 hover:text-white text-xs"
          >
            ×
          </button>
        </form>
      )}

      {/* Main row: Optional Pages/Pins sidebar + PDF content */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {sidebarOpen && totalPages > 0 && (
          <aside className="hidden sm:flex w-44 shrink-0 flex-col bg-[#0B0B0B] text-white border-r border-white/15">
            <div className="grid grid-cols-2 border-b border-white/15 font-mono text-[10px] font-bold uppercase">
              <button
                type="button"
                onClick={() => setSidebarTab("pages")}
                className={`py-2 transition-colors ${sidebarTab === "pages" ? "bg-[#F02B42] text-white" : "text-white/60 hover:text-white"}`}
              >
                Pages
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab("pins")}
                className={`py-2 transition-colors ${sidebarTab === "pins" ? "bg-[#E0B434] text-[#070707]" : "text-white/60 hover:text-white"}`}
              >
                Pins ({pinnedPages.length})
              </button>
            </div>
            <div data-lenis-prevent className="flex-1 overflow-y-auto overscroll-contain p-2 space-y-1.5">
              {sidebarTab === "pages" ? (
                Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => {
                  const isCurrent = p === currentPage;
                  const isPinned = pinnedPages.includes(p);
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => goToPage(p)}
                      className={`w-full flex items-center justify-between px-2.5 py-2 font-mono text-[11px] border transition-colors ${
                        isCurrent
                          ? "bg-white text-[#070707] border-white font-bold"
                          : "bg-white/[0.04] text-white/75 border-white/10 hover:border-white/40"
                      }`}
                    >
                      <span>Page {p}</span>
                      {isPinned && <span className="text-[#E0B434]">★</span>}
                    </button>
                  );
                })
              ) : pinnedPages.length === 0 ? (
                <p className="text-[11px] text-white/45 px-2 py-4 text-center">
                  No pinned pages yet. Click Pin on any page to bookmark it.
                </p>
              ) : (
                pinnedPages.map((p) => (
                  <div
                    key={p}
                    className="flex items-center justify-between gap-1 bg-white/[0.05] border border-white/15 px-2.5 py-2"
                  >
                    <button
                      type="button"
                      onClick={() => goToPage(p)}
                      className="font-mono text-[11px] text-white hover:text-[#E0B434] text-left flex-1"
                    >
                      ★ Page {p}
                    </button>
                    <button
                      type="button"
                      onClick={() => togglePinPage(p)}
                      aria-label={`Remove pin on page ${p}`}
                      className="text-white/40 hover:text-[#F02B42] text-xs"
                    >
                      ×
                    </button>
                  </div>
                ))
              )}
            </div>
          </aside>
        )}

      {/* PDF content area */}
      <div
        ref={containerRef}
        className="flex-1 overflow-auto bg-[#141414] touch-pan-x touch-pan-y overscroll-contain"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
      >
        {(cacheStatus === "checking" || cacheStatus === "downloading" || pdfLoading) && (
          <div className="flex items-center justify-center h-full">
            <ProgressLoader
              title="Loading document"
              subtitle={
                cacheStatus === "checking"
                  ? "Checking cache..."
                  : cacheStatus === "downloading"
                    ? "Preparing PDF..."
                    : "Rendering PDF..."
              }
              progress={loadingProgress}
            />
          </div>
        )}

        {pdfError && (
          <div className="flex items-center justify-center h-full px-6">
            <div className="text-center space-y-4 max-w-sm border border-white/15 bg-[#0B0B0B] p-6">
              <p className="text-[#F02B42] text-sm font-medium">{pdfError}</p>
              <a href={`https://drive.google.com/file/d/${fileId}/preview`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#84CC3D] border border-[#84CC3D] font-mono font-bold text-[11px] uppercase tracking-wider text-[#070707] hover:bg-white hover:border-white transition-colors"
              >
                Open in Google Drive <ExternalLinkIcon className="w-4 h-4" />
              </a>
            </div>
          </div>
        )}

        {pdfUrl && (
          <Document
            file={pdfUrl}
            options={pdfOptions}
            onLoadSuccess={handleDocumentLoadSuccess}
            onLoadError={handleDocumentLoadError}
            loading={null}
          >
            <div
              className={`py-4 pb-16 sm:pb-6 min-w-full transition-[filter] duration-200 ${
                spreadMode === "double"
                  ? "grid grid-cols-1 md:grid-cols-2 gap-3 px-3 justify-items-center"
                  : "inline-flex flex-col items-center gap-3"
              }`}
              style={{
                filter:
                  readingMode === "sepia"
                    ? "sepia(0.32) contrast(0.96)"
                    : readingMode === "invert"
                      ? "invert(0.92) hue-rotate(180deg)"
                      : undefined,
              }}
            >
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => {
                const targetWidth =
                  fitMode === "width"
                    ? spreadMode === "double"
                      ? Math.max(240, Math.floor(((pageWidth || 960) - 36) / 2))
                      : pageWidth || undefined
                    : undefined;
                const ratio = pageRatios[pageNum] ?? 1.414;
                const estHeight = Math.max(320, Math.round((targetWidth || 640) * zoom * ratio));
                return (
                <div
                  key={pageNum}
                  ref={(el) => setPageRef(pageNum, el)}
                  data-page-number={pageNum}
                  className="w-full flex justify-center"
                  style={renderedPages.has(pageNum) ? undefined : { height: estHeight }}
                >
                  {renderedPages.has(pageNum) ? (
                    <div className="relative shadow-lg">
                      <Page
                        pageNumber={pageNum}
                        width={targetWidth}
                        scale={zoom}
                        devicePixelRatio={effectiveDpr}
                        renderTextLayer={showDetailedLayers && Math.abs(pageNum - currentPage) <= 1}
                        renderAnnotationLayer={showDetailedLayers && Math.abs(pageNum - currentPage) <= 1}
                        onLoadSuccess={(page) => {
                          if (page?.originalWidth && page?.originalHeight) {
                            const nextRatio = +(page.originalHeight / page.originalWidth).toFixed(3);
                            setPageRatios((prev) => (prev[pageNum] === nextRatio ? prev : { ...prev, [pageNum]: nextRatio }));
                          }
                        }}
                        loading={
                          <div className="flex items-center justify-center h-32">
                            <div className="animate-spin h-6 w-6 border-2 border-[#84CC3D] border-t-transparent" />
                          </div>
                        }
                      />
                      <HighlightOverlay
                        page={pageNum}
                        active={highlightMode}
                        color={highlightColor}
                        highlights={highlights.filter((h) => h.page === pageNum)}
                        onAdd={addHighlight}
                      />
                    </div>
                  ) : (
                    <div className="w-full" />
                  )}
                </div>
                );
              })}
            </div>
          </Document>
        )}
      </div>

      {/* Study Tools Drawer: Read Aloud TTS, On-Demand OCR, Local AI, Community Errata */}
      <StudyToolsPanel
        open={toolsOpen}
        fileId={fileId}
        fileName={meta.name}
        page={currentPage}
        authorName={`${userProfile?.firstName || "Student"} ${userProfile?.lastName?.charAt(0) || ""}`.trim()}
        extractCurrentPageText={extractCurrentPageText}
        getCurrentPageCanvas={getCurrentPageCanvas}
        onOcrComplete={saveOcrPage}
        ocrCache={ocrCache}
        errataList={errataList}
        onErrataListChange={setErrataList}
        onClose={() => setToolsOpen(false)}
      />
      </div>

      {/* Thumb-friendly mobile bottom bar */}
      <div className="sm:hidden flex items-center justify-between gap-2 px-3 py-2 bg-[#0B0B0B] text-white border-t border-white/15 shrink-0">
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => goToPage(currentPage - 1)} disabled={currentPage <= 1} className="w-8 h-8 border border-white/20 flex items-center justify-center disabled:opacity-30">
            <ChevronLeftIcon className="w-4 h-4" />
          </button>
          <span className="font-mono text-[11px] font-bold px-2">{currentPage}/{totalPages || "…"}</span>
          <button type="button" onClick={() => goToPage(currentPage + 1)} disabled={totalPages > 0 && currentPage >= totalPages} className="w-8 h-8 border border-white/20 flex items-center justify-center disabled:opacity-30">
            <ChevronRightIcon className="w-4 h-4" />
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setZoom(Math.max(minZoom, zoom - 0.25))} className="w-8 h-8 border border-white/20 flex items-center justify-center">
            <ZoomOutIcon className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => setZoom(Math.min(maxZoom, zoom + 0.25))} className="w-8 h-8 border border-white/20 flex items-center justify-center">
            <ZoomInIcon className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setReadingMode((m) => (m === "normal" ? "sepia" : m === "sepia" ? "invert" : "normal"))}
            className="px-2.5 h-8 border border-white/20 font-mono text-[9px] font-bold uppercase"
          >
            {readingMode === "normal" ? "Day" : readingMode === "sepia" ? "Sep" : "Ngt"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Page Note (Floating) ───────────────────────────────────

interface PageNoteFabProps {
  open: boolean;
  page: number;
  noteDraft: string;
  hasSavedNote: boolean;
  saving: boolean;
  onToggle: () => void;
  onChange: (value: string) => void;
  onSave: () => void;
  onClear: () => void;
}

function PageNoteFab({
  open,
  page,
  noteDraft,
  hasSavedNote,
  saving,
  onToggle,
  onChange,
  onSave,
  onClear,
}: PageNoteFabProps) {
  const [previewMode, setPreviewMode] = useState(false);

  return (
    <div className="absolute bottom-14 sm:bottom-4 right-4 z-30 flex flex-col items-end gap-2">
      {open && (
        <div className="w-[min(90vw,340px)] border-2 border-[#070707] bg-white p-3.5 shadow-[0_12px_32px_rgba(0,0,0,0.28)] space-y-2.5">
          <div className="flex items-center justify-between border-b border-black/10 pb-2">
            <p className="font-mono text-[10px] font-bold text-[#070707] uppercase tracking-[0.14em]">Page {page} Note</p>
            <div className="flex items-center gap-1.5">
              {hasSavedNote && <span className="font-mono text-[9px] font-bold bg-[#3EA898] text-[#070707] px-1.5 py-0.5 uppercase tracking-wider">Saved</span>}
              <div className="inline-flex border border-black/20 font-mono text-[9px] font-bold uppercase">
                <button
                  type="button"
                  onClick={() => setPreviewMode(false)}
                  className={`px-2 py-0.5 ${!previewMode ? "bg-[#0B0B0B] text-white" : "text-black/60"}`}
                >
                  Write
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode(true)}
                  className={`px-2 py-0.5 ${previewMode ? "bg-[#8E74D1] text-white" : "text-black/60"}`}
                >
                  Math
                </button>
              </div>
            </div>
          </div>
          {previewMode ? (
            <div className="min-h-28 max-h-52 overflow-y-auto border border-black/15 bg-[#FAFAFA] px-3 py-2">
              <LatexNotePreview content={noteDraft} />
            </div>
          ) : (
            <textarea
              value={noteDraft}
              onChange={(e) => onChange(e.target.value)}
              placeholder={"Write notes or KaTeX math like $\\sigma = F/A$ or $$\\int_0^1 x\\,dx$$"}
              className="w-full min-h-28 resize-y border border-black/25 bg-[#FAFAFA] px-3 py-2 text-xs text-[#070707] placeholder:text-black/40 focus:outline-none focus:border-[#070707] focus:bg-white"
            />
          )}
          <div className="flex items-center justify-between gap-2">
            <button
              onClick={onClear}
              type="button"
              className="inline-flex items-center gap-1 px-3 py-1.5 border border-black/20 bg-white text-[#F02B42] font-mono font-bold text-[10px] uppercase tracking-wider hover:bg-[#FFF1F2] hover:border-[#F02B42] transition-colors"
            >
              <TrashIcon className="w-3.5 h-3.5" />
              Clear
            </button>
            <button
              onClick={onSave}
              type="button"
              disabled={saving || !noteDraft.trim()}
              className="px-3.5 py-1.5 border border-[#070707] bg-[#84CC3D] text-[#070707] font-mono font-bold text-[10px] uppercase tracking-wider hover:bg-[#0B0B0B] hover:text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {saving ? "Saving…" : "Save Note"}
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={onToggle}
        className="w-11 h-11 border-2 border-[#070707] bg-[#84CC3D] text-[#070707] flex items-center justify-center hover:bg-[#F02B42] hover:text-white transition-colors"
        title={open ? "Close notes" : "Take note"}
        aria-label={open ? "Close notes" : "Take note"}
      >
        <NoteIcon className="w-5 h-5" />
      </button>
    </div>
  );
}

// ── Video Player ─────────────────────────────────────────────

interface VideoPlayerProps {
  fileId: string;
  meta: FileMetaResponse;
  token: string | null;
  onProgressUpdate: (currentTime: number, duration: number) => void;
}

function VideoPlayer({ fileId, meta, token, onProgressUpdate }: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const progressTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const streamUrl = getDriveStreamUrl(fileId);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (meta.progress?.currentTime) {
      video.currentTime = meta.progress.currentTime;
    }

    progressTimerRef.current = setInterval(() => {
      if (video && !video.paused && video.duration > 0) {
        onProgressUpdate(video.currentTime, video.duration);
      }
    }, 10000);

    return () => {
      if (progressTimerRef.current) clearInterval(progressTimerRef.current);
    };
  }, [meta.progress?.currentTime, onProgressUpdate]);

  const handlePause = useCallback(() => {
    const video = videoRef.current;
    if (video && video.duration > 0) {
      onProgressUpdate(video.currentTime, video.duration);
    }
  }, [onProgressUpdate]);

  return (
    <div className="flex items-center justify-center h-full bg-navy">
      <video
        ref={videoRef}
        src={`${streamUrl}${token ? `?token=${encodeURIComponent(token)}` : ""}`}
        controls
        className="max-w-full max-h-full"
        onPause={handlePause}
        onEnded={handlePause}
        preload="metadata"
        crossOrigin="use-credentials"
      >
        Your browser doesn&apos;t support video playback.
      </video>
    </div>
  );
}

// ── Image Viewer ──────────────────────────────────────────

function ImageViewer({ fileId, meta, token }: { fileId: string; meta: FileMetaResponse; token: string | null }) {
  const { getAccessToken } = useAuth();
  const streamUrl = getDriveStreamUrl(fileId);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const containerRef = useRef<HTMLDivElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const pinchStateRef = useRef<{ startDistance: number; startZoom: number } | null>(null);
  const panStateRef = useRef<{ startX: number; startY: number; originX: number; originY: number } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);

  const clampOffset = useCallback((nextOffset: { x: number; y: number }, nextZoom: number = zoom) => {
    const container = containerRef.current;
    const image = imageRef.current;
    if (!container || !image || !loaded) return nextOffset;

    const containerW = container.clientWidth;
    const containerH = container.clientHeight;
    const imageW = image.clientWidth * nextZoom;
    const imageH = image.clientHeight * nextZoom;

    const maxX = Math.max(0, (imageW - containerW) / 2);
    const maxY = Math.max(0, (imageH - containerH) / 2);

    return {
      x: Math.max(-maxX, Math.min(maxX, nextOffset.x)),
      y: Math.max(-maxY, Math.min(maxY, nextOffset.y)),
    };
  }, [zoom, loaded]);

  const clampZoom = useCallback((value: number) => Math.max(1, Math.min(4, value)), []);

  const handleZoomIn = useCallback(() => {
    setZoom((prev) => {
      const nextZoom = clampZoom(prev + 0.25);
      setOffset((prevOffset) => clampOffset(prevOffset, nextZoom));
      return nextZoom;
    });
  }, [clampZoom, clampOffset]);

  const handleZoomOut = useCallback(() => {
    setZoom((prev) => {
      const nextZoom = clampZoom(prev - 0.25);
      setOffset((prevOffset) => clampOffset(prevOffset, nextZoom));
      return nextZoom;
    });
  }, [clampZoom, clampOffset]);

  const handleZoomReset = useCallback(() => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  const zoomAtPoint = useCallback((targetZoom: number, clientX: number, clientY: number) => {
    const container = containerRef.current;
    if (!container) return;

    const nextZoom = clampZoom(targetZoom);
    if (nextZoom === zoom) return;

    const rect = container.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    const imageSpaceX = (clientX - centerX - offset.x) / zoom;
    const imageSpaceY = (clientY - centerY - offset.y) / zoom;

    const rawOffset = {
      x: clientX - centerX - imageSpaceX * nextZoom,
      y: clientY - centerY - imageSpaceY * nextZoom,
    };

    setZoom(nextZoom);
    setOffset(clampOffset(rawOffset, nextZoom));
  }, [zoom, offset, clampZoom, clampOffset]);

  const toggleZoomAtPoint = useCallback((clientX: number, clientY: number) => {
    const nextZoom = zoom > 1 ? 1 : 2;
    if (nextZoom === 1) {
      setZoom(1);
      setOffset({ x: 0, y: 0 });
      return;
    }
    zoomAtPoint(nextZoom, clientX, clientY);
  }, [zoom, zoomAtPoint]);

  const touchDistance = (touches: React.TouchList) => {
    if (touches.length < 2) return 0;
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.sqrt(dx * dx + dy * dy);
  };

  const handleTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    if (event.touches.length === 2) {
      const distance = touchDistance(event.touches);
      if (!distance) return;
      pinchStateRef.current = { startDistance: distance, startZoom: zoom };
      panStateRef.current = null;
      return;
    }

    if (event.touches.length === 1) {
      const touch = event.touches[0];
      const now = Date.now();
      const lastTap = lastTapRef.current;
      const isQuickDoubleTap = !!lastTap && now - lastTap.time < 300;
      const isNearLastTap = !!lastTap && Math.hypot(touch.clientX - lastTap.x, touch.clientY - lastTap.y) < 24;

      if (isQuickDoubleTap && isNearLastTap) {
        toggleZoomAtPoint(touch.clientX, touch.clientY);
        lastTapRef.current = null;
        return;
      }

      lastTapRef.current = { time: now, x: touch.clientX, y: touch.clientY };

      if (zoom > 1) {
        panStateRef.current = {
          startX: touch.clientX,
          startY: touch.clientY,
          originX: offset.x,
          originY: offset.y,
        };
      }
    }
  };

  const handleTouchMove = (event: React.TouchEvent<HTMLDivElement>) => {
    if (event.touches.length === 2 && pinchStateRef.current) {
      const currentDistance = touchDistance(event.touches);
      if (!currentDistance) return;
      const ratio = currentDistance / pinchStateRef.current.startDistance;
      const nextZoom = clampZoom(pinchStateRef.current.startZoom * ratio);
      setZoom(nextZoom);
      setOffset((prevOffset) => clampOffset(prevOffset, nextZoom));
      return;
    }

    if (event.touches.length === 1 && panStateRef.current && zoom > 1) {
      const dx = event.touches[0].clientX - panStateRef.current.startX;
      const dy = event.touches[0].clientY - panStateRef.current.startY;
      setOffset(clampOffset({
        x: panStateRef.current.originX + dx,
        y: panStateRef.current.originY + dy,
      }));
    }
  };

  const handleTouchEnd = () => {
    pinchStateRef.current = null;
    panStateRef.current = null;
  };

  const handleMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    if (zoom <= 1) return;
    event.preventDefault();
    panStateRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      originX: offset.x,
      originY: offset.y,
    };
  };

  const handleMouseMove = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!panStateRef.current || zoom <= 1) return;
    const dx = event.clientX - panStateRef.current.startX;
    const dy = event.clientY - panStateRef.current.startY;
    setOffset(clampOffset({
      x: panStateRef.current.originX + dx,
      y: panStateRef.current.originY + dy,
    }));
  };

  const handleMouseUp = () => {
    panStateRef.current = null;
  };

  const handleDoubleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    toggleZoomAtPoint(event.clientX, event.clientY);
  };

  useEffect(() => {
    if (zoom <= 1) {
      setOffset({ x: 0, y: 0 });
      panStateRef.current = null;
    }
  }, [zoom]);

  useEffect(() => {
    if (!loaded) return;

    const relimit = () => {
      setOffset((prevOffset) => clampOffset(prevOffset, zoom));
    };

    relimit();
    window.addEventListener("resize", relimit);
    return () => window.removeEventListener("resize", relimit);
  }, [loaded, zoom, clampOffset]);

  useEffect(() => {
    let cancelled = false;
    let objectUrlToRevoke: string | null = null;

    setLoaded(false);
    setError(null);
    setImageUrl(null);

    (async () => {
      try {
        const cached = await getCachedFile(fileId);
        if (cached && !cancelled) {
          objectUrlToRevoke = URL.createObjectURL(cached);
          setImageUrl(objectUrlToRevoke);
          return;
        }

        const accessToken = token || await getAccessToken();
        if (cancelled) return;

        const res = await fetch(streamUrl, {
          headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        const blob = await res.blob();
        if (cancelled) return;

        cacheFile(fileId, blob, meta.name, meta.mimeType).catch(() => undefined);
        objectUrlToRevoke = URL.createObjectURL(blob);
        setImageUrl(objectUrlToRevoke);
      } catch {
        if (!cancelled) setError("Failed to load image. Please try again or open in Drive.");
      }
    })();

    return () => {
      cancelled = true;
      if (objectUrlToRevoke) URL.revokeObjectURL(objectUrlToRevoke);
    };
  }, [fileId, streamUrl, token, getAccessToken, meta.name, meta.mimeType]);

  return (
    <div
      ref={containerRef}
      className="relative flex items-center justify-center h-full bg-navy-light p-4 overflow-auto"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      onDoubleClick={handleDoubleClick}
      style={{ touchAction: "none" }}
    >
      <div className="absolute top-3 right-3 z-10 flex items-center gap-1 bg-[#0B0B0B]/95 border border-white/20 px-2 py-1.5">
        <button
          type="button"
          onClick={handleZoomOut}
          disabled={zoom <= 1}
          title="Zoom out"
          className="w-7 h-7 border border-white/20 bg-white/[0.06] text-white flex items-center justify-center hover:bg-white hover:text-[#070707] disabled:opacity-35 transition-colors"
        >
          <ZoomOutIcon className="w-3.5 h-3.5" />
        </button>
        <span className="font-mono text-[10px] font-bold text-white min-w-11 text-center">{Math.round(zoom * 100)}%</span>
        <button
          type="button"
          onClick={handleZoomIn}
          disabled={zoom >= 4}
          title="Zoom in"
          className="w-7 h-7 border border-white/20 bg-white/[0.06] text-white flex items-center justify-center hover:bg-white hover:text-[#070707] disabled:opacity-35 transition-colors"
        >
          <ZoomInIcon className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={handleZoomReset}
          title="Reset zoom"
          className="px-2 py-1 font-mono text-[9px] font-bold uppercase tracking-wider bg-[#84CC3D] text-[#070707] hover:bg-white transition-colors"
        >
          Reset
        </button>
      </div>

      {!loaded && !error && meta.thumbnailUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={meta.thumbnailUrl}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 m-auto max-w-full max-h-full object-contain opacity-70 blur-[1px]"
        />
      )}

      {!loaded && !error && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="w-8 h-8 border-[3px] border-lime border-t-transparent rounded-full animate-spin" />
        </div>
      )}

      {error && (
        <div className="text-center space-y-3 max-w-sm">
          <p className="text-coral font-medium">{error}</p>
          <a href={`https://drive.google.com/file/d/${fileId}/preview`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2 bg-lime border-[3px] border-navy rounded-xl text-body font-bold text-sm text-navy press-3 press-navy"
          >
            Open in Google Drive <ExternalLinkIcon className="w-4 h-4" />
          </a>
        </div>
      )}

      {imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={imageRef}
          src={imageUrl}
          alt={meta.name}
          className={`max-w-full max-h-full object-contain rounded-lg transition-opacity duration-200 select-none ${loaded ? "opacity-100" : "opacity-0"} ${zoom > 1 ? "cursor-grab active:cursor-grabbing" : "cursor-default"}`}
          style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})`, transformOrigin: "center center" }}
          draggable={false}
          onLoad={() => {
            setLoaded(true);
            setOffset({ x: 0, y: 0 });
          }}
        />
      )}
    </div>
  );
}

// ── Embed Viewer (Google Docs/Sheets/Slides/Office) ──────────

function resolveEmbedSrc(meta: FileMetaResponse): string | null {
  if (meta.embedUrl) return meta.embedUrl;
  if (!meta.webViewLink) return null;

  const officeMimeTypes = [
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.ms-excel",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.ms-powerpoint",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ];

  if (officeMimeTypes.includes(meta.mimeType)) {
    return `https://docs.google.com/gview?embedded=1&url=${encodeURIComponent(meta.webViewLink)}`;
  }

  return null;
}

function EmbedViewer({ meta }: { meta: FileMetaResponse }) {
  const embedSrc = resolveEmbedSrc(meta);
  if (!embedSrc) return null;
  return (
    <div className="flex-1 h-full">
      <iframe
        src={embedSrc}
        className="w-full h-full border-0"
        title={meta.name}
        sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
        loading="lazy"
      />
    </div>
  );
}

// ── Main ResourceViewer ──────────────────────────────────────

export interface ResourceViewerProps {
  meta: FileMetaResponse | null;
  loading: boolean;
  onClose: () => void;
  token: string | null;
  hasPrev?: boolean;
  hasNext?: boolean;
  onPrev?: () => void;
  onNext?: () => void;
  onShareOffline?: () => void;
  companionFiles?: Array<{ id: string; name: string; fileType: string }>;
}

export default function ResourceViewer({
  meta,
  loading,
  onClose,
  token,
  hasPrev = false,
  hasNext = false,
  onPrev,
  onNext,
  onShareOffline,
  companionFiles = [],
}: ResourceViewerProps) {
  const { getAccessToken } = useAuth();
  const [resolvedToken, setResolvedToken] = useState<string | null>(token || null);
  const [splitFileId, setSplitFileId] = useState<string | null>(null);
  const [pageNotes, setPageNotes] = useState<Record<number, FilePageNote>>(() => {
    const entries = meta?.pageNotes || [];
    const map: Record<number, FilePageNote> = {};
    for (const note of entries) {
      map[note.page] = note;
    }
    return map;
  });
  const [currentPage, setCurrentPage] = useState(meta?.progress?.currentPage || 1);
  const [, setCurrentTime] = useState(meta?.progress?.currentTime || 0);
  const [showActionMenu, setShowActionMenu] = useState(false);
  const [notePanelOpen, setNotePanelOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isConvertingPdf, setIsConvertingPdf] = useState(false);
  const [downloadCooldown, setDownloadCooldown] = useState(false);
  const [viewerProgress, setViewerProgress] = useState(12);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const downloadCooldownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const telemetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingTelemetryRef = useRef<ViewerTelemetryPayload | null>(null);

  // No need to sync from meta — parent uses key={meta.id} to remount when file changes

  // Debounced progress save
  const saveProgress = useCallback((updates: Record<string, unknown>) => {
    if (!meta) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      saveDriveProgress({
        fileId: meta.id,
        fileName: meta.name,
        fileMimeType: meta.mimeType,
        ...updates,
      }).catch(() => undefined);
    }, 2000);
  }, [meta]);

  // Save initial "opened" progress
  useEffect(() => {
    let cancelled = false;
    if (token) {
      setResolvedToken(token);
      return;
    }

    (async () => {
      try {
        const accessToken = await getAccessToken();
        if (!cancelled) setResolvedToken(accessToken || null);
      } catch {
        if (!cancelled) setResolvedToken(null);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [token, getAccessToken, meta?.id]);

  useEffect(() => {
    if (!loading) {
      setViewerProgress(100);
      return;
    }

    const timer = window.setInterval(() => {
      setViewerProgress((prev) => (prev >= 95 ? prev : Math.min(95, prev + 2)));
    }, 160);

    return () => window.clearInterval(timer);
  }, [loading]);

  useEffect(() => {
    setShowActionMenu(false);
    setIsDownloading(false);
    setDownloadCooldown(false);
    if (downloadCooldownTimerRef.current) {
      clearTimeout(downloadCooldownTimerRef.current);
      downloadCooldownTimerRef.current = null;
    }
  }, [meta?.id]);

  useEffect(() => {
    return () => {
      if (downloadCooldownTimerRef.current) {
        clearTimeout(downloadCooldownTimerRef.current);
      }
      if (telemetryTimerRef.current) {
        clearTimeout(telemetryTimerRef.current);
      }
    };
  }, []);

  const flushViewerTelemetry = useCallback(async () => {
    if (!pendingTelemetryRef.current) return;
    const payload = pendingTelemetryRef.current;
    pendingTelemetryRef.current = null;
    try {
      await saveDriveViewerTelemetry(payload);
    } catch {
      // Best-effort telemetry; ignore network failures.
    }
  }, []);

  const handleViewerTelemetry = useCallback((event: Omit<ViewerTelemetryPayload, "fileId" | "fileName" | "fileMimeType">) => {
    if (!meta) return;
    pendingTelemetryRef.current = {
      fileId: meta.id,
      fileName: meta.name,
      fileMimeType: meta.mimeType,
      ...event,
    };

    if (telemetryTimerRef.current) {
      clearTimeout(telemetryTimerRef.current);
    }

    const immediate = event.eventType === "loaded" || event.eventType === "error" || event.eventType === "session_end";
    if (immediate) {
      void flushViewerTelemetry();
      return;
    }

    telemetryTimerRef.current = setTimeout(() => {
      telemetryTimerRef.current = null;
      void flushViewerTelemetry();
    }, 1200);
  }, [meta, flushViewerTelemetry]);

  useEffect(() => {
    const entries = meta?.pageNotes || [];
    const map: Record<number, FilePageNote> = {};
    for (const note of entries) {
      map[note.page] = note;
    }
    setPageNotes(map);
    setNotePanelOpen(false);
  }, [meta?.id, meta?.pageNotes]);

  useEffect(() => {
    setNoteDraft(pageNotes[currentPage]?.note || "");
  }, [currentPage, pageNotes]);

  useEffect(() => {
    if (!meta) return;
    saveDriveProgress({
      fileId: meta.id,
      fileName: meta.name,
      fileMimeType: meta.mimeType,
    }).catch(() => undefined);
  }, [meta]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tagName = target?.tagName?.toLowerCase();
      const isTypingTarget =
        tagName === "input" ||
        tagName === "textarea" ||
        tagName === "select" ||
        !!target?.isContentEditable;

      if (isTypingTarget) return;

      if (event.key === "ArrowLeft" && hasPrev && onPrev) {
        event.preventDefault();
        onPrev();
      }

      if (event.key === "ArrowRight" && hasNext && onNext) {
        event.preventDefault();
        onNext();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [hasPrev, hasNext, onPrev, onNext]);

  const handlePdfProgress = useCallback((page: number, total: number) => {
    setCurrentPage(page);
    saveProgress({ currentPage: page, totalPages: total });
  }, [saveProgress]);

  const handleVideoProgress = useCallback((time: number, duration: number) => {
    setCurrentTime(time);
    saveProgress({ currentTime: time, totalDuration: duration });
  }, [saveProgress]);

  const handleSavePageNote = useCallback(async () => {
    if (!meta || meta.fileType !== "pdf") return;
    setSavingNote(true);
    const clean = noteDraft.trim();
    try {
      const res = await upsertDrivePageNote({
        fileId: meta.id,
        fileName: meta.name,
        page: currentPage,
        note: clean,
      });

      if (res.deleted || !clean) {
        setPageNotes((prev) => {
          const next = { ...prev };
          delete next[currentPage];
          return next;
        });
        toast.success("Note cleared");
      } else {
        const upserted: FilePageNote = res.note || {
          _id: `${meta.id}-${currentPage}`,
          fileId: meta.id,
          fileName: meta.name,
          page: currentPage,
          note: clean,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        setPageNotes((prev) => ({
          ...prev,
          [currentPage]: upserted,
        }));
        toast.success("Note saved");
      }
    } catch {
      toast.error("Could not save this note right now.");
    } finally {
      setSavingNote(false);
    }
  }, [meta, noteDraft, currentPage]);

  const handleClearPageNote = useCallback(async () => {
    if (!meta || meta.fileType !== "pdf") return;
    setNoteDraft("");
    setSavingNote(true);
    try {
      await upsertDrivePageNote({
        fileId: meta.id,
        fileName: meta.name,
        page: currentPage,
        note: "",
      });
      setPageNotes((prev) => {
        const next = { ...prev };
        delete next[currentPage];
        return next;
      });
      toast.success("Note cleared");
    } catch {
      toast.error("Could not clear this note right now.");
    } finally {
      setSavingNote(false);
    }
  }, [meta, currentPage]);

  useScrollLock(true);

  useEffect(() => {
    document.documentElement.dataset.resourceViewerOpen = "true";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        if (showActionMenu) {
          setShowActionMenu(false);
          return;
        }
        if (notePanelOpen) {
          setNotePanelOpen(false);
          return;
        }
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      delete document.documentElement.dataset.resourceViewerOpen;
      window.removeEventListener("keydown", onKey);
    };
  }, [notePanelOpen, onClose, showActionMenu]);

  if (loading && !meta) {
    const loadingNode = (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Opening resource"
        data-lenis-prevent
        className="fixed inset-0 z-[90] bg-[#0B0B0B] text-white flex items-center justify-center overscroll-contain"
      >
        <ProgressLoader
          title="Opening resource"
          subtitle="Fetching file details..."
          progress={viewerProgress}
          tone="dark"
          className="max-w-sm px-6"
        />
      </div>
    );
    return typeof document !== "undefined" ? createPortal(loadingNode, document.body) : loadingNode;
  }

  if (!meta) return null;

  const colors = getFileTypeColor(meta.fileType);
  const typeLabel = getFileTypeLabel(meta.fileType);

  // Determine viewer type
  const isVideo = meta.fileType === "video";
  const isPDF = meta.fileType === "pdf";
  const isImage = meta.fileType === "image";
  const isEmbed = !!resolveEmbedSrc(meta);
  const canPreview = isPDF || isVideo || isImage || isEmbed;
  const canDirectDownload = !meta.mimeType.startsWith("application/vnd.google-apps.");
  const canConvertToPdf = meta.fileType === "google_doc" || meta.fileType === "google_sheet" || meta.fileType === "google_slide";

  const handleConvertToPdf = async () => {
    if (!canConvertToPdf || isConvertingPdf) return;
    setIsConvertingPdf(true);
    toast.info("Converting to PDF...");
    try {
      const accessToken = await getAccessToken();
      const exportUrl = getDrivePdfExportUrl(meta.id);
      const res = await fetch(`${exportUrl}?download=1`, {
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
        credentials: "include",
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(String(body?.detail || `HTTP ${res.status}`));
      }

      const blob = await res.blob();
      if (!blob || blob.size === 0) throw new Error("Empty PDF export");

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const baseName = meta.name.includes(".") ? meta.name.slice(0, meta.name.lastIndexOf(".")) : meta.name;
      a.download = `${baseName}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success("PDF download started");
      setShowActionMenu(false);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not convert this file to PDF.";
      toast.error(message || "Could not convert this file to PDF.");
    } finally {
      setIsConvertingPdf(false);
    }
  };

  const handleDownload = async () => {
    if (!canDirectDownload || isDownloading || downloadCooldown) return;
    setIsDownloading(true);
    toast.info("Preparing your download...");
    try {
      const accessToken = await getAccessToken();
      const streamUrl = getDriveStreamUrl(meta.id);
      const res = await fetch(`${streamUrl}?download=1`, {
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
        credentials: "include",
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const blob = await res.blob();
      if (!blob || blob.size === 0) throw new Error("Empty download");

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = meta.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success("Download started");
      setDownloadCooldown(true);
      if (downloadCooldownTimerRef.current) {
        clearTimeout(downloadCooldownTimerRef.current);
      }
      downloadCooldownTimerRef.current = setTimeout(() => {
        setDownloadCooldown(false);
        downloadCooldownTimerRef.current = null;
      }, 1500);
      setShowActionMenu(false);
    } catch {
      toast.error("Download failed. Please try again.");
    } finally {
      setIsDownloading(false);
    }
  };

  const viewerNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={meta.name}
      data-lenis-prevent
      className="fixed inset-0 z-[90] bg-[#141414] flex flex-col overscroll-contain"
    >
      {/* Top obsidian architectural bar */}
      <header className="flex items-center gap-3 px-3 sm:px-4 py-2.5 bg-[#0B0B0B] text-white border-b border-white/15 shrink-0">
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 w-8 h-8 border border-white/20 bg-white/[0.06] text-white flex items-center justify-center hover:bg-[#F02B42] hover:border-[#F02B42] transition-colors"
          title="Close viewer"
          aria-label="Close viewer"
        >
          <BackIcon className="w-4 h-4" />
        </button>
        <div className="flex-1 min-w-0">
          <h2 className="font-display font-medium text-white text-sm truncate">{meta.name}</h2>
          <div className="flex items-center gap-2 mt-0.5">
            <span className={`font-mono text-[9px] font-bold uppercase tracking-[0.12em] px-1.5 py-0.5 ${colors.bg} ${colors.text}`}>
              {typeLabel}
            </span>
            {meta.size && (
              <span className="font-mono text-[10px] text-white/50">{formatFileSize(meta.size)}</span>
            )}
          </div>
        </div>
        <div className="shrink-0 flex items-center gap-1">
          <button
            type="button"
            onClick={onPrev}
            disabled={!hasPrev || !onPrev}
            className="w-8 h-8 border border-white/20 bg-white/[0.06] text-white flex items-center justify-center hover:bg-white hover:text-[#070707] transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
            title="Previous resource (←)"
          >
            <ChevronLeftIcon className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onNext}
            disabled={!hasNext || !onNext}
            className="w-8 h-8 border border-white/20 bg-white/[0.06] text-white flex items-center justify-center hover:bg-white hover:text-[#070707] transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
            title="Next resource (→)"
          >
            <ChevronRightIcon className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="hidden lg:flex shrink-0 items-center gap-2">
          {onShareOffline && !isVideo && (
            <button
              type="button"
              onClick={onShareOffline}
              className="font-mono text-[10px] uppercase tracking-wider border border-[#8E74D1] px-3 py-1.5 font-bold flex items-center gap-1.5 bg-[#8E74D1] text-white hover:bg-white hover:text-[#070707] hover:border-white transition-colors"
              title="Share offline natively"
            >
              <svg aria-hidden="true" className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92 1.61 0 2.92-1.31 2.92-2.92 0-1.61-1.31-2.92-2.92-2.92z"/></svg>
              Share
            </button>
          )}
          {canConvertToPdf && (
            <button
              type="button"
              onClick={handleConvertToPdf}
              disabled={isConvertingPdf}
              className="font-mono text-[10px] uppercase tracking-wider border border-[#E0B434] px-3 py-1.5 font-bold flex items-center gap-1.5 bg-[#E0B434] text-[#070707] hover:bg-white hover:border-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              title="Convert and download as PDF"
            >
              {isConvertingPdf ? "Converting…" : "To PDF"}
            </button>
          )}

          {canDirectDownload && (
            <button
              type="button"
              onClick={handleDownload}
              disabled={isDownloading || downloadCooldown}
              className="font-mono text-[10px] uppercase tracking-wider border border-[#84CC3D] px-3 py-1.5 font-bold flex items-center gap-1.5 bg-[#84CC3D] text-[#070707] hover:bg-white hover:border-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              title="Download file"
            >
              {isDownloading ? "Downloading…" : downloadCooldown ? "Wait…" : "Download"}
            </button>
          )}

          {companionFiles.length > 1 && (
            <button
              type="button"
              onClick={() => {
                if (splitFileId) {
                  setSplitFileId(null);
                } else {
                  const other = companionFiles.find((f) => f.id !== meta.id);
                  if (other) setSplitFileId(other.id);
                }
              }}
              className={`font-mono text-[10px] uppercase tracking-wider border px-3 py-1.5 font-bold flex items-center gap-1.5 transition-colors ${
                splitFileId
                  ? "border-[#E0B434] bg-[#E0B434] text-[#070707]"
                  : "border-white/25 bg-white/[0.06] text-white hover:bg-white hover:text-[#070707]"
              }`}
              title="Open a second file side-by-side"
            >
              {splitFileId ? "Close Split" : "Split"}
            </button>
          )}

          <a
            href="/dashboard/growth/timer"
            target="_blank"
            rel="noopener noreferrer"
            className="font-mono text-[10px] uppercase tracking-wider border border-[#3EA898] bg-[#3EA898]/15 text-[#3EA898] px-3 py-1.5 font-bold flex items-center gap-1.5 hover:bg-[#3EA898] hover:text-[#070707] transition-colors"
            title="Start a Focus / Pomodoro timer in a new tab"
          >
            Focus ↗
          </a>

          {meta.webViewLink && (
            <a
              href={meta.webViewLink}
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono text-[10px] uppercase tracking-wider border border-white/25 bg-white/[0.06] text-white px-3 py-1.5 font-bold flex items-center gap-1.5 hover:bg-white hover:text-[#070707] transition-colors"
            >
              <ExternalLinkIcon className="w-3.5 h-3.5" />
              Drive
            </a>
          )}
        </div>

        <div className="lg:hidden relative shrink-0">
          <button
            type="button"
            onClick={() => setShowActionMenu((prev) => !prev)}
            className="w-8 h-8 border border-white/20 bg-white/[0.06] text-white flex items-center justify-center hover:bg-white hover:text-[#070707] transition-colors"
            title="More actions"
            aria-label="More actions"
          >
            <EllipsisVerticalIcon className="w-4 h-4" />
          </button>

          {showActionMenu && (
            <div className="absolute right-0 mt-2 w-48 border-2 border-[#070707] bg-white p-2 shadow-[0_12px_28px_rgba(0,0,0,0.28)] z-30 space-y-1.5">
              {onShareOffline && !isVideo && (
                <button
                  onClick={() => {
                    setShowActionMenu(false);
                    onShareOffline();
                  }}
                  className="w-full text-left flex items-center gap-2 px-3 py-2.5 rounded-xl bg-lavender text-snow border-2 border-navy font-bold text-xs mb-2"
                >
                  <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92 1.61 0 2.92-1.31 2.92-2.92 0-1.61-1.31-2.92-2.92-2.92z"/></svg>
                  Share
                </button>
              )}
              {canConvertToPdf && (
                <button
                  onClick={handleConvertToPdf}
                  disabled={isConvertingPdf}
                  className="w-full text-left flex items-center gap-2 px-3 py-2.5 rounded-xl bg-sunny text-navy border-2 border-navy font-bold text-xs disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isConvertingPdf ? (
                    <>
                      <span className="w-4 h-4 border-2 border-navy border-t-transparent rounded-full animate-spin" />
                      Converting...
                    </>
                  ) : (
                    <>
                      <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                        <path fillRule="evenodd" d="M12 3a.75.75 0 0 1 .75.75v8.69l2.72-2.72a.75.75 0 1 1 1.06 1.06l-4 4a.75.75 0 0 1-1.06 0l-4-4a.75.75 0 1 1 1.06-1.06l2.72 2.72V3.75A.75.75 0 0 1 12 3Zm-6.75 12a.75.75 0 0 1 .75.75v2.25A1.5 1.5 0 0 0 7.5 19.5h9a1.5 1.5 0 0 0 1.5-1.5v-2.25a.75.75 0 0 1 1.5 0v2.25A3 3 0 0 1 16.5 21h-9a3 3 0 0 1-3-3v-2.25a.75.75 0 0 1 .75-.75Z" clipRule="evenodd" />
                      </svg>
                      Convert to PDF
                    </>
                  )}
                </button>
              )}

              {canDirectDownload && (
                <button
                  onClick={handleDownload}
                  disabled={isDownloading || downloadCooldown}
                  className="w-full text-left flex items-center gap-2 px-3 py-2.5 rounded-xl bg-lime text-navy border-2 border-navy font-bold text-xs disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isDownloading ? (
                    <>
                      <span className="w-4 h-4 border-2 border-navy border-t-transparent rounded-full animate-spin" />
                      Downloading...
                    </>
                  ) : downloadCooldown ? (
                    <>
                      <span className="w-4 h-4 rounded-full bg-navy/50" />
                      Please wait...
                    </>
                  ) : (
                    <>
                      <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                        <path fillRule="evenodd" d="M12 2.25a.75.75 0 0 1 .75.75v10.19l2.72-2.72a.75.75 0 1 1 1.06 1.06l-4 4a.75.75 0 0 1-1.06 0l-4-4a.75.75 0 1 1 1.06-1.06l2.72 2.72V3a.75.75 0 0 1 .75-.75Zm-8.25 12a.75.75 0 0 1 .75.75v3a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-3a.75.75 0 0 1 1.5 0v3a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-3a.75.75 0 0 1 .75-.75Z" clipRule="evenodd" />
                      </svg>
                      Download
                    </>
                  )}
                </button>
              )}

              {companionFiles.length > 1 && (
            <button
              type="button"
              onClick={() => {
                if (splitFileId) {
                  setSplitFileId(null);
                } else {
                  const other = companionFiles.find((f) => f.id !== meta.id);
                  if (other) setSplitFileId(other.id);
                }
              }}
              className={`font-mono text-[10px] uppercase tracking-wider border px-3 py-1.5 font-bold flex items-center gap-1.5 transition-colors ${
                splitFileId
                  ? "border-[#E0B434] bg-[#E0B434] text-[#070707]"
                  : "border-white/25 bg-white/[0.06] text-white hover:bg-white hover:text-[#070707]"
              }`}
              title="Open a second file side-by-side"
            >
              {splitFileId ? "Close Split" : "Split"}
            </button>
          )}

          <a
            href="/dashboard/growth/timer"
            target="_blank"
            rel="noopener noreferrer"
            className="font-mono text-[10px] uppercase tracking-wider border border-[#3EA898] bg-[#3EA898]/15 text-[#3EA898] px-3 py-1.5 font-bold flex items-center gap-1.5 hover:bg-[#3EA898] hover:text-[#070707] transition-colors"
            title="Start a Focus / Pomodoro timer in a new tab"
          >
            Focus ↗
          </a>

          {meta.webViewLink && (
                <a
                  href={meta.webViewLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setShowActionMenu(false)}
                  className="mt-2 w-full text-left flex items-center gap-2 px-3 py-2.5 rounded-xl bg-navy text-lime border-2 border-lime font-bold text-xs"
                >
                  <ExternalLinkIcon className="w-4 h-4" />
                  Open in Drive
                </a>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Viewer area (supports side-by-side Split View on desktop) */}
      <div
        data-lenis-prevent
        className={`flex-1 overflow-hidden relative overscroll-contain ${
          splitFileId ? "flex flex-col lg:flex-row" : ""
        }`}
      >
        <div className={splitFileId ? "flex-1 min-w-0 min-h-0 relative flex flex-col border-b lg:border-b-0 lg:border-r-2 lg:border-[#070707]" : "w-full h-full relative"}>
        {loading && (
          <div className="absolute top-3 right-3 z-20 border-2 border-[#070707] bg-white px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-[#070707]">
            Loading next resource...
          </div>
        )}
        {isPDF && (
          <PDFViewer
            fileId={meta.id}
            meta={meta}
            token={resolvedToken}
            onProgressUpdate={handlePdfProgress}
            onTelemetry={handleViewerTelemetry}
          />
        )}
        {isVideo && (
          <VideoPlayer
            fileId={meta.id}
            meta={meta}
            token={resolvedToken}
            onProgressUpdate={handleVideoProgress}
          />
        )}
        {isImage && <ImageViewer fileId={meta.id} meta={meta} token={resolvedToken} />}
        {isEmbed && !isPDF && !isVideo && !isImage && <EmbedViewer meta={meta} />}
        </div>

        {splitFileId && (
          <SplitCompanionPane
            fileId={splitFileId}
            files={companionFiles.filter((f) => f.id !== meta.id)}
            token={resolvedToken}
            onChangeFile={setSplitFileId}
            onClose={() => setSplitFileId(null)}
          />
        )}

        {!canPreview && (
          <div className="flex flex-col items-center justify-center h-full gap-4 p-8">
            <div className={`w-20 h-20 rounded-2xl flex items-center justify-center ${colors.bg}`}>
              <svg aria-hidden="true" className={`w-10 h-10 ${colors.text}`} viewBox="0 0 24 24" fill="currentColor">
                <path fillRule="evenodd" d="M5.625 1.5c-1.036 0-1.875.84-1.875 1.875v17.25c0 1.035.84 1.875 1.875 1.875h12.75c1.035 0 1.875-.84 1.875-1.875V12.75A3.75 3.75 0 0 0 16.5 9h-1.875a1.875 1.875 0 0 1-1.875-1.875V5.25A3.75 3.75 0 0 0 9 1.5H5.625Z" clipRule="evenodd" />
                <path d="M12.971 1.816A5.23 5.23 0 0 1 14.25 5.25v1.875c0 .207.168.375.375.375H16.5a5.23 5.23 0 0 1 3.434 1.279 9.768 9.768 0 0 0-6.963-6.963Z" />
              </svg>
            </div>
            <div className="text-center">
              <h3 className="font-display font-black text-navy text-lg mb-1">Preview not available</h3>
              <p className="text-slate text-sm mb-4">This file type can&apos;t be previewed in-app.</p>
              {companionFiles.length > 1 && (
            <button
              type="button"
              onClick={() => {
                if (splitFileId) {
                  setSplitFileId(null);
                } else {
                  const other = companionFiles.find((f) => f.id !== meta.id);
                  if (other) setSplitFileId(other.id);
                }
              }}
              className={`font-mono text-[10px] uppercase tracking-wider border px-3 py-1.5 font-bold flex items-center gap-1.5 transition-colors ${
                splitFileId
                  ? "border-[#E0B434] bg-[#E0B434] text-[#070707]"
                  : "border-white/25 bg-white/[0.06] text-white hover:bg-white hover:text-[#070707]"
              }`}
              title="Open a second file side-by-side"
            >
              {splitFileId ? "Close Split" : "Split"}
            </button>
          )}

          <a
            href="/dashboard/growth/timer"
            target="_blank"
            rel="noopener noreferrer"
            className="font-mono text-[10px] uppercase tracking-wider border border-[#3EA898] bg-[#3EA898]/15 text-[#3EA898] px-3 py-1.5 font-bold flex items-center gap-1.5 hover:bg-[#3EA898] hover:text-[#070707] transition-colors"
            title="Start a Focus / Pomodoro timer in a new tab"
          >
            Focus ↗
          </a>

          {meta.webViewLink && (
                <a
                  href={meta.webViewLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 bg-lime border-[3px] border-navy rounded-xl px-6 py-3 press-4 press-navy font-display font-black text-navy text-sm"
                >
                  <ExternalLinkIcon className="w-4 h-4" />
                  Open in Google Drive
                </a>
              )}
            </div>
          </div>
        )}

        {isPDF && (
          <PageNoteFab
            open={notePanelOpen}
            page={currentPage}
            noteDraft={noteDraft}
            hasSavedNote={Boolean(pageNotes[currentPage]?.note?.trim())}
            saving={savingNote}
            onToggle={() => setNotePanelOpen((prev) => !prev)}
            onChange={setNoteDraft}
            onSave={handleSavePageNote}
            onClear={handleClearPageNote}
          />
        )}
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(viewerNode, document.body) : viewerNode;
}

/** Authenticated Blob loader for Split-View companion PDFs (fixes 401 in iframe + uses IndexedDB cache). */
function SplitCompanionPane({
  fileId,
  files,
  token,
  onChangeFile,
  onClose,
}: {
  fileId: string;
  files: Array<{ id: string; name: string; fileType: string }>;
  token: string | null;
  onChangeFile: (id: string) => void;
  onClose: () => void;
}) {
  const { getAccessToken } = useAuth();
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const companion = files.find((f) => f.id === fileId);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;

    (async () => {
      setStatus("loading");
      setBlobUrl(null);
      try {
        const cached = await getCachedFile(fileId);
        if (cached && cached.size > 0 && !cancelled) {
          objectUrl = URL.createObjectURL(cached);
          setBlobUrl(objectUrl);
          setStatus("ready");
          return;
        }
        const authToken = token || (await getAccessToken());
        const res = await fetch(getDriveStreamUrl(fileId), {
          headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
          credentials: "include",
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        if (cancelled || blob.size === 0) return;
        void cacheFile(fileId, blob, companion?.name || "Document", blob.type || "application/pdf");
        objectUrl = URL.createObjectURL(blob);
        setBlobUrl(objectUrl);
        setStatus("ready");
      } catch {
        if (!cancelled) setStatus("error");
      }
    })();

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [companion?.name, fileId, getAccessToken, token]);

  return (
    <div className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#141414]">
      <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#0B0B0B] text-white border-b border-white/15 shrink-0">
        <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-[#E0B434] shrink-0">
          Split View
        </span>
        <select
          value={fileId}
          onChange={(e) => onChangeFile(e.target.value)}
          aria-label="Choose companion file"
          className="flex-1 min-w-0 bg-[#191919] border border-white/25 px-2 py-1 text-[11px] text-white focus:outline-none focus:border-[#E0B434]"
        >
          {files.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close split view"
          className="w-6 h-6 border border-white/20 text-white/70 hover:text-white flex items-center justify-center shrink-0"
        >
          ×
        </button>
      </div>
      {status === "loading" && (
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center space-y-2">
            <div className="mx-auto w-6 h-6 border-2 border-[#E0B434] border-t-transparent animate-spin" />
            <p className="font-mono text-[10px] uppercase tracking-wider text-white/60">
              Loading companion PDF…
            </p>
          </div>
        </div>
      )}
      {status === "error" && (
        <div className="flex-1 flex items-center justify-center p-6 text-center">
          <p className="font-mono text-xs text-[#F02B42]">
            Could not load this companion file right now.
          </p>
        </div>
      )}
      {status === "ready" && blobUrl && (
        <iframe
          key={blobUrl}
          src={blobUrl}
          title={companion?.name || "Companion document"}
          className="flex-1 w-full bg-white"
        />
      )}
    </div>
  );
}
