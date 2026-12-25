"use client";

import { useState, useEffect, useRef, Suspense, useCallback } from "react";
import { useAuth } from "@/context/AuthContext";
import { useSearchParams, useRouter } from "next/navigation";
import {
  getApiUrl,
  listBankAccounts,
  submitEventBankTransfer,
  checkTransactionReference,
  NIGERIAN_BANKS,
  BankAccount,
} from "@/lib/api";
import { processReceiptFile } from "@/lib/utils/receipt-processor";
import { toast } from "sonner";
import FullScreenLoader from "@/components/ui/FullScreenLoader";
import { ConfirmModal, Modal } from "@/components/ui/Modal";
import dynamic from "next/dynamic";
import { useDrive } from "@/hooks/useDrive";
import type { DriveItem } from "@/lib/api/drive";
import { EventTicketModal } from "@/components/events/EventTicketModal";
import { buildSingleEventIcs, downloadIcsFile } from "@/lib/icsExport";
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

const EventCalendarView = dynamic(() => import("@/components/dashboard/EventCalendarView"), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center h-[400px]">
      <GearSpinner size={30} className="text-navy" label="Loading event calendar" />
    </div>
  ),
});

const DriveExplorer = dynamic(() => import("@/components/dashboard/drive/DriveExplorer"), { ssr: false });
const ResourceViewer = dynamic(() => import("@/components/dashboard/drive/ResourceViewer"), { ssr: false });

/* ─── Types ─────────────────────────────────────────────────────── */

interface Event {
  id: string;
  title: string;
  description: string;
  date: string;
  endDate?: string;
  location: string;
  category: string;
  maxAttendees?: number;
  imageUrl?: string;
  requiresPayment: boolean;
  paymentAmount?: number;
  hasPaid?: boolean;
  attendeeCount: number;
  organizer: {
    firstName: string;
    lastName: string;
    role: string;
  };
}

interface EventTransferMeta {
  status?: "pending" | "approved" | "rejected";
  adminNote?: string | null;
  transactionReference?: string | null;
  receiptImageUrl?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

interface GalleryAlbumMeta {
  title: string;
  eventDate?: string;
  badge?: string;
  featured?: boolean;
  description?: string;
}

/* ─── Constants ─────────────────────────────────────────────────── */

const CATEGORIES = ["All", "Academic", "Social", "Career", "Workshop", "General"];

const EVENT_GALLERY_FOLDER_ID = process.env.NEXT_PUBLIC_EVENTS_GALLERY_FOLDER_ID?.trim() || "";
const EVENT_GALLERY_FOLDER_NAME = "Event Gallery";
const EVENT_GALLERY_FEATURED_ALBUM_ID = process.env.NEXT_PUBLIC_EVENTS_GALLERY_FEATURED_ALBUM_ID?.trim() || "";
const EVENT_GALLERY_RECENT_KEY = "events_gallery_recent_photos";
const MAX_GALLERY_RECENT = 12;
const MAX_ALBUM_COVERS = 12;
const EVENT_GALLERY_ALBUM_META_ENV = process.env.NEXT_PUBLIC_EVENTS_GALLERY_ALBUM_META?.trim() || "";

const EVENT_GALLERY_ALBUM_META: Record<string, GalleryAlbumMeta> = {
  // "drive-folder-id": {
  //   title: "IESA Dinner Night 2026",
  //   eventDate: "Feb 14, 2026",
  //   badge: "Dinner Night",
  //   featured: true,
  //   description: "Highlights from the annual dinner and awards.",
  // },
};

const parseGalleryAlbumMeta = (input: string): Record<string, GalleryAlbumMeta> => {
  if (!input) return {};
  try {
    const parsed = JSON.parse(input) as Record<string, GalleryAlbumMeta>;
    if (!parsed || typeof parsed !== "object") return {};
    const normalized: Record<string, GalleryAlbumMeta> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (!key || !value || typeof value !== "object") continue;
      const title = typeof value.title === "string" && value.title.trim() ? value.title.trim() : "";
      if (!title) continue;
      normalized[key] = {
        title,
        eventDate: typeof value.eventDate === "string" ? value.eventDate : undefined,
        badge: typeof value.badge === "string" ? value.badge : undefined,
        featured: typeof value.featured === "boolean" ? value.featured : undefined,
        description: typeof value.description === "string" ? value.description : undefined,
      };
    }
    return normalized;
  } catch {
    return {};
  }
};

const EVENT_GALLERY_ALBUM_META_FROM_ENV = parseGalleryAlbumMeta(EVENT_GALLERY_ALBUM_META_ENV);

/* ─── Helpers ───────────────────────────────────────────────────── */

const formatTime = (dateString: string) =>
  new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(dateString));

const formatDate = (dateString: string) =>
  new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(new Date(dateString));

const formatAlbumDate = (dateString?: string | null): string | undefined => {
  if (!dateString) return undefined;
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return undefined;
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(date);
};

const toTitleCase = (value: string): string =>
  value
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

const inferAlbumMetaFromName = (folderName: string): Partial<GalleryAlbumMeta> => {
  const normalized = folderName.replace(/[_-]+/g, " ").trim();
  const title = toTitleCase(normalized);

  const yearMatch = normalized.match(/\b(20\d{2})\b/);
  const eventDate = yearMatch ? yearMatch[1] : undefined;

  const nonYearTokens = normalized
    .split(" ")
    .filter((token) => token && !/^20\d{2}$/.test(token));
  const badge = nonYearTokens.length > 0 ? toTitleCase(nonYearTokens.slice(0, 2).join(" ")) : "Event Album";

  return {
    title: title || folderName,
    badge,
    eventDate,
  };
};

/* ─── Component ─────────────────────────────────────────────────── */

function EventsPage() {
  const { user, getAccessToken } = useAuth();
  const drive = useDrive("events_gallery_drive", { enableRecent: false, enableProgress: false });
  const navigateDriveFolder = drive.navigateFolder;
  const router = useRouter();
  const searchParams = useSearchParams();
  const [highlightedEventId, setHighlightedEventId] = useState<string | null>(null);
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  // Payment verification state — shown while checking with Paystack after redirect
  const [verifying, setVerifying] = useState(false);
  // Prevents double-fetch when verifyEventPayment clears the URL via router.replace
  const skipFetch = useRef(false);
  const [error, setError] = useState("");
  const [activeCategory, setActiveCategory] = useState("All");
  const [activeSubPage, setActiveSubPage] = useState<"upcoming" | "gallery">("upcoming");
  const [viewMode, setViewMode] = useState<"list" | "calendar">(() => {
    const v = searchParams.get("view");
    return v === "calendar" ? "calendar" : "list";
  });
  const galleryInitializedRef = useRef(false);
  const [registeredEvents, setRegisteredEvents] = useState<Set<string>>(new Set());
  const [paidEvents, setPaidEvents] = useState<Set<string>>(new Set());
  const [paymentRefs, setPaymentRefs] = useState<Record<string, string>>({});
  const [pendingTransfers, setPendingTransfers] = useState<Set<string>>(new Set());
  const [eventTransfers, setEventTransfers] = useState<Record<string, EventTransferMeta>>({});
  const [registering, setRegistering] = useState<string | null>(null);
  const [paying, setPaying] = useState<string | null>(null);
  // Payment method modal
  const [payModalEvent, setPayModalEvent] = useState<Event | null>(null);
  // Bank transfer modal
  const [bankTransferEvent, setBankTransferEvent] = useState<Event | null>(null);
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [transferSubmitting, setTransferSubmitting] = useState(false);
  const [transferForm, setTransferForm] = useState({
    bankAccountId: "",
    senderName: "",
    senderBank: "",
    transactionReference: "",
    transferDate: new Date().toISOString().split("T")[0],
    narration: "",
  });
  const [downloadingReceipt, setDownloadingReceipt] = useState<string | null>(null);
  const [downloadingTicket, setDownloadingTicket] = useState<string | null>(null);
  const [eventDetailsLoading, setEventDetailsLoading] = useState(false);
  const [eventDetails, setEventDetails] = useState<Event | null>(null);
  const [unregisterConfirmEventId, setUnregisterConfirmEventId] = useState<string | null>(null);
  const [receiptImage, setReceiptImage] = useState<File | null>(null);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null);
  const [receiptIsPdf, setReceiptIsPdf] = useState(false);
  const [receiptFileSize, setReceiptFileSize] = useState<string | null>(null);
  const [receiptProcessing, setReceiptProcessing] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [ticketModalEvent, setTicketModalEvent] = useState<Event | null>(null);
  // Platform settings
  const [onlinePaymentEnabled, setOnlinePaymentEnabled] = useState(true);
  // Reference duplicate check
  const [checkingRef, setCheckingRef] = useState(false);
  const [refExistsError, setRefExistsError] = useState("");
  // Confirmation modal for event bank transfer
  const [showConfirmTransfer, setShowConfirmTransfer] = useState(false);
  const [albumCoverMap, setAlbumCoverMap] = useState<Record<string, DriveItem | null>>({});
  const [albumCoverLoading, setAlbumCoverLoading] = useState(false);
  const [galleryRecentPhotos, setGalleryRecentPhotos] = useState<DriveItem[]>([]);
  const albumCoverFetchKeyRef = useRef("");

  /* ─── Reset on bfcache restore (user pressed browser back from Paystack) ─── */
  useEffect(() => {
    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        // Page restored from bfcache — clear stale processing state
        setPaying(null);
      }
    };
    window.addEventListener("pageshow", handlePageShow);
    return () => window.removeEventListener("pageshow", handlePageShow);
  }, []);

  useEffect(() => {
    return () => {
      if (receiptPreviewUrl) {
        URL.revokeObjectURL(receiptPreviewUrl);
      }
    };
  }, [receiptPreviewUrl]);

  const handleReceiptSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (receiptPreviewUrl) {
      URL.revokeObjectURL(receiptPreviewUrl);
      setReceiptPreviewUrl(null);
    }
    setReceiptError(null);
    setReceiptProcessing(true);

    try {
      const processed = await processReceiptFile(file);
      setReceiptImage(processed.file);
      setReceiptPreviewUrl(processed.previewUrl);
      setReceiptIsPdf(processed.isPdf);
      setReceiptFileSize(processed.sizeFormatted);
      toast.success(processed.isPdf ? "PDF Receipt Attached" : "Receipt Image Processed", {
        description: `${processed.name} (${processed.sizeFormatted})`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to process receipt file";
      setReceiptError(msg);
      toast.error("File Error", { description: msg });
    } finally {
      setReceiptProcessing(false);
    }
  };

  const handleRemoveReceipt = () => {
    if (receiptPreviewUrl) {
      URL.revokeObjectURL(receiptPreviewUrl);
    }
    setReceiptImage(null);
    setReceiptPreviewUrl(null);
    setReceiptIsPdf(false);
    setReceiptFileSize(null);
    setReceiptError(null);
  };

  // Download receipt PDF
  const downloadReceipt = async (reference: string) => {
    try {
      setDownloadingReceipt(reference);
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/paystack/receipt/pdf?reference=${encodeURIComponent(reference)}`), {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.detail || "Failed to download receipt");
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `IESA_Receipt_${reference}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      toast.success("Receipt Downloaded", { description: "Your payment receipt has been downloaded successfully." });
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : "Failed to download receipt";
      toast.error("Download Failed", { description: errorMessage });
    } finally {
      setDownloadingReceipt(null);
    }
  };

  // Download ticket PDF
  const downloadTicket = async (eventId: string, reference: string) => {
    try {
      setDownloadingTicket(reference);
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/events/${eventId}/ticket/pdf?reference=${encodeURIComponent(reference)}`), {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.detail || "Failed to download ticket");
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `IESA_Ticket_${eventId}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      toast.success("Ticket Downloaded", { description: "Your event ticket has been downloaded successfully." });
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : "Failed to download ticket";
      toast.error("Download Failed", { description: errorMessage });
    } finally {
      setDownloadingTicket(null);
    }
  };

  useEffect(() => {
    if (user) {
      // Check if returning from payment
      const paymentRef = searchParams.get("payment_ref");
      if (paymentRef) {
        verifyEventPayment(paymentRef);
      } else {
        if (skipFetch.current) {
          // verifyEventPayment already refreshed data; skip this duplicate effect run
          skipFetch.current = false;
          return;
        }
        fetchEvents();
        fetchRegistrations();
        fetchBankAccounts();
        fetchPlatformSettings();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, searchParams]);

  useEffect(() => {
    const highlight = searchParams.get("highlight");
    if (!highlight || events.length === 0) return;
    const match = events.find((e) => e.id === highlight);
    if (!match) return;
    setHighlightedEventId(highlight);
    const scrollTimer = window.setTimeout(() => {
      document.getElementById(`event-${highlight}`)?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, 120);
    const clearTimer = window.setTimeout(() => setHighlightedEventId(null), 4500);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [searchParams, events]);

  useEffect(() => {
    if (activeSubPage !== "gallery") return;
    if (!EVENT_GALLERY_FOLDER_ID) return;

    const inGalleryScope =
      drive.folderId === EVENT_GALLERY_FOLDER_ID ||
      drive.breadcrumbs.some((crumb) => crumb.id === EVENT_GALLERY_FOLDER_ID);

    if (!inGalleryScope) {
      navigateDriveFolder(EVENT_GALLERY_FOLDER_ID, EVENT_GALLERY_FOLDER_NAME);
      galleryInitializedRef.current = true;
      albumCoverFetchKeyRef.current = "";
      return;
    }

    galleryInitializedRef.current = true;
  }, [activeSubPage, navigateDriveFolder, drive.folderId, drive.breadcrumbs]);

  useEffect(() => {
    if (activeSubPage !== "gallery") return;
    if (!EVENT_GALLERY_FOLDER_ID) return;
    if (!drive.searchQuery) return;
    drive.setSearchQuery("");
  }, [activeSubPage, drive.searchQuery, drive.setSearchQuery]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const saved = window.localStorage.getItem(EVENT_GALLERY_RECENT_KEY);
      if (!saved) return;
      const parsed = JSON.parse(saved) as DriveItem[];
      if (Array.isArray(parsed)) {
        setGalleryRecentPhotos(parsed.filter((item) => item && typeof item.id === "string"));
      }
    } catch {
      // ignore malformed local cache
    }
  }, []);

  const upsertGalleryRecentPhoto = useCallback((item: DriveItem) => {
    if (item.isFolder || item.fileType !== "image") return;
    setGalleryRecentPhotos((prev) => {
      const next = [item, ...prev.filter((p) => p.id !== item.id)].slice(0, MAX_GALLERY_RECENT);
      if (typeof window !== "undefined") {
        window.localStorage.setItem(EVENT_GALLERY_RECENT_KEY, JSON.stringify(next));
      }
      return next;
    });
  }, []);

  const fetchPlatformSettings = async () => {
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/settings"), { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) {
        const data = await res.json();
        setOnlinePaymentEnabled(data.onlinePaymentEnabled ?? true);
      }
    } catch {
      // non-critical; default stays true
    }
  };

  const fetchBankAccounts = async () => {
    try {
      const accounts = await listBankAccounts(true);
      setBankAccounts(accounts);
    } catch {
      // non-critical
    }
  };

  const fetchEvents = async () => {
    if (!user) return;
    try {
      setLoading(true);
      const token = await getAccessToken();
      const response = await fetch(getApiUrl("/api/v1/events/?upcoming_only=true"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error("Failed to fetch events");
      const data = await response.json();
      const items = data.items ?? data;
      const mappedData = items.map((item: Event & { _id?: string }) => ({
        ...item,
        id: item.id || item._id,
      }));
      setEvents(mappedData);
      // Batch-fetch payment status for all paid events in one call
      const paidEventIds = mappedData
        .filter((e: Event) => e.requiresPayment)
        .map((e: Event) => e.id);

      const paidSet = new Set<string>();
      const pendingSet = new Set<string>();
      const refs: Record<string, string> = {};
      const transferMeta: Record<string, EventTransferMeta> = {};

      // Seed with inline hasPaid flags from list response
      for (const e of mappedData) {
        if (e.requiresPayment && e.hasPaid) paidSet.add(e.id);
      }

      if (paidEventIds.length > 0) {
        try {
          const batchRes = await fetch(
            getApiUrl(`/api/v1/events/batch-payment-status?event_ids=${paidEventIds.join(",")}`),
            { headers: { Authorization: `Bearer ${token}` } }
          );
          if (batchRes.ok) {
            const statusMap = await batchRes.json();
            for (const [eid, s] of Object.entries(statusMap) as [
              string,
              {
                hasPaid: boolean;
                paymentReference?: string;
                hasPendingTransfer: boolean;
                latestTransfer?: EventTransferMeta;
              }
            ][]) {
              if (s.hasPaid) paidSet.add(eid);
              if (s.paymentReference) refs[eid] = s.paymentReference;
              if (s.hasPendingTransfer) pendingSet.add(eid);
              if (s.latestTransfer) transferMeta[eid] = s.latestTransfer;
            }
          }
        } catch { /* non-critical */ }
      }
      
      setPaidEvents(paidSet);
      setPaymentRefs(refs);
      setPendingTransfers(pendingSet);
      setEventTransfers(transferMeta);
    } catch (err) {
      setError("Failed to load events. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const fetchRegistrations = async () => {
    if (!user) return;
    try {
      const token = await getAccessToken();
      const response = await fetch(getApiUrl("/api/v1/events/registrations/me"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.ok) {
        const eventIds = await response.json();
        setRegisteredEvents(new Set(eventIds));
      }
    } catch (err) {
    }
  };

  const handleRegister = async (eventId: string) => {
    if (!user) return;
    try {
      setRegistering(eventId);
      const token = await getAccessToken();
      const response = await fetch(getApiUrl(`/api/v1/events/${eventId}/register`), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.detail || "Failed to register");
      }
      setRegisteredEvents((prev) => new Set([...prev, eventId]));
      setEvents((prev) => prev.map((e) => (e.id === eventId ? { ...e, attendeeCount: e.attendeeCount + 1 } : e)));
      toast.success("Registered!", { description: "You've been registered for this event" });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to register for event";
      toast.error("Registration Failed", { description: message });
    } finally {
      setRegistering(null);
    }
  };

  const handleUnregister = async (eventId: string) => {
    if (!user) return;
    try {
      setRegistering(eventId);
      const token = await getAccessToken();
      const response = await fetch(getApiUrl(`/api/v1/events/${eventId}/register`), {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error("Failed to unregister");
      setRegisteredEvents((prev) => {
        const newSet = new Set(prev);
        newSet.delete(eventId);
        return newSet;
      });
      setEvents((prev) => prev.map((e) => (e.id === eventId ? { ...e, attendeeCount: Math.max(0, e.attendeeCount - 1) } : e)));
      toast.success("Unregistered", { description: "You've been removed from this event" });
    } catch (err) {
      toast.error("Unregister Failed", { description: "Failed to unregister from event" });
    } finally {
      setRegistering(null);
    }
  };

  const openEventDetails = async (eventId: string) => {
    if (!user) return;
    const fallback = events.find((event) => event.id === eventId) || null;
    setEventDetails(fallback);
    setEventDetailsLoading(true);
    try {
      const token = await getAccessToken();
      const response = await fetch(getApiUrl(`/api/v1/events/${eventId}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error("Failed to load event details");
      const data = await response.json();
      setEventDetails({
        ...data,
        id: data.id || data._id,
      });
    } catch {
      if (!fallback) {
        toast.error("Could not open details", { description: "Please try again." });
        setEventDetails(null);
      }
    } finally {
      setEventDetailsLoading(false);
    }
  };

  /* ─── Event Payment Functions ─── */

  const handlePayForEvent = async (event: Event) => {
    if (!user || paying) return;
    setPaying(event.id);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/events/${event.id}/pay`), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.detail || "Failed to initialize payment");
      }
      const data = await res.json();
      // Redirect to Paystack payment page
      if (data.authorizationUrl) {
        window.location.href = data.authorizationUrl;
      } else {
        throw new Error("No payment URL returned");
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to initiate payment";
      toast.error("Payment Error", { description: message });
      setPaying(null);
    }
  };

  const handleBankTransferSubmit = () => {
    if (!bankTransferEvent || transferSubmitting) return;

    if (!transferForm.bankAccountId || !transferForm.senderName || !transferForm.senderBank
        || !transferForm.transferDate) {
      toast.error("Missing Fields", { description: "Please fill in all required fields" });
      return;
    }
    if (!receiptImage) {
      toast.error("Receipt Required", { description: "Please upload your receipt screenshot before submitting." });
      return;
    }
    if (refExistsError) {
      toast.error("Duplicate Reference", { description: "Please fix the transaction reference before submitting." });
      return;
    }
    setShowConfirmTransfer(true);
  };

  const doConfirmedEventTransferSubmit = async () => {
    if (!bankTransferEvent || transferSubmitting) return;
    if (!receiptImage) {
      toast.error("Receipt Required", { description: "Please upload your receipt screenshot before submitting." });
      return;
    }
    setShowConfirmTransfer(false);
    setTransferSubmitting(true);
    try {
      const result = await submitEventBankTransfer(bankTransferEvent.id, {
        bankAccountId: transferForm.bankAccountId,
        senderName: transferForm.senderName,
        senderBank: transferForm.senderBank,
        transactionReference: transferForm.transactionReference.trim() || undefined,
        transferDate: transferForm.transferDate,
        narration: transferForm.narration || undefined,
      });

      if (!result?._id) {
        throw new Error("Transfer submitted without an ID. Please try again.");
      }

      const formData = new FormData();
      formData.append("file", receiptImage);
      const token = await getAccessToken();
      const uploadRes = await fetch(getApiUrl(`/api/v1/bank-transfers/${result._id}/upload-receipt`), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      if (!uploadRes.ok) {
        let uploadMessage = "Failed to upload receipt";
        try {
          const uploadError = await uploadRes.json();
          uploadMessage = uploadError?.detail || uploadMessage;
        } catch {
          // Keep default message
        }
        // Rollback orphaned transfer so user is not stuck in pending
        try {
          await fetch(getApiUrl(`/api/v1/bank-transfers/${result._id}`), {
            method: "DELETE",
            headers: { Authorization: `Bearer ${token}` },
          });
        } catch {
          // Ignore rollback error
        }
        throw new Error(uploadMessage);
      }

      toast.success("Transfer Submitted", { description: "Your bank transfer proof has been submitted for admin review." });
      handleRemoveReceipt();
      setBankTransferEvent(null);
      setPendingTransfers(prev => new Set([...prev, bankTransferEvent.id]));
      await fetchEvents();
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "Failed to submit transfer proof";
      toast.error("Submission Failed", { description: msg });
    } finally {
      setTransferSubmitting(false);
    }
  };

  const handleEventReferenceBlur = async () => {
    const ref = transferForm.transactionReference.trim();
    if (!ref) return;
    setCheckingRef(true);
    setRefExistsError("");
    try {
      const result = await checkTransactionReference(ref);
      if (result.exists) {
        setRefExistsError("This reference has already been used. Please check and enter the correct reference.");
      }
    } catch {
      // non-critical
    } finally {
      setCheckingRef(false);
    }
  };

  const openPaymentModal = (event: Event) => {
    setPayModalEvent(event);
  };

  const openBankTransfer = (event: Event) => {
    setPayModalEvent(null);
    setTransferForm({
      bankAccountId: bankAccounts[0]?._id || "",
      senderName: user ? `${user.firstName} ${user.lastName}`.trim() : "",
      senderBank: "",
      transactionReference: "",
      transferDate: new Date().toISOString().split("T")[0],
      narration: "",
    });
    setRefExistsError("");
    setReceiptImage(null);
    setShowConfirmTransfer(false);
    setBankTransferEvent(event);
  };

  const verifyEventPayment = async (reference: string) => {
    setVerifying(true);
    try {
      const token = await getAccessToken();
      const endpoint = reference.includes("-BCH-")
        ? `/api/v1/bachs/verify/${reference}`
        : `/api/v1/paystack/verify/${reference}`;
      const res = await fetch(getApiUrl(endpoint), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Failed to verify payment");
      const data = await res.json();
      if (data.status === "success" || data.status === "verified") {
        toast.success("Payment Verified", { description: "Your event payment was successful! You are now registered." });
      } else if (data.status === "failed") {
        toast.error("Payment Declined", { description: "Your payment was declined. Please try again or use a different payment method." });
      } else if (data.status === "abandoned") {
        toast.warning("Payment Cancelled", { description: "You cancelled the payment. No charges were made." });
      } else {
        toast.warning("Payment Pending", { description: `Your payment is being processed. Please check back shortly.` });
      }
    } catch (err) {
      toast.error("Verification Failed", { description: "Could not verify your event payment. Please check your payment history or contact support." });
    } finally {
      // Tell the useEffect not to re-fetch when router.replace fires
      skipFetch.current = true;
      router.replace("/dashboard/events");
      setVerifying(false);
      setPaying(null);
      // Refresh ALL data regardless of outcome (page re-mounts fresh after redirect)
      await fetchEvents();
      await fetchRegistrations();
      fetchBankAccounts();
      fetchPlatformSettings();
    }
  };

  const filteredEvents = activeCategory === "All" ? events : events.filter((e) => e.category === activeCategory);

  const galleryFolderIndex = EVENT_GALLERY_FOLDER_ID
    ? drive.breadcrumbs.findIndex((crumb) => crumb.id === EVENT_GALLERY_FOLDER_ID)
    : -1;
  const galleryBreadcrumbs =
    EVENT_GALLERY_FOLDER_ID && galleryFolderIndex >= 0
      ? [{ id: EVENT_GALLERY_FOLDER_ID, name: EVENT_GALLERY_FOLDER_NAME }, ...drive.breadcrumbs.slice(galleryFolderIndex + 1)]
      : drive.breadcrumbs;

  const handleGalleryNavigateFolder = (folderId: string | null, name?: string) => {
    if (!EVENT_GALLERY_FOLDER_ID) return;
    if (folderId === null) {
      if (galleryFolderIndex >= 0) {
        drive.navigateFolder(EVENT_GALLERY_FOLDER_ID);
      } else {
        drive.navigateFolder(EVENT_GALLERY_FOLDER_ID, EVENT_GALLERY_FOLDER_NAME);
      }
      return;
    }
    drive.navigateFolder(folderId, name);
  };

  const handleGalleryGoBack = () => {
    if (!EVENT_GALLERY_FOLDER_ID) {
      drive.goBack();
      return;
    }
    if (drive.folderId === EVENT_GALLERY_FOLDER_ID) return;
    drive.goBack();
  };

  const galleryVisibleItems = drive.searchResults ?? drive.items;
  const galleryFileSequence = galleryVisibleItems.filter((item) => !item.isFolder);
  const currentGalleryFileIndex = drive.viewingFile
    ? galleryFileSequence.findIndex((item) => item.id === drive.viewingFile?.id)
    : -1;
  const galleryFolders = drive.items.filter((item) => item.isFolder);
  const getAlbumMeta = (folder: DriveItem): GalleryAlbumMeta => {
    const fromEnv = EVENT_GALLERY_ALBUM_META_FROM_ENV[folder.id];
    const fromCode = EVENT_GALLERY_ALBUM_META[folder.id];
    const cover = albumCoverMap[folder.id];
    const inferred = inferAlbumMetaFromName(folder.name);

    const autoDate =
      formatAlbumDate(cover?.modifiedTime) ||
      formatAlbumDate(folder.modifiedTime) ||
      inferred.eventDate;

    const baseAuto: GalleryAlbumMeta = {
      title: inferred.title || folder.name,
      badge: inferred.badge || "Event Album",
      eventDate: autoDate,
      description: inferred.description,
      featured: inferred.featured,
    };

    if (fromEnv) {
      return {
        ...baseAuto,
        ...fromEnv,
        title: fromEnv.title || baseAuto.title,
      };
    }

    if (fromCode) {
      return {
        ...baseAuto,
        ...fromCode,
        title: fromCode.title || baseAuto.title,
      };
    }

    return {
      ...baseAuto,
    };
  };

  const newestFolderByModifiedTime = [...galleryFolders]
    .filter((folder) => !!folder.modifiedTime)
    .sort((a, b) => {
      const at = new Date(a.modifiedTime || "").getTime();
      const bt = new Date(b.modifiedTime || "").getTime();
      return bt - at;
    })[0];

  const featuredAlbum =
    (EVENT_GALLERY_FEATURED_ALBUM_ID
      ? galleryFolders.find((folder) => folder.id === EVENT_GALLERY_FEATURED_ALBUM_ID)
      : undefined) ||
    galleryFolders.find((folder) => getAlbumMeta(folder).featured) ||
    newestFolderByModifiedTime ||
    galleryFolders[0] ||
    null;
  const nonFeaturedAlbums = galleryFolders.filter((folder) => !featuredAlbum || folder.id !== featuredAlbum.id);
  const galleryFoldersCount = galleryVisibleItems.filter((item) => item.isFolder).length;
  const galleryImagesCount = galleryVisibleItems.filter((item) => !item.isFolder && item.fileType === "image").length;
  const galleryPreviewableCount = galleryVisibleItems.filter((item) => !item.isFolder && item.previewable).length;

  const openGalleryItem = (item: DriveItem) => {
    drive.openFile(item);
    upsertGalleryRecentPhoto(item);
  };

  const openPrevGalleryFile = () => {
    if (currentGalleryFileIndex <= 0) return;
    const prev = galleryFileSequence[currentGalleryFileIndex - 1];
    if (prev) openGalleryItem(prev);
  };

  const openNextGalleryFile = () => {
    if (currentGalleryFileIndex < 0 || currentGalleryFileIndex >= galleryFileSequence.length - 1) return;
    const next = galleryFileSequence[currentGalleryFileIndex + 1];
    if (next) openGalleryItem(next);
  };

  useEffect(() => {
    if (activeSubPage !== "gallery") return;
    if (!EVENT_GALLERY_FOLDER_ID) return;
    if (drive.folderId !== EVENT_GALLERY_FOLDER_ID) return;

    const folders = drive.items.filter((item) => item.isFolder).slice(0, MAX_ALBUM_COVERS);
    const folderFetchKey = folders.map((folder) => folder.id).join("|");

    if (folders.length === 0) {
      albumCoverFetchKeyRef.current = "";
      setAlbumCoverMap((prev) => (Object.keys(prev).length === 0 ? prev : {}));
      setAlbumCoverLoading(false);
      return;
    }

    if (albumCoverFetchKeyRef.current === folderFetchKey) {
      return;
    }
    albumCoverFetchKeyRef.current = folderFetchKey;

    let cancelled = false;

    const fetchAlbumCovers = async () => {
      setAlbumCoverLoading(true);
      try {
        const token = await getAccessToken();
        const folderIds = folders.map((folder) => folder.id).join(",");
        const res = await fetch(
          getApiUrl(`/api/v1/drive/covers?folder_ids=${encodeURIComponent(folderIds)}`),
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (!res.ok) throw new Error("Failed to fetch album covers");
        const data = await res.json();
        const covers = (data.covers || {}) as Record<string, DriveItem | null>;

        if (!cancelled) setAlbumCoverMap(covers);
      } finally {
        if (!cancelled) setAlbumCoverLoading(false);
      }
    };

    fetchAlbumCovers();

    return () => {
      cancelled = true;
    };
  }, [activeSubPage, drive.folderId, drive.items, getAccessToken]);

  /* ── Verifying Payment ── */
  if (verifying) {
    return (
      <div className="min-h-screen bg-[#F2F2F2]">
        <div className="bg-[#070707] text-white border-b border-white/[0.12] px-4 sm:px-8 py-10 text-center">
          <div className="mx-auto max-w-[1440px]">
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/45">Department Events</span>
            <h1 className="font-display font-normal text-4xl text-white mt-2">Events &amp; Tickets.</h1>
          </div>
        </div>
        <div className="flex-1 flex items-center justify-center min-h-[60vh]">
          <div className="text-center space-y-4">
            <GearSpinner size={36} className="text-[#070707] mx-auto" label="Verifying payment" />
            <p className="font-display font-bold text-lg text-[#070707]">Verifying Payment</p>
            <p className="font-mono text-[10px] font-bold text-[#070707]/60 uppercase tracking-[0.2em]">Confirming event pass…</p>
          </div>
        </div>
      </div>
    );
  }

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
                Department Calendar · Passes &amp; Photos
              </span>

              <TextReveal
                as="h1"
                trigger="onAppear"
                duration={140}
                pause={0}
                delay={0}
                text={activeSubPage === "gallery" ? "Event Gallery." : "Upcoming Events."}
                revealColor="#F02B42"
                revealColor2="#FFFFFF"
                beforeColor="rgba(255,255,255,0.14)"
                afterColor="#FFFFFF"
                className="font-display font-normal tracking-[-0.035em] text-4xl sm:text-5xl lg:text-6xl leading-[1.02] text-white"
              />

              <p className="text-sm sm:text-base text-white/65 max-w-lg leading-relaxed">
                {activeSubPage === "gallery"
                  ? "Browse event albums, open folders, and preview photos straight from the portal."
                  : "Register for workshops, talks, and social events, then grab your QR pass anytime."}
              </p>

              {/* Labeled view switch */}
              <div className="flex flex-col items-center gap-1.5 pt-4 w-full">
                <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-white/45">
                  Switch View
                </span>
                <div
                  role="tablist"
                  aria-label="Events section"
                  className="grid grid-cols-2 sm:inline-flex max-w-full border border-white/20 bg-white/[0.04] p-0.5"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeSubPage === "upcoming"}
                    data-cursor="button"
                    onClick={() => setActiveSubPage("upcoming")}
                    className={`px-3.5 sm:px-5 py-2 text-[11px] sm:text-xs font-bold whitespace-nowrap transition-colors ${
                      activeSubPage === "upcoming"
                        ? "bg-[#F02B42] text-white"
                        : "text-white/75 hover:text-white hover:bg-white/[0.06]"
                    }`}
                  >
                    Events ({events.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeSubPage === "gallery"}
                    data-cursor="button"
                    onClick={() => setActiveSubPage("gallery")}
                    className={`px-3.5 sm:px-5 py-2 text-[11px] sm:text-xs font-bold whitespace-nowrap transition-colors ${
                      activeSubPage === "gallery"
                        ? "bg-[#3EA898] text-[#070707]"
                        : "text-white/75 hover:text-white hover:bg-white/[0.06]"
                    }`}
                  >
                    Photo Gallery
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Full-width 4-tile signal strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-[#070707]">
          {(activeSubPage === "gallery"
            ? [
                { label: "Albums", value: String(galleryFoldersCount), bg: "#8E74D1", ink: "#FFFFFF" },
                { label: "Images", value: String(galleryImagesCount), bg: "#F02B42", ink: "#FFFFFF" },
                { label: "Previewable", value: String(galleryPreviewableCount), bg: "#3EA898", ink: "#070707" },
                { label: "Registered", value: String(registeredEvents.size), bg: "#E0B434", ink: "#070707" },
              ]
            : [
                { label: "Events", value: String(events.length), bg: "#F02B42", ink: "#FFFFFF" },
                { label: "Registered", value: String(registeredEvents.size), bg: "#84CC3D", ink: "#070707" },
                { label: "Paid Passes", value: String(paidEvents.size), bg: "#8E74D1", ink: "#FFFFFF" },
                { label: "Pending Proofs", value: String(pendingTransfers.size), bg: "#E0B434", ink: "#070707" },
              ]
          ).map((tile) => (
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

      {/* ═══════════════════════════════════════════════════════
          FLAT SHARP 0PX WORKSPACE
          ═══════════════════════════════════════════════════════ */}
      <section className="relative overflow-x-clip bg-[#F2F2F2]">
        <LinedGrid withTicks />
        <div className="relative z-10 mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-10 py-8 sm:py-12 space-y-6">
        {activeSubPage === "upcoming" ? (
        <>

        {/* Category Pills + List/Calendar Toggle */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((cat) => {
              const isActive = activeCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  data-cursor="button"
                  className={`px-3.5 py-1.5 border-2 font-mono text-[10px] font-bold uppercase whitespace-nowrap transition-colors ${
                    isActive
                      ? "border-[#070707] bg-[#0B0B0B] text-white"
                      : "border-black/20 bg-white text-black/65 hover:border-[#070707]"
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
          <div className="inline-flex border-2 border-[#070707] bg-white self-start sm:self-auto" role="tablist" aria-label="Events layout">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "list"}
              onClick={() => setViewMode("list")}
              className={`px-3.5 py-1.5 font-mono text-[10px] font-bold uppercase transition-colors ${
                viewMode === "list" ? "bg-[#F02B42] text-white" : "text-black/65 hover:bg-black/5"
              }`}
            >
              List
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "calendar"}
              onClick={() => setViewMode("calendar")}
              className={`px-3.5 py-1.5 font-mono text-[10px] font-bold uppercase border-l-2 border-[#070707] transition-colors ${
                viewMode === "calendar" ? "bg-[#3EA898] text-[#070707]" : "text-black/65 hover:bg-black/5"
              }`}
            >
              Calendar
            </button>
          </div>
        </div>

        {/* ERROR */}
        {error && (
          <div className="bg-[#FFF1F2] border-2 border-[#F02B42] p-4 flex items-center gap-3">
            <span className="px-2 py-0.5 bg-[#F02B42] text-white font-mono text-[10px] font-bold uppercase shrink-0">ERROR</span>
            <p className="text-sm font-medium text-[#070707]">{error}</p>
          </div>
        )}

        {/* CALENDAR VIEW */}
        {viewMode === "calendar" ? (
          <div className="bg-white border-2 border-[#070707] p-4 sm:p-6">
            <EventCalendarView />
          </div>
        ) : (
        <>

        {/* EVENT CARDS */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-80 bg-white border-2 border-black/15 animate-pulse" />
            ))}
          </div>
        ) : filteredEvents.length === 0 ? (
          <div className="bg-[#0B0B0B] text-white border-2 border-[#070707] p-10 sm:p-12 text-center space-y-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#E0B434]">Empty Schedule</span>
            <h3 className="font-display font-bold text-2xl">
              {activeCategory === "All" ? "No upcoming events" : `No ${activeCategory.toLowerCase()} events`}
            </h3>
            <p className="text-sm text-white/60">Check back later for new departmental events.</p>
          </div>
        ) : (
          <ScrollFocusReveal maxBlur={4} maxShift={12}>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredEvents.map((event, index) => {
                const isRegistered = registeredEvents.has(event.id);
                const isProcessing = registering === event.id;
                const isFull = Boolean(event.maxAttendees && event.attendeeCount >= event.maxAttendees);
                const transferMeta = eventTransfers[event.id];
                const transferStatus = transferMeta?.status;
                const transferRejected = transferStatus === "rejected";
                const topAccent = isRegistered
                  ? "#84CC3D"
                  : transferStatus === "pending"
                    ? "#E0B434"
                    : event.requiresPayment
                      ? "#F02B42"
                      : "#3EA898";

                return (
                  <StaggerReveal key={event.id} index={index} className="h-full">
                    <div
                      id={`event-${event.id}`}
                      className={`h-full bg-white text-[#070707] border-2 border-t-4 flex flex-col justify-between cursor-pointer hover:bg-[#FAFAFA] transition-all ${
                        highlightedEventId === event.id
                          ? "border-[#F02B42] ring-2 ring-[#F02B42]/45 shadow-[0_0_0_4px_rgba(240,43,66,0.16)]"
                          : "border-[#070707]"
                      }`}
                      style={{ borderTopColor: topAccent }}
                    >
                      <article onClick={() => openEventDetails(event.id)} className="flex flex-col h-full justify-between">
                        <div>
                          {event.imageUrl ? (
                            <div className="relative h-44 overflow-hidden border-b border-black/15">
                              <img src={event.imageUrl} alt={event.title} className="w-full h-full object-cover" />
                              <div className="absolute inset-0 bg-gradient-to-t from-black/75 to-transparent" />
                              <div className="absolute bottom-3 left-5 right-5 flex items-end justify-between">
                                <div>
                                  <div className="font-display font-bold text-3xl leading-none text-white">{new Date(event.date).getDate()}</div>
                                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-white/80">
                                    {new Date(event.date).toLocaleDateString("en-US", { month: "short" })} {new Date(event.date).getFullYear()}
                                  </p>
                                </div>
                                <div className="flex flex-col items-end gap-1">
                                  <span className="font-mono text-[10px] font-bold uppercase px-2 py-0.5 bg-[#070707] text-white">{event.category}</span>
                                  {isRegistered && <span className="font-mono text-[10px] font-bold uppercase px-2 py-0.5 bg-[#54C1AF] text-[#070707]">Going</span>}
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div className="bg-[#0B0B0B] text-white p-6 pt-8 border-b border-white/15 flex items-start justify-between">
                              <div>
                                <div className="font-display font-bold text-4xl leading-none text-white">{new Date(event.date).getDate()}</div>
                                <p className="font-mono text-[11px] uppercase tracking-wider text-[#F02B42] mt-1">
                                  {new Date(event.date).toLocaleDateString("en-US", { month: "short" })} {new Date(event.date).getFullYear()}
                                </p>
                              </div>
                              <div className="flex flex-col items-end gap-1.5">
                                <span className="px-2 py-0.5 bg-white text-[#070707] font-mono text-[10px] font-bold uppercase">{event.category}</span>
                                {isRegistered && <span className="px-2 py-0.5 bg-[#54C1AF] text-[#070707] font-mono text-[10px] font-bold uppercase">Going</span>}
                              </div>
                            </div>
                          )}

                          <div className="p-6 space-y-3">
                            <h3 className="font-display font-bold text-xl text-[#070707] line-clamp-2 leading-snug">{event.title}</h3>
                            <p className="text-xs text-black/65 line-clamp-2 leading-relaxed">{event.description}</p>
                            <div className="space-y-1 pt-1 font-mono text-[11px] text-black/60">
                              <p>{formatTime(event.date)} · {formatDate(event.date)}</p>
                              <p className="truncate">{event.location}</p>
                              <p className="font-bold text-black/75 pt-0.5">
                                {event.attendeeCount} going{event.maxAttendees ? ` / ${event.maxAttendees} max` : ""}
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="px-6 pb-6 pt-3 border-t border-black/10 space-y-3">
                          {/* Payment Badge for paid events */}
                          {event.requiresPayment && (
                            <div className={`flex items-center gap-2 px-3 py-2 border font-mono ${
                              paidEvents.has(event.id)
                                ? "bg-[#54C1AF]/15 border-[#54C1AF]"
                                : transferRejected
                                ? "bg-[#F02B42]/10 border-[#F02B42]/50"
                                : pendingTransfers.has(event.id)
                                ? "bg-black/5 border-black/25"
                                : "bg-[#FAFAFA] border-black/15"
                            }`}>
                              <svg
                                aria-hidden="true"
                                className={`w-3.5 h-3.5 ${
                                  paidEvents.has(event.id) ? "text-[#0F766E]" : transferRejected ? "text-[#F02B42]" : "text-black/60"
                                }`}
                                fill="currentColor"
                                viewBox="0 0 24 24"
                              >
                                <path d="M12 7.5a2.25 2.25 0 100 4.5 2.25 2.25 0 000-4.5z" />
                                <path fillRule="evenodd" d="M1.5 4.875C1.5 3.839 2.34 3 3.375 3h17.25c1.035 0 1.875.84 1.875 1.875v12.75c0 1.035-.84 1.875-1.875 1.875H3.375A1.875 1.875 0 011.5 17.625V4.875z" clipRule="evenodd" />
                              </svg>
                              <span className={`text-[10px] font-bold uppercase tracking-wider ${
                                paidEvents.has(event.id)
                                  ? "text-[#0F766E]"
                                  : transferRejected
                                  ? "text-[#F02B42]"
                                  : "text-black/75"
                              }`}>
                                {paidEvents.has(event.id)
                                  ? "Paid"
                                  : transferRejected
                                  ? "Transfer Rejected"
                                  : pendingTransfers.has(event.id)
                                  ? "Transfer Pending Review"
                                  : `₦${(event.paymentAmount || 0).toLocaleString()} required`}
                              </span>
                            </div>
                          )}

                          {event.requiresPayment && transferStatus && !paidEvents.has(event.id) && (
                            <div className={`border px-3 py-2 ${transferRejected ? "bg-[#F02B42]/10 border-[#F02B42]/40" : "bg-[#FAFAFA] border-black/20"}`}>
                              <p className={`font-mono text-[10px] font-bold uppercase tracking-wider ${transferRejected ? "text-[#F02B42]" : "text-black/75"}`}>
                                {transferRejected ? "Latest transfer was rejected" : "Latest transfer is under review"}
                              </p>
                              {transferMeta?.adminNote && (
                                <p className="text-[11px] text-black mt-1">Admin note: {transferMeta.adminNote}</p>
                              )}
                            </div>
                          )}

                          {/* Action Buttons */}
                          <div className="space-y-2" onClick={(e) => e.stopPropagation()}>
                            {isRegistered ? (
                              <>
                                {event.requiresPayment && paidEvents.has(event.id) && paymentRefs[event.id] && (
                                  <div className="flex gap-2">
                                    <button
                                      onClick={() => downloadReceipt(paymentRefs[event.id])}
                                      disabled={downloadingReceipt === paymentRefs[event.id]}
                                      data-cursor="button"
                                      className={`${TACTILE_LIGHT} flex-1 py-2.5 text-[10px] font-bold flex items-center justify-center gap-1.5 disabled:opacity-50`}
                                    >
                                      {downloadingReceipt === paymentRefs[event.id] && (
                                        <GearSpinner size={12} className="text-[#070707]" label="Downloading receipt" />
                                      )}
                                      <span>Receipt</span>
                                    </button>
                                    <button
                                      onClick={() => downloadTicket(event.id, paymentRefs[event.id])}
                                      disabled={downloadingTicket === paymentRefs[event.id]}
                                      data-cursor="button"
                                      className={`${TACTILE_DARK} flex-1 py-2.5 text-[10px] font-bold flex items-center justify-center gap-1.5 disabled:opacity-50`}
                                    >
                                      {downloadingTicket === paymentRefs[event.id] && (
                                        <GearSpinner size={12} className="text-white" label="Downloading ticket" />
                                      )}
                                      <span>Ticket</span>
                                    </button>
                                  </div>
                                )}
                                <button
                                  onClick={(e) => { e.stopPropagation(); setTicketModalEvent(event); }}
                                  data-cursor="button"
                                  className={`${TACTILE_DARK} w-full py-2.5 text-xs font-bold`}
                                >
                                  View Ticket →
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const ics = buildSingleEventIcs({
                                      uid: `iesa-event-${event.id}`,
                                      title: event.title,
                                      startDate: event.date,
                                      endDate: event.endDate,
                                      location: event.location,
                                      description: event.description,
                                    });
                                    downloadIcsFile(
                                      `IESA_${event.title.replace(/[^a-z0-9]+/gi, "_").slice(0, 40)}.ics`,
                                      ics,
                                    );
                                    toast.success("Added event calendar file (.ics)");
                                  }}
                                  data-cursor="button"
                                  className={`${TACTILE_LIGHT} w-full py-2 text-[11px] font-bold`}
                                >
                                  Add to Calendar (.ics)
                                </button>
                                <button
                                  onClick={() => setUnregisterConfirmEventId(event.id)}
                                  disabled={isProcessing}
                                  data-cursor="button"
                                  className={`${TACTILE_LIGHT} w-full py-2.5 text-xs font-bold disabled:opacity-50`}
                                >
                                  {isProcessing ? "Processing..." : "Unregister ×"}
                                </button>
                              </>
                            ) : event.requiresPayment && !paidEvents.has(event.id) ? (
                              pendingTransfers.has(event.id) ? (
                                <div className="w-full py-2.5 text-center font-mono font-bold text-[11px] uppercase tracking-wider border border-black/25 bg-[#FAFAFA] text-black/70">
                                  Transfer Under Review
                                </div>
                              ) : transferRejected ? (
                                <button
                                  onClick={() => openPaymentModal(event)}
                                  data-cursor="button"
                                  className={`${TACTILE_CRIMSON} w-full py-3 text-xs font-bold`}
                                >
                                  Resubmit Transfer / Pay Now →
                                </button>
                              ) : (
                                <button
                                  onClick={() => openPaymentModal(event)}
                                  disabled={!!paying || isFull}
                                  data-cursor="button"
                                  className={`w-full py-3 font-bold text-xs ${
                                    isFull ? "bg-black/10 text-black/40 cursor-not-allowed" : TACTILE_CRIMSON
                                  }`}
                                >
                                  {paying === event.id
                                    ? "Processing..."
                                    : isFull
                                    ? "Event Full"
                                    : `Pay ₦${(event.paymentAmount || 0).toLocaleString()} & Register →`}
                                </button>
                              )
                            ) : (
                              <button
                                onClick={() => handleRegister(event.id)}
                                disabled={isProcessing || isFull}
                                data-cursor="button"
                                className={`w-full py-3 font-bold text-xs ${
                                  isFull ? "bg-black/10 text-black/40 cursor-not-allowed" : TACTILE_CRIMSON
                                }`}
                              >
                                {isProcessing ? (
                                  <>
                                    <GearSpinner size={14} className="text-white" label="Registering" />
                                    <span>Processing...</span>
                                  </>
                                ) : isFull ? (
                                  "Event Full"
                                ) : (
                                  <span>Register Now →</span>
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    </div>
                  </StaggerReveal>
                );
              })}
            </div>
          </ScrollFocusReveal>
        )}
        </>
        )}
        </>
        ) : (
          <div className="space-y-6">

            {!EVENT_GALLERY_FOLDER_ID ? (
              <div className="bg-sunny-light border-[3px] border-navy rounded-2xl p-5 shadow-[4px_4px_0_0_#000]">
                <h3 className="font-display font-black text-lg text-navy mb-1">Gallery folder not configured</h3>
                <p className="text-sm text-navy-muted">
                  Set <span className="font-bold text-navy">NEXT_PUBLIC_EVENTS_GALLERY_FOLDER_ID</span> in your frontend environment, then refresh this page.
                </p>
              </div>
            ) : (
              <>
                {!drive.viewingFile && (
                  <>
                    {drive.folderId === EVENT_GALLERY_FOLDER_ID && featuredAlbum && (
                      <button
                        onClick={() => handleGalleryNavigateFolder(featuredAlbum.id, featuredAlbum.name)}
                        className="w-full bg-sunny border-[4px] border-navy rounded-3xl p-4 sm:p-5 shadow-[5px_5px_0_0_#000] text-left press-4 press-navy transition-all"
                      >
                        <p className="text-[10px] font-bold text-navy/70 uppercase tracking-[0.12em] mb-2">Featured Album</p>
                        <div className="grid grid-cols-1 md:grid-cols-5 gap-4 items-center">
                          <div className="md:col-span-2 rounded-2xl overflow-hidden border-[3px] border-navy bg-navy/10 min-h-[150px]">
                            {albumCoverMap[featuredAlbum.id]?.thumbnailUrl ? (
                              <img
                                src={albumCoverMap[featuredAlbum.id]!.thumbnailUrl!}
                                alt={getAlbumMeta(featuredAlbum).title || featuredAlbum.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full min-h-[150px] flex items-center justify-center text-navy">
                                <svg aria-hidden="true" className="w-10 h-10" viewBox="0 0 24 24" fill="currentColor">
                                  <path fillRule="evenodd" d="M1.5 6a2.25 2.25 0 0 1 2.25-2.25h16.5A2.25 2.25 0 0 1 22.5 6v12a2.25 2.25 0 0 1-2.25 2.25H3.75A2.25 2.25 0 0 1 1.5 18V6Zm3 10.06V18c0 .414.336.75.75.75h16.5A.75.75 0 0 0 21 18v-1.94l-2.69-2.689a1.5 1.5 0 0 0-2.12 0l-.88.879.97.97a.75.75 0 1 1-1.06 1.06l-5.16-5.159a1.5 1.5 0 0 0-2.12 0L4.5 16.061Z" clipRule="evenodd" />
                                </svg>
                              </div>
                            )}
                          </div>
                          <div className="md:col-span-3 space-y-2">
                            <h3 className="font-display font-black text-2xl text-navy leading-tight">
                              {getAlbumMeta(featuredAlbum).title || featuredAlbum.name}
                            </h3>
                            {getAlbumMeta(featuredAlbum).description && (
                              <p className="text-sm text-navy-muted leading-relaxed">
                                {getAlbumMeta(featuredAlbum).description}
                              </p>
                            )}
                            <div className="flex flex-wrap gap-2 pt-1">
                              {(getAlbumMeta(featuredAlbum).badge || "Event Album") && (
                                <span className="text-[10px] font-bold uppercase tracking-wider bg-navy text-snow px-2.5 py-1 rounded-md">
                                  {getAlbumMeta(featuredAlbum).badge || "Event Album"}
                                </span>
                              )}
                              {getAlbumMeta(featuredAlbum).eventDate && (
                                <span className="text-[10px] font-bold uppercase tracking-wider bg-snow text-navy px-2.5 py-1 rounded-md border-2 border-navy">
                                  {getAlbumMeta(featuredAlbum).eventDate}
                                </span>
                              )}
                              <span className="text-[10px] font-bold uppercase tracking-wider bg-lime text-navy px-2.5 py-1 rounded-md border-2 border-navy">
                                Tap to open
                              </span>
                            </div>
                          </div>
                        </div>
                      </button>
                    )}

                    {drive.folderId === EVENT_GALLERY_FOLDER_ID && galleryRecentPhotos.length > 0 && (
                      <div className="bg-snow border-[3px] border-navy rounded-2xl p-4 shadow-[4px_4px_0_0_#000]">
                        <div className="flex items-center justify-between gap-3 mb-3">
                          <h3 className="font-display font-black text-base text-navy">Recently Viewed Photos</h3>
                          <button
                            onClick={() => {
                              setGalleryRecentPhotos([]);
                              if (typeof window !== "undefined") {
                                window.localStorage.removeItem(EVENT_GALLERY_RECENT_KEY);
                              }
                            }}
                            className="text-[10px] font-bold uppercase tracking-wider text-slate hover:text-coral"
                          >
                            Clear
                          </button>
                        </div>
                        <div className="flex gap-3 overflow-x-auto pb-1">
                          {galleryRecentPhotos.map((photo) => (
                            <button
                              key={photo.id}
                              onClick={() => openGalleryItem(photo)}
                              className="shrink-0 w-36 sm:w-40 bg-ghost border-[3px] border-navy rounded-2xl overflow-hidden text-left press-2 press-navy transition-all"
                            >
                              <div className="h-24 sm:h-28 bg-cloud">
                                {photo.thumbnailUrl ? (
                                  <img src={photo.thumbnailUrl} alt={photo.name} className="w-full h-full object-cover" />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center text-slate">
                                    <svg aria-hidden="true" className="w-7 h-7" viewBox="0 0 24 24" fill="currentColor">
                                      <path fillRule="evenodd" d="M1.5 6a2.25 2.25 0 0 1 2.25-2.25h16.5A2.25 2.25 0 0 1 22.5 6v12a2.25 2.25 0 0 1-2.25 2.25H3.75A2.25 2.25 0 0 1 1.5 18V6Z" clipRule="evenodd" />
                                    </svg>
                                  </div>
                                )}
                              </div>
                              <div className="p-2.5">
                                <p className="text-[11px] font-bold text-navy line-clamp-2 leading-tight">{photo.name}</p>
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {drive.folderId === EVENT_GALLERY_FOLDER_ID && nonFeaturedAlbums.length > 0 && (
                      <div>
                        <div className="flex items-center justify-between gap-3 mb-3">
                          <h3 className="font-display font-black text-lg text-navy">Albums</h3>
                          {albumCoverLoading && <span className="text-xs font-bold text-slate uppercase tracking-wider">Loading covers…</span>}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                          {nonFeaturedAlbums.map((folder, index) => {
                            const cover = albumCoverMap[folder.id];
                            const meta = getAlbumMeta(folder);
                            const rotation = index % 3 === 1 ? "rotate-[0.5deg] hover:rotate-0" : index % 3 === 2 ? "rotate-[-0.5deg] hover:rotate-0" : "";
                            return (
                              <button
                                key={folder.id}
                                onClick={() => handleGalleryNavigateFolder(folder.id, folder.name)}
                                className={`bg-snow border-[3px] border-navy rounded-3xl overflow-hidden text-left press-3 press-navy transition-all ${rotation}`}
                              >
                                <div className="h-36 sm:h-40 bg-cloud relative">
                                  {cover?.thumbnailUrl ? (
                                    <img
                                      src={cover.thumbnailUrl}
                                      alt={meta?.title || folder.name}
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <div className="w-full h-full flex items-center justify-center text-slate">
                                      <svg aria-hidden="true" className="w-10 h-10" viewBox="0 0 24 24" fill="currentColor">
                                        <path d="M19.906 9c.382 0 .749.057 1.094.162V9a3 3 0 0 0-3-3h-3.879a.75.75 0 0 1-.53-.22L11.47 3.66A2.25 2.25 0 0 0 9.879 3H6a3 3 0 0 0-3 3v3.162A3.756 3.756 0 0 1 4.094 9h15.812Z" />
                                        <path d="M4.094 10.5a2.25 2.25 0 0 0-2.227 2.568l.857 6A2.25 2.25 0 0 0 4.951 21H19.05a2.25 2.25 0 0 0 2.227-1.932l.857-6a2.25 2.25 0 0 0-2.227-2.568H4.094Z" />
                                      </svg>
                                    </div>
                                  )}
                                  <div className="absolute inset-0 bg-gradient-to-t from-navy/70 to-transparent" />
                                  <div className="absolute bottom-2 left-2 right-2 flex flex-wrap gap-1.5">
                                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-md bg-snow/90 text-navy">
                                      {meta?.badge || "Album"}
                                    </span>
                                    {meta?.eventDate && (
                                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-md bg-lime text-navy border border-navy/20">
                                        {meta.eventDate}
                                      </span>
                                    )}
                                  </div>
                                </div>
                                <div className="p-4">
                                  <h4 className="font-display font-black text-base text-navy leading-tight line-clamp-2">
                                    {meta?.title || folder.name}
                                  </h4>
                                  {meta?.description && (
                                    <p className="text-xs text-navy-muted mt-1.5 line-clamp-2">{meta.description}</p>
                                  )}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                  </>
                )}

                <div className="rounded-3xl py-3 md:p-5 overflow-hidden">
                  <DriveExplorer
                    items={drive.items}
                    breadcrumbs={galleryBreadcrumbs}
                    folderId={drive.folderId}
                    rootId={EVENT_GALLERY_FOLDER_ID || drive.rootId}
                    loading={drive.loading}
                    error={drive.error}
                    searchQuery={drive.searchQuery}
                    searchResults={drive.searchResults}
                    searchLoading={drive.searchLoading}
                    recentFiles={[]}
                    progressMap={drive.progressMap}
                    onNavigateFolder={handleGalleryNavigateFolder}
                    onOpenFile={(item: DriveItem) => openGalleryItem(item)}
                    onSearch={drive.setSearchQuery}
                    onSearchSubmit={drive.doSearch}
                    onGoBack={handleGalleryGoBack}
                    onRetry={drive.refreshFolder}
                    notConfigured={drive.notConfigured}
                  />
                </div>
              </>
            )}
          </div>
        )}
        </div>
      </section>

      {activeSubPage === "gallery" && (drive.viewingFile || drive.viewerLoading) && (
        <ResourceViewer
          key={drive.viewingFile?.id}
          meta={drive.viewingFile!}
          loading={drive.viewerLoading}
          onClose={drive.closeViewer}
          token={null}
          hasPrev={currentGalleryFileIndex > 0}
          hasNext={currentGalleryFileIndex >= 0 && currentGalleryFileIndex < galleryFileSequence.length - 1}
          onPrev={openPrevGalleryFile}
          onNext={openNextGalleryFile}
        />
      )}

      <Modal
        isOpen={!!eventDetails || eventDetailsLoading}
        onClose={() => {
          setEventDetails(null);
          setEventDetailsLoading(false);
        }}
        title={eventDetails?.title || "Event Details"}
        size="lg"
      >
        {eventDetailsLoading && !eventDetails ? (
          <div className="flex items-center justify-center py-10">
            <div className="w-8 h-8 border-[3px] border-navy border-t-transparent rounded-full animate-spin" />
          </div>
        ) : eventDetails ? (
          <div className="space-y-4">
            {eventDetails.imageUrl && (
              <div className="rounded-2xl overflow-hidden border-[3px] border-navy h-56">
                <img src={eventDetails.imageUrl} alt={eventDetails.title} className="w-full h-full object-cover" />
              </div>
            )}
            <p className="text-sm text-navy-muted leading-relaxed">{eventDetails.description}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-ghost border-[2px] border-navy/20 rounded-xl p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate">Date & Time</p>
                <p className="text-sm font-bold text-navy mt-1">{formatDate(eventDetails.date)} · {formatTime(eventDetails.date)}</p>
              </div>
              <div className="bg-ghost border-[2px] border-navy/20 rounded-xl p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate">Location</p>
                <p className="text-sm font-bold text-navy mt-1">{eventDetails.location}</p>
              </div>
              <div className="bg-ghost border-[2px] border-navy/20 rounded-xl p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate">Category</p>
                <p className="text-sm font-bold text-navy mt-1">{eventDetails.category}</p>
              </div>
              <div className="bg-ghost border-[2px] border-navy/20 rounded-xl p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate">Attendance</p>
                <p className="text-sm font-bold text-navy mt-1">
                  {eventDetails.attendeeCount} going{eventDetails.maxAttendees ? ` / ${eventDetails.maxAttendees} max` : ""}
                </p>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* ═══════════════════════════════════════════════════════
          PAYMENT METHOD MODAL
          ═══════════════════════════════════════════════════════ */}
      {payModalEvent && (
        <div className="fixed inset-0 z-[70] bg-navy/60 flex items-center justify-center p-4" onClick={() => setPayModalEvent(null)}>
          <div className="bg-snow border-[3px] border-navy rounded-3xl shadow-[12px_12px_0_0_#000] max-w-md w-full overflow-hidden max-h-[calc(100vh-2rem)] sm:max-h-[85vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="bg-sunny p-6 border-b-[4px] border-navy">
              <h2 className="font-display font-black text-xl text-navy">Choose Payment Method</h2>
              <p className="text-sm text-navy/70 mt-1">{payModalEvent.title} — ₦{(payModalEvent.paymentAmount || 0).toLocaleString()}</p>
            </div>
            <div className="p-6 space-y-3">
              {onlinePaymentEnabled ? (
              <button
                onClick={() => {
                  setPayModalEvent(null);
                  handlePayForEvent(payModalEvent);
                }}
                disabled={!!paying}
                className="w-full bg-lime border-[3px] border-navy rounded-2xl p-4 text-left press-3 press-navy transition-all disabled:opacity-50"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-navy flex items-center justify-center shrink-0">
                    <svg aria-hidden="true" className="w-5 h-5 text-snow" fill="currentColor" viewBox="0 0 24 24"><path d="M4.5 3.75a3 3 0 00-3 3v.75h21v-.75a3 3 0 00-3-3h-15z" /><path fillRule="evenodd" d="M22.5 9.75h-21v7.5a3 3 0 003 3h15a3 3 0 003-3v-7.5zm-18 3.75a.75.75 0 01.75-.75h6a.75.75 0 010 1.5h-6a.75.75 0 01-.75-.75zm.75 2.25a.75.75 0 000 1.5h3a.75.75 0 000-1.5h-3z" clipRule="evenodd" /></svg>
                  </div>
                  <div>
                    <p className="font-display font-black text-navy">Pay Online</p>
                    <p className="text-xs text-navy/60">Card, bank transfer, mobile money</p>
                  </div>
                </div>
              </button>
              ) : (
                <div className="w-full bg-cloud border-[3px] border-navy/10 rounded-2xl p-4 cursor-not-allowed opacity-60" title="Online payments are currently disabled by admin">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-navy/20 flex items-center justify-center shrink-0">
                      <svg aria-hidden="true" className="w-5 h-5 text-navy/40" fill="currentColor" viewBox="0 0 24 24"><path fillRule="evenodd" d="M12 1.5a5.25 5.25 0 00-5.25 5.25v3a3 3 0 00-3 3v6.75a3 3 0 003 3h10.5a3 3 0 003-3v-6.75a3 3 0 00-3-3v-3c0-2.9-2.35-5.25-5.25-5.25zm3.75 8.25v-3a3.75 3.75 0 10-7.5 0v3h7.5z" clipRule="evenodd" /></svg>
                    </div>
                    <div>
                      <p className="font-display font-black text-navy/40">Pay Online</p>
                      <p className="text-xs text-navy/30">Currently disabled by admin</p>
                    </div>
                  </div>
                </div>
              )}
              <button
                onClick={() => openBankTransfer(payModalEvent)}
                className="w-full bg-ghost border-[3px] border-navy rounded-2xl p-4 text-left press-3 press-navy transition-all"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-navy flex items-center justify-center shrink-0">
                    <svg aria-hidden="true" className="w-5 h-5 text-snow" fill="currentColor" viewBox="0 0 24 24"><path d="M11.584 2.376a.75.75 0 01.832 0l9 6a.75.75 0 01-.832 1.248L12 3.901 3.416 9.624a.75.75 0 01-.832-1.248l9-6z" /><path fillRule="evenodd" d="M20.25 10.332v9.918H21a.75.75 0 010 1.5H3a.75.75 0 010-1.5h.75v-9.918a.75.75 0 01.634-.74A49.109 49.109 0 0112 9c2.59 0 5.134.202 7.616.592a.75.75 0 01.634.74zm-7.5 2.418a.75.75 0 00-1.5 0v6.75a.75.75 0 001.5 0v-6.75zm3-.75a.75.75 0 01.75.75v6.75a.75.75 0 01-1.5 0v-6.75a.75.75 0 01.75-.75zm-9 .75a.75.75 0 00-1.5 0v6.75a.75.75 0 001.5 0v-6.75z" clipRule="evenodd" /></svg>
                  </div>
                  <div>
                    <p className="font-display font-black text-navy">Bank Transfer</p>
                    <p className="text-xs text-navy/60">Transfer to IESA account, submit proof</p>
                  </div>
                </div>
              </button>
              <button
                onClick={() => setPayModalEvent(null)}
                className="w-full py-2.5 text-center text-sm font-bold text-navy/50 hover:text-navy transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════
          BANK TRANSFER MODAL
          ═══════════════════════════════════════════════════════ */}
      {bankTransferEvent && (
        <div className="fixed inset-0 z-[70] bg-navy/60 flex items-center justify-center p-4" onClick={() => { setBankTransferEvent(null); setReceiptImage(null); }}>
          <div className="bg-snow border-[3px] border-navy rounded-3xl shadow-[12px_12px_0_0_#000] max-w-lg w-full max-h-[calc(100vh-2rem)] sm:max-h-[85vh] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="bg-navy p-6 border-b-[4px] border-ghost/20 sticky top-0 z-10">
              <h2 className="font-display font-black text-xl text-snow">Bank Transfer</h2>
              <p className="text-sm text-snow/70 mt-1">{bankTransferEvent.title} — ₦{(bankTransferEvent.paymentAmount || 0).toLocaleString()}</p>
            </div>
            <div className="p-6 space-y-5 flex-1 overflow-y-auto">
              {/* Bank Account to Transfer To */}
              {bankAccounts.length > 0 ? (
                <div>
                  <label className="text-label text-navy/60 mb-2 block">Transfer To</label>
                  <select
                    title="Select destination bank account"
                    value={transferForm.bankAccountId}
                    onChange={e => setTransferForm(f => ({ ...f, bankAccountId: e.target.value }))}
                    className="w-full bg-ghost border-[3px] border-navy/20 rounded-xl px-4 py-3 font-bold text-sm text-navy focus:border-navy outline-none"
                  >
                    {bankAccounts.map(acc => (
                      <option key={acc._id} value={acc._id}>
                        {acc.bankName} — {acc.accountNumber} ({acc.accountName})
                      </option>
                    ))}
                  </select>
                  {bankAccounts.find(a => a._id === transferForm.bankAccountId)?.notes && (
                    <p className="text-[10px] text-navy/40 mt-1 italic">
                      {bankAccounts.find(a => a._id === transferForm.bankAccountId)?.notes}
                    </p>
                  )}
                </div>
              ) : (
                <div className="bg-coral-light border-[3px] border-coral/30 rounded-xl p-4 text-center">
                  <p className="text-sm font-bold text-navy">No bank accounts available</p>
                  <p className="text-xs text-navy/60 mt-1">The department hasn&apos;t set up bank accounts yet. Please use online payment.</p>
                </div>
              )}

              {/* Sender Name */}
              <div>
                <label className="text-label text-navy/60 mb-2 block">Your Name (on bank account)</label>
                <input
                  type="text"
                  value={transferForm.senderName}
                  onChange={e => setTransferForm(f => ({ ...f, senderName: e.target.value }))}
                  className="w-full bg-ghost border-[3px] border-navy/20 rounded-xl px-4 py-3 font-bold text-sm text-navy focus:border-navy outline-none"
                  placeholder="Full name on your bank account"
                />
              </div>

              {/* Sender Bank */}
              <div>
                <label className="text-label text-navy/60 mb-2 block">Your Bank</label>
                <select
                  title="Select your bank"
                  value={transferForm.senderBank}
                  onChange={e => setTransferForm(f => ({ ...f, senderBank: e.target.value }))}
                  className="w-full bg-ghost border-[3px] border-navy/20 rounded-xl px-4 py-3 font-bold text-sm text-navy focus:border-navy outline-none"
                >
                  <option value="">Select your bank</option>
                  {NIGERIAN_BANKS.map(bank => (
                    <option key={bank} value={bank}>{bank}</option>
                  ))}
                </select>
              </div>

              {/* Transaction Reference */}
              <div>
                <label className="text-label text-navy/60 mb-2 block">Transaction Reference / Session ID <span className="text-navy/30">(optional)</span></label>
                <div className="relative">
                  <input
                    type="text"
                    value={transferForm.transactionReference}
                    onChange={e => { setTransferForm(f => ({ ...f, transactionReference: e.target.value })); setRefExistsError(""); }}
                    onBlur={handleEventReferenceBlur}
                    className={`w-full bg-ghost border-[3px] rounded-xl px-4 py-3 font-bold text-sm text-navy focus:outline-none transition-colors ${refExistsError ? "border-coral focus:border-coral" : "border-navy/20 focus:border-navy"}`}
                    placeholder="From your bank receipt"
                  />
                  {checkingRef && (
                    <span className="absolute right-3 top-1/2 -translate-y-1/2">
                      <svg aria-hidden="true" className="w-4 h-4 animate-spin text-navy/40" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" /></svg>
                    </span>
                  )}
                </div>
                {refExistsError && (
                  <div className="flex items-start gap-2 bg-coral-light border-2 border-coral rounded-xl px-3 py-2.5 mt-2">
                    <svg aria-hidden="true" className="w-4 h-4 text-coral mt-0.5 shrink-0" fill="currentColor" viewBox="0 0 24 24"><path fillRule="evenodd" d="M9.401 3.003c1.155-2 4.043-2 5.197 0l7.355 12.748c1.154 2-.29 4.5-2.599 4.5H4.645c-2.309 0-3.752-2.5-2.598-4.5L9.4 3.003zM12 8.25a.75.75 0 01.75.75v3.75a.75.75 0 01-1.5 0V9a.75.75 0 01.75-.75zm0 8.25a.75.75 0 100-1.5.75.75 0 000 1.5z" clipRule="evenodd" /></svg>
                    <p className="text-body font-medium text-xs text-coral">{refExistsError}</p>
                  </div>
                )}
              </div>

              {/* Receipt Upload (Required) */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-label text-navy/60">
                    Transfer Receipt <span className="text-coral">(required)</span>
                  </label>
                  <span className="text-body text-xs text-navy/40">Images & PDF supported</span>
                </div>

                <div className="relative">
                  {receiptProcessing ? (
                    <div className="flex items-center justify-center gap-3 bg-ghost border-[3px] border-navy/20 rounded-xl px-4 py-8">
                      <div className="w-5 h-5 border-[3px] border-navy border-t-transparent rounded-full animate-spin" />
                      <span className="text-body font-bold text-sm text-navy/70">Processing receipt...</span>
                    </div>
                  ) : receiptImage ? (
                    <div className="space-y-3">
                      <div className={`flex items-center gap-3 border-[3px] rounded-xl px-4 py-3 ${receiptIsPdf ? "bg-coral/10 border-coral/30" : "bg-teal-light border-teal/30"}`}>
                        {receiptIsPdf ? (
                          <svg aria-hidden="true" className="w-5 h-5 text-coral shrink-0" fill="currentColor" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6zM14 9V3.5L18.5 8H14v1z"/></svg>
                        ) : (
                          <svg aria-hidden="true" className="w-5 h-5 text-teal shrink-0" fill="currentColor" viewBox="0 0 24 24"><path d="M5 3a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2V5a2 2 0 00-2-2H5zm0 2h14v9.586l-3.293-3.293a1 1 0 00-1.414 0L11 14.586l-2.293-2.293a1 1 0 00-1.414 0L5 14.586V5zm4 2a2 2 0 100 4 2 2 0 000-4z"/></svg>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-body font-bold text-sm text-navy truncate">{receiptImage.name}</p>
                          <p className="text-body text-xs text-navy/40 font-mono">{receiptFileSize || (receiptIsPdf ? "PDF Document" : "Image")}</p>
                        </div>
                        <button
                          type="button"
                          onClick={handleRemoveReceipt}
                          aria-label="Remove receipt"
                          className="w-7 h-7 rounded-lg bg-coral/20 hover:bg-coral/40 flex items-center justify-center transition-colors shrink-0"
                        >
                          <svg aria-hidden="true" className="w-3.5 h-3.5 text-coral" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" /></svg>
                        </button>
                      </div>
                      {receiptPreviewUrl && !receiptIsPdf && (
                        <div className="bg-ghost border-[2px] border-cloud rounded-xl p-2">
                          <img
                            src={receiptPreviewUrl}
                            alt="Receipt preview"
                            className="w-full max-h-48 object-contain rounded-lg bg-snow"
                          />
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="relative flex items-center gap-3 bg-ghost border-[3px] border-dashed border-navy/20 rounded-xl px-4 py-4 hover:border-navy/40 hover:bg-cloud transition-colors cursor-pointer group">
                      <input
                        type="file"
                        title="Upload receipt proof"
                        aria-label="Upload receipt proof"
                        accept="image/*,.heic,.heif,application/pdf,.pdf"
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                        onClick={(e) => {
                          (e.target as HTMLInputElement).value = "";
                        }}
                        onChange={handleReceiptSelect}
                      />
                      <div className="w-10 h-10 rounded-xl bg-navy/5 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                        <svg aria-hidden="true" className="w-5 h-5 text-navy/40" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                      </div>
                      <div className="flex-1 min-w-0">
                        <span className="text-body font-bold text-sm text-navy/70 block">Upload receipt proof</span>
                        <span className="block text-body text-xs text-navy/40 mt-0.5">JPG, PNG, HEIC, or PDF from bank app</span>
                      </div>
                      <span className="text-body text-xs font-bold text-navy/50 px-2.5 py-1 bg-navy/5 rounded-lg shrink-0">Browse</span>
                    </div>
                  )}
                  {receiptError && (
                    <p className="text-body text-xs text-coral font-medium mt-1.5 flex items-center gap-1">
                      <svg className="w-3.5 h-3.5 shrink-0" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd"/></svg>
                      {receiptError}
                    </p>
                  )}
                </div>
              </div>

              {/* Transfer Date */}
              <div>
                <label className="text-label text-navy/60 mb-2 block">Transfer Date</label>
                <input
                  type="date"
                  title="Transfer date"
                  value={transferForm.transferDate}
                  onChange={e => setTransferForm(f => ({ ...f, transferDate: e.target.value }))}
                  className="w-full bg-ghost border-[3px] border-navy/20 rounded-xl px-4 py-3 font-bold text-sm text-navy focus:border-navy outline-none"
                />
              </div>

              {/* Narration */}
              <div>
                <label className="text-label text-navy/60 mb-2 block">Narration (Optional)</label>
                <input
                  type="text"
                  value={transferForm.narration}
                  onChange={e => setTransferForm(f => ({ ...f, narration: e.target.value }))}
                  className="w-full bg-ghost border-[3px] border-navy/20 rounded-xl px-4 py-3 font-bold text-sm text-navy focus:border-navy outline-none"
                  placeholder="Transfer description or note"
                />
              </div>

              {/* Actions */}
              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => { setBankTransferEvent(null); handleRemoveReceipt(); }}
                  className="flex-1 py-3 border-[3px] border-navy text-navy rounded-2xl font-display font-bold text-sm hover:bg-cloud transition-colors"
                >
                  Cancel
                </button>
                <button onClick={handleBankTransferSubmit}
                  disabled={transferSubmitting || receiptProcessing || bankAccounts.length === 0 || !!refExistsError || !receiptImage}
                  className="flex-1 py-3 bg-lime border-[3px] border-navy rounded-2xl text-body font-bold text-sm text-navy press-3 press-navy disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {transferSubmitting ? (
                    <>
                      <div className="w-4 h-4 border-[2px] border-navy border-t-transparent rounded-full animate-spin" />
                      Submitting…
                    </>
                  ) : receiptProcessing ? (
                    "Processing..."
                  ) : (
                    "Review & Submit"
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════
          CONFIRM EVENT TRANSFER MODAL
          ═══════════════════════════════════════════════════════ */}
      {showConfirmTransfer && bankTransferEvent && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-navy/70 backdrop-blur-sm">
          <div className="bg-snow border-4 border-navy rounded-3xl shadow-[10px_10px_0_0_#000] w-full max-w-md max-h-[calc(100vh-2rem)] sm:max-h-[85vh] flex flex-col overflow-y-auto">
            <div className="px-6 pt-6 pb-4 border-b-[3px] border-navy/10">
              <div className="flex items-center gap-3 mb-1">
                <div className="w-10 h-10 bg-sunny-light border-[3px] border-navy rounded-xl flex items-center justify-center">
                  <svg aria-hidden="true" className="w-5 h-5 text-navy" fill="currentColor" viewBox="0 0 24 24"><path fillRule="evenodd" d="M2.25 12c0-5.385 4.365-9.75 9.75-9.75s9.75 4.365 9.75 9.75-4.365 9.75-9.75 9.75S2.25 17.385 2.25 12zM12 8.25a.75.75 0 01.75.75v3.75a.75.75 0 01-1.5 0V9a.75.75 0 01.75-.75zm0 8.25a.75.75 0 100-1.5.75.75 0 000 1.5z" clipRule="evenodd" /></svg>
                </div>
                <h2 className="font-display font-black text-xl text-navy">Confirm Submission</h2>
              </div>
              <p className="text-body font-normal text-sm text-navy/50 ml-13">Please verify all details before submitting.</p>
            </div>
            <div className="p-6 space-y-3">
              {[
                { label: "Event", value: bankTransferEvent.title },
                { label: "Amount", value: `₦${(bankTransferEvent.paymentAmount || 0).toLocaleString()}` },
                { label: "Your Name", value: transferForm.senderName },
                { label: "Your Bank", value: transferForm.senderBank },
                { label: "Reference", value: transferForm.transactionReference || "Not provided" },
                { label: "Receipt", value: receiptImage?.name || "Not attached" },
                { label: "Transfer Date", value: new Date(transferForm.transferDate).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) },
                ...(transferForm.narration ? [{ label: "Narration", value: transferForm.narration }] : []),
              ].map(({ label, value }) => (
                <div key={label} className="flex justify-between items-start gap-4 py-1.5 border-b border-navy/8">
                  <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-navy/40 shrink-0">{label}</span>
                  <span className="text-body font-medium text-sm text-navy text-right">{value}</span>
                </div>
              ))}
              {receiptPreviewUrl && !receiptIsPdf && (
                <div className="pt-3">
                  <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-navy-muted mb-2">Receipt Preview</p>
                  <div className="bg-ghost border-[2px] border-cloud rounded-2xl p-2">
                    <img
                      src={receiptPreviewUrl}
                      alt="Receipt preview"
                      className="w-full max-h-56 object-contain rounded-xl bg-snow"
                    />
                  </div>
                </div>
              )}
              {receiptIsPdf && (
                <div className="pt-3">
                  <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-navy-muted mb-2">Attached Receipt</p>
                  <div className="flex items-center gap-3 bg-coral/10 border-[2px] border-coral/30 rounded-2xl p-3">
                    <div className="w-10 h-10 rounded-xl bg-coral/20 flex items-center justify-center shrink-0">
                      <svg className="w-5 h-5 text-coral" fill="currentColor" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6zM14 9V3.5L18.5 8H14v1z"/></svg>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-body font-bold text-sm text-navy truncate">{receiptImage?.name}</p>
                      <p className="text-body text-xs text-navy/50 font-mono">{receiptFileSize || "PDF Document"}</p>
                    </div>
                  </div>
                </div>
              )}
              <p className="text-body font-normal text-xs text-navy/50 pt-2">
                Once submitted, an admin will review and approve or reject your transfer proof.
              </p>
              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => setShowConfirmTransfer(false)}
                  className="flex-1 bg-ghost border-[3px] border-navy/20 px-5 py-3 rounded-xl font-display font-bold text-sm text-navy hover:bg-cloud transition-colors"
                >
                  Go Back
                </button>
                <button onClick={doConfirmedEventTransferSubmit}
                  disabled={transferSubmitting}
                  className="flex-1 bg-lime border-[3px] border-navy px-5 py-3 rounded-xl text-body font-bold text-sm text-navy press-4 press-navy transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {transferSubmitting ? "Submitting..." : "Yes, Submit"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={!!unregisterConfirmEventId}
        onClose={() => setUnregisterConfirmEventId(null)}
        onConfirm={async () => {
          if (!unregisterConfirmEventId) return;
          const eventId = unregisterConfirmEventId;
          setUnregisterConfirmEventId(null);
          await handleUnregister(eventId);
        }}
        title="Unregister From Event"
        message="Are you sure you want to unregister from this event?"
        confirmLabel="Unregister"
        variant="danger"
      />
      {/* ── Ticket Modal ── */}
      <EventTicketModal
        isOpen={!!ticketModalEvent}
        onClose={() => setTicketModalEvent(null)}
        event={ticketModalEvent}
        userId={user?.id || ""}
      />
    </div>
  );
}

function EventsPageWrapper() {
  return (
    <Suspense fallback={<FullScreenLoader size="md" label="Loading events..." />}>
      <EventsPage />
    </Suspense>
  );
}

export default EventsPageWrapper;