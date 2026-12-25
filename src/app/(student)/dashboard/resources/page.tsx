"use client";

import { useEffect, useState, useCallback, useRef, Suspense } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { getApiUrl } from "@/lib/api";
import { GearSpinner } from "@/components/ui/GearSpinner";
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
import { Modal } from "@/components/ui/Modal";
import { useScrollLock } from "@/hooks/useScrollLock";
import { toast } from "sonner";
import Pagination from "@/components/ui/Pagination";
import { useDrive } from "@/hooks/useDrive";
import { type DriveItem, getDriveStreamUrl } from "@/lib/api/drive";

const DriveExplorer = dynamic(() => import("@/components/dashboard/drive/DriveExplorer"), { ssr: false });
const ResourceViewer = dynamic(() => import("@/components/dashboard/drive/ResourceViewer"), { ssr: false });
import { getAllOfflineResourceIds, getOfflineResource } from "@/lib/indexedDB";

/* ─── Types ──────────────────────────────────────────────────────── */

interface Resource {
  _id: string;
  title: string;
  description: string;
  type: string;
  courseCode: string;
  level: number;
  semester?: string | null;
  url: string;
  driveFileId?: string;
  youtubeVideoId?: string;
  fileType?: string;
  fileSize?: number;
  fileFormat?: string;
  uploadedBy?: string;
  uploaderName?: string;
  tags?: string[];
  viewCount?: number;
  averageRating?: number;
  ratingCount?: number;
  ratings?: { userId: string; rating: number }[];
  commentsCount?: number;
  comments?: { _id: string; userId: string; userName: string; comment: string; createdAt: string }[];
  authorId?: string;
  authorName?: string;
  isApproved?: boolean;
  status?: string;
  feedback?: string;
  createdAt: string;
}

/* ─── Constants ──────────────────────────────────────────────────── */

const RESOURCE_TYPES = [
  { value: "all", label: "All" },
  { value: "slide", label: "Slides" },
  { value: "pastQuestion", label: "Past Questions" },
  { value: "note", label: "Notes" },
  { value: "textbook", label: "Textbooks" },
  { value: "video", label: "Videos" },
];

const SEMESTERS = [
  { value: "all", label: "All" },
  { value: "first", label: "1st Sem" },
  { value: "second", label: "2nd Sem" },
];

const LEVELS: Array<{ value: "all" | number; label: string }> = [
  { value: "all", label: "All" },
  { value: 100, label: "100L" },
  { value: 200, label: "200L" },
  { value: 300, label: "300L" },
  { value: 400, label: "400L" },
  { value: 500, label: "500L" },
];

const RESOURCES_RECENT_FILE_IDS_KEY = "resources_drive_recent_file_ids";
const MAX_RESOURCES_RECENT_FILE_IDS = 150;

const RESOURCE_TYPE_META: Record<string, { label: string; color: string; ink: string }> = {
  slide: { label: "Slide", color: "#F02B42", ink: "#FFFFFF" },
  pastQuestion: { label: "Past Q", color: "#E0B434", ink: "#070707" },
  note: { label: "Note", color: "#3EA898", ink: "#070707" },
  textbook: { label: "Textbook", color: "#8E74D1", ink: "#FFFFFF" },
  video: { label: "Video", color: "#84CC3D", ink: "#070707" },
};

const formatFileSize = (bytes: number) => {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
};

/* ─── Filter Panel ───────────────────────────────────────────────── */

interface FilterPanelProps {
  isOpen: boolean;
  onClose: () => void;
  anchorRef: React.RefObject<HTMLButtonElement | null>;
  typeFilter: string;
  setTypeFilter: (v: string) => void;
  levelFilter: number | "all";
  setLevelFilter: (v: number | "all") => void;
  semesterFilter: "all" | "first" | "second";
  setSemesterFilter: (v: "all" | "first" | "second") => void;
  courseCodeFilter: string;
  setCourseCodeFilter: (v: string) => void;
  sortBy: "createdAt" | "viewCount" | "rating";
  setSortBy: (v: "createdAt" | "viewCount" | "rating") => void;
  studentLevel: number | null;
}

function FilterPanel({
  isOpen, onClose, anchorRef,
  typeFilter, setTypeFilter,
  levelFilter, setLevelFilter,
  semesterFilter, setSemesterFilter,
  courseCodeFilter, setCourseCodeFilter,
  sortBy, setSortBy,
  studentLevel,
}: FilterPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  useScrollLock(isOpen);

  // Close on outside click or Escape
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: MouseEvent) => {
      if (
        panelRef.current && !panelRef.current.contains(e.target as Node) &&
        anchorRef.current && !anchorRef.current.contains(e.target as Node)
      ) {
        onClose();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", handler);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", handler);
      window.removeEventListener("keydown", onKey);
    };
  }, [isOpen, onClose, anchorRef]);

  const clearAll = () => {
    setTypeFilter("all");
    setLevelFilter(studentLevel ?? "all");
    setSemesterFilter("all");
    setCourseCodeFilter("");
    setSortBy("createdAt");
  };

  if (!isOpen) return null;

  const chipBase = "px-3 py-1.5 font-mono font-bold text-[10px] uppercase tracking-wider border transition-colors cursor-pointer";
  const chipOn = (classes: string) => `${chipBase} ${classes}`;
  const chipOff = `${chipBase} bg-[#FAFAFA] border-black/15 text-black/65 hover:text-[#070707] hover:border-[#070707]`;

  return (
    <div
      ref={panelRef}
      data-lenis-prevent
      className="absolute right-0 top-[calc(100%+8px)] w-[calc(100vw-2.5rem)] max-w-[480px] max-h-[70vh] overflow-y-auto overscroll-contain bg-white border-2 border-[#070707] p-5 shadow-[0_12px_32px_rgba(7,7,7,0.18)] z-30"
    >
      {/* Type */}
      <div className="mb-4">
        <p className="font-mono text-[10px] font-bold text-black/45 uppercase tracking-[0.14em] mb-2">Type</p>
        <div className="flex flex-wrap gap-1.5">
          {RESOURCE_TYPES.map((t) => (
            <button key={t.value} type="button" onClick={() => setTypeFilter(t.value)}
              className={typeFilter === t.value ? chipOn("bg-[#0B0B0B] text-white border-[#0B0B0B]") : chipOff}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Semester */}
      <div className="mb-4">
        <p className="font-mono text-[10px] font-bold text-black/45 uppercase tracking-[0.14em] mb-2">Semester</p>
        <div className="flex flex-wrap gap-1.5">
          {SEMESTERS.map((s) => (
            <button key={s.value} type="button" onClick={() => setSemesterFilter(s.value as "all" | "first" | "second")}
              className={semesterFilter === s.value ? chipOn("bg-[#F02B42] text-white border-[#F02B42]") : chipOff}>
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Level */}
      <div className="mb-4">
        <div className="flex items-center gap-3 mb-2">
          <p className="font-mono text-[10px] font-bold text-black/45 uppercase tracking-[0.14em]">Level</p>
          {studentLevel && levelFilter !== studentLevel && (
            <button type="button" onClick={() => setLevelFilter(studentLevel)}
              className="font-mono text-[10px] font-bold text-[#15574D] uppercase tracking-wider hover:underline">
              My level ({studentLevel}L)
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {LEVELS.map((l) => (
            <button key={l.value} type="button" onClick={() => setLevelFilter(l.value)}
              className={levelFilter === l.value ? chipOn("bg-[#8E74D1] text-white border-[#8E74D1]") : chipOff}>
              {l.label}{l.value === studentLevel ? " ★" : ""}
            </button>
          ))}
        </div>
      </div>

      {/* Course code */}
      <div className="mb-4">
        <div className="flex items-center gap-3 mb-2">
          <p className="font-mono text-[10px] font-bold text-black/45 uppercase tracking-[0.14em]">Course Code</p>
          {courseCodeFilter && (
            <button type="button" onClick={() => setCourseCodeFilter("")}
              className="font-mono text-[10px] font-bold text-[#F02B42] uppercase tracking-wider hover:underline">
              Clear ({courseCodeFilter.toUpperCase()})
            </button>
          )}
        </div>
        <input
          type="text"
          value={courseCodeFilter}
          onChange={(e) => setCourseCodeFilter(e.target.value)}
          placeholder="e.g. MEE 301"
          title="Filter by course code"
          className="w-full px-3.5 py-2 bg-[#FAFAFA] border border-black/25 text-sm text-[#070707] placeholder:text-black/40 focus:outline-none focus:border-[#070707]"
        />
      </div>

      {/* Sort */}
      <div className="mb-4">
        <p className="font-mono text-[10px] font-bold text-black/45 uppercase tracking-[0.14em] mb-2">Sort By</p>
        <div className="flex flex-wrap gap-1.5">
          {(["createdAt", "viewCount", "rating"] as const).map((s) => (
            <button key={s} type="button" onClick={() => setSortBy(s)}
              className={sortBy === s ? chipOn("bg-[#E0B434] text-[#070707] border-[#E0B434]") : chipOff}>
              {s === "createdAt" ? "Newest" : s === "viewCount" ? "Most Viewed" : "Top Rated"}
            </button>
          ))}
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between pt-3 border-t border-black/10">
        <button type="button" onClick={clearAll} className="font-mono text-[10px] font-bold text-black/55 uppercase tracking-wider hover:text-[#F02B42] transition-colors">
          Clear All
        </button>
        <button type="button" onClick={onClose}
          data-cursor="button"
          className="px-4 py-2 bg-[#84CC3D] border border-[#070707] font-mono font-bold text-[11px] uppercase tracking-wider text-[#070707] hover:bg-[#0B0B0B] hover:text-white transition-colors"
        >
          Done
        </button>
      </div>
    </div>
  );
}

/* ─── Main Page ─────────────────────────────────────────────────── */

function ResourcesPageInner() {
  const { user, userProfile, getAccessToken } = useAuth();
  const searchParams = useSearchParams();
  const highlightParam = searchParams.get("highlight");
  const [highlightedResourceId, setHighlightedResourceId] = useState<string | null>(null);
  const drive = useDrive("resources_drive");
  const [resourcesRecentFileIds, setResourcesRecentFileIds] = useState<Set<string>>(new Set());

  // ── Tab state ──
  const [activeTab, setActiveTab] = useState<"library" | "drive">(highlightParam ? "library" : "drive");

  // ── Library state ──
  const studentLevel = parseInt(String(userProfile?.level || userProfile?.currentLevel || "0")) || null;
  const [resources, setResources] = useState<Resource[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [isFetching, setIsFetching] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [levelFilter, setLevelFilter] = useState<number | "all">("all");
  const [semesterFilter, setSemesterFilter] = useState<"all" | "first" | "second">("all");
  const [courseCodeFilter, setCourseCodeFilter] = useState("");
  const [sortBy, setSortBy] = useState<"createdAt" | "viewCount" | "rating">("createdAt");
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [mySubmissions, setMySubmissions] = useState<Resource[]>([]);
  const [showMySubmissions, setShowMySubmissions] = useState(false);
  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(new Set());
  
  const [offlineResourceIds, setOfflineResourceIds] = useState<Set<string>>(new Set());
  
  const [showBookmarked, setShowBookmarked] = useState(false);
  const [bookmarkedResources, setBookmarkedResources] = useState<Resource[]>([]);
  const [ratingLoading, setRatingLoading] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const PAGE_SIZE = 12;
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [debouncedCourseCode, setDebouncedCourseCode] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const filterBtnRef = useRef<HTMLButtonElement>(null);

  const [uploadForm, setUploadForm] = useState({
    title: "", description: "", type: "note", courseCode: "",
    level: 300, semester: "first" as "first" | "second", tags: "", url: "",
  });

  // Count active non-default filters
  const activeFilterCount = [
    typeFilter !== "all",
    levelFilter !== studentLevel && levelFilter !== "all",
    semesterFilter !== "all",
    !!courseCodeFilter,
    sortBy !== "createdAt",
  ].filter(Boolean).length;

  const driveFileSequence = (drive.searchResults ?? drive.items).filter((item) => !item.isFolder);
  const scopedRecentFiles = drive.recentFiles.filter((entry) => resourcesRecentFileIds.has(entry.fileId));
  const currentDriveFileIndex = drive.viewingFile
    ? driveFileSequence.findIndex((item) => item.id === drive.viewingFile?.id)
    : -1;

  useEffect(() => {
    if (!highlightParam) return;
    setActiveTab("library");
    if (resources.length === 0) return;
    const match = resources.find((r) => r._id === highlightParam);
    if (!match) return;
    setHighlightedResourceId(highlightParam);
    const scrollTimer = window.setTimeout(() => {
      document.getElementById(`resource-${highlightParam}`)?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, 120);
    const clearTimer = window.setTimeout(() => setHighlightedResourceId(null), 4500);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [highlightParam, resources]);

  const upsertResourcesRecentFileId = useCallback((fileId: string) => {
    if (!fileId) return;
    setResourcesRecentFileIds((prev) => {
      const nextList = [fileId, ...Array.from(prev).filter((id) => id !== fileId)].slice(0, MAX_RESOURCES_RECENT_FILE_IDS);
      if (typeof window !== "undefined") {
        window.localStorage.setItem(RESOURCES_RECENT_FILE_IDS_KEY, JSON.stringify(nextList));
      }
      return new Set(nextList);
    });
  }, []);

  const openDriveFile = useCallback((item: DriveItem) => {
    if (!item.isFolder) {
      upsertResourcesRecentFileId(item.id);
    }
    drive.openFile(item);
  }, [drive, upsertResourcesRecentFileId]);

  const openPrevDriveFile = () => {
    if (currentDriveFileIndex <= 0) return;
    const prev = driveFileSequence[currentDriveFileIndex - 1];
    if (prev) openDriveFile(prev);
  };

  const openNextDriveFile = () => {
    if (currentDriveFileIndex < 0 || currentDriveFileIndex >= driveFileSequence.length - 1) return;
    const next = driveFileSequence[currentDriveFileIndex + 1];
    if (next) openDriveFile(next);
  };

  // ── Effects ──

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(RESOURCES_RECENT_FILE_IDS_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;
      const validIds = parsed.filter((id): id is string => typeof id === "string" && id.length > 0);
      setResourcesRecentFileIds(new Set(validIds));
    } catch {
      setResourcesRecentFileIds(new Set());
    }
  }, []);

  useEffect(() => {
    if (studentLevel && levelFilter === "all") setLevelFilter(studentLevel);
    if (studentLevel) setUploadForm((f) => ({ ...f, level: studentLevel }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentLevel]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery), 400);
    return () => clearTimeout(t);
  }, [searchQuery]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedCourseCode(courseCodeFilter), 300);
    return () => clearTimeout(t);
  }, [courseCodeFilter]);

  useEffect(() => {
    if (!user) return;
    setPage(1);
    fetchResources(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, typeFilter, levelFilter, semesterFilter, sortBy, debouncedSearch, debouncedCourseCode]);

  useEffect(() => {
    if (user && page > 1) fetchResources(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  useEffect(() => {
    if (user) fetchMySubmissions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  useEffect(() => {
    // Check IndexedDB for offline resources
    getAllOfflineResourceIds().then(ids => {
      setOfflineResourceIds(new Set(ids));
    }).catch(() => {});
  }, [resources]); // refresh when resources load

  // ── Library actions ──

  const fetchMySubmissions = async () => {
    if (!user) return;
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/resources/my"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) setMySubmissions(await res.json());
    } catch { /* non-critical */ }
  };

  const fetchResources = useCallback(async (p: number = page) => {
    if (!user) return;
    try {
      setIsFetching(true);
      const token = await getAccessToken();
      const params = new URLSearchParams();
      if (typeFilter !== "all") params.append("type", typeFilter);
      if (levelFilter !== "all") params.append("level", levelFilter.toString());
      if (semesterFilter !== "all") params.append("semester", semesterFilter);
      if (debouncedCourseCode.trim()) params.append("courseCode", debouncedCourseCode.trim().toUpperCase());
      if (debouncedSearch.trim()) params.append("search", debouncedSearch.trim());
      params.append("sortBy", sortBy);
      params.append("approved", "true");
      params.append("pageSize", PAGE_SIZE.toString());
      params.append("page", p.toString());
      const res = await fetch(getApiUrl(`/api/v1/resources?${params}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setResources(data.resources);
        setTotalCount(data.total ?? data.resources.length);
        const ps = data.pageSize ?? PAGE_SIZE;
        setTotalPages(Math.max(1, Math.ceil((data.total ?? data.resources.length) / ps)));
      }
    } catch { /* silent */ } finally {
      setIsFetching(false);
      setInitialLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, typeFilter, levelFilter, semesterFilter, debouncedCourseCode, sortBy, debouncedSearch]);

  const handleAddResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadForm.url || !user) return;
    try {
      setUploading(true);
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/resources/add"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(uploadForm),
      });
      if (res.ok) {
        toast.success("Resource Added", { description: "Resource added! It will appear after approval." });
        setShowUploadModal(false);
        setUploadForm({ title: "", description: "", type: "note", courseCode: "", level: studentLevel ?? 300, semester: "first", tags: "", url: "" });
        fetchResources(1);
        fetchMySubmissions();
      } else {
        const err = await res.json();
        toast.error("Upload Failed", { description: `Failed: ${err.detail}` });
      }
    } catch { toast.error("Upload Failed", { description: "Failed to add resource" }); }
    finally { setUploading(false); }
  };

  const handleViewResource = async (resourceId: string, url: string) => {
    if (!user) return;
    window.open(url, "_blank");
    setResources((prev) => prev.map((r) => r._id === resourceId ? { ...r, viewCount: (r.viewCount ?? 0) + 1 } : r));
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/resources/${resourceId}/view`), {
        method: "POST", headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setResources((prev) => prev.map((r) => r._id === resourceId ? { ...r, viewCount: data.viewCount } : r));
      }
    } catch { /* non-critical */ }
  };

  const handleP2PShareResource = async (resource: Resource) => {
    if (resource.type === "video") {
      toast.error("Offline share not supported for videos.");
      return;
    }

    if (typeof navigator === "undefined" || !navigator.share || !navigator.canShare) {
      toast.error("Native share is not supported on your browser/device.");
      return;
    }
    
    const loadingToastId = toast.loading("Preparing file for transfer...");
    try {
      let blob: Blob;
      if (offlineResourceIds.has(resource._id)) {
        const offlineData = await getOfflineResource(resource._id);
        if (offlineData) {
          blob = offlineData.blob;
        } else {
          throw new Error("Corrupted local copy");
        }
      } else {
        let fetchUrl = resource.url;
        let token = null;
        if (resource.driveFileId) {
          fetchUrl = getDriveStreamUrl(resource.driveFileId);
          token = await getAccessToken();
        }
        const res = await fetch(fetchUrl, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          credentials: "include"
        });
        if (!res.ok) throw new Error("Failed to fetch file");
        blob = await res.blob();
      }
      
      let ext = "pdf";
      const mime = blob.type.toLowerCase();
      if (mime.includes("pdf")) ext = "pdf";
      else if (mime.includes("wordprocessingml")) ext = "docx";
      else if (mime.includes("msword")) ext = "doc";
      else if (mime.includes("presentationml")) ext = "pptx";
      else if (mime.includes("ms-powerpoint")) ext = "ppt";
      else if (mime.includes("spreadsheetml")) ext = "xlsx";
      else if (mime.includes("ms-excel")) ext = "xls";
      else if (mime.includes("image/jpeg")) ext = "jpg";
      else if (mime.includes("image/png")) ext = "png";
      else if (resource.type === "slide") ext = "ppt";
      
      const file = new File([blob], `${resource.title}.${ext}`, { type: blob.type || "application/octet-stream" });
      if (navigator.canShare({ files: [file] })) {
        toast.dismiss(loadingToastId);
        await navigator.share({ title: resource.title, files: [file] });
      } else {
        throw new Error("Cannot share this file type natively.");
      }
    } catch (e) {
      toast.dismiss(loadingToastId);
      toast.error("Fetch Failed", { description: "Could not fetch file for offline sharing (CORS or network error). Try opening it first." });
    }
  };

  const handleDriveShareOffline = async (item: DriveItem) => {
    if (item.fileType === "video" || item.isFolder) {
      toast.error("Offline share not supported for this item type.");
      return;
    }

    if (typeof navigator === "undefined" || !navigator.share || !navigator.canShare) {
      toast.error("Native share is not supported on your browser/device.");
      return;
    }
    
    const loadingToastId = toast.loading("Preparing file for transfer...");
    try {
      let blob: Blob;
      if (offlineResourceIds.has(item.id)) {
        const offlineData = await getOfflineResource(item.id);
        if (offlineData) {
          blob = offlineData.blob;
        } else {
          throw new Error("Corrupted local copy");
        }
      } else {
        const fetchUrl = getDriveStreamUrl(item.id);
        const token = await getAccessToken();
        const res = await fetch(fetchUrl, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          credentials: "include"
        });
        if (!res.ok) throw new Error("Failed to fetch file");
        blob = await res.blob();
      }

      const file = new File([blob], item.name, { type: blob.type || "application/octet-stream" });
      if (navigator.canShare({ files: [file] })) {
        toast.dismiss(loadingToastId);
        await navigator.share({ title: item.name, files: [file] });
      } else {
        throw new Error("Cannot share this file type natively.");
      }
    } catch (e: unknown) {
      console.error("[NativeShare] Error:", e);
      toast.dismiss(loadingToastId);
      toast.error("Share Failed", { description: "Could not share file from Drive." });
    }
  };

  const fetchBookmarks = useCallback(async () => {
    if (!user) return;
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/resources/bookmarked"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data: Resource[] = await res.json();
        setBookmarkedIds(new Set(data.map((r) => r._id)));
        setBookmarkedResources(data);
      }
    } catch { /* non-critical */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  useEffect(() => { fetchBookmarks(); }, [fetchBookmarks]);

  const handleBookmark = async (resourceId: string) => {
    if (!user) return;
    setBookmarkedIds((prev) => {
      const n = new Set(prev);
      if (n.has(resourceId)) n.delete(resourceId);
      else n.add(resourceId);
      return n;
    });
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/resources/${resourceId}/bookmark`), {
        method: "POST", headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        if (data.bookmarked) setBookmarkedIds((prev) => new Set(prev).add(resourceId));
        else setBookmarkedIds((prev) => { const n = new Set(prev); n.delete(resourceId); return n; });
        fetchBookmarks();
      }
    } catch {
      setBookmarkedIds((prev) => {
        const n = new Set(prev);
        if (n.has(resourceId)) n.delete(resourceId);
        else n.add(resourceId);
        return n;
      });
    }
  };

  const handleRate = async (resourceId: string, rating: number) => {
    if (!user || ratingLoading) return;
    setRatingLoading(resourceId);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/resources/${resourceId}/rate`), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ rating }),
      });
      if (res.ok) {
        const data = await res.json();
        setResources((prev) => prev.map((r) => r._id === resourceId ? { ...r, averageRating: data.averageRating, ratingCount: data.ratingCount } : r));
        toast.success("Rated!", { description: `You gave this resource ${rating} star${rating > 1 ? "s" : ""}` });
      } else toast.error("Rating Failed", { description: "Could not submit your rating" });
    } catch { toast.error("Rating Failed", { description: "Something went wrong" }); }
    finally { setRatingLoading(null); }
  };

  // ── Render ──

  if (initialLoading && activeTab === "library") {
    return (
      <div className="min-h-screen bg-[#F2F2F2]">
        <div className="bg-[#070707] text-white border-b border-white/[0.12] px-5 sm:px-10 py-14 text-center">
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/45">
            Academic Vault
          </p>
          <h1 className="font-display font-normal text-4xl sm:text-5xl text-white mt-2">Resource Library.</h1>
        </div>
        <div className="flex-1 flex items-center justify-center min-h-[55vh]">
          <div className="text-center space-y-3">
            <GearSpinner size={34} className="text-[#070707] mx-auto" label="Loading resources" />
            <p className="font-mono text-[10px] font-bold text-[#070707]/60 uppercase tracking-[0.2em]">Loading academic vault...</p>
          </div>
        </div>
      </div>
    );
  }

  const canSubmitUpload =
    !uploading &&
    Boolean(
      uploadForm.title.trim() &&
        uploadForm.description.trim() &&
        uploadForm.courseCode.trim() &&
        uploadForm.url.trim()
    );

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
                Academic Vault{studentLevel ? ` · Level ${studentLevel}` : ""}
              </span>

              <TextReveal
                as="h1"
                trigger="onAppear"
                duration={140}
                pause={0}
                delay={0}
                text="Resource Library."
                revealColor="#F02B42"
                revealColor2="#FFFFFF"
                beforeColor="rgba(255,255,255,0.14)"
                afterColor="#FFFFFF"
                className="font-display font-normal tracking-[-0.035em] text-4xl sm:text-5xl lg:text-6xl text-white leading-[1.02]"
              />

              <p className="text-sm sm:text-base text-white/65 max-w-lg leading-relaxed">
                Past questions, lecture notes, course slides, and department Drive archives.
              </p>

              {/* Clean labeled segmented switch + add action */}
              <div className="flex flex-wrap items-end justify-center gap-4 pt-4">
                <div className="flex flex-col items-center gap-1.5">
                  <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-white/45">
                    Switch View
                  </span>
                  <div
                    role="tablist"
                    aria-label="Resource view"
                    className="inline-flex items-stretch border border-white/20 bg-white/[0.04] p-0.5"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === "drive"}
                      data-cursor="button"
                      onClick={() => setActiveTab("drive")}
                      className={`px-4 py-2 text-xs font-bold transition-colors ${
                        activeTab === "drive"
                          ? "bg-[#3EA898] text-[#070707]"
                          : "text-white/75 hover:text-white hover:bg-white/[0.06]"
                      }`}
                    >
                      Department Drive
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === "library"}
                      data-cursor="button"
                      onClick={() => setActiveTab("library")}
                      className={`px-4 py-2 text-xs font-bold transition-colors ${
                        activeTab === "library"
                          ? "bg-[#F02B42] text-white"
                          : "text-white/75 hover:text-white hover:bg-white/[0.06]"
                      }`}
                    >
                      Resource Library
                    </button>
                  </div>
                </div>

                <div className="flex flex-col items-center gap-1.5">
                  <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-white/45">
                    Contribute
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowUploadModal(true)}
                    data-cursor="button"
                    className="px-4 py-2 text-xs font-bold border border-[#84CC3D] bg-[#84CC3D] text-[#070707] hover:bg-white hover:border-white transition-colors"
                  >
                    + Add Material
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Full-width 4-tile IESA signal palette summary strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-[#070707]">
          {[
            { label: "Materials", value: totalCount, bg: "#F02B42", ink: "#FFFFFF" },
            { label: "Bookmarked", value: bookmarkedIds.size, bg: "#8E74D1", ink: "#FFFFFF" },
            { label: "Submissions", value: mySubmissions.length, bg: "#E0B434", ink: "#070707" },
            { label: "Offline Ready", value: offlineResourceIds.size, bg: "#3EA898", ink: "#070707" },
          ].map((tile) => (
            <div
              key={tile.label}
              className="px-5 sm:px-7 py-5 flex items-center justify-between gap-3 border-r last:border-r-0 border-black/15"
              style={{ backgroundColor: tile.bg, color: tile.ink }}
            >
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-85">
                {tile.label}
              </span>
              <span className="font-display font-bold text-2xl sm:text-3xl leading-none">
                {tile.value}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* ══════════════════════ WORKSPACE ══════════════════════ */}
      <section className="relative overflow-x-clip bg-[#F2F2F2]">
        <LinedGrid withTicks />
        <div className="relative z-10 mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-10 py-10 sm:py-14 space-y-8">
        {activeTab === "library" && (
          <div className="space-y-7">
            {/* Inline Search + Filter Bar */}
            <div className="bg-white border-2 border-[#070707] p-4 sm:p-5 space-y-3">
              <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by title, course code, or tag…"
                  className="flex-1 px-4 py-2.5 bg-[#FAFAFA] text-[#070707] text-sm border border-black/25 placeholder:text-black/40 focus:outline-none focus:border-[#070707] focus:bg-white transition-colors"
                />
                <div className="relative">
                  <button
                    ref={filterBtnRef}
                    type="button"
                    onClick={() => setShowFilters(!showFilters)}
                    data-cursor="button"
                    className={`w-full sm:w-auto px-5 py-2.5 text-xs font-mono font-bold uppercase tracking-wider border transition-colors ${
                      showFilters || activeFilterCount > 0
                        ? "bg-[#0B0B0B] text-white border-[#0B0B0B]"
                        : "bg-[#FAFAFA] text-[#070707] border-black/25 hover:border-[#070707]"
                    }`}
                  >
                    Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
                  </button>
                  <FilterPanel
                    isOpen={showFilters}
                    onClose={() => setShowFilters(false)}
                    anchorRef={filterBtnRef}
                    typeFilter={typeFilter} setTypeFilter={setTypeFilter}
                    levelFilter={levelFilter} setLevelFilter={setLevelFilter}
                    semesterFilter={semesterFilter} setSemesterFilter={setSemesterFilter}
                    courseCodeFilter={courseCodeFilter} setCourseCodeFilter={setCourseCodeFilter}
                    sortBy={sortBy} setSortBy={setSortBy}
                    studentLevel={studentLevel}
                  />
                </div>
              </div>

              {activeFilterCount > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {typeFilter !== "all" && (
                    <button type="button" onClick={() => setTypeFilter("all")} className="px-2.5 py-1 bg-[#0B0B0B] font-mono text-[10px] font-bold text-white uppercase">
                      {RESOURCE_TYPES.find(t => t.value === typeFilter)?.label} ×
                    </button>
                  )}
                  {semesterFilter !== "all" && (
                    <button type="button" onClick={() => setSemesterFilter("all")} className="px-2.5 py-1 bg-[#F02B42] font-mono text-[10px] font-bold text-white uppercase">
                      {semesterFilter === "first" ? "1st Sem" : "2nd Sem"} ×
                    </button>
                  )}
                  {levelFilter !== "all" && levelFilter !== studentLevel && (
                    <button type="button" onClick={() => setLevelFilter(studentLevel ?? "all")} className="px-2.5 py-1 bg-[#8E74D1] font-mono text-[10px] font-bold text-white uppercase">
                      {levelFilter}L ×
                    </button>
                  )}
                  {courseCodeFilter && (
                    <button type="button" onClick={() => setCourseCodeFilter("")} className="px-2.5 py-1 bg-[#3EA898] font-mono text-[10px] font-bold text-[#070707] uppercase">
                      {courseCodeFilter.toUpperCase()} ×
                    </button>
                  )}
                  {sortBy !== "createdAt" && (
                    <button type="button" onClick={() => setSortBy("createdAt")} className="px-2.5 py-1 bg-[#E0B434] font-mono text-[10px] font-bold text-[#070707] uppercase">
                      {sortBy === "viewCount" ? "Most Viewed" : "Top Rated"} ×
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* My Submissions Drawer */}
            {mySubmissions.length > 0 && (
              <div>
                <button
                  type="button"
                  onClick={() => setShowMySubmissions(!showMySubmissions)}
                  data-cursor="button"
                  className={`${TACTILE_LIGHT} w-full justify-between px-5 py-3.5 text-xs font-bold`}
                >
                  <div className="flex items-center gap-3">
                    <span>My Submissions ({mySubmissions.length})</span>
                    <span className="px-2 py-0.5 bg-[#070707] text-white font-mono text-[9px] uppercase">
                      {mySubmissions.filter((s) => s.isApproved === false && !s.feedback).length} pending
                    </span>
                  </div>
                  <span>{showMySubmissions ? "↑" : "↓"}</span>
                </button>
                {showMySubmissions && (
                  <div className="mt-3 space-y-2.5">
                    {mySubmissions.map((sub) => {
                      const statusLabel = sub.isApproved ? "Approved" : (sub.feedback ? "Rejected" : "Pending");
                      return (
                        <div
                          key={sub._id}
                          className="bg-white border-2 border-[#070707] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                              <span className="px-2 py-0.5 bg-[#070707] text-white font-mono text-[10px] font-bold uppercase">{sub.type}</span>
                              <span className={`px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${sub.isApproved ? "bg-[#3EA898] text-[#070707]" : sub.feedback ? "bg-[#F02B42] text-white" : "bg-[#E0B434] text-[#070707]"}`}>{statusLabel}</span>
                            </div>
                            <p className="font-bold text-sm text-[#070707] truncate">{sub.title}</p>
                            <p className="font-mono text-xs text-black/55">{sub.courseCode} · Level {sub.level}</p>
                            {sub.feedback && <p className="text-xs text-[#F02B42] mt-1 italic">&ldquo;{sub.feedback}&rdquo;</p>}
                          </div>
                          <p className="font-mono text-xs text-black/50 shrink-0">{new Date(sub.createdAt).toLocaleDateString("en-NG", { day: "numeric", month: "short" })}</p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Bookmarks */}
            {bookmarkedIds.size > 0 && (
              <div>
                <button
                  type="button"
                  onClick={() => setShowBookmarked(!showBookmarked)}
                  data-cursor="button"
                  className={`${TACTILE_DARK} w-full justify-between px-5 py-3.5 text-xs font-bold`}
                >
                  <span>Bookmarked Materials ({bookmarkedIds.size})</span>
                  <span>{showBookmarked ? "↑" : "↓"}</span>
                </button>
                {showBookmarked && (
                  <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {bookmarkedResources.map((bk) => (
                      <div
                        key={bk._id}
                        className="bg-white border-2 border-[#070707] border-t-4 border-t-[#8E74D1] p-5 flex flex-col gap-3 h-full"
                      >
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 bg-[#070707] text-white font-mono text-[10px] font-bold uppercase">{bk.type}</span>
                          <span className="font-mono text-[11px] font-bold text-black/55">{bk.courseCode}</span>
                        </div>
                        <p className="font-display font-bold text-base text-[#070707] line-clamp-2">{bk.title}</p>
                        <div className="flex items-center justify-between mt-auto pt-3 border-t border-black/10">
                          <button type="button" onClick={() => handleBookmark(bk._id)} className="font-mono text-[11px] font-bold text-[#F02B42] uppercase hover:underline">Remove</button>
                          <button type="button" onClick={() => handleViewResource(bk._id, bk.url)} data-cursor="button" className={`${TACTILE_DARK} px-4 py-1.5 text-xs font-bold`}>Open →</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Resources grid */}
            <div className="relative">
              {isFetching && (
                <div className="mb-4 bg-white border border-black/20 px-4 py-2.5 flex items-center gap-2.5 w-fit">
                  <GearSpinner size={14} className="text-[#070707]" label="Updating resources" />
                  <span className="font-mono text-[10px] font-bold text-[#070707] uppercase tracking-wider">Updating…</span>
                </div>
              )}
              {resources.length === 0 ? (
                <div className="bg-white border-2 border-[#070707] border-dashed p-12 text-center space-y-2">
                  <h3 className="font-display font-bold text-2xl text-[#070707]">No resources found</h3>
                  <p className="text-sm text-black/60">Try adjusting your filters or search query.</p>
                </div>
              ) : (
                <ScrollFocusReveal maxBlur={4} maxShift={14}>
                  <div className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 transition-opacity ${isFetching ? "opacity-65" : "opacity-100"}`}>
                    {resources.map((resource, index) => {
                      const typeMeta = RESOURCE_TYPE_META[resource.type] || {
                        label: resource.type,
                        color: "#0B0B0B",
                        ink: "#FFFFFF",
                      };
                      return (
                      <StaggerReveal key={resource._id} index={index} className="h-full">
                        <div
                          id={`resource-${resource._id}`}
                          className={`relative bg-white text-[#070707] border-2 pt-6 pb-5 px-5 flex flex-col justify-between gap-4 h-full transition-all hover:bg-[#FAFAFA] ${
                            highlightedResourceId === resource._id
                              ? "border-[#F02B42] ring-2 ring-[#F02B42]/45 shadow-[0_0_0_4px_rgba(240,43,66,0.16)]"
                              : "border-[#070707]"
                          }`}
                          style={{ borderTopWidth: "4px", borderTopColor: typeMeta.color }}
                        >
                          <div className="space-y-3">
                            <div className="flex items-center justify-between border-b border-black/10 pb-3">
                              <div className="flex items-center gap-2">
                                <span
                                  className="px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider"
                                  style={{ backgroundColor: typeMeta.color, color: typeMeta.ink }}
                                >
                                  {typeMeta.label}
                                </span>
                                {offlineResourceIds.has(resource._id) && (
                                  <span className="bg-[#3EA898]/20 text-[#15574D] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase">Offline</span>
                                )}
                              </div>
                              <div className="flex items-center gap-2.5 text-black/55">
                                <span className="font-mono text-[10px] font-bold uppercase">{resource.viewCount ?? 0} views</span>
                                {(resource.ratingCount ?? 0) > 0 && (
                                  <span className="font-mono text-[10px] font-bold text-[#F02B42]">★ {(resource.averageRating ?? 0).toFixed(1)}</span>
                                )}
                                <button type="button" onClick={(e) => { e.stopPropagation(); handleBookmark(resource._id); }} className="p-1 hover:opacity-70" title={bookmarkedIds.has(resource._id) ? "Remove bookmark" : "Bookmark"}>
                                  <svg aria-hidden="true" className={`w-4 h-4 ${bookmarkedIds.has(resource._id) ? "text-[#F02B42]" : "text-black/40 hover:text-[#F02B42]"}`} viewBox="0 0 24 24" fill={bookmarkedIds.has(resource._id) ? "currentColor" : "none"} stroke="currentColor" strokeWidth={bookmarkedIds.has(resource._id) ? 0 : 2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M17.593 3.322c1.1.128 1.907 1.077 1.907 2.185V21L12 17.25 4.5 21V5.507c0-1.108.806-2.057 1.907-2.185a48.507 48.507 0 0 1 11.186 0Z" />
                                  </svg>
                                </button>
                              </div>
                            </div>

                            <h3 className="font-display font-bold text-lg text-[#070707] line-clamp-2 leading-snug">{resource.title}</h3>
                            <p className="text-xs text-black/65 line-clamp-2 leading-relaxed">{resource.description}</p>

                            <div className="flex flex-wrap gap-1.5">
                              <button type="button" onClick={() => setCourseCodeFilter(resource.courseCode)} className="px-2 py-0.5 bg-[#F2F2F2] border border-black/15 font-mono text-[10px] font-bold text-[#070707] uppercase hover:bg-[#070707] hover:text-white transition-colors">{resource.courseCode}</button>
                              <span className="px-2 py-0.5 bg-[#FAFAFA] border border-black/10 font-mono text-[10px] font-bold text-black/65 uppercase">{resource.level}L</span>
                              {resource.semester && <span className="px-2 py-0.5 bg-[#F02B42]/10 border border-[#F02B42]/25 font-mono text-[10px] font-bold text-[#F02B42] uppercase">{resource.semester === "first" ? "1st Sem" : "2nd Sem"}</span>}
                              {resource.fileSize && <span className="px-2 py-0.5 bg-[#FAFAFA] border border-black/10 font-mono text-[10px] text-black/55 uppercase">{formatFileSize(resource.fileSize)}</span>}
                            </div>
                          </div>

                          <div className="space-y-3 pt-3 border-t border-black/10">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-[10px] font-bold text-black/45 uppercase mr-1">Rate</span>
                              {[1, 2, 3, 4, 5].map((star) => (
                                <button key={star} type="button" onClick={() => handleRate(resource._id, star)} disabled={ratingLoading === resource._id} className="p-0 transition-transform hover:scale-125 disabled:opacity-50" title={`Rate ${star} star${star > 1 ? "s" : ""}`}>
                                  <svg aria-hidden="true" className={`w-4 h-4 ${star <= Math.round(resource.averageRating ?? 0) ? "text-[#E0B434]" : "text-black/15"}`} viewBox="0 0 24 24" fill="currentColor">
                                    <path fillRule="evenodd" d="M10.788 3.21c.448-1.077 1.976-1.077 2.424 0l2.082 5.006 5.404.434c1.164.093 1.636 1.545.749 2.305l-4.117 3.527 1.257 5.273c.271 1.136-.964 2.033-1.96 1.425L12 18.354 7.373 21.18c-.996.608-2.231-.29-1.96-1.425l1.257-5.273-4.117-3.527c-.887-.76-.415-2.212.749-2.305l5.404-.434 2.082-5.005Z" clipRule="evenodd" />
                                  </svg>
                                </button>
                              ))}
                              {(resource.ratingCount ?? 0) > 0 && <span className="font-mono text-[10px] text-black/50 ml-1">({resource.ratingCount})</span>}
                            </div>

                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[10px] text-black/50 truncate max-w-[35%]">By {resource.uploaderName}</span>
                              <div className="flex gap-2">
                                {resource.type !== "video" && (
                                  <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); handleP2PShareResource(resource); }}
                                    data-cursor="button"
                                    className="px-3 py-1.5 text-[11px] font-bold border border-black/25 bg-[#FAFAFA] text-[#070707] hover:border-[#070707] transition-colors"
                                  >
                                    Share
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleViewResource(resource._id, resource.url)}
                                  data-cursor="button"
                                  className={`${resource.type === "video" ? TACTILE_CRIMSON : TACTILE_DARK} px-4 py-1.5 text-[11px] font-bold`}
                                >
                                  {resource.type === "video" ? "Watch →" : "Open →"}
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      </StaggerReveal>
                      );
                    })}
                  </div>
                </ScrollFocusReveal>
              )}
              {resources.length > 0 && (
                <Pagination page={page} totalPages={totalPages} onPage={setPage} className="mt-8" />
              )}
            </div>
          </div>
        )}

        {/* ══════════════════════ DRIVE TAB ══════════════════════ */}
        {activeTab === "drive" && (
          <div className="space-y-5 overflow-visible pb-3">
            {/* Sharp 0px Stats bar */}
            {scopedRecentFiles.length > 0 && !drive.viewingFile && (
              <div className="flex flex-wrap gap-2.5">
                <div className="bg-[#3EA898] border border-[#070707] px-3 py-1.5 flex items-center gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#070707]">
                    {scopedRecentFiles.filter((r) => (r.percentComplete || 0) >= 100).length} completed
                  </span>
                </div>
                <div className="bg-[#8E74D1] border border-[#070707] px-3 py-1.5 flex items-center gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-white">
                    {scopedRecentFiles.length} viewed
                  </span>
                </div>
              </div>
            )}

            <DriveExplorer
              items={drive.items}
              breadcrumbs={drive.breadcrumbs}
              folderId={drive.folderId}
              rootId={drive.rootId}
              loading={drive.loading}
              error={drive.error}
              searchQuery={drive.searchQuery}
              searchResults={drive.searchResults}
              searchLoading={drive.searchLoading}
              recentFiles={scopedRecentFiles}
              progressMap={drive.progressMap}
              onNavigateFolder={drive.navigateFolder}
              onOpenFile={openDriveFile}
              onSearch={drive.setSearchQuery}
              onSearchSubmit={drive.doSearch}
              onGoBack={drive.goBack}
              onRetry={drive.refreshFolder}
              notConfigured={drive.notConfigured}
              onShareOffline={handleDriveShareOffline}
            />
          </div>
        )}
        </div>
      </section>

      {/* Drive: fullscreen viewer (outside tab containers) */}
      {(drive.viewingFile || drive.viewerLoading) && (
        <ResourceViewer
          key={drive.viewingFile?.id}
          meta={drive.viewingFile}
          loading={drive.viewerLoading}
          onClose={drive.closeViewer}
          token={null}
          hasPrev={currentDriveFileIndex > 0}
          hasNext={currentDriveFileIndex >= 0 && currentDriveFileIndex < driveFileSequence.length - 1}
          onPrev={openPrevDriveFile}
          onNext={openNextDriveFile}
          companionFiles={driveFileSequence
            .filter((f) => f.fileType === "pdf")
            .map((f) => ({ id: f.id, name: f.name, fileType: f.fileType }))}
          onShareOffline={() => {
            if (drive.viewingFile) {
              handleDriveShareOffline({
                id: drive.viewingFile.id,
                name: drive.viewingFile.name,
                fileType: drive.viewingFile.fileType,
                isFolder: false,
              } as DriveItem);
            }
          }}
        />
      )}

      {/* Library: sharp 0px upload modal */}
      <Modal
        isOpen={showUploadModal}
        onClose={() => setShowUploadModal(false)}
        title="Add Material"
        size="lg"
      >
        <form onSubmit={handleAddResource} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="r-title" className="font-mono text-[10px] font-bold text-black/55 uppercase tracking-[0.14em]">Title</label>
            <input id="r-title" type="text" required value={uploadForm.title} onChange={(e) => setUploadForm({ ...uploadForm, title: e.target.value })} className="w-full px-3.5 py-2.5 bg-[#FAFAFA] border border-black/25 text-sm text-[#070707] placeholder:text-black/40 focus:outline-none focus:border-[#070707] focus:bg-white transition-colors" placeholder="e.g., Thermodynamics Lecture Notes" />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="r-desc" className="font-mono text-[10px] font-bold text-black/55 uppercase tracking-[0.14em]">Description</label>
            <textarea id="r-desc" required value={uploadForm.description} onChange={(e) => setUploadForm({ ...uploadForm, description: e.target.value })} rows={3} className="w-full px-3.5 py-2.5 bg-[#FAFAFA] border border-black/25 text-sm text-[#070707] placeholder:text-black/40 focus:outline-none focus:border-[#070707] focus:bg-white transition-colors resize-none" placeholder="Brief summary of what's inside…" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label htmlFor="r-type" className="font-mono text-[10px] font-bold text-black/55 uppercase tracking-[0.14em]">Type</label>
              <select id="r-type" value={uploadForm.type} onChange={(e) => setUploadForm({ ...uploadForm, type: e.target.value })} className="w-full px-3.5 py-2.5 bg-[#FAFAFA] border border-black/25 text-sm text-[#070707] focus:outline-none focus:border-[#070707] transition-colors" title="Resource type">
                <option value="note">Note</option>
                <option value="slide">Slide</option>
                <option value="pastQuestion">Past Question</option>
                <option value="textbook">Textbook</option>
                <option value="video">Video</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="r-level" className="font-mono text-[10px] font-bold text-black/55 uppercase tracking-[0.14em]">Level{studentLevel ? <span className="text-[#15574D] normal-case font-medium tracking-normal"> (yours)</span> : ""}</label>
              <select id="r-level" value={uploadForm.level} onChange={(e) => setUploadForm({ ...uploadForm, level: parseInt(e.target.value) })} className="w-full px-3.5 py-2.5 bg-[#FAFAFA] border border-black/25 text-sm text-[#070707] focus:outline-none focus:border-[#070707] transition-colors" title="Academic level">
                <option value={100}>100 Level</option>
                <option value={200}>200 Level</option>
                <option value={300}>300 Level</option>
                <option value={400}>400 Level</option>
                <option value={500}>500 Level</option>
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <span className="block font-mono text-[10px] font-bold text-black/55 uppercase tracking-[0.14em]">Semester</span>
            <div className="inline-flex w-full items-stretch border border-black/25 bg-[#FAFAFA] p-0.5">
              {(["first", "second"] as const).map((sem) => (
                <button key={sem} type="button" onClick={() => setUploadForm({ ...uploadForm, semester: sem })}
                  className={`flex-1 py-2 text-xs font-bold transition-colors ${uploadForm.semester === sem ? "bg-[#F02B42] text-white" : "text-black/65 hover:text-[#070707] hover:bg-white"}`}>
                  {sem === "first" ? "1st Semester" : "2nd Semester"}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label htmlFor="r-course" className="font-mono text-[10px] font-bold text-black/55 uppercase tracking-[0.14em]">Course Code</label>
              <input id="r-course" type="text" required value={uploadForm.courseCode} onChange={(e) => setUploadForm({ ...uploadForm, courseCode: e.target.value.toUpperCase() })} className="w-full px-3.5 py-2.5 bg-[#FAFAFA] border border-black/25 text-sm text-[#070707] placeholder:text-black/40 focus:outline-none focus:border-[#070707] focus:bg-white transition-colors" placeholder="e.g., MEE 301" />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="r-tags" className="font-mono text-[10px] font-bold text-black/55 uppercase tracking-[0.14em]">Tags (optional)</label>
              <input id="r-tags" type="text" value={uploadForm.tags} onChange={(e) => setUploadForm({ ...uploadForm, tags: e.target.value })} className="w-full px-3.5 py-2.5 bg-[#FAFAFA] border border-black/25 text-sm text-[#070707] placeholder:text-black/40 focus:outline-none focus:border-[#070707] focus:bg-white transition-colors" placeholder="exam prep, heat transfer" />
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="r-url" className="font-mono text-[10px] font-bold text-black/55 uppercase tracking-[0.14em]">URL</label>
            <input id="r-url" type="url" required value={uploadForm.url} onChange={(e) => setUploadForm({ ...uploadForm, url: e.target.value })} className="w-full px-3.5 py-2.5 bg-[#FAFAFA] border border-black/25 text-sm text-[#070707] placeholder:text-black/40 focus:outline-none focus:border-[#070707] focus:bg-white transition-colors" placeholder={uploadForm.type === "video" ? "https://www.youtube.com/watch?v=…" : "https://drive.google.com/file/d/…"} />
            <p className="font-mono text-[10px] text-black/45">{uploadForm.type === "video" ? "Paste a YouTube video link" : "Paste a Google Drive shareable link"}</p>
          </div>
          <div className="flex gap-3 pt-3 border-t border-black/10">
            <button type="button" onClick={() => setShowUploadModal(false)} data-cursor="button" className={`${TACTILE_LIGHT} flex-1 px-4 py-2.5 text-xs font-bold justify-center`}>Cancel</button>
            <button type="submit" disabled={!canSubmitUpload} data-cursor="button" className={`${TACTILE_CRIMSON} flex-1 px-4 py-2.5 text-xs font-bold justify-center`}>
              {uploading ? "Adding…" : "Add Resource"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default function ResourcesPage() {
  return (
    <Suspense fallback={null}>
      <ResourcesPageInner />
    </Suspense>
  );
}
