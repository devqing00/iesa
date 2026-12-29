"use client";

import { useState, useEffect, useMemo, useCallback, Suspense } from "react";
import Link from "next/link";
import Image from "next/image";
import { mutate } from "swr";
import { useSearchParams } from "next/navigation";
import {
  ArrowUpDown,
  BarChart3,
  Building2,
  Check,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  Mail,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  Ticket,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  getApiUrl,
  listBankAccounts,
  createBankAccount,
  updateBankAccount,
  deleteBankAccount,
  listAllTransfers,
  reviewTransfer,
  NIGERIAN_BANKS,
  type BankAccount,
  type BankTransfer,
} from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { withAuth, PermissionGate } from "@/lib/withAuth";
import Pagination from "@/components/ui/Pagination";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { ToolHelpModal, useToolHelp } from "@/components/ui/ToolHelpModal";
import { throwApiError, getErrorMessage } from "@/lib/adminApiError";
import TicketConfigModal from "@/components/admin/TicketConfigModal";
import { PaymentCheckInModal } from "@/components/payments/PaymentCheckInModal";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import {
  PaymentAnalyticsCharts,
  type PaymentAnalyticsData,
} from "@/components/admin/PaymentAnalyticsCharts";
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
  TACTILE_LIME,
  TACTILE_SNOW,
} from "@/components/student/StudentPrimitives";

/* ─── Types ─────────────────────────────────────────────────── */

interface Payment {
  _id: string;
  id?: string;
  title?: string;
  amount: number;
  sessionId: string;
  sessionName?: string;
  category?: string;
  type?: string;
  deadline?: string;
  status?: string;
  mandatory?: boolean;
  description?: string;
  paidBy?: string[];
  createdAt?: string;
  ticketConfig?: unknown;
}

interface Session {
  _id: string;
  id?: string;
  name: string;
  isActive: boolean;
}

interface Transaction {
  _id: string;
  id?: string;
  reference: string;
  amount: number;
  status: string;
  createdAt: string;
  paidAt?: string;
  channel?: string;
  paymentCategory?: string;
  paymentTitle?: string;
  sessionName?: string;
  studentName?: string;
  studentEmail?: string;
  studentLevel?: string;
  user?: {
    firstName: string;
    lastName: string;
    email: string;
  };
}

interface PaidStudent {
  uid: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  matricNumber: string;
  level: string;
  paidAt: string | null;
  method: string;
  reference: string;
}

interface UnpaidStudent {
  uid: string;
  firstName: string;
  lastName: string;
  name?: string;
  email: string;
  phone?: string;
  matricNumber: string;
  level: string;
  amountDue: number;
  hasPendingTransfer: boolean;
}

type PaymentAnalytics = PaymentAnalyticsData;

const LEVELS = ["100L", "200L", "300L", "400L", "500L"] as const;

function normalizeLevel(raw?: string | number | null): string {
  const s = String(raw ?? "").trim().toUpperCase();
  if (["100", "200", "300", "400", "500"].includes(s)) return `${s}L`;
  return s;
}

interface EventOption {
  _id: string;
  title: string;
}

type PaymentsTab = "payments" | "transfers" | "transactions" | "bank-accounts" | "analytics";
type SortKey = "date" | "name" | "amount";
type SortDir = "asc" | "desc";

const CATEGORIES = ["Dues", "Event", "Dinner", "Apparel", "Workshop", "Other"];
const PAGE_SIZE = 15;

/* ─── Helpers ───────────────────────────────────────────────── */

function formatNGN(amount: number): string {
  return `₦${Math.round(amount).toLocaleString("en-NG")}`;
}

function formatNGNCompact(amount: number): string {
  if (amount >= 1_000_000) return `₦${(amount / 1_000_000).toFixed(2).replace(/\.00$/, "")}M`;
  if (amount >= 1_000) return `₦${(amount / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return formatNGN(amount);
}

function getStatusBadge(status: string): string {
  const s = status.toLowerCase();
  if (s === "success" || s === "approved" || s === "verified" || s === "paid") {
    return "border-[#84CC3D]/50 bg-[#84CC3D]/15 text-[#B4EC77]";
  }
  if (s === "failed" || s === "rejected" || s === "reversed") {
    return "border-[#F02B42]/50 bg-[#F02B42]/15 text-[#FF8594]";
  }
  return "border-[#E0B434]/50 bg-[#E0B434]/15 text-[#F6D570]";
}

function isPdfUrl(url?: string | null): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  return lower.includes(".pdf") || lower.includes("/raw/upload/");
}

function sortCompare(
  a: string | number | undefined | null,
  b: string | number | undefined | null,
  dir: SortDir,
) {
  const va = a ?? "";
  const vb = b ?? "";
  if (va < vb) return dir === "asc" ? -1 : 1;
  if (va > vb) return dir === "asc" ? 1 : -1;
  return 0;
}

/* ─── Component ─────────────────────────────────────────────── */

function AdminPaymentsPage() {
  const { getAccessToken } = useAuth();
  const searchParams = useSearchParams();
  const { showHelp, openHelp, closeHelp } = useToolHelp("admin-payments");

  const [activeTab, setActiveTab] = useState<PaymentsTab>("payments");

  useEffect(() => {
    const tabParam = searchParams.get("tab") as PaymentsTab | null;
    if (
      tabParam &&
      ["payments", "transfers", "transactions", "bank-accounts", "analytics"].includes(tabParam)
    ) {
      setActiveTab(tabParam);
    }
  }, [searchParams]);

  /* ── Shared Data ── */
  const [sessions, setSessions] = useState<Session[]>([]);
  const [onlinePaymentEnabled, setOnlinePaymentEnabled] = useState(true);
  const [togglingPayment, setTogglingPayment] = useState(false);

  /* ── Dues Tab ── */
  const [payments, setPayments] = useState<Payment[]>([]);
  const [paymentsLoading, setPaymentsLoading] = useState(true);
  const [selectedSessionFilter, setSelectedSessionFilter] = useState("active");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [dueStatusFilter, setDueStatusFilter] = useState("all");
  const [payPage, setPayPage] = useState(1);
  const [exportingPaymentsPdf, setExportingPaymentsPdf] = useState(false);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingPayment, setCreatingPayment] = useState(false);
  const [formData, setFormData] = useState({
    title: "",
    amount: "",
    sessionId: "",
    category: "Dues",
    mandatory: true,
    deadline: "",
    description: "",
  });

  /* ── Payment Detail Modal ── */
  const [selectedPayment, setSelectedPayment] = useState<Payment | null>(null);
  const [paidStudents, setPaidStudents] = useState<PaidStudent[]>([]);
  const [paidStudentsLoading, setPaidStudentsLoading] = useState(false);
  const [unpaidStudents, setUnpaidStudents] = useState<UnpaidStudent[]>([]);
  const [unpaidStudentsLoading, setUnpaidStudentsLoading] = useState(false);
  const [rosterTab, setRosterTab] = useState<"paid" | "unpaid">("paid");
  const [rosterLevelFilter, setRosterLevelFilter] = useState<string>("all");
  const [rosterSearch, setRosterSearch] = useState<string>("");
  const [exportingRosterKey, setExportingRosterKey] = useState<string | null>(null);
  const [editingPayment, setEditingPayment] = useState(false);
  const [editForm, setEditForm] = useState({
    title: "",
    amount: "",
    deadline: "",
    description: "",
    mandatory: true,
  });
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [paymentDeleteTarget, setPaymentDeleteTarget] = useState<Payment | null>(null);
  const [deletingPayment, setDeletingPayment] = useState(false);
  const [reminderSending, setReminderSending] = useState(false);
  const [showTicketConfig, setShowTicketConfig] = useState(false);
  const [showCheckInModal, setShowCheckInModal] = useState(false);
  const [showSyncModal, setShowSyncModal] = useState(false);
  const [eventsList, setEventsList] = useState<EventOption[]>([]);
  const [syncEventId, setSyncEventId] = useState("");
  const [syncingEvent, setSyncingEvent] = useState(false);

  /* ── Online Transactions Tab ── */
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [txnLoading, setTxnLoading] = useState(false);
  const [txnStatusFilter, setTxnStatusFilter] = useState("all");
  const [txnLevelFilter, setTxnLevelFilter] = useState("all");
  const [txnSortKey, setTxnSortKey] = useState<SortKey>("date");
  const [txnSortDir, setTxnSortDir] = useState<SortDir>("desc");
  const [txnPage, setTxnPage] = useState(1);
  const [exportingTxnsPdf, setExportingTxnsPdf] = useState(false);
  const [selectedTransaction, setSelectedTransaction] = useState<Transaction | null>(null);
  const [txnActionConfirm, setTxnActionConfirm] = useState<"reverse" | "refund" | null>(null);
  const [txnActionLoading, setTxnActionLoading] = useState(false);

  /* ── Bank Transfers Tab ── */
  const [bankTransfers, setBankTransfers] = useState<BankTransfer[]>([]);
  const [bankTransferLoading, setBankTransferLoading] = useState(false);
  const [transferStatusFilter, setTransferStatusFilter] = useState("all");
  const [transferLevelFilter, setTransferLevelFilter] = useState("all");
  const [btSortKey, setBtSortKey] = useState<SortKey>("date");
  const [btSortDir, setBtSortDir] = useState<SortDir>("desc");
  const [transferPage, setTransferPage] = useState(1);
  const [selectedTransfer, setSelectedTransfer] = useState<BankTransfer | null>(null);
  const [reviewingTransfer, setReviewingTransfer] = useState<BankTransfer | null>(null);
  const [reviewAction, setReviewAction] = useState<"approved" | "rejected">("approved");
  const [reviewNote, setReviewNote] = useState("");
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  /* ── Bank Accounts Tab ── */
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [bankAccountLoading, setBankAccountLoading] = useState(false);
  const [showBankAccountModal, setShowBankAccountModal] = useState(false);
  const [editingBankAccount, setEditingBankAccount] = useState<BankAccount | null>(null);
  const [bankAccountForm, setBankAccountForm] = useState({
    bankName: "",
    accountNumber: "",
    accountName: "",
    notes: "",
    isActive: true,
  });
  const [bankAccountSubmitting, setBankAccountSubmitting] = useState(false);
  const [bankAcctDeleteId, setBankAcctDeleteId] = useState<string | null>(null);
  const [deletingBankAcct, setDeletingBankAcct] = useState(false);

  /* ── Analytics Tab ── */
  const [analytics, setAnalytics] = useState<PaymentAnalytics | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsSessionId, setAnalyticsSessionId] = useState<string>("");

  /* ─── Fetchers ──────────────────────────────────────────────── */

  const fetchSessions = useCallback(async () => {
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(getApiUrl("/api/v1/sessions/"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      setSessions(
        data.map((item: Session & { _id?: string }) => ({ ...item, id: item.id || item._id })),
      );
      const active = data.find((s: Session) => s.isActive);
      if (active) {
        setFormData((prev) => (prev.sessionId ? prev : { ...prev, sessionId: active._id || active.id || "" }));
      }
    } catch {
      // silent
    }
  }, [getAccessToken]);

  const fetchPlatformSettings = useCallback(async () => {
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(getApiUrl("/api/v1/settings/"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setOnlinePaymentEnabled(data.onlinePaymentEnabled ?? true);
      }
    } catch {
      // silent
    }
  }, [getAccessToken]);

  const fetchPayments = useCallback(async (sessionOverride?: string) => {
    setPaymentsLoading(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const filterVal = sessionOverride ?? selectedSessionFilter;
      const params = new URLSearchParams();
      if (filterVal === "all") {
        params.set("include_all_sessions", "true");
      } else if (filterVal && filterVal !== "active") {
        params.set("session_id", filterVal);
      }
      const qs = params.toString() ? `?${params.toString()}` : "";
      const res = await fetch(getApiUrl(`/api/v1/payments/${qs}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        const items = data.items ?? data;
        setPayments(
          items.map((item: Payment & { _id?: string }) => ({ ...item, id: item.id || item._id })),
        );
      }
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to load payments"));
    } finally {
      setPaymentsLoading(false);
    }
  }, [getAccessToken, selectedSessionFilter]);

  const fetchTransactions = useCallback(async () => {
    setTxnLoading(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(getApiUrl("/api/v1/paystack/transactions"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setTransactions(
          (Array.isArray(data) ? data : []).map((item: Transaction & { _id?: string }) => ({
            ...item,
            id: item.id || item._id,
          })),
        );
      }
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to load transactions"));
    } finally {
      setTxnLoading(false);
    }
  }, [getAccessToken]);

  const fetchBankTransfers = useCallback(async () => {
    setBankTransferLoading(true);
    try {
      const data = await listAllTransfers(
        transferStatusFilter !== "all" ? transferStatusFilter : undefined,
      );
      setBankTransfers(data);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to load bank transfers"));
    } finally {
      setBankTransferLoading(false);
    }
  }, [transferStatusFilter]);

  const fetchBankAccounts = useCallback(async () => {
    setBankAccountLoading(true);
    try {
      setBankAccounts(await listBankAccounts());
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to load bank accounts"));
    } finally {
      setBankAccountLoading(false);
    }
  }, []);

  const fetchAnalytics = useCallback(async (sessionOverride?: string) => {
    setAnalyticsLoading(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const sid = sessionOverride !== undefined ? sessionOverride : analyticsSessionId;
      const qs = sid ? `?session_id=${encodeURIComponent(sid)}` : "";
      const res = await fetch(getApiUrl(`/api/v1/admin/payment-analytics${qs}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        if (!data.error) setAnalytics(data);
      }
    } catch {
      // non-critical
    } finally {
      setAnalyticsLoading(false);
    }
  }, [getAccessToken, analyticsSessionId]);

  useEffect(() => {
    void fetchSessions();
    void fetchPlatformSettings();
    void fetchPayments();
  }, [fetchSessions, fetchPlatformSettings, fetchPayments]);

  useEffect(() => {
    if (activeTab === "transactions") void fetchTransactions();
    else if (activeTab === "transfers") void fetchBankTransfers();
    else if (activeTab === "bank-accounts") void fetchBankAccounts();
    else if (activeTab === "analytics") void fetchAnalytics();
  }, [activeTab, fetchTransactions, fetchBankTransfers, fetchBankAccounts, fetchAnalytics]);

  useEffect(() => {
    if (!showSyncModal) return;
    (async () => {
      try {
        const token = await getAccessToken();
        const res = await fetch(getApiUrl("/api/v1/events/?upcoming_only=true&limit=50"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          setEventsList(data.items || []);
        }
      } catch {
        // silent
      }
    })();
  }, [showSyncModal, getAccessToken]);

  /* ─── Handlers ──────────────────────────────────────────────── */

  const toggleOnlinePayment = async (enabled: boolean) => {
    setTogglingPayment(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(getApiUrl(`/api/v1/settings/?onlinePaymentEnabled=${enabled}`), {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "update payment setting");
      setOnlinePaymentEnabled(enabled);
      toast.success(enabled ? "Online payments enabled" : "Online payments disabled");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to update gateway setting"));
    } finally {
      setTogglingPayment(false);
    }
  };

  const handleCreatePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingPayment(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(getApiUrl("/api/v1/payments/"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title: formData.title.trim(),
          amount: parseFloat(formData.amount),
          sessionId: formData.sessionId,
          category: formData.category,
          mandatory: formData.mandatory,
          deadline: new Date(formData.deadline).toISOString(),
          description: formData.description.trim() || undefined,
        }),
      });
      if (!res.ok) await throwApiError(res, "create payment due");
      toast.success("Payment due created");
      void mutate("/api/v1/admin/stats");
      await fetchPayments();
      setShowCreateModal(false);
      setFormData((prev) => ({
        title: "",
        amount: "",
        sessionId: prev.sessionId,
        category: "Dues",
        mandatory: true,
        deadline: "",
        description: "",
      }));
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to create payment"));
    } finally {
      setCreatingPayment(false);
    }
  };

  const openPaymentDetail = async (
    payment: Payment,
    initialTab: "paid" | "unpaid" = "paid",
    initialLevel = "all",
  ) => {
    setSelectedPayment(payment);
    setRosterTab(initialTab);
    setRosterLevelFilter(initialLevel);
    setRosterSearch("");
    setEditingPayment(false);
    setEditForm({
      title: payment.title || "",
      amount: String(payment.amount),
      deadline: payment.deadline ? new Date(payment.deadline).toISOString().slice(0, 16) : "",
      description: payment.description || "",
      mandatory: payment.mandatory ?? true,
    });
    setPaidStudentsLoading(true);
    setUnpaidStudentsLoading(true);
    setPaidStudents([]);
    setUnpaidStudents([]);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const headers = { Authorization: `Bearer ${token}` };
      const [paidRes, unpaidRes] = await Promise.all([
        fetch(getApiUrl(`/api/v1/payments/${payment._id}/paid-students`), { headers }),
        fetch(getApiUrl(`/api/v1/payments/${payment._id}/unpaid-students`), { headers }),
      ]);
      if (paidRes.ok) setPaidStudents(await paidRes.json());
      if (unpaidRes.ok) setUnpaidStudents(await unpaidRes.json());
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to load payment rosters"));
    } finally {
      setPaidStudentsLoading(false);
      setUnpaidStudentsLoading(false);
    }
  };

  const downloadPaymentRoster = async (
    kind: "paid" | "unpaid",
    format: "csv" | "pdf",
  ) => {
    if (!selectedPayment) return;
    const key = `${kind}-${format}`;
    setExportingRosterKey(key);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const params = new URLSearchParams();
      if (rosterLevelFilter !== "all") params.set("level", rosterLevelFilter);
      const qs = params.toString() ? `?${params}` : "";
      const res = await fetch(
        getApiUrl(`/api/v1/payments/${selectedPayment._id}/${kind}-students/${format}${qs}`),
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (!res.ok) await throwApiError(res, `export ${kind} ${format.toUpperCase()}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const safeTitle = (selectedPayment.title || "Payment").replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 28);
      const lvlTag = rosterLevelFilter !== "all" ? `_${rosterLevelFilter}` : "";
      a.download = `${kind === "paid" ? "Paid" : "Unpaid"}_${safeTitle}${lvlTag}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(
        `Exported ${kind} roster${rosterLevelFilter !== "all" ? ` (${rosterLevelFilter})` : ""} as ${format.toUpperCase()}`,
      );
    } catch (err) {
      toast.error(getErrorMessage(err, `Failed to export ${kind} ${format.toUpperCase()}`));
    } finally {
      setExportingRosterKey(null);
    }
  };

  const exportTransfersCSV = () => {
    const rows = sortedBankTransfers;
    if (rows.length === 0) {
      toast.info("No bank transfers to export for current filter");
      return;
    }
    const header = ["Student", "Email", "Matric", "Level", "Due", "Session", "Amount (NGN)", "Sender Bank", "Sender Name", "Reference", "Status", "Submitted At"];
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = [
      header.map(esc).join(","),
      ...rows.map((tr) =>
        [
          tr.studentName,
          tr.studentEmail,
          tr.studentMatric || "",
          tr.studentLevel || "",
          tr.paymentTitle,
          tr.sessionName || "",
          tr.amount,
          tr.senderBank,
          tr.senderName,
          tr.transactionReference || "",
          tr.status,
          tr.createdAt,
        ].map(esc).join(","),
      ),
    ].join("\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const lvlTag = transferLevelFilter !== "all" ? `_${transferLevelFilter}` : "";
    a.download = `BankTransfers_${transferStatusFilter}${lvlTag}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${rows.length} bank transfers`);
  };

  const exportTransactionsCSV = () => {
    const rows = sortedTransactions;
    if (rows.length === 0) {
      toast.info("No transactions to export for current filter");
      return;
    }
    const header = ["Student", "Email", "Level", "Payment", "Session", "Reference", "Amount (NGN)", "Channel", "Status", "Date"];
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = [
      header.map(esc).join(","),
      ...rows.map((t) =>
        [
          t.user ? `${t.user.firstName} ${t.user.lastName}` : t.studentName || "",
          t.user?.email || t.studentEmail || "",
          normalizeLevel(t.studentLevel),
          t.paymentTitle || t.paymentCategory || "",
          t.sessionName || "",
          t.reference,
          t.amount,
          t.channel || "",
          t.status,
          t.paidAt || t.createdAt,
        ].map(esc).join(","),
      ),
    ].join("\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const lvlTag = txnLevelFilter !== "all" ? `_${txnLevelFilter}` : "";
    a.download = `OnlineTransactions_${txnStatusFilter}${lvlTag}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${rows.length} transactions`);
  };

  const handleEditPayment = async () => {
    if (!selectedPayment) return;
    setEditSubmitting(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const body: Record<string, unknown> = {
        description: editForm.description || null,
        mandatory: editForm.mandatory,
      };
      if (editForm.title) body.title = editForm.title;
      if (editForm.amount) body.amount = parseFloat(editForm.amount);
      if (editForm.deadline) body.deadline = new Date(editForm.deadline).toISOString();

      const res = await fetch(getApiUrl(`/api/v1/payments/${selectedPayment._id}`), {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      if (!res.ok) await throwApiError(res, "update payment");
      const updated = await res.json();
      setSelectedPayment((prev) => (prev ? { ...prev, ...updated } : prev));
      setEditingPayment(false);
      await fetchPayments();
      toast.success("Payment due updated");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to update payment"));
    } finally {
      setEditSubmitting(false);
    }
  };

  const confirmDeletePayment = async () => {
    if (!paymentDeleteTarget) return;
    setDeletingPayment(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(getApiUrl(`/api/v1/payments/${paymentDeleteTarget._id}`), {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "delete payment");
      toast.success("Payment due deleted");
      setSelectedPayment((prev) => (prev?._id === paymentDeleteTarget._id ? null : prev));
      setPaymentDeleteTarget(null);
      await fetchPayments();
      void mutate("/api/v1/admin/stats");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to delete payment"));
    } finally {
      setDeletingPayment(false);
    }
  };

  const handleSendReminder = async () => {
    if (!selectedPayment) return;
    setReminderSending(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(getApiUrl(`/api/v1/payments/${selectedPayment._id}/remind`), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "send reminders");
      const data = await res.json();
      toast.success(`Reminder sent to ${data.sent} student${data.sent === 1 ? "" : "s"}`);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to send reminders"));
    } finally {
      setReminderSending(false);
    }
  };

  const handleBankAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bankAccountForm.bankName || !bankAccountForm.accountNumber || !bankAccountForm.accountName) {
      toast.error("Fill all required fields");
      return;
    }
    setBankAccountSubmitting(true);
    try {
      if (editingBankAccount) {
        await updateBankAccount(editingBankAccount._id, {
          bankName: bankAccountForm.bankName,
          accountNumber: bankAccountForm.accountNumber,
          accountName: bankAccountForm.accountName,
          notes: bankAccountForm.notes || undefined,
          isActive: bankAccountForm.isActive,
        });
        toast.success("Bank account updated");
      } else {
        await createBankAccount({
          bankName: bankAccountForm.bankName,
          accountNumber: bankAccountForm.accountNumber,
          accountName: bankAccountForm.accountName,
          notes: bankAccountForm.notes || undefined,
        });
        toast.success("Bank account added");
      }
      await fetchBankAccounts();
      setShowBankAccountModal(false);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to save bank account"));
    } finally {
      setBankAccountSubmitting(false);
    }
  };

  const confirmDeleteBankAccount = async () => {
    if (!bankAcctDeleteId) return;
    setDeletingBankAcct(true);
    try {
      await deleteBankAccount(bankAcctDeleteId);
      toast.success("Bank account deleted");
      setBankAcctDeleteId(null);
      await fetchBankAccounts();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to delete bank account"));
    } finally {
      setDeletingBankAcct(false);
    }
  };

  const handleReviewSubmit = async () => {
    if (!reviewingTransfer) return;
    setReviewSubmitting(true);
    try {
      await reviewTransfer(reviewingTransfer._id, {
        status: reviewAction,
        adminNote: reviewNote.trim() || undefined,
      });
      toast.success(`Transfer ${reviewAction}`);
      setReviewingTransfer(null);
      setSelectedTransfer(null);
      await fetchBankTransfers();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to review transfer"));
    } finally {
      setReviewSubmitting(false);
    }
  };

  const confirmTransactionAction = async () => {
    if (!selectedTransaction || !txnActionConfirm) return;
    setTxnActionLoading(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const endpoint =
        txnActionConfirm === "refund"
          ? `/api/v1/paystack/transactions/${selectedTransaction._id}/refund`
          : `/api/v1/paystack/transactions/${selectedTransaction._id}/reverse`;
      const res = await fetch(getApiUrl(endpoint), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, `${txnActionConfirm} transaction`);
      toast.success(
        txnActionConfirm === "refund"
          ? "Gateway refund processed"
          : "Transaction reversed locally",
      );
      setTxnActionConfirm(null);
      setSelectedTransaction(null);
      await fetchTransactions();
    } catch (err) {
      toast.error(getErrorMessage(err, `Failed to ${txnActionConfirm} transaction`));
    } finally {
      setTxnActionLoading(false);
    }
  };

  const exportPaymentsPDF = async () => {
    setExportingPaymentsPdf(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const params = new URLSearchParams({ category: categoryFilter, status_filter: dueStatusFilter });
      if (selectedSessionFilter && selectedSessionFilter !== "active" && selectedSessionFilter !== "all") {
        params.set("session_id", selectedSessionFilter);
      } else {
        const active = sessions.find((s) => s.isActive);
        if (active) params.set("session_id", active.id || active._id);
      }
      const res = await fetch(getApiUrl(`/api/v1/payments/export/pdf?${params}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "export payments PDF");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `iesa-payments-${new Date().toISOString().split("T")[0]}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Payments PDF exported");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to export payments PDF"));
    } finally {
      setExportingPaymentsPdf(false);
    }
  };

  const exportTransactionsPDF = async () => {
    setExportingTxnsPdf(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const params = new URLSearchParams();
      if (txnStatusFilter !== "all") params.set("status", txnStatusFilter);
      const res = await fetch(getApiUrl(`/api/v1/paystack/transactions/export/pdf?${params}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "export transactions PDF");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `iesa-transactions-${new Date().toISOString().split("T")[0]}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Transactions PDF exported");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to export transactions PDF"));
    } finally {
      setExportingTxnsPdf(false);
    }
  };

  /* ─── Derived Lists & Stats ─────────────────────────────────── */

  const filteredPayments = useMemo(
    () =>
      payments.filter((p) => {
        const matchCat = categoryFilter === "all" || p.category === categoryFilter;
        const matchStatus =
          dueStatusFilter === "all"
            ? true
            : dueStatusFilter === "paid"
              ? (p.paidBy?.length ?? 0) > 0
              : (p.paidBy?.length ?? 0) === 0;
        return matchCat && matchStatus;
      }),
    [payments, categoryFilter, dueStatusFilter],
  );

  const sortedTransactions = useMemo(() => {
    const list = transactions.filter((t) => {
      const matchStatus = txnStatusFilter === "all" || t.status === txnStatusFilter;
      const matchLevel =
        txnLevelFilter === "all" || normalizeLevel(t.studentLevel) === txnLevelFilter;
      return matchStatus && matchLevel;
    });
    list.sort((a, b) => {
      if (txnSortKey === "date") return sortCompare(a.createdAt, b.createdAt, txnSortDir);
      if (txnSortKey === "name") {
        const na = a.user ? `${a.user.firstName} ${a.user.lastName}` : a.studentName;
        const nb = b.user ? `${b.user.firstName} ${b.user.lastName}` : b.studentName;
        return sortCompare(na, nb, txnSortDir);
      }
      return sortCompare(a.amount, b.amount, txnSortDir);
    });
    return list;
  }, [transactions, txnStatusFilter, txnLevelFilter, txnSortKey, txnSortDir]);

  const sortedBankTransfers = useMemo(() => {
    const list = bankTransfers.filter(
      (t) =>
        transferLevelFilter === "all" ||
        normalizeLevel(t.studentLevel) === transferLevelFilter,
    );
    list.sort((a, b) => {
      if (btSortKey === "date") return sortCompare(a.createdAt, b.createdAt, btSortDir);
      if (btSortKey === "name") return sortCompare(a.studentName, b.studentName, btSortDir);
      return sortCompare(a.amount, b.amount, btSortDir);
    });
    return list;
  }, [bankTransfers, transferLevelFilter, btSortKey, btSortDir]);

  const filteredPaidRoster = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    return paidStudents.filter((s) => {
      const matchLvl =
        rosterLevelFilter === "all" || normalizeLevel(s.level) === rosterLevelFilter;
      const matchQ =
        !q ||
        `${s.firstName} ${s.lastName}`.toLowerCase().includes(q) ||
        (s.matricNumber || "").toLowerCase().includes(q) ||
        (s.email || "").toLowerCase().includes(q);
      return matchLvl && matchQ;
    });
  }, [paidStudents, rosterLevelFilter, rosterSearch]);

  const filteredUnpaidRoster = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    return unpaidStudents.filter((s) => {
      const matchLvl =
        rosterLevelFilter === "all" || normalizeLevel(s.level) === rosterLevelFilter;
      const matchQ =
        !q ||
        `${s.firstName} ${s.lastName}`.toLowerCase().includes(q) ||
        (s.matricNumber || "").toLowerCase().includes(q) ||
        (s.email || "").toLowerCase().includes(q);
      return matchLvl && matchQ;
    });
  }, [unpaidStudents, rosterLevelFilter, rosterSearch]);

  const totalDueValue = useMemo(() => payments.reduce((sum, p) => sum + p.amount, 0), [payments]);
  const pendingTransferCount = useMemo(
    () => bankTransfers.filter((t) => t.status === "pending").length,
    [bankTransfers],
  );
  const verifiedOnlineTotal = useMemo(
    () =>
      transactions
        .filter((t) => t.status === "success" || t.status === "verified")
        .reduce((sum, t) => sum + t.amount, 0),
    [transactions],
  );

  const payTotalPages = Math.ceil(filteredPayments.length / PAGE_SIZE);
  const paginatedPayments = filteredPayments.slice((payPage - 1) * PAGE_SIZE, payPage * PAGE_SIZE);
  const txnTotalPages = Math.ceil(sortedTransactions.length / PAGE_SIZE);
  const paginatedTransactions = sortedTransactions.slice((txnPage - 1) * PAGE_SIZE, txnPage * PAGE_SIZE);
  const btTotalPages = Math.ceil(sortedBankTransfers.length / PAGE_SIZE);
  const paginatedBankTransfers = sortedBankTransfers.slice(
    (transferPage - 1) * PAGE_SIZE,
    transferPage * PAGE_SIZE,
  );

  const tabs: Array<{
    id: PaymentsTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: "payments", label: "Dues", icon: CreditCard },
    { id: "transfers", label: "Bank Transfers", icon: Building2, badge: pendingTransferCount },
    { id: "transactions", label: "Online Txns", icon: RefreshCw },
    { id: "bank-accounts", label: "Accounts", icon: Wallet },
    { id: "analytics", label: "Analytics", icon: BarChart3 },
  ];

  const toggleSort = (
    key: SortKey,
    curKey: SortKey,
    curDir: SortDir,
    setKey: (k: SortKey) => void,
    setDir: (d: SortDir) => void,
  ) => {
    if (curKey === key) setDir(curDir === "asc" ? "desc" : "asc");
    else {
      setKey(key);
      setDir("desc");
    }
  };

  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      <ToolHelpModal toolId="admin-payments" isOpen={showHelp} onClose={closeHelp} />

      <AdminPageHeader
        kicker="FINANCE & TREASURY · PAYMENTS"
        title="Payments & Transfers."
        subtitle="Manage session dues, verify bank transfer proofs, oversee online payments, and track dues collection."
        action={
          <div className="flex flex-wrap items-center">
            <PermissionGate permission="payment:create">
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className={`${TACTILE_CRIMSON} nd-tactile-join-left px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-1.5 cursor-pointer`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create Due</span>
              </button>
            </PermissionGate>
            <Link
              href="/admin/treasury"
              className={`${TACTILE_SNOW} nd-tactile-join-mid px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-1.5`}
            >
              <Wallet className="h-3.5 w-3.5" />
              <span>Treasury</span>
            </Link>
            <button
              type="button"
              onClick={openHelp}
              className={`${TACTILE_GHOST} nd-tactile-join-right px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              Guide
            </button>
          </div>
        }
        metrics={[
          {
            label: "PAYMENT DUES",
            value: String(payments.length),
            delta: formatNGNCompact(totalDueValue),
            sublabel: "Configured session dues",
            accentColor: "#8E74D1",
          },
          {
            label: "ONLINE GATEWAY",
            value: onlinePaymentEnabled ? "LIVE" : "PAUSED",
            sublabel: onlinePaymentEnabled ? "Cards & USSD active" : "Bank transfers only",
            accentColor: onlinePaymentEnabled ? "#3EA898" : "#F02B42",
          },
          {
            label: "PENDING TRANSFERS",
            value: String(pendingTransferCount),
            deltaAccent: pendingTransferCount > 0,
            sublabel: "Awaiting proof review",
            accentColor: "#E0B434",
          },
          {
            label: "VERIFIED ONLINE",
            value: formatNGNCompact(verifiedOnlineTotal),
            sublabel: `${transactions.length} online records loaded`,
            accentColor: "#84CC3D",
          },
        ]}
      />

      {/* ── Workspace Sheet ── */}
      <section className={`${ADMIN_PANEL} space-y-5`}>
        {/* Compact Gateway Toggle Bar */}
        <PermissionGate permission="admin:manage_settings">
          <div className="bg-[#0B0B0E] border border-white/[0.1] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span
                className={`h-2.5 w-2.5 shrink-0 ${
                  onlinePaymentEnabled ? "bg-[#3EA898]" : "bg-[#F02B42]"
                }`}
              />
              <div className="min-w-0">
                <p className="font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] text-white">
                  Online Payments Gateway
                </p>
                <p className="text-xs text-white/50 truncate">
                  {onlinePaymentEnabled
                    ? "Students can pay online directly or via bank transfer."
                    : "Paused — students can only submit bank transfer proofs."}
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={onlinePaymentEnabled}
              disabled={togglingPayment}
              onClick={() => toggleOnlinePayment(!onlinePaymentEnabled)}
              className={`relative h-6 w-11 shrink-0 border transition-colors cursor-pointer disabled:opacity-50 ${
                onlinePaymentEnabled
                  ? "bg-[#3EA898] border-[#3EA898]"
                  : "bg-white/10 border-white/25"
              }`}
            >
              <span
                className={`absolute top-0.5 h-4 w-4 bg-white transition-all ${
                  onlinePaymentEnabled ? "left-[22px]" : "left-0.5"
                }`}
              />
            </button>
          </div>
        </PermissionGate>

        {/* Primary Tab Bar */}
        <div className="flex flex-wrap gap-1.5 border-b border-dashed border-white/15 pb-4">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 border font-mono text-[10px] font-bold uppercase tracking-[0.1em] transition-colors cursor-pointer ${
                  active
                    ? "bg-white text-[#070707] border-white"
                    : "bg-white/[0.03] text-white/60 border-white/12 hover:border-white/35 hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
                {t.badge != null && t.badge > 0 && (
                  <span
                    className={`px-1.5 py-0.5 font-mono text-[9px] font-bold leading-none ${
                      active ? "bg-[#F02B42] text-white" : "bg-[#E0B434]/20 text-[#F6D570]"
                    }`}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* ── TAB 1: PAYMENT DUES ── */}
        {activeTab === "payments" && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:flex">
                <select
                  value={selectedSessionFilter}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedSessionFilter(val);
                    setPayPage(1);
                    void fetchPayments(val);
                  }}
                  aria-label="Filter by academic session"
                  className={`${ADMIN_SELECT} sm:w-48`}
                >
                  <option value="active">Current Session</option>
                  <option value="all">All Sessions</option>
                  {sessions.map((s) => (
                    <option key={s.id || s._id} value={s.id || s._id}>
                      {s.name}{s.isActive ? " (Active)" : ""}
                    </option>
                  ))}
                </select>
                <select
                  value={categoryFilter}
                  onChange={(e) => {
                    setCategoryFilter(e.target.value);
                    setPayPage(1);
                  }}
                  aria-label="Filter by category"
                  className={`${ADMIN_SELECT} sm:w-44`}
                >
                  <option value="all">All Categories</option>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <select
                  value={dueStatusFilter}
                  onChange={(e) => {
                    setDueStatusFilter(e.target.value);
                    setPayPage(1);
                  }}
                  aria-label="Filter by status"
                  className={`${ADMIN_SELECT} sm:w-40`}
                >
                  <option value="all">All Statuses</option>
                  <option value="paid">Has Payments</option>
                  <option value="pending">No Payments</option>
                </select>
              </div>

              <button
                type="button"
                onClick={exportPaymentsPDF}
                disabled={exportingPaymentsPdf}
                className="inline-flex items-center justify-center gap-2 border border-white/15 bg-white/[0.04] hover:border-white px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-white/80 hover:text-white disabled:opacity-50 cursor-pointer"
              >
                {exportingPaymentsPdf ? <GearSpinner size={13} tone="light" /> : <Download className="h-3.5 w-3.5" />}
                <span>Export PDF</span>
              </button>
            </div>

            <div className="relative min-h-[240px]">
              {paymentsLoading && (
                <div className="absolute inset-0 z-20 bg-[#121215]/80 backdrop-blur-[1px] flex items-center justify-center">
                  <GearSpinner size={36} tone="light" accentColor="#8E74D1" label="Loading dues" />
                </div>
              )}

              <div className="hidden md:block overflow-x-auto border border-white/[0.1]">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#0B0B0E] border-b border-white/15">
                      <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Title</th>
                      <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Category</th>
                      <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50 text-right">Amount</th>
                      <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50 text-right">Paid</th>
                      <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Deadline</th>
                      <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.07]">
                    {!paymentsLoading && paginatedPayments.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-16 text-center font-mono text-xs uppercase tracking-[0.14em] text-white/40">
                          No payment dues found
                        </td>
                      </tr>
                    ) : (
                      paginatedPayments.map((p) => {
                        const isOverdue = p.deadline && new Date(p.deadline) < new Date();
                        return (
                          <tr key={p._id} className="hover:bg-white/[0.03] transition-colors">
                            <td className="px-4 py-3.5">
                              <p className="text-sm font-medium text-white">{p.title || "Untitled"}</p>
                              <div className="flex items-center gap-2 mt-0.5">
                                {p.sessionName && (
                                  <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-[#E0B434]">
                                    {p.sessionName}
                                  </span>
                                )}
                                {p.mandatory && (
                                  <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-[#F02B42]">
                                    Mandatory
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3.5">
                              <span className="px-2 py-0.5 border border-white/15 bg-white/[0.05] font-mono text-[9.5px] font-bold uppercase text-white/75">
                                {p.category || "Dues"}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-right font-mono text-sm font-bold text-white tabular-nums">
                              {formatNGN(p.amount)}
                            </td>
                            <td className="px-4 py-3.5 text-right font-mono text-xs text-[#3EA898] font-bold tabular-nums">
                              {p.paidBy?.length ?? 0}
                            </td>
                            <td className="px-4 py-3.5 font-mono text-[11px] tabular-nums">
                              <span className={isOverdue ? "text-[#FF8594]" : "text-white/55"}>
                                {p.deadline ? new Date(p.deadline).toLocaleDateString("en-NG") : "—"}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-right">
                              <button
                                type="button"
                                onClick={() => openPaymentDetail(p)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-white/15 font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-white/80 hover:border-white hover:text-white cursor-pointer"
                              >
                                <Eye className="h-3 w-3" />
                                <span>Manage</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden space-y-3">
                {paginatedPayments.map((p) => (
                  <div key={p._id} className="bg-[#16161B] border border-white/[0.1] p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold text-white">{p.title || "Untitled"}</p>
                      <span className="font-mono text-sm font-bold text-white tabular-nums shrink-0">
                        {formatNGN(p.amount)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between font-mono text-[10px] text-white/50">
                      <span>{p.category || "Dues"} · {p.paidBy?.length ?? 0} paid</span>
                      <button
                        type="button"
                        onClick={() => openPaymentDetail(p)}
                        className="px-2.5 py-1 border border-white/20 text-white uppercase cursor-pointer"
                      >
                        Manage
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <Pagination variant="dark" page={payPage} totalPages={payTotalPages} onPage={setPayPage} className="mt-5" />
            </div>
          </div>
        )}

        {/* ── TAB 2: BANK TRANSFERS ── */}
        {activeTab === "transfers" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {["all", "pending", "approved", "rejected"].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => {
                      setTransferStatusFilter(st);
                      setTransferPage(1);
                    }}
                    className={`px-3 py-1.5 border font-mono text-[10px] font-bold uppercase tracking-[0.1em] cursor-pointer ${
                      transferStatusFilter === st
                        ? "bg-white text-[#070707] border-white"
                        : "border-white/12 bg-white/[0.03] text-white/60 hover:text-white"
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={transferLevelFilter}
                  onChange={(e) => {
                    setTransferLevelFilter(e.target.value);
                    setTransferPage(1);
                  }}
                  aria-label="Filter transfers by level"
                  className={`${ADMIN_SELECT} w-36`}
                >
                  <option value="all">All Levels</option>
                  {LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>{lvl}</option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => toggleSort("amount", btSortKey, btSortDir, setBtSortKey, setBtSortDir)}
                  className="inline-flex items-center gap-1.5 border border-white/15 px-3 py-2 font-mono text-[10px] uppercase tracking-[0.1em] text-white/65 hover:text-white cursor-pointer"
                >
                  <ArrowUpDown className="h-3 w-3" />
                  <span>Sort: {btSortKey} ({btSortDir})</span>
                </button>

                <button
                  type="button"
                  onClick={exportTransfersCSV}
                  className="inline-flex items-center gap-1.5 border border-white/15 bg-white/[0.04] hover:border-white px-3.5 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-white/80 hover:text-white cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export CSV</span>
                </button>
              </div>
            </div>

            <div className="relative min-h-[240px]">
              {bankTransferLoading && (
                <div className="absolute inset-0 z-20 bg-[#121215]/80 backdrop-blur-[1px] flex items-center justify-center">
                  <GearSpinner size={36} tone="light" accentColor="#E0B434" label="Loading transfers" />
                </div>
              )}

              <div className="hidden md:block overflow-x-auto border border-white/[0.1]">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#0B0B0E] border-b border-white/15">
                      <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Student</th>
                      <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Due</th>
                      <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50 text-right">Amount</th>
                      <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Status</th>
                      <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.07]">
                    {!bankTransferLoading && paginatedBankTransfers.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-16 text-center font-mono text-xs uppercase tracking-[0.14em] text-white/40">
                          No bank transfers found
                        </td>
                      </tr>
                    ) : (
                      paginatedBankTransfers.map((tr) => (
                        <tr key={tr._id} className="hover:bg-white/[0.03] transition-colors">
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-2">
                              <p className="text-sm font-medium text-white">{tr.studentName}</p>
                              {tr.studentLevel && (
                                <span className="px-1.5 py-0.5 bg-white/[0.07] border border-white/15 font-mono text-[9px] font-bold text-white/75">
                                  {tr.studentLevel}
                                </span>
                              )}
                            </div>
                            <p className="font-mono text-[10.5px] text-white/45">
                              {tr.studentMatric ? `${tr.studentMatric} · ` : ""}{tr.senderBank} · {tr.senderName}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 text-xs text-white/75">
                            <p>{tr.paymentTitle}</p>
                            {tr.sessionName && (
                              <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[#E0B434]">
                                {tr.sessionName}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono text-sm font-bold text-white tabular-nums">
                            {formatNGN(tr.amount)}
                          </td>
                          <td className="px-4 py-3.5">
                            <span className={`px-2 py-0.5 border font-mono text-[9.5px] font-bold uppercase ${getStatusBadge(tr.status)}`}>
                              {tr.status}
                            </span>
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setSelectedTransfer(tr)}
                                className="px-2.5 py-1 border border-white/15 font-mono text-[9.5px] uppercase text-white/75 hover:border-white cursor-pointer"
                              >
                                Inspect
                              </button>
                              {tr.status === "pending" && (
                                <PermissionGate permission="bank_transfer:review">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReviewingTransfer(tr);
                                      setReviewAction("approved");
                                      setReviewNote("");
                                    }}
                                    className="h-7 w-7 inline-flex items-center justify-center border border-[#84CC3D]/50 text-[#B4EC77] hover:bg-[#84CC3D] hover:text-[#070707] cursor-pointer"
                                    aria-label="Approve transfer"
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReviewingTransfer(tr);
                                      setReviewAction("rejected");
                                      setReviewNote("");
                                    }}
                                    className="h-7 w-7 inline-flex items-center justify-center border border-[#F02B42]/50 text-[#FF8594] hover:bg-[#F02B42] hover:text-white cursor-pointer"
                                    aria-label="Reject transfer"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </PermissionGate>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden space-y-3">
                {paginatedBankTransfers.map((tr) => (
                  <div key={tr._id} className="bg-[#16161B] border border-white/[0.1] p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">{tr.studentName}</p>
                        <p className="font-mono text-[10px] text-white/45 truncate">{tr.paymentTitle}</p>
                      </div>
                      <span className={`px-2 py-0.5 border font-mono text-[9px] font-bold uppercase shrink-0 ${getStatusBadge(tr.status)}`}>
                        {tr.status}
                      </span>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-dashed border-white/10">
                      <span className="font-mono text-sm font-bold text-white tabular-nums">{formatNGN(tr.amount)}</span>
                      <button
                        type="button"
                        onClick={() => setSelectedTransfer(tr)}
                        className="px-2.5 py-1 border border-white/20 font-mono text-[10px] uppercase text-white cursor-pointer"
                      >
                        Inspect
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <Pagination variant="dark" page={transferPage} totalPages={btTotalPages} onPage={setTransferPage} className="mt-5" />
            </div>
          </div>
        )}

        {/* ── TAB 3: ONLINE TRANSACTIONS ── */}
        {activeTab === "transactions" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={txnStatusFilter}
                  onChange={(e) => {
                    setTxnStatusFilter(e.target.value);
                    setTxnPage(1);
                  }}
                  aria-label="Filter transactions by status"
                  className={`${ADMIN_SELECT} w-40`}
                >
                  <option value="all">All Statuses</option>
                  <option value="success">Success</option>
                  <option value="pending">Pending</option>
                  <option value="failed">Failed</option>
                </select>
                <select
                  value={txnLevelFilter}
                  onChange={(e) => {
                    setTxnLevelFilter(e.target.value);
                    setTxnPage(1);
                  }}
                  aria-label="Filter transactions by level"
                  className={`${ADMIN_SELECT} w-36`}
                >
                  <option value="all">All Levels</option>
                  {LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>{lvl}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => toggleSort("date", txnSortKey, txnSortDir, setTxnSortKey, setTxnSortDir)}
                  className="inline-flex items-center gap-1.5 border border-white/15 px-3 py-2.5 font-mono text-[10px] uppercase tracking-[0.1em] text-white/65 hover:text-white cursor-pointer"
                >
                  <ArrowUpDown className="h-3 w-3" />
                  <span>{txnSortKey} ({txnSortDir})</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={exportTransactionsCSV}
                  className="inline-flex items-center gap-2 border border-white/15 bg-white/[0.04] hover:border-white px-3.5 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-white/80 hover:text-white cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export CSV</span>
                </button>
                <button
                  type="button"
                  onClick={exportTransactionsPDF}
                  disabled={exportingTxnsPdf}
                  className="inline-flex items-center gap-2 border border-white/15 bg-white/[0.04] hover:border-white px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-white/80 hover:text-white disabled:opacity-50 cursor-pointer"
                >
                  {exportingTxnsPdf ? <GearSpinner size={13} tone="light" /> : <Download className="h-3.5 w-3.5" />}
                  <span>Export PDF</span>
                </button>
              </div>
            </div>

            <div className="relative min-h-[240px]">
              {txnLoading && (
                <div className="absolute inset-0 z-20 bg-[#121215]/80 backdrop-blur-[1px] flex items-center justify-center">
                  <GearSpinner size={36} tone="light" accentColor="#3EA898" label="Loading transactions" />
                </div>
              )}

              <div className="hidden md:block overflow-x-auto border border-white/[0.1]">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#0B0B0E] border-b border-white/15">
                      <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Student</th>
                      <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Reference</th>
                      <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50 text-right">Amount</th>
                      <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Status</th>
                      <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50 text-right">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.07]">
                    {!txnLoading && paginatedTransactions.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-16 text-center font-mono text-xs uppercase tracking-[0.14em] text-white/40">
                          No online transactions found
                        </td>
                      </tr>
                    ) : (
                      paginatedTransactions.map((tx) => {
                        const name = tx.user ? `${tx.user.firstName} ${tx.user.lastName}` : tx.studentName || "Unknown";
                        const email = tx.user?.email || tx.studentEmail || "";
                        return (
                          <tr
                            key={tx._id}
                            onClick={() => setSelectedTransaction(tx)}
                            className="hover:bg-white/[0.04] transition-colors cursor-pointer"
                          >
                            <td className="px-4 py-3.5">
                              <p className="text-sm font-medium text-white">{name}</p>
                              <p className="font-mono text-[10.5px] text-white/45 truncate max-w-[200px]">{email}</p>
                            </td>
                            <td className="px-4 py-3.5">
                              <p className="font-mono text-[11px] text-white/70">{tx.reference}</p>
                              {(tx.paymentTitle || tx.sessionName) && (
                                <p className="font-mono text-[9.5px] text-white/45">
                                  {tx.paymentTitle || ""}{tx.paymentTitle && tx.sessionName ? " · " : ""}{tx.sessionName || ""}
                                </p>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-right font-mono text-sm font-bold text-white tabular-nums">
                              {formatNGN(tx.amount)}
                            </td>
                            <td className="px-4 py-3.5">
                              <span className={`px-2 py-0.5 border font-mono text-[9.5px] font-bold uppercase ${getStatusBadge(tx.status)}`}>
                                {tx.status}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-right font-mono text-[11px] text-white/50 tabular-nums">
                              {new Date(tx.createdAt).toLocaleDateString("en-NG")}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden space-y-3">
                {paginatedTransactions.map((tx) => (
                  <button
                    key={tx._id}
                    type="button"
                    onClick={() => setSelectedTransaction(tx)}
                    className="w-full text-left bg-[#16161B] border border-white/[0.1] p-4 space-y-2 cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold text-white truncate">
                        {tx.user ? `${tx.user.firstName} ${tx.user.lastName}` : tx.studentName || "Unknown"}
                      </p>
                      <span className={`px-2 py-0.5 border font-mono text-[9px] font-bold uppercase shrink-0 ${getStatusBadge(tx.status)}`}>
                        {tx.status}
                      </span>
                    </div>
                    <div className="flex items-center justify-between font-mono text-[10.5px]">
                      <span className="text-white/45 truncate max-w-[160px]">{tx.reference}</span>
                      <span className="text-white font-bold tabular-nums">{formatNGN(tx.amount)}</span>
                    </div>
                  </button>
                ))}
              </div>

              <Pagination variant="dark" page={txnPage} totalPages={txnTotalPages} onPage={setTxnPage} className="mt-5" />
            </div>
          </div>
        )}

        {/* ── TAB 4: BANK ACCOUNTS ── */}
        {activeTab === "bank-accounts" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/55">
                Receiving accounts displayed to students
              </p>
              <PermissionGate permission="bank_transfer:manage_accounts">
                <button
                  type="button"
                  onClick={() => {
                    setEditingBankAccount(null);
                    setBankAccountForm({ bankName: "", accountNumber: "", accountName: "", notes: "", isActive: true });
                    setShowBankAccountModal(true);
                  }}
                  className={`${TACTILE_CRIMSON} inline-flex items-center gap-1.5 px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Account</span>
                </button>
              </PermissionGate>
            </div>

            {bankAccountLoading ? (
              <div className="py-16 flex justify-center">
                <GearSpinner size={36} tone="light" accentColor="#3EA898" label="Loading accounts" />
              </div>
            ) : bankAccounts.length === 0 ? (
              <div className="border border-dashed border-white/15 py-16 text-center font-mono text-xs uppercase tracking-[0.14em] text-white/40">
                No bank accounts configured
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {bankAccounts.map((acct) => (
                  <div
                    key={acct._id}
                    className="bg-[#16161B] border border-white/[0.1] p-5 flex flex-col justify-between gap-4"
                    style={{ borderTopWidth: 2, borderTopColor: acct.isActive ? "#84CC3D" : "#71717A" }}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-white/60">
                          {acct.bankName}
                        </span>
                        <span
                          className={`px-2 py-0.5 border font-mono text-[9px] font-bold uppercase ${
                            acct.isActive
                              ? "border-[#84CC3D]/50 bg-[#84CC3D]/15 text-[#B4EC77]"
                              : "border-white/15 text-white/45"
                          }`}
                        >
                          {acct.isActive ? "Active" : "Inactive"}
                        </span>
                      </div>
                      <p className="font-mono text-2xl font-bold tracking-[0.06em] text-white tabular-nums">
                        {acct.accountNumber}
                      </p>
                      <p className="text-sm text-white/75">{acct.accountName}</p>
                      {acct.notes && <p className="text-xs text-white/45">{acct.notes}</p>}
                    </div>

                    <PermissionGate permission="bank_transfer:manage_accounts">
                      <div className="flex items-center gap-2 pt-3 border-t border-dashed border-white/12">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingBankAccount(acct);
                            setBankAccountForm({
                              bankName: acct.bankName,
                              accountNumber: acct.accountNumber,
                              accountName: acct.accountName,
                              notes: acct.notes || "",
                              isActive: acct.isActive,
                            });
                            setShowBankAccountModal(true);
                          }}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 border border-white/15 font-mono text-[10px] uppercase text-white/80 hover:border-white cursor-pointer"
                        >
                          <Pencil className="h-3 w-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setBankAcctDeleteId(acct._id)}
                          className="h-8 w-8 inline-flex items-center justify-center border border-white/15 text-white/55 hover:border-[#F02B42] hover:text-[#F02B42] cursor-pointer"
                          aria-label="Delete bank account"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </PermissionGate>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── TAB 5: ANALYTICS ── */}
        {activeTab === "analytics" && (
          <div className="space-y-5">
            {analyticsLoading ? (
              <div className="py-16 flex justify-center">
                <GearSpinner size={40} tone="light" accentColor="#84CC3D" label="Loading analytics" />
              </div>
            ) : !analytics ? (
              <div className="border border-dashed border-white/15 py-16 text-center font-mono text-xs uppercase tracking-[0.14em] text-white/40">
                No payment analytics available for the selected session
              </div>
            ) : (
              <PaymentAnalyticsCharts
                data={analytics}
                sessions={sessions}
                selectedSessionId={analyticsSessionId}
                onSelectSession={(sid) => {
                  setAnalyticsSessionId(sid);
                  void fetchAnalytics(sid);
                }}
                onInspectDue={(dueId, initialTab, level) => {
                  const found = payments.find((p) => p._id === dueId || p.id === dueId);
                  if (found) {
                    void openPaymentDetail(found, initialTab || "paid", level || "all");
                  } else {
                    toast.info("Switch session filter on the Dues tab to inspect that payment");
                  }
                }}
              />
            )}
          </div>
        )}
      </section>

      {/* ── Create Payment Due Modal ── */}
      <AdminModal
        isOpen={showCreateModal}
        onClose={() => !creatingPayment && setShowCreateModal(false)}
        kicker="NEW DUE"
        title="Create Payment Due"
        accentColor="#F02B42"
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="create-payment-form"
              disabled={creatingPayment}
              className={`${TACTILE_CRIMSON} nd-tactile-join-right px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer`}
            >
              {creatingPayment && <GearSpinner size={14} tone="light" />}
              <span>{creatingPayment ? "Creating..." : "Create Due"}</span>
            </button>
          </>
        }
      >
        <form id="create-payment-form" onSubmit={handleCreatePayment} className="space-y-4">
          <div>
            <label className={ADMIN_LABEL}>Title</label>
            <input
              type="text"
              required
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              placeholder="e.g. Departmental Dues 2025/2026"
              className={ADMIN_INPUT}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={ADMIN_LABEL}>Amount (NGN)</label>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={formData.amount}
                onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                className={ADMIN_INPUT}
              />
            </div>
            <div>
              <label className={ADMIN_LABEL}>Category</label>
              <select
                value={formData.category}
                onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                className={ADMIN_SELECT}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={ADMIN_LABEL}>Session</label>
              <select
                required
                value={formData.sessionId}
                onChange={(e) => setFormData({ ...formData, sessionId: e.target.value })}
                className={ADMIN_SELECT}
              >
                <option value="">Select session</option>
                {sessions.map((s) => (
                  <option key={s.id || s._id} value={s.id || s._id}>
                    {s.name} {s.isActive ? "(Active)" : ""}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={ADMIN_LABEL}>Deadline</label>
              <input
                type="datetime-local"
                required
                value={formData.deadline}
                onChange={(e) => setFormData({ ...formData, deadline: e.target.value })}
                className={ADMIN_INPUT}
              />
            </div>
          </div>
          <div>
            <label className={ADMIN_LABEL}>Description (Optional)</label>
            <textarea
              rows={3}
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              className={`${ADMIN_INPUT} resize-none`}
            />
          </div>
          <label className="flex items-center gap-2.5 text-sm text-white/80 cursor-pointer">
            <input
              type="checkbox"
              checked={formData.mandatory}
              onChange={(e) => setFormData({ ...formData, mandatory: e.target.checked })}
              className="h-4 w-4 accent-[#F02B42]"
            />
            <span>Mark as mandatory due</span>
          </label>
        </form>
      </AdminModal>

      {/* ── Payment Due Detail / Edit / Paid Students Modal ── */}
      <AdminModal
        isOpen={!!selectedPayment}
        onClose={() => {
          setSelectedPayment(null);
          setEditingPayment(false);
        }}
        kicker={selectedPayment?.category || "PAYMENT DUE"}
        title={selectedPayment?.title || ""}
        description={selectedPayment ? `${formatNGN(selectedPayment.amount)} · ${paidStudents.length} paid` : ""}
        accentColor="#8E74D1"
        size="xl"
        footer={
          selectedPayment ? (
            <div className="w-full flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <PermissionGate permission="payment:delete">
                  <button
                    type="button"
                    onClick={() => setPaymentDeleteTarget(selectedPayment)}
                    className="px-3 py-1.5 border border-[#F02B42]/50 font-mono text-[9.5px] font-bold uppercase text-[#FF8594] hover:bg-[#F02B42] hover:text-white cursor-pointer"
                  >
                    Delete Due
                  </button>
                </PermissionGate>
                <button
                  type="button"
                  onClick={handleSendReminder}
                  disabled={reminderSending}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-white/20 font-mono text-[9.5px] font-bold uppercase text-white/80 hover:border-white disabled:opacity-50 cursor-pointer"
                >
                  <Mail className="h-3 w-3" />
                  <span>{reminderSending ? "Sending..." : "Remind Unpaid"}</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowTicketConfig(true)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 border border-white/20 font-mono text-[9.5px] uppercase text-white/80 hover:border-white cursor-pointer"
                >
                  <Ticket className="h-3 w-3" />
                  <span>Ticket</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowCheckInModal(true)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 border border-white/20 font-mono text-[9.5px] uppercase text-white/80 hover:border-white cursor-pointer"
                >
                  <QrCode className="h-3 w-3" />
                  <span>Check-In</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowSyncModal(true)}
                  className="px-3 py-1.5 border border-[#3EA898]/50 font-mono text-[9.5px] uppercase text-[#7DE2D1] hover:bg-[#3EA898] hover:text-[#070707] cursor-pointer"
                >
                  Sync Event
                </button>
                <PermissionGate permission="payment:edit">
                  <button
                    type="button"
                    onClick={() => setEditingPayment((v) => !v)}
                    className={`${TACTILE_SNOW} px-3.5 py-1.5 font-mono text-[9.5px] font-bold uppercase cursor-pointer`}
                  >
                    {editingPayment ? "Cancel Edit" : "Edit Due"}
                  </button>
                </PermissionGate>
              </div>
            </div>
          ) : undefined
        }
      >
        {selectedPayment && (
          <div className="space-y-5">
            {editingPayment ? (
              <div className="space-y-3.5 bg-[#0B0B0E] border border-white/12 p-4">
                <div>
                  <label className={ADMIN_LABEL}>Title</label>
                  <input type="text" value={editForm.title} onChange={(e) => setEditForm({ ...editForm, title: e.target.value })} className={ADMIN_INPUT} />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={ADMIN_LABEL}>Amount (NGN)</label>
                    <input type="number" value={editForm.amount} onChange={(e) => setEditForm({ ...editForm, amount: e.target.value })} className={ADMIN_INPUT} />
                  </div>
                  <div>
                    <label className={ADMIN_LABEL}>Deadline</label>
                    <input type="datetime-local" value={editForm.deadline} onChange={(e) => setEditForm({ ...editForm, deadline: e.target.value })} className={ADMIN_INPUT} />
                  </div>
                </div>
                <div>
                  <label className={ADMIN_LABEL}>Description</label>
                  <textarea rows={2} value={editForm.description} onChange={(e) => setEditForm({ ...editForm, description: e.target.value })} className={`${ADMIN_INPUT} resize-none`} />
                </div>
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-xs text-white/80 cursor-pointer">
                    <input type="checkbox" checked={editForm.mandatory} onChange={(e) => setEditForm({ ...editForm, mandatory: e.target.checked })} className="accent-[#F02B42]" />
                    <span>Mandatory</span>
                  </label>
                  <button
                    type="button"
                    disabled={editSubmitting}
                    onClick={handleEditPayment}
                    className={`${TACTILE_LIME} px-4 py-1.5 font-mono text-[10px] font-bold uppercase cursor-pointer disabled:opacity-50`}
                  >
                    {editSubmitting ? "Saving..." : "Save Changes"}
                  </button>
                </div>
              </div>
            ) : (
              selectedPayment.description && (
                <p className="text-sm text-white/70 bg-[#0B0B0E] border border-white/10 p-3.5">
                  {selectedPayment.description}
                </p>
              )
            )}

            <div className="space-y-3">
              {/* Paid vs Unpaid Tabs + Smart Export Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="inline-flex border border-white/15 bg-[#0B0B0E] p-0.5">
                  <button
                    type="button"
                    onClick={() => setRosterTab("paid")}
                    className={`px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] cursor-pointer ${
                      rosterTab === "paid"
                        ? "bg-[#84CC3D] text-[#070707]"
                        : "text-white/60 hover:text-white"
                    }`}
                  >
                    Paid ({filteredPaidRoster.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setRosterTab("unpaid")}
                    className={`px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] cursor-pointer ${
                      rosterTab === "unpaid"
                        ? "bg-[#F02B42] text-white"
                        : "text-white/60 hover:text-white"
                    }`}
                  >
                    Unpaid ({filteredUnpaidRoster.length})
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={exportingRosterKey !== null}
                    onClick={() => void downloadPaymentRoster(rosterTab, "csv")}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-white/20 bg-white/[0.04] hover:border-white font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] text-white/85 disabled:opacity-45 cursor-pointer"
                  >
                    {exportingRosterKey === `${rosterTab}-csv` ? (
                      <GearSpinner size={11} tone="light" />
                    ) : (
                      <Download className="h-3 w-3" />
                    )}
                    <span>
                      {rosterTab === "paid" ? "Paid" : "Unpaid"} CSV
                      {rosterLevelFilter !== "all" ? ` (${rosterLevelFilter})` : ""}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={exportingRosterKey !== null}
                    onClick={() => void downloadPaymentRoster(rosterTab, "pdf")}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 border font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] disabled:opacity-45 cursor-pointer ${
                      rosterTab === "paid"
                        ? "border-[#84CC3D]/50 text-[#B4EC77] hover:bg-[#84CC3D] hover:text-[#070707]"
                        : "border-[#F02B42]/50 text-[#FF8594] hover:bg-[#F02B42] hover:text-white"
                    }`}
                  >
                    {exportingRosterKey === `${rosterTab}-pdf` ? (
                      <GearSpinner size={11} tone="light" />
                    ) : (
                      <Download className="h-3 w-3" />
                    )}
                    <span>
                      {rosterTab === "paid" ? "Paid" : "Unpaid"} PDF
                      {rosterLevelFilter !== "all" ? ` (${rosterLevelFilter})` : ""}
                    </span>
                  </button>
                </div>
              </div>

              {/* Level Filter Pills + Search */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1">
                  {(["all", ...LEVELS] as const).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setRosterLevelFilter(lvl)}
                      className={`px-2.5 py-1 border font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] cursor-pointer ${
                        rosterLevelFilter === lvl
                          ? "bg-white text-[#070707] border-white"
                          : "border-white/12 bg-[#0B0B0E] text-white/55 hover:text-white"
                      }`}
                    >
                      {lvl === "all" ? "All Levels" : lvl}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={rosterSearch}
                  onChange={(e) => setRosterSearch(e.target.value)}
                  placeholder="Filter name, matric..."
                  className="bg-[#0B0B0E] border border-white/15 px-2.5 py-1 text-xs text-white placeholder:text-white/35 focus:border-[#84CC3D] focus:outline-none w-full sm:w-44"
                />
              </div>

              {/* Roster List */}
              {rosterTab === "paid" ? (
                paidStudentsLoading ? (
                  <div className="py-10 flex justify-center">
                    <GearSpinner size={28} tone="light" accentColor="#84CC3D" />
                  </div>
                ) : filteredPaidRoster.length === 0 ? (
                  <p className="border border-dashed border-white/12 py-8 text-center font-mono text-xs text-white/40">
                    No paid students match the selected filter
                  </p>
                ) : (
                  <div className="border border-white/10 divide-y divide-white/[0.06] max-h-64 overflow-y-auto minimal-scroll">
                    {filteredPaidRoster.map((st) => (
                      <div key={`${st.uid}-${st.reference}`} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-white truncate">
                            {st.firstName} {st.lastName}
                          </p>
                          <p className="font-mono text-[10px] text-white/45 truncate">
                            {st.matricNumber || st.email} · {st.level}
                          </p>
                        </div>
                        <span className="font-mono text-[9.5px] uppercase text-[#3EA898] shrink-0">
                          {st.method}
                        </span>
                      </div>
                    ))}
                  </div>
                )
              ) : unpaidStudentsLoading ? (
                <div className="py-10 flex justify-center">
                  <GearSpinner size={28} tone="light" accentColor="#F02B42" />
                </div>
              ) : filteredUnpaidRoster.length === 0 ? (
                <p className="border border-dashed border-white/12 py-8 text-center font-mono text-xs text-[#84CC3D]">
                  Everyone in this filter has paid
                </p>
              ) : (
                <div className="border border-white/10 divide-y divide-white/[0.06] max-h-64 overflow-y-auto minimal-scroll">
                  {filteredUnpaidRoster.map((st) => (
                    <div key={st.uid} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white truncate">
                          {st.firstName} {st.lastName}
                        </p>
                        <p className="font-mono text-[10px] text-white/45 truncate">
                          {st.matricNumber || st.email} · {st.level}
                          {st.phone ? ` · ${st.phone}` : ""}
                        </p>
                      </div>
                      {st.hasPendingTransfer ? (
                        <span className="px-2 py-0.5 border border-[#E0B434]/50 bg-[#E0B434]/15 font-mono text-[9px] font-bold uppercase text-[#F6D570] shrink-0">
                          Pending Proof
                        </span>
                      ) : (
                        <span className="font-mono text-[9.5px] uppercase text-[#FF8594] shrink-0">
                          Unpaid
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </AdminModal>

      {/* ── Bank Transfer Inspect Modal ── */}
      <AdminModal
        isOpen={!!selectedTransfer}
        onClose={() => setSelectedTransfer(null)}
        kicker="TRANSFER PROOF"
        title={selectedTransfer?.studentName || ""}
        description={selectedTransfer ? `${selectedTransfer.paymentTitle} · ${formatNGN(selectedTransfer.amount)}` : ""}
        accentColor="#E0B434"
        size="md"
        footer={
          selectedTransfer?.status === "pending" ? (
            <PermissionGate permission="bank_transfer:review">
              <button
                type="button"
                onClick={() => {
                  setReviewingTransfer(selectedTransfer);
                  setReviewAction("rejected");
                  setReviewNote("");
                }}
                className={`${TACTILE_CRIMSON} nd-tactile-join-left px-4 py-2 font-mono text-[10px] font-bold uppercase cursor-pointer`}
              >
                Reject
              </button>
              <button
                type="button"
                onClick={() => {
                  setReviewingTransfer(selectedTransfer);
                  setReviewAction("approved");
                  setReviewNote("");
                }}
                className={`${TACTILE_LIME} nd-tactile-join-right px-5 py-2 font-mono text-[10px] font-bold uppercase cursor-pointer`}
              >
                Approve
              </button>
            </PermissionGate>
          ) : undefined
        }
      >
        {selectedTransfer && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5">
              {[
                ["Sender Name", selectedTransfer.senderName],
                ["Sender Bank", selectedTransfer.senderBank],
                ["Reference", selectedTransfer.transactionReference || "—"],
                ["Status", selectedTransfer.status.toUpperCase()],
              ].map(([k, v]) => (
                <div key={k} className="bg-[#0B0B0E] border border-white/10 p-3">
                  <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-white/45">{k}</p>
                  <p className="text-xs font-medium text-white mt-0.5 break-all">{v}</p>
                </div>
              ))}
            </div>
            {selectedTransfer.receiptImageUrl && (
              <div className="space-y-2">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/50">Receipt Proof</p>
                {isPdfUrl(selectedTransfer.receiptImageUrl) ? (
                  <a
                    href={selectedTransfer.receiptImageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 border border-white/20 px-4 py-2.5 font-mono text-xs text-white hover:border-[#3EA898]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Open PDF Receipt</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => setPreviewImage(selectedTransfer.receiptImageUrl || null)}
                    className="block w-full border border-white/15 overflow-hidden bg-[#0B0B0E] cursor-pointer"
                  >
                    <Image
                      unoptimized
                      src={selectedTransfer.receiptImageUrl}
                      alt="Transfer receipt"
                      width={500}
                      height={360}
                      className="w-full max-h-64 object-contain"
                    />
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </AdminModal>

      {/* ── Review Transfer Modal ── */}
      <AdminModal
        isOpen={!!reviewingTransfer}
        onClose={() => !reviewSubmitting && setReviewingTransfer(null)}
        kicker={reviewAction === "approved" ? "APPROVE PROOF" : "REJECT PROOF"}
        title={reviewAction === "approved" ? "Approve Transfer" : "Reject Transfer"}
        accentColor={reviewAction === "approved" ? "#84CC3D" : "#F02B42"}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setReviewingTransfer(null)}
              className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2 font-mono text-[10px] font-bold uppercase cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={reviewSubmitting}
              onClick={handleReviewSubmit}
              className={`${reviewAction === "approved" ? TACTILE_LIME : TACTILE_CRIMSON} nd-tactile-join-right px-5 py-2 font-mono text-[10px] font-bold uppercase cursor-pointer disabled:opacity-50`}
            >
              {reviewSubmitting ? "Saving..." : reviewAction === "approved" ? "Confirm Approve" : "Confirm Reject"}
            </button>
          </>
        }
      >
        <div>
          <label className={ADMIN_LABEL}>Admin Note (Optional)</label>
          <textarea
            rows={3}
            value={reviewNote}
            onChange={(e) => setReviewNote(e.target.value)}
            placeholder="Reason or confirmation note for the student..."
            className={`${ADMIN_INPUT} resize-none`}
          />
        </div>
      </AdminModal>

      {/* ── Online Transaction Detail Modal ── */}
      <AdminModal
        isOpen={!!selectedTransaction}
        onClose={() => setSelectedTransaction(null)}
        kicker="ONLINE TRANSACTION"
        title={selectedTransaction ? formatNGN(selectedTransaction.amount) : ""}
        description={selectedTransaction?.reference}
        accentColor="#3EA898"
        size="md"
        footer={
          selectedTransaction?.status === "success" ? (
            <PermissionGate permission="payment:approve">
              <button
                type="button"
                onClick={() => setTxnActionConfirm("reverse")}
                className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2 font-mono text-[10px] font-bold uppercase cursor-pointer`}
              >
                Reverse Locally
              </button>
              <button
                type="button"
                onClick={() => setTxnActionConfirm("refund")}
                className={`${TACTILE_CRIMSON} nd-tactile-join-right px-4 py-2 font-mono text-[10px] font-bold uppercase cursor-pointer`}
              >
                Gateway Refund
              </button>
            </PermissionGate>
          ) : undefined
        }
      >
        {selectedTransaction && (
          <div className="grid grid-cols-2 gap-2.5">
            {[
              [
                "Student",
                selectedTransaction.user
                  ? `${selectedTransaction.user.firstName} ${selectedTransaction.user.lastName}`
                  : selectedTransaction.studentName || "Unknown",
              ],
              ["Email", selectedTransaction.user?.email || selectedTransaction.studentEmail || "—"],
              ["Status", selectedTransaction.status.toUpperCase()],
              ["Channel", selectedTransaction.channel || "online"],
              ["Category", selectedTransaction.paymentCategory || "—"],
              ["Date", new Date(selectedTransaction.createdAt).toLocaleString("en-NG")],
            ].map(([k, v]) => (
              <div key={k} className="bg-[#0B0B0E] border border-white/10 p-3">
                <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-white/45">{k}</p>
                <p className="text-xs font-medium text-white mt-0.5 break-all">{v}</p>
              </div>
            ))}
          </div>
        )}
      </AdminModal>

      {/* ── Bank Account Create/Edit Modal ── */}
      <AdminModal
        isOpen={showBankAccountModal}
        onClose={() => !bankAccountSubmitting && setShowBankAccountModal(false)}
        kicker="RECEIVING ACCOUNT"
        title={editingBankAccount ? "Edit Bank Account" : "Add Bank Account"}
        accentColor="#3EA898"
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setShowBankAccountModal(false)}
              className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2 font-mono text-[10px] font-bold uppercase cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="bank-account-form"
              disabled={bankAccountSubmitting}
              className={`${TACTILE_SNOW} nd-tactile-join-right px-5 py-2 font-mono text-[10px] font-bold uppercase cursor-pointer disabled:opacity-50`}
            >
              {bankAccountSubmitting ? "Saving..." : "Save Account"}
            </button>
          </>
        }
      >
        <form id="bank-account-form" onSubmit={handleBankAccountSubmit} className="space-y-4">
          <div>
            <label className={ADMIN_LABEL}>Bank Name</label>
            <select
              required
              value={bankAccountForm.bankName}
              onChange={(e) => setBankAccountForm({ ...bankAccountForm, bankName: e.target.value })}
              className={ADMIN_SELECT}
            >
              <option value="">Select bank</option>
              {NIGERIAN_BANKS.map((bank) => (
                <option key={bank} value={bank}>{bank}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={ADMIN_LABEL}>Account Number</label>
            <input
              type="text"
              required
              value={bankAccountForm.accountNumber}
              onChange={(e) => setBankAccountForm({ ...bankAccountForm, accountNumber: e.target.value })}
              className={ADMIN_INPUT}
            />
          </div>
          <div>
            <label className={ADMIN_LABEL}>Account Name</label>
            <input
              type="text"
              required
              value={bankAccountForm.accountName}
              onChange={(e) => setBankAccountForm({ ...bankAccountForm, accountName: e.target.value })}
              className={ADMIN_INPUT}
            />
          </div>
          <div>
            <label className={ADMIN_LABEL}>Notes (Optional)</label>
            <input
              type="text"
              value={bankAccountForm.notes}
              onChange={(e) => setBankAccountForm({ ...bankAccountForm, notes: e.target.value })}
              className={ADMIN_INPUT}
            />
          </div>
          {editingBankAccount && (
            <label className="flex items-center gap-2 text-xs text-white/80 cursor-pointer">
              <input
                type="checkbox"
                checked={bankAccountForm.isActive}
                onChange={(e) => setBankAccountForm({ ...bankAccountForm, isActive: e.target.checked })}
                className="accent-[#84CC3D]"
              />
              <span>Active (visible to students)</span>
            </label>
          )}
        </form>
      </AdminModal>

      {/* ── Receipt Lightbox ── */}
      <AdminModal
        isOpen={!!previewImage}
        onClose={() => setPreviewImage(null)}
        title="Receipt Preview"
        size="lg"
      >
        {previewImage && (
          <Image
            unoptimized
            src={previewImage}
            alt="Receipt full view"
            width={900}
            height={700}
            className="w-full h-auto object-contain bg-[#0B0B0E]"
          />
        )}
      </AdminModal>

      {/* ── Sync Event Modal ── */}
      <AdminModal
        isOpen={showSyncModal && !!selectedPayment}
        onClose={() => setShowSyncModal(false)}
        kicker="EVENT SYNC"
        title="Sync Paid Students to Event"
        accentColor="#3EA898"
        size="sm"
        footer={
          <button
            type="button"
            disabled={!syncEventId || syncingEvent}
            onClick={async () => {
              if (!selectedPayment) return;
              try {
                setSyncingEvent(true);
                const token = await getAccessToken();
                const res = await fetch(getApiUrl(`/api/v1/payments/${selectedPayment._id}/sync-event`), {
                  method: "POST",
                  headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
                  body: JSON.stringify({ eventId: syncEventId }),
                });
                if (!res.ok) await throwApiError(res, "sync event");
                const data = await res.json();
                toast.success(data.message);
                setShowSyncModal(false);
              } catch (err) {
                toast.error(getErrorMessage(err, "Failed to sync to event"));
              } finally {
                setSyncingEvent(false);
              }
            }}
            className={`${TACTILE_LIME} px-5 py-2 font-mono text-[10.5px] font-bold uppercase cursor-pointer disabled:opacity-50`}
          >
            {syncingEvent ? "Syncing..." : "Sync Now"}
          </button>
        }
      >
        <div className="space-y-3">
          <p className="text-xs text-white/65">
            Auto-register all {paidStudents.length} paid students to an upcoming event.
          </p>
          <select
            value={syncEventId}
            onChange={(e) => setSyncEventId(e.target.value)}
            className={ADMIN_SELECT}
          >
            <option value="">Select upcoming event</option>
            {eventsList.map((ev) => (
              <option key={ev._id} value={ev._id}>{ev.title}</option>
            ))}
          </select>
        </div>
      </AdminModal>

      {/* ── Confirm Modals ── */}
      <AdminConfirmModal
        isOpen={!!paymentDeleteTarget}
        onClose={() => !deletingPayment && setPaymentDeleteTarget(null)}
        onConfirm={confirmDeletePayment}
        title="Delete Payment Due"
        message={`Delete "${paymentDeleteTarget?.title || ""}"? This cannot be undone.`}
        confirmLabel="Delete"
        variant="danger"
        isLoading={deletingPayment}
      />

      <AdminConfirmModal
        isOpen={!!bankAcctDeleteId}
        onClose={() => !deletingBankAcct && setBankAcctDeleteId(null)}
        onConfirm={confirmDeleteBankAccount}
        title="Delete Bank Account"
        message="Remove this receiving bank account from student transfer options?"
        confirmLabel="Delete"
        variant="danger"
        isLoading={deletingBankAcct}
      />

      <AdminConfirmModal
        isOpen={!!txnActionConfirm}
        onClose={() => !txnActionLoading && setTxnActionConfirm(null)}
        onConfirm={confirmTransactionAction}
        title={txnActionConfirm === "refund" ? "Process Gateway Refund" : "Reverse Transaction Locally"}
        message={
          txnActionConfirm === "refund"
            ? "Trigger a full refund through the payment gateway and mark this record failed? This cannot be undone."
            : "Mark this transaction reversed locally without issuing an external gateway refund?"
        }
        confirmLabel={txnActionConfirm === "refund" ? "Process Refund" : "Reverse Locally"}
        variant="danger"
        isLoading={txnActionLoading}
      />

      {showTicketConfig && selectedPayment && (
        <TicketConfigModal
          paymentId={selectedPayment._id}
          paymentTitle={selectedPayment.title || "Payment"}
          paidCount={paidStudents.length}
          existingConfig={selectedPayment.ticketConfig}
          onClose={() => setShowTicketConfig(false)}
          onConfigSaved={() => {
            void mutate(getApiUrl("/api/v1/payments/"));
          }}
        />
      )}

      <PaymentCheckInModal
        isOpen={showCheckInModal}
        onClose={() => setShowCheckInModal(false)}
        paymentId={selectedPayment?._id}
        paymentTitle={selectedPayment?.title}
        onCheckInSuccess={() => {}}
      />
    </div>
  );
}

const ProtectedAdminPaymentsPage = withAuth(AdminPaymentsPage, {
  anyPermission: [
    "payment:view_all",
    "payment:create",
    "payment:edit",
    "payment:delete",
    "payment:approve",
    "bank_transfer:manage_accounts",
    "bank_transfer:review",
  ],
});

export default function AdminPaymentsPageWrapper() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[420px] bg-[#121215] border border-white/[0.1] flex flex-col items-center justify-center gap-4">
          <GearSpinner size={48} tone="light" accentColor="#8E74D1" label="Loading payments" />
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/45">
            Loading payments console
          </span>
        </div>
      }
    >
      <ProtectedAdminPaymentsPage />
    </Suspense>
  );
}
