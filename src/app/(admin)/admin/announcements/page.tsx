"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Clock,
  Eye,
  HelpCircle,
  Megaphone,
  Paperclip,
  Pencil,
  Pin,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import { mutate } from "swr";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { useSession } from "@/context/SessionContext";
import { getApiUrl } from "@/lib/api";
import Pagination from "@/components/ui/Pagination";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { AnnouncementSchema, flattenZodErrors } from "@/lib/schemas";
import { withAuth, PermissionGate } from "@/lib/withAuth";
import { ToolHelpModal, useToolHelp } from "@/components/ui/ToolHelpModal";
import { throwApiError, getErrorMessage } from "@/lib/adminApiError";
import RichTitleEditor from "@/components/admin/RichTitleEditor";
import RichTextEditor from "@/components/ui/RichTextEditor";
import AnnouncementAIDraftModal from "@/components/admin/AnnouncementAIDraftModal";
import AnnouncementAttachments from "@/components/admin/AnnouncementAttachments";
import AnnouncementPreviewModal from "@/components/admin/AnnouncementPreviewModal";
import { CustomEmailListManager } from "@/components/admin/CustomEmailListManager";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import {
  ADMIN_INPUT,
  ADMIN_LABEL,
  ADMIN_PANEL,
  ADMIN_SELECT,
  AdminConfirmModal,
  AdminModal,
} from "@/components/admin/AdminModal";
import {
  TACTILE_CRIMSON,
  TACTILE_GHOST,
  TACTILE_SNOW,
} from "@/components/student/StudentPrimitives";
import type { AnnouncementAttachment } from "@/lib/api/types";

/* ─── Types ──────────────────────────────── */

type TargetAudience =
  | "all"
  | "ipe"
  | "external"
  | "exco_only"
  | "team_leads_only"
  | "class_rep_and_assistant"
  | "specific_students"
  | "specific_levels"
  | "custom_emails";

interface RecipientOption {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  gender?: "male" | "female";
  matricNumber?: string;
  role?: string;
  currentLevel?: string;
}

interface Announcement {
  _id: string;
  id?: string;
  title: string;
  content: string;
  targetLevels: string[] | null;
  targetAudience?: TargetAudience;
  targetUserIds?: string[];
  customEmails?: string[];
  priority: "low" | "normal" | "high" | "urgent";
  isPinned: boolean;
  isPublished?: boolean;
  scheduledFor?: string | null;
  sendEmail?: boolean;
  sessionId: string;
  authorName?: string;
  attachments?: AnnouncementAttachment[];
  createdAt: string;
  updatedAt?: string;
  expiresAt?: string | null;
}

interface FormState {
  title: string;
  content: string;
  priority: "low" | "normal" | "high" | "urgent";
  targetLevels: string[];
  targetAudience: TargetAudience;
  targetUserIds: string[];
  customEmails: string[];
  attachments: AnnouncementAttachment[];
  isPinned: boolean;
  expiresAt: string;
  scheduledFor: string;
  sendEmail: boolean;
}

const EMPTY_FORM: FormState = {
  title: "",
  content: "",
  priority: "normal",
  targetLevels: [],
  targetAudience: "all",
  targetUserIds: [],
  customEmails: [],
  attachments: [],
  isPinned: false,
  expiresAt: "",
  scheduledFor: "",
  sendEmail: true,
};

const NEW_DRAFT_KEY = "iesa_draft_announcement_new";
const getEditDraftKey = (id: string) => `iesa_draft_announcement_edit_${id}`;

function isFormEmpty(f: FormState) {
  return (
    !f.title.trim() &&
    !f.content.trim() &&
    f.attachments.length === 0 &&
    f.customEmails.length === 0 &&
    f.targetUserIds.length === 0
  );
}

const AUDIENCE_OPTIONS: { value: TargetAudience; label: string; desc: string }[] = [
  { value: "all", label: "All Students", desc: "Everyone sees this" },
  { value: "ipe", label: "IPE Only", desc: "Industrial Engineering students only" },
  { value: "external", label: "External Only", desc: "Students from other departments" },
  { value: "exco_only", label: "EXCO Only", desc: "Send only to users with EXCO role" },
  { value: "team_leads_only", label: "Team Leads Only", desc: "Send only to team leads" },
  { value: "class_rep_and_assistant", label: "Class Reps + Assistants", desc: "Send to class reps and assistant class reps" },
  { value: "specific_students", label: "Specific Students", desc: "Send only to selected students" },
  { value: "custom_emails", label: "Custom Email List", desc: "Paste, format & deduplicate external/custom emails" },
];

const LEVEL_OPTIONS = ["100L", "200L", "300L", "400L", "500L"];
const ITEMS_PER_PAGE = 8;

/* ─── Helpers ────────────────────────────── */

function priorityStyle(priority: string): string {
  switch (priority) {
    case "urgent":
      return "border-[#F02B42]/60 bg-[#F02B42] text-white";
    case "high":
      return "border-[#F02B42]/45 bg-[#F02B42]/15 text-[#FF8A96]";
    case "normal":
      return "border-[#8E74D1]/45 bg-[#8E74D1]/15 text-[#C4B5FD]";
    default:
      return "border-white/15 bg-white/[0.06] text-white/65";
  }
}

function relativeTime(dateStr: string) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(dateStr).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function stripHtml(html: string) {
  if (!html) return "";
  return html.replace(/<[^>]*>?/gm, " ").replace(/\s+/g, " ").trim();
}

function audienceBadge(targetAudience?: TargetAudience): { label: string; className: string } | null {
  if (!targetAudience || targetAudience === "all") return null;
  const map: Record<string, { label: string; className: string }> = {
    ipe: { label: "IPE Only", className: "border-[#84CC3D]/40 bg-[#84CC3D]/12 text-[#84CC3D]" },
    external: { label: "External Only", className: "border-[#8E74D1]/40 bg-[#8E74D1]/12 text-[#C4B5FD]" },
    exco_only: { label: "EXCO Only", className: "border-[#F02B42]/40 bg-[#F02B42]/12 text-[#FF8A96]" },
    team_leads_only: { label: "Team Leads", className: "border-[#3EA898]/40 bg-[#3EA898]/12 text-[#7DE2D1]" },
    class_rep_and_assistant: { label: "Class Reps + Assist", className: "border-[#E0B434]/40 bg-[#E0B434]/12 text-[#F6D570]" },
    specific_students: { label: "Specific Students", className: "border-white/20 bg-white/[0.06] text-white/80" },
    specific_levels: { label: "Specific Levels", className: "border-white/20 bg-white/[0.06] text-white/80" },
    custom_emails: { label: "Custom Email List", className: "border-[#E0B434]/45 bg-[#E0B434]/15 text-[#F6D570]" },
  };
  return map[targetAudience] ?? { label: targetAudience, className: "border-white/20 bg-white/[0.06] text-white/75" };
}

/* ─── Component ──────────────────────────── */

function AdminAnnouncementsPage() {
  const { user, getAccessToken } = useAuth();
  const { currentSession } = useSession();
  const { showHelp, openHelp, closeHelp } = useToolHelp("admin-announcements");

  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedLevel, setSelectedLevel] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  // Composer Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [formErrors, setFormErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const [recipientQuery, setRecipientQuery] = useState("");
  const [recipientOptions, setRecipientOptions] = useState<RecipientOption[]>([]);
  const [recipientLoading, setRecipientLoading] = useState(false);
  const [selectedRecipients, setSelectedRecipients] = useState<RecipientOption[]>([]);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);

  // Confirm Modals
  const [deleteTarget, setDeleteTarget] = useState<Announcement | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [resendTarget, setResendTarget] = useState<Announcement | null>(null);
  const [resending, setResending] = useState(false);

  // Auto-Save State
  const [autoSaveStatus, setAutoSaveStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [hasRestoredDraft, setHasRestoredDraft] = useState(false);
  const lastLoadedFormStrRef = useRef<string>("");

  /* ── Fetch ──────────────────────── */

  const fetchAnnouncements = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const token = await getAccessToken();
      const params = new URLSearchParams();
      params.set("limit", String(ITEMS_PER_PAGE));
      params.set("skip", String((page - 1) * ITEMS_PER_PAGE));
      if (searchQuery.trim()) params.set("search", searchQuery.trim());
      if (selectedLevel !== "all") params.set("target_level", selectedLevel);

      const response = await fetch(getApiUrl(`/api/v1/announcements/?${params}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.ok) {
        const data = await response.json();
        const items = (data.items ?? data) as Array<Announcement & { _id?: string }>;
        const mapped = items.map((item) => ({
          ...item,
          id: item.id || item._id,
        }));
        setAnnouncements(mapped);
        setTotalCount(data.total ?? items.length);
      }
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to load announcements"));
    } finally {
      setLoading(false);
    }
  }, [user, getAccessToken, page, searchQuery, selectedLevel]);

  useEffect(() => {
    const debounce = setTimeout(() => {
      void fetchAnnouncements();
    }, searchQuery ? 300 : 0);
    return () => clearTimeout(debounce);
  }, [fetchAnnouncements, searchQuery]);

  useEffect(() => {
    if (form.targetAudience !== "specific_students") {
      return;
    }
    const q = recipientQuery.trim();
    if (q.length < 2) {
      return;
    }
    const handle = setTimeout(async () => {
      try {
        setRecipientLoading(true);
        const token = await getAccessToken();
        const params = new URLSearchParams({ q, limit: "10" });
        const res = await fetch(
          getApiUrl(`/api/v1/announcements/recipient-search?${params.toString()}`),
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (!res.ok) {
          setRecipientOptions([]);
          return;
        }
        const data = (await res.json()) as { items?: RecipientOption[] };
        setRecipientOptions(data.items ?? []);
      } catch {
        setRecipientOptions([]);
      } finally {
        setRecipientLoading(false);
      }
    }, 250);
    return () => clearTimeout(handle);
  }, [form.targetAudience, recipientQuery, getAccessToken]);

  /* ── Auto-Save Logic ────────────── */

  const saveDraft = useCallback(
    (currentForm: FormState, currentEditingId: string | null, recipients: RecipientOption[]) => {
      if (typeof window === "undefined") return;
      if (isFormEmpty(currentForm)) return;

      const draftKey = currentEditingId ? getEditDraftKey(currentEditingId) : NEW_DRAFT_KEY;
      const savedAtFormatted = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
      const payload = {
        form: currentForm,
        selectedRecipients: recipients,
        savedAt: Date.now(),
        savedAtFormatted,
      };
      try {
        localStorage.setItem(draftKey, JSON.stringify(payload));
        setAutoSaveStatus("saved");
        setLastSavedAt(savedAtFormatted);
      } catch {
        // Ignore storage quota issues
      }
    },
    [],
  );

  // Debounced auto-save without synchronous setState in effect body
  useEffect(() => {
    if (!modalOpen) return;
    const currentStr = JSON.stringify(form);
    if (currentStr === lastLoadedFormStrRef.current) return;
    if (isFormEmpty(form)) return;

    const timer = setTimeout(() => {
      saveDraft(form, editingId, selectedRecipients);
      lastLoadedFormStrRef.current = currentStr;
    }, 1000);

    return () => clearTimeout(timer);
  }, [form, editingId, selectedRecipients, modalOpen, saveDraft]);

  useEffect(() => {
    if (!modalOpen) return;
    const interval = setInterval(() => {
      const currentStr = JSON.stringify(form);
      if (currentStr !== lastLoadedFormStrRef.current && !isFormEmpty(form)) {
        saveDraft(form, editingId, selectedRecipients);
        lastLoadedFormStrRef.current = currentStr;
      }
    }, 15000);

    return () => clearInterval(interval);
  }, [form, editingId, selectedRecipients, modalOpen, saveDraft]);

  useEffect(() => {
    const handleBeforeUnload = () => {
      if (modalOpen && !isFormEmpty(form)) {
        saveDraft(form, editingId, selectedRecipients);
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [modalOpen, form, editingId, selectedRecipients, saveDraft]);

  /* ── Create / Edit / Close ──────── */

  const openCreate = () => {
    setEditingId(null);
    setFormErrors({});
    setRecipientQuery("");
    setRecipientOptions([]);

    let restored = false;
    if (typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem(NEW_DRAFT_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as {
            form?: FormState;
            selectedRecipients?: RecipientOption[];
            savedAtFormatted?: string;
          };
          if (parsed?.form && !isFormEmpty(parsed.form)) {
            setForm(parsed.form);
            if (parsed.selectedRecipients) setSelectedRecipients(parsed.selectedRecipients);
            setHasRestoredDraft(true);
            setLastSavedAt(parsed.savedAtFormatted || "earlier");
            setAutoSaveStatus("saved");
            lastLoadedFormStrRef.current = JSON.stringify(parsed.form);
            restored = true;
          }
        }
      } catch {
        // Ignore corrupt draft
      }
    }

    if (!restored) {
      setForm(EMPTY_FORM);
      setSelectedRecipients([]);
      setHasRestoredDraft(false);
      setLastSavedAt(null);
      setAutoSaveStatus("idle");
      lastLoadedFormStrRef.current = JSON.stringify(EMPTY_FORM);
    }
    setModalOpen(true);
  };

  const openEdit = (a: Announcement) => {
    const annId = a.id || a._id;
    setEditingId(annId);
    setFormErrors({});
    setRecipientQuery("");
    setRecipientOptions([]);

    const baseForm: FormState = {
      title: a.title,
      content: a.content,
      priority: a.priority,
      targetLevels: a.targetLevels ?? [],
      targetAudience: a.targetAudience ?? "all",
      targetUserIds: a.targetUserIds ?? [],
      customEmails: a.customEmails ?? [],
      attachments: a.attachments ?? [],
      isPinned: a.isPinned,
      expiresAt: a.expiresAt ? a.expiresAt.slice(0, 16) : "",
      scheduledFor: a.scheduledFor ? a.scheduledFor.slice(0, 16) : "",
      sendEmail: a.sendEmail !== false,
    };

    let restored = false;
    if (typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem(getEditDraftKey(annId));
        if (raw) {
          const parsed = JSON.parse(raw) as {
            form?: FormState;
            selectedRecipients?: RecipientOption[];
            savedAt?: number;
            savedAtFormatted?: string;
          };
          const draftTime = parsed.savedAt || 0;
          const serverUpdateTime = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
          if (parsed?.form && draftTime >= serverUpdateTime && !isFormEmpty(parsed.form)) {
            if (JSON.stringify(parsed.form) !== JSON.stringify(baseForm)) {
              setForm(parsed.form);
              if (parsed.selectedRecipients) setSelectedRecipients(parsed.selectedRecipients);
              setHasRestoredDraft(true);
              setLastSavedAt(parsed.savedAtFormatted || "earlier");
              setAutoSaveStatus("saved");
              lastLoadedFormStrRef.current = JSON.stringify(parsed.form);
              restored = true;
            }
          }
        }
      } catch {
        // Ignore corrupt draft
      }
    }

    if (!restored) {
      setForm(baseForm);
      setSelectedRecipients([]);
      setHasRestoredDraft(false);
      setLastSavedAt(null);
      setAutoSaveStatus("idle");
      lastLoadedFormStrRef.current = JSON.stringify(baseForm);
    }
    setModalOpen(true);
  };

  const handleDiscardDraft = () => {
    if (typeof window !== "undefined") {
      localStorage.removeItem(editingId ? getEditDraftKey(editingId) : NEW_DRAFT_KEY);
    }
    if (editingId) {
      const original = announcements.find((a) => (a.id || a._id) === editingId);
      if (original) {
        const restoredForm: FormState = {
          title: original.title,
          content: original.content,
          priority: original.priority,
          targetLevels: original.targetLevels ?? [],
          targetAudience: original.targetAudience ?? "all",
          targetUserIds: original.targetUserIds ?? [],
          customEmails: original.customEmails ?? [],
          attachments: original.attachments ?? [],
          isPinned: original.isPinned,
          expiresAt: original.expiresAt ? original.expiresAt.slice(0, 16) : "",
          scheduledFor: original.scheduledFor ? original.scheduledFor.slice(0, 16) : "",
          sendEmail: original.sendEmail !== false,
        };
        setForm(restoredForm);
        lastLoadedFormStrRef.current = JSON.stringify(restoredForm);
      } else {
        setForm(EMPTY_FORM);
        lastLoadedFormStrRef.current = JSON.stringify(EMPTY_FORM);
      }
    } else {
      setForm(EMPTY_FORM);
      setSelectedRecipients([]);
      lastLoadedFormStrRef.current = JSON.stringify(EMPTY_FORM);
    }
    setHasRestoredDraft(false);
    setAutoSaveStatus("idle");
    setLastSavedAt(null);
    toast.info("Draft discarded");
  };

  const handleCloseModal = () => {
    if (!isFormEmpty(form)) {
      saveDraft(form, editingId, selectedRecipients);
      toast.info("Draft saved automatically.", { duration: 3000 });
    }
    setModalOpen(false);
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormErrors({});
    setRecipientQuery("");
    setRecipientOptions([]);
    setSelectedRecipients([]);
    setHasRestoredDraft(false);
    setAutoSaveStatus("idle");
    setLastSavedAt(null);
    lastLoadedFormStrRef.current = "";
  };

  const addRecipient = (recipient: RecipientOption) => {
    setForm((prev) => {
      if (prev.targetUserIds.includes(recipient.id)) return prev;
      return { ...prev, targetUserIds: [...prev.targetUserIds, recipient.id] };
    });
    setSelectedRecipients((prev) =>
      prev.some((u) => u.id === recipient.id) ? prev : [...prev, recipient],
    );
  };

  const removeRecipient = (userId: string) => {
    setForm((prev) => ({
      ...prev,
      targetUserIds: prev.targetUserIds.filter((id) => id !== userId),
    }));
    setSelectedRecipients((prev) => prev.filter((u) => u.id !== userId));
  };

  const handleQuickResend = async () => {
    if (!resendTarget) return;
    const announcementId = resendTarget.id || resendTarget._id;
    setResending(true);
    try {
      let token = await getAccessToken();
      if (!token) token = await getAccessToken(true);
      const res = await fetch(getApiUrl(`/api/v1/announcements/${announcementId}/resend`), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      if (!res.ok) await throwApiError(res, "resend announcement");
      const data = (await res.json()) as { message?: string };
      toast.success(data.message || "Broadcast resent successfully");
      setResendTarget(null);
      await fetchAnnouncements();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to resend broadcast"));
    } finally {
      setResending(false);
    }
  };

  const handleSubmit = async (resend = false) => {
    if (form.targetAudience === "specific_students" && form.targetUserIds.length === 0) {
      setFormErrors((prev) => ({ ...prev, targetUserIds: "Select at least one student" }));
      return;
    }
    if (form.targetAudience === "custom_emails" && form.customEmails.length === 0) {
      toast.error("Add at least one recipient email to the custom list");
      return;
    }
    const parsed = AnnouncementSchema.safeParse(form);
    if (!parsed.success) {
      setFormErrors(flattenZodErrors(parsed.error));
      return;
    }
    setFormErrors({});
    setSubmitting(true);

    try {
      let token = await getAccessToken();
      if (!token) token = await getAccessToken(true);
      const headers: HeadersInit = {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      };

      if (editingId) {
        const body: Record<string, unknown> = {
          title: form.title,
          content: form.content,
          priority: form.priority,
          targetLevels: form.targetLevels.length > 0 ? form.targetLevels : null,
          targetAudience: form.targetAudience,
          targetUserIds: form.targetAudience === "specific_students" ? form.targetUserIds : [],
          customEmails: form.targetAudience === "custom_emails" ? form.customEmails : [],
          attachments: form.attachments,
          isPinned: form.isPinned,
          expiresAt: form.expiresAt || null,
          scheduledFor: form.scheduledFor || null,
          sendEmail: form.sendEmail,
          resendNotification: resend,
        };
        const res = await fetch(getApiUrl(`/api/v1/announcements/${editingId}`), {
          method: "PATCH",
          headers,
          body: JSON.stringify(body),
        });
        if (!res.ok) await throwApiError(res, "update announcement");
        toast.success(
          resend
            ? "Announcement updated & broadcast resent"
            : "Announcement updated",
        );
      } else {
        if (!currentSession?.id) {
          throw new Error("No active academic session found. Activate a session first.");
        }
        const body: Record<string, unknown> = {
          title: form.title,
          content: form.content,
          priority: form.priority,
          sessionId: currentSession.id,
          targetLevels: form.targetLevels.length > 0 ? form.targetLevels : null,
          targetAudience: form.targetAudience,
          targetUserIds: form.targetAudience === "specific_students" ? form.targetUserIds : [],
          customEmails: form.targetAudience === "custom_emails" ? form.customEmails : [],
          attachments: form.attachments,
          isPinned: form.isPinned,
          expiresAt: form.expiresAt || null,
          scheduledFor: form.scheduledFor || null,
          sendEmail: form.sendEmail,
          authorId: user?.id ?? "",
        };
        const res = await fetch(getApiUrl("/api/v1/announcements/"), {
          method: "POST",
          headers,
          body: JSON.stringify(body),
        });
        if (!res.ok) await throwApiError(res, "create announcement");
        toast.success(
          form.targetAudience === "custom_emails"
            ? `Announcement created for ${form.customEmails.length} custom recipient(s)`
            : form.targetAudience === "specific_students"
              ? `Announcement created for ${form.targetUserIds.length} selected student(s)`
              : form.targetLevels.length > 0
                ? `Announcement created for ${form.targetLevels.join(", ")}`
                : "Announcement created",
        );
      }

      if (typeof window !== "undefined") {
        localStorage.removeItem(editingId ? getEditDraftKey(editingId) : NEW_DRAFT_KEY);
      }
      setHasRestoredDraft(false);
      setAutoSaveStatus("idle");
      setLastSavedAt(null);
      lastLoadedFormStrRef.current = "";

      await fetchAnnouncements();
      void mutate("/api/v1/admin/stats");
      setModalOpen(false);
      setForm(EMPTY_FORM);
      setRecipientQuery("");
      setRecipientOptions([]);
      setSelectedRecipients([]);
      setEditingId(null);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to save announcement"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id || deleteTarget._id;
    setDeleting(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/announcements/${id}`), {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "delete announcement");
      toast.success("Announcement deleted");
      setDeleteTarget(null);
      await fetchAnnouncements();
      void mutate("/api/v1/admin/stats");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to delete announcement"));
    } finally {
      setDeleting(false);
    }
  };

  const totalPages = Math.ceil(totalCount / ITEMS_PER_PAGE);
  const highCount = announcements.filter(
    (a) => a.priority === "high" || a.priority === "urgent",
  ).length;
  const pinnedCount = announcements.filter((a) => a.isPinned).length;
  const scheduledCount = announcements.filter((a) => a.isPublished === false).length;

  const toggleLevel = (level: string) => {
    setForm((prev) => ({
      ...prev,
      targetLevels: prev.targetLevels.includes(level)
        ? prev.targetLevels.filter((l) => l !== level)
        : [...prev.targetLevels, level],
    }));
  };

  const headerAction = (
    <div className="flex items-center gap-[6px]">
      <PermissionGate permission="announcement:create">
        <button
          type="button"
          onClick={openCreate}
          disabled={!currentSession}
          className={`${TACTILE_CRIMSON} nd-tactile-join-left inline-flex items-center gap-2 px-5 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer`}
        >
          <Plus className="h-3.5 w-3.5" />
          <span>New Announcement</span>
        </button>
      </PermissionGate>
      <button
        type="button"
        onClick={openHelp}
        className={`${TACTILE_GHOST} nd-tactile-join-right inline-flex items-center gap-1.5 px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
      >
        <HelpCircle className="h-3.5 w-3.5" />
        <span>Guide</span>
      </button>
    </div>
  );

  return (
    <div className="space-y-6">
      <ToolHelpModal toolId="admin-announcements" isOpen={showHelp} onClose={closeHelp} />

      <AdminPageHeader
        kicker="IESAUI® · COMMUNICATIONS"
        title="Announcements."
        subtitle="Draft, target, schedule, and broadcast updates across levels, roles, and custom recipient lists."
        action={headerAction}
        metrics={[
          {
            label: "Total Broadcasts",
            value: String(totalCount),
            sublabel: "Session-wide announcements",
            accentColor: "#84CC3D",
          },
          {
            label: "High / Urgent",
            value: String(highCount),
            sublabel: "In current page view",
            accentColor: "#F02B42",
          },
          {
            label: "Pinned",
            value: String(pinnedCount),
            sublabel: "Highlighted at top",
            accentColor: "#E0B434",
          },
          {
            label: "Scheduled",
            value: String(scheduledCount),
            sublabel: "Queued for dispatch",
            accentColor: "#8E74D1",
          },
        ]}
      />

      {/* No Active Session Warning */}
      {!currentSession && (
        <div className="flex items-start gap-3.5 border border-[#F02B42]/50 bg-[#F02B42]/10 p-5">
          <AlertTriangle className="h-5 w-5 text-[#F02B42] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#FF8A96]">
              No Active Session
            </h3>
            <p className="text-sm text-white/75">
              Create and activate an academic session in{" "}
              <Link href="/admin/sessions" className="text-[#F02B42] underline font-medium">
                Sessions
              </Link>{" "}
              before publishing announcements.
            </p>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className={`${ADMIN_PANEL} flex flex-col sm:flex-row gap-3`}>
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder="Search announcements by title or body..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            className={`${ADMIN_INPUT} !pl-10`}
          />
        </div>
        <select
          value={selectedLevel}
          onChange={(e) => {
            setSelectedLevel(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by level"
          className={`${ADMIN_SELECT} sm:w-48`}
        >
          <option value="all">All Levels</option>
          {LEVEL_OPTIONS.map((l) => (
            <option key={l} value={l}>
              {l.replace("L", " Level")}
            </option>
          ))}
        </select>
      </div>

      {/* Announcements List */}
      <div aria-live="polite" className="space-y-5">
        {loading ? (
          <div className={`${ADMIN_PANEL} py-20 flex flex-col items-center justify-center gap-3`}>
            <GearSpinner size={32} tone="light" label="Loading announcements" />
            <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/50">
              Loading announcements...
            </p>
          </div>
        ) : announcements.length === 0 ? (
          <div className={`${ADMIN_PANEL} py-16 text-center space-y-4`}>
            <Megaphone className="h-9 w-9 text-white/25 mx-auto" />
            <div className="space-y-1">
              <p className="font-display font-medium text-lg text-white">No announcements found</p>
              <p className="text-sm text-white/50">
                {searchQuery || selectedLevel !== "all"
                  ? "Adjust your filters or search query."
                  : "Publish your first broadcast to notify students."}
              </p>
            </div>
            <PermissionGate permission="announcement:create">
              <button
                type="button"
                onClick={openCreate}
                disabled={!currentSession}
                className={`${TACTILE_CRIMSON} inline-flex items-center gap-2 px-5 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-40 cursor-pointer`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create Announcement</span>
              </button>
            </PermissionGate>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {announcements.map((a, idx) => {
              const id = a.id || a._id;
              const accentHexes = ["#3EA898", "#F02B42", "#8E74D1", "#E0B434"];
              const audience = audienceBadge(a.targetAudience);
              return (
                <article
                  key={id}
                  className="bg-[#121215] border border-white/[0.1] hover:border-white/25 transition-colors p-5 sm:p-6 flex flex-col gap-4"
                  style={
                    a.isPinned
                      ? { borderLeftWidth: 3, borderLeftColor: accentHexes[idx % 4] }
                      : undefined
                  }
                >
                  {/* Top Badges + Always-Visible Actions */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      <span
                        className={`px-2 py-0.5 border font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] ${priorityStyle(a.priority)}`}
                      >
                        {a.priority}
                      </span>
                      {a.isPinned && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 border border-[#E0B434]/45 bg-[#E0B434]/12 text-[#F6D570] font-mono text-[9.5px] font-bold uppercase tracking-[0.1em]">
                          <Pin className="h-3 w-3" />
                          <span>Pinned</span>
                        </span>
                      )}
                      {a.isPublished === false && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 border border-[#8E74D1]/45 bg-[#8E74D1]/12 text-[#C4B5FD] font-mono text-[9.5px] font-bold uppercase tracking-[0.1em]">
                          <Clock className="h-3 w-3" />
                          <span>
                            Scheduled
                            {a.scheduledFor
                              ? ` · ${new Date(a.scheduledFor).toLocaleDateString("en-GB", {
                                  day: "numeric",
                                  month: "short",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}`
                              : ""}
                          </span>
                        </span>
                      )}
                      {a.attachments && a.attachments.length > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 border border-[#3EA898]/40 bg-[#3EA898]/12 text-[#7DE2D1] font-mono text-[9.5px] font-bold uppercase tracking-[0.1em]">
                          <Paperclip className="h-3 w-3" />
                          <span>
                            {a.attachments.length} {a.attachments.length === 1 ? "file" : "files"}
                          </span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <PermissionGate permission="announcement:edit">
                        <button
                          type="button"
                          onClick={() => setResendTarget(a)}
                          title="Resend email & notification"
                          aria-label="Resend broadcast"
                          className="h-8 w-8 border border-white/12 bg-[#0B0B0E] inline-flex items-center justify-center text-white/65 hover:border-[#E0B434] hover:text-[#E0B434] transition-colors cursor-pointer"
                        >
                          <Send className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(a)}
                          title="Edit announcement"
                          aria-label="Edit announcement"
                          className="h-8 w-8 border border-white/12 bg-[#0B0B0E] inline-flex items-center justify-center text-white/65 hover:border-white hover:text-white transition-colors cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      </PermissionGate>
                      <PermissionGate permission="announcement:delete">
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(a)}
                          title="Delete announcement"
                          aria-label="Delete announcement"
                          className="h-8 w-8 border border-white/12 bg-[#0B0B0E] inline-flex items-center justify-center text-[#F02B42]/80 hover:border-[#F02B42] hover:bg-[#F02B42]/15 hover:text-[#F02B42] transition-colors cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </PermissionGate>
                    </div>
                  </div>

                  {/* Body */}
                  <div className="space-y-2">
                    <h3 className="font-display font-medium text-lg text-white leading-snug">
                      {a.title}
                    </h3>
                    <p className="text-sm text-white/60 leading-relaxed line-clamp-3">
                      {stripHtml(a.content)}
                    </p>
                  </div>

                  {/* Footer */}
                  <div className="mt-auto pt-4 border-t border-dashed border-white/12 flex flex-wrap items-center gap-1.5">
                    {audience && (
                      <span
                        className={`px-2 py-0.5 border font-mono text-[9.5px] font-bold uppercase tracking-[0.08em] ${audience.className}`}
                      >
                        {audience.label}
                      </span>
                    )}
                    {a.targetAudience === "specific_students" &&
                      (a.targetUserIds?.length ?? 0) > 0 && (
                        <span className="px-2 py-0.5 border border-white/15 bg-white/[0.04] font-mono text-[9.5px] text-white/65 tabular-nums">
                          {a.targetUserIds?.length} selected
                        </span>
                      )}
                    {a.targetAudience === "custom_emails" &&
                      (a.customEmails?.length ?? 0) > 0 && (
                        <span className="px-2 py-0.5 border border-[#E0B434]/35 bg-[#E0B434]/10 font-mono text-[9.5px] text-[#F6D570] tabular-nums">
                          {a.customEmails?.length} recipient
                          {(a.customEmails?.length ?? 0) === 1 ? "" : "s"}
                        </span>
                      )}
                    {a.targetLevels && a.targetLevels.length > 0 ? (
                      a.targetLevels.map((level) => (
                        <span
                          key={level}
                          className="px-2 py-0.5 border border-white/12 bg-[#0B0B0E] font-mono text-[9.5px] text-white/60"
                        >
                          {level}
                        </span>
                      ))
                    ) : (
                      <span className="px-2 py-0.5 border border-white/12 bg-[#0B0B0E] font-mono text-[9.5px] text-white/55">
                        All Levels
                      </span>
                    )}
                    <span className="ml-auto font-mono text-[10px] text-white/45">
                      {a.authorName || "Admin"} · {relativeTime(a.createdAt)}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {!loading && totalPages > 1 && (
          <Pagination page={page} totalPages={totalPages} onPage={setPage} variant="dark" />
        )}
      </div>

      {/* ── Composer Modal ──────────────── */}
      <AdminModal
        isOpen={modalOpen}
        onClose={handleCloseModal}
        title={editingId ? "Edit Announcement" : "New Announcement"}
        description="Write updates with formatting, attachments, and targeted audiences."
        kicker={editingId ? "BROADCAST EDITOR" : "NEW BROADCAST"}
        accentColor="#F02B42"
        size="full"
        footer={
          <div className="w-full flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 flex-wrap">
              <button
                type="button"
                onClick={() => setPreviewModalOpen(true)}
                className={`${TACTILE_GHOST} inline-flex items-center gap-1.5 px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
              >
                <Eye className="h-3.5 w-3.5" />
                <span>Preview &amp; Test</span>
              </button>
              {autoSaveStatus === "saved" && lastSavedAt && (
                <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#84CC3D]">
                  Draft saved {lastSavedAt}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-[6px]">
              <button
                type="button"
                onClick={handleCloseModal}
                className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
              >
                Cancel
              </button>
              {editingId ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleSubmit(false)}
                    disabled={submitting}
                    className={`${TACTILE_SNOW} nd-tactile-join-mid inline-flex items-center gap-1.5 px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-45 cursor-pointer`}
                  >
                    {submitting && <GearSpinner size={12} tone="dark" label="Saving" />}
                    <span>{submitting ? "Saving..." : "Save Changes"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSubmit(true)}
                    disabled={submitting}
                    className={`${TACTILE_CRIMSON} nd-tactile-join-right inline-flex items-center gap-1.5 px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-45 cursor-pointer`}
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{submitting ? "Resending..." : "Save & Resend"}</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => handleSubmit(false)}
                  disabled={submitting}
                  className={`${TACTILE_CRIMSON} nd-tactile-join-right inline-flex items-center gap-2 px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-45 cursor-pointer`}
                >
                  {submitting && <GearSpinner size={13} tone="light" label="Publishing" />}
                  <span>
                    {submitting
                      ? "Publishing..."
                      : form.scheduledFor
                        ? "Schedule"
                        : "Publish"}
                  </span>
                </button>
              )}
            </div>
          </div>
        }
      >
        <div className="space-y-6">
          {/* Restored Draft Banner */}
          {hasRestoredDraft && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border border-[#E0B434]/45 bg-[#E0B434]/10 text-xs">
              <div className="flex items-center gap-2 text-white/85">
                <Clock className="h-4 w-4 text-[#E0B434] shrink-0" />
                <span>
                  Auto-saved draft restored from{" "}
                  <strong className="text-[#F6D570]">{lastSavedAt || "earlier"}</strong>.
                </span>
              </div>
              <button
                type="button"
                onClick={handleDiscardDraft}
                className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#F02B42] hover:underline cursor-pointer"
              >
                Discard Draft
              </button>
            </div>
          )}

          {/* Title */}
          <div>
            <label className={ADMIN_LABEL}>Title &amp; Personalization Tags</label>
            <RichTitleEditor
              value={form.title}
              onChange={(title) => {
                setForm((f) => ({ ...f, title }));
                setFormErrors((p) => ({ ...p, title: undefined }));
              }}
              error={formErrors.title}
              availableVariables={[
                { label: "First Name", value: "{{first_name}}", description: "Student's first name" },
                { label: "Full Name", value: "{{student_name}}", description: "Full student name" },
                { label: "Matric No", value: "{{matric_no}}", description: "Matriculation number" },
                { label: "Level", value: "{{level}}", description: "Academic level (e.g. 300L)" },
              ]}
            />
          </div>

          {/* Content (crisp white document frame for rich HTML email typography) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className={ADMIN_LABEL + " !mb-0"}>
                Content (Rich Text &amp; Personalization)
              </label>
              <button
                type="button"
                onClick={() => setAiModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#8E74D1]/50 bg-[#8E74D1]/15 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#C4B5FD] hover:bg-[#8E74D1] hover:text-white transition-colors cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Draft with Studio</span>
              </button>
            </div>
            <div className="bg-white text-[#070707] border border-white/15">
              <RichTextEditor
                value={form.content}
                onChange={(content) => {
                  setForm((f) => ({ ...f, content }));
                  setFormErrors((p) => ({ ...p, content: undefined }));
                }}
                error={formErrors.content}
                minHeight="min-h-[320px]"
                availableVariables={[
                  { label: "First Name", value: "{{first_name}}", description: "Student's first name" },
                  { label: "Full Name", value: "{{student_name}}", description: "Full student name" },
                  { label: "Matric No", value: "{{matric_no}}", description: "Matriculation number" },
                  { label: "Level", value: "{{level}}", description: "Academic level (e.g. 300L)" },
                  { label: "Department", value: "{{department}}", description: "Department name" },
                  { label: "Email", value: "{{email}}", description: "Student email address" },
                ]}
              />
            </div>
            {formErrors.content && (
              <p className="font-mono text-[10.5px] text-[#F02B42] font-bold">
                {formErrors.content}
              </p>
            )}
          </div>

          {/* Priority */}
          <div>
            <label className={ADMIN_LABEL}>Priority</label>
            <div className="flex flex-wrap gap-2">
              {(["low", "normal", "high", "urgent"] as const).map((p) => {
                const active = form.priority === p;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, priority: p }))}
                    className={`px-4 py-2 border font-mono text-[10px] font-bold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                      active
                        ? "bg-white text-[#070707] border-white"
                        : "bg-[#0B0B0E] text-white/60 border-white/15 hover:border-white/40 hover:text-white"
                    }`}
                  >
                    {p}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Target Audience */}
          <div>
            <label className={ADMIN_LABEL}>Audience</label>
            <div className="flex flex-wrap gap-2">
              {AUDIENCE_OPTIONS.map((opt) => {
                const active = form.targetAudience === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    title={opt.desc}
                    onClick={() => {
                      setForm((f) => ({
                        ...f,
                        targetAudience: opt.value,
                        targetLevels: ["all", "ipe", "external", "specific_levels"].includes(opt.value)
                          ? f.targetLevels
                          : [],
                        targetUserIds: opt.value === "specific_students" ? f.targetUserIds : [],
                      }));
                      if (opt.value !== "specific_students") {
                        setRecipientQuery("");
                        setRecipientOptions([]);
                      }
                    }}
                    className={`px-3.5 py-2 border font-mono text-[10px] font-bold uppercase tracking-[0.08em] transition-colors cursor-pointer ${
                      active
                        ? "bg-white text-[#070707] border-white"
                        : "bg-[#0B0B0E] text-white/65 border-white/15 hover:border-white/40 hover:text-white"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Target Levels */}
          {["all", "ipe", "external", "specific_levels"].includes(form.targetAudience) && (
            <div>
              <label className={ADMIN_LABEL}>Target Levels (leave empty for all)</label>
              <div className="flex flex-wrap gap-2">
                {LEVEL_OPTIONS.map((level) => {
                  const active = form.targetLevels.includes(level);
                  return (
                    <button
                      key={level}
                      type="button"
                      onClick={() => toggleLevel(level)}
                      className={`px-3.5 py-2 border font-mono text-[10px] font-bold uppercase tracking-[0.1em] transition-colors cursor-pointer ${
                        active
                          ? "bg-[#84CC3D] text-[#070707] border-[#84CC3D]"
                          : "bg-[#0B0B0E] text-white/65 border-white/15 hover:border-white/40 hover:text-white"
                      }`}
                    >
                      {level}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Specific Students Search */}
          {form.targetAudience === "specific_students" && (
            <div className="space-y-2.5">
              <label className={ADMIN_LABEL}>Select Students</label>
              <input
                type="text"
                value={recipientQuery}
                onChange={(e) => {
                  const next = e.target.value;
                  setRecipientQuery(next);
                  if (next.trim().length < 2) setRecipientOptions([]);
                  setFormErrors((prev) => ({ ...prev, targetUserIds: undefined }));
                }}
                placeholder="Search by name, matric number, or email..."
                className={`${ADMIN_INPUT} ${formErrors.targetUserIds ? "!border-[#F02B42]" : ""}`}
              />
              {formErrors.targetUserIds && (
                <p className="font-mono text-[10.5px] text-[#F02B42] font-bold">
                  {formErrors.targetUserIds}
                </p>
              )}
              {recipientLoading && (
                <div className="flex items-center gap-2 text-xs text-white/50">
                  <GearSpinner size={12} tone="light" label="Searching" />
                  <span>Searching students...</span>
                </div>
              )}
              {!recipientLoading && recipientOptions.length > 0 && (
                <div
                  data-lenis-prevent
                  className="max-h-40 overflow-y-auto minimal-scroll border border-white/15 bg-[#0B0B0E] p-1.5 space-y-1"
                >
                  {recipientOptions.map((option) => {
                    const selected = form.targetUserIds.includes(option.id);
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => addRecipient(option)}
                        disabled={selected}
                        className={`w-full text-left px-3 py-2 border text-xs transition-colors ${
                          selected
                            ? "border-white/10 bg-white/[0.03] text-white/40 cursor-default"
                            : "border-white/10 bg-[#141418] hover:border-[#84CC3D] text-white cursor-pointer"
                        }`}
                      >
                        <p className="font-medium">
                          {option.firstName} {option.lastName}
                        </p>
                        <p className="text-[11px] text-white/50">
                          {option.email}
                          {option.matricNumber ? ` · ${option.matricNumber}` : ""}
                          {option.gender ? ` · ${option.gender === "male" ? "Male" : "Female"}` : ""}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
              {form.targetUserIds.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {form.targetUserIds.map((userId) => {
                    const selected = selectedRecipients.find((u) => u.id === userId);
                    const label = selected
                      ? `${selected.firstName} ${selected.lastName}`.trim() || selected.email
                      : `${userId.slice(0, 8)}…`;
                    return (
                      <span
                        key={userId}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-white/15 bg-[#0B0B0E] font-mono text-[10px] text-white"
                      >
                        <span>{label}</span>
                        <button
                          type="button"
                          onClick={() => removeRecipient(userId)}
                          className="text-[#F02B42] hover:text-white cursor-pointer"
                          aria-label={`Remove ${label}`}
                        >
                          ×
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Custom Emails */}
          {form.targetAudience === "custom_emails" && (
            <CustomEmailListManager
              emails={form.customEmails}
              onChange={(emails) => setForm((prev) => ({ ...prev, customEmails: emails }))}
              disabled={submitting}
            />
          )}

          {/* Attachments */}
          <AnnouncementAttachments
            attachments={form.attachments}
            onChange={(attachments) => setForm((f) => ({ ...f, attachments }))}
          />

          {/* Toggles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex items-center gap-3 p-3.5 border border-white/12 bg-[#0B0B0E] cursor-pointer hover:border-white/25 transition-colors">
              <input
                type="checkbox"
                checked={form.isPinned}
                onChange={(e) => setForm((f) => ({ ...f, isPinned: e.target.checked }))}
                className="h-4 w-4 accent-[#E0B434] cursor-pointer"
              />
              <div>
                <p className="text-xs font-medium text-white">Pin to top</p>
                <p className="text-[11px] text-white/45">Keep highlighted above newer notices</p>
              </div>
            </label>
            <label className="flex items-center gap-3 p-3.5 border border-white/12 bg-[#0B0B0E] cursor-pointer hover:border-white/25 transition-colors">
              <input
                type="checkbox"
                checked={form.sendEmail}
                onChange={(e) => setForm((f) => ({ ...f, sendEmail: e.target.checked }))}
                className="h-4 w-4 accent-[#84CC3D] cursor-pointer"
              />
              <div>
                <p className="text-xs font-medium text-white">Send email notification</p>
                <p className="text-[11px] text-white/45">Dispatch personalized email copy</p>
              </div>
            </label>
          </div>

          {/* Schedule & Expiry */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="ann-scheduled" className={ADMIN_LABEL}>
                Schedule for later (optional)
              </label>
              <input
                id="ann-scheduled"
                type="datetime-local"
                value={form.scheduledFor}
                onChange={(e) => setForm((f) => ({ ...f, scheduledFor: e.target.value }))}
                className={`${ADMIN_INPUT} [color-scheme:dark]`}
              />
              {form.scheduledFor && (
                <p className="mt-1.5 font-mono text-[10px] text-[#E0B434]">
                  Publishes automatically at the scheduled time.
                </p>
              )}
            </div>
            <div>
              <label htmlFor="ann-expires" className={ADMIN_LABEL}>
                Expires at (optional)
              </label>
              <input
                id="ann-expires"
                type="datetime-local"
                value={form.expiresAt}
                onChange={(e) => setForm((f) => ({ ...f, expiresAt: e.target.value }))}
                className={`${ADMIN_INPUT} [color-scheme:dark]`}
              />
            </div>
          </div>
        </div>
      </AdminModal>

      {/* AI Draft Studio */}
      <AnnouncementAIDraftModal
        isOpen={aiModalOpen}
        onClose={() => setAiModalOpen(false)}
        currentTitle={form.title}
        currentContent={form.content}
        audience={form.targetAudience}
        targetLevels={form.targetLevels}
        priority={form.priority}
        onApply={({ title, content }) => {
          setForm((prev) => ({
            ...prev,
            title: title ?? prev.title,
            content: content ?? prev.content,
          }));
          setFormErrors({});
        }}
      />

      {/* Preview & Test */}
      <AnnouncementPreviewModal
        isOpen={previewModalOpen}
        onClose={() => setPreviewModalOpen(false)}
        title={form.title}
        content={form.content}
        attachments={form.attachments}
        priority={form.priority}
        audience={form.targetAudience}
        targetLevels={form.targetLevels}
        scheduledFor={form.scheduledFor}
      />

      {/* Delete Confirm */}
      <AdminConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Announcement"
        message={`Permanently delete "${deleteTarget?.title || ""}"? This cannot be undone.`}
        confirmLabel="Delete"
        variant="danger"
        isLoading={deleting}
      />

      {/* Resend Confirm */}
      <AdminConfirmModal
        isOpen={Boolean(resendTarget)}
        onClose={() => !resending && setResendTarget(null)}
        onConfirm={handleQuickResend}
        title="Resend Broadcast"
        message={`Resend email and in-app notifications for "${resendTarget?.title || ""}" to all targeted recipients?`}
        confirmLabel="Resend"
        variant="warning"
        isLoading={resending}
      />
    </div>
  );
}

export default withAuth(AdminAnnouncementsPage, {
  anyPermission: ["announcement:create", "announcement:edit", "announcement:view"],
});
