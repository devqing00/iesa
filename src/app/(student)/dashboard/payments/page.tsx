"use client";

import { useState, useEffect, useRef, Suspense } from "react";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { useSearchParams, useRouter } from "next/navigation";
import { getApiUrl, listBankAccounts, submitTransferProof, getMyTransfers, checkTransactionReference, NIGERIAN_BANKS, TRANSFER_STATUS_STYLES } from "@/lib/api";
import type { BankAccount, BankTransfer } from "@/lib/api";
import { processReceiptFile } from "@/lib/utils/receipt-processor";
import FullScreenLoader from "@/components/ui/FullScreenLoader";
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
import { toast } from "sonner";

/* ─── Types ─── */
interface Payment {
  id: string;
  _id?: string;
  title: string;
  description: string;
  amount: number;
  deadline: string;
  category: string;
  sessionId: string;
  sessionName?: string;
  isBasicDues?: boolean;
  hasPaid: boolean;
  transactionId?: string;
}

interface PaymentSessionOption {
  id: string;
  name: string;
  isActive: boolean;
  isHistorical?: boolean;
  totalCount: number;
  unpaidCount: number;
  basicDues?: {
    id: string;
    title: string;
    amount: number;
    hasPaid: boolean;
    pendingTransfer: boolean;
    deadline: string | null;
  } | null;
}

interface OnlineTransaction {
  _id: string;
  reference: string;
  amount: number;
  status: string;
  createdAt: string;
  paidAt?: string;
  channel?: string;
  paymentTitle?: string;
  sessionName?: string;
}

export default function PaymentsPage() {
  return (
    <Suspense fallback={<FullScreenLoader size="md" label="Loading payments..." />}>
      <PaymentsContent />
    </Suspense>
  );
}

function PaymentsContent() {
  const { user, getAccessToken } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [payments, setPayments] = useState<Payment[]>([]);
  const [sessionOptions, setSessionOptions] = useState<PaymentSessionOption[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string>("");
  const [activeSessionId, setActiveSessionId] = useState<string>("");
  const [transactions, setTransactions] = useState<OnlineTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [downloadingReceipt, setDownloadingReceipt] = useState<string | null>(null);
  const [resendingReceipt, setResendingReceipt] = useState<string | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Bank transfer state
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [myTransfers, setMyTransfers] = useState<BankTransfer[]>([]);
  const [showTransferModal, setShowTransferModal] = useState<Payment | null>(null);
  const [transferSubmitting, setTransferSubmitting] = useState(false);
  const [transferForm, setTransferForm] = useState({
    bankAccountId: "",
    senderName: "",
    senderBank: "",
    transactionReference: "",
    transferDate: new Date().toISOString().split("T")[0],
    narration: "",
  });
  const [receiptImage, setReceiptImage] = useState<File | null>(null);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null);
  const [receiptIsPdf, setReceiptIsPdf] = useState(false);
  const [receiptFileSize, setReceiptFileSize] = useState<string | null>(null);
  const [receiptProcessing, setReceiptProcessing] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  // Platform settings
  const [onlinePaymentEnabled, setOnlinePaymentEnabled] = useState(true);
  // Reference duplicate check
  const [checkingRef, setCheckingRef] = useState(false);
  const [refExistsError, setRefExistsError] = useState("");
  // Confirmation modal for bank transfer
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  // Payment verification state — shown while checking with Paystack after redirect
  const [verifying, setVerifying] = useState(false);
  // Prevents double-fetch when verifyPayment clears the URL via router.replace
  const skipFetch = useRef(false);
  const [copiedAccountNo, setCopiedAccountNo] = useState(false);
  // Active Tab
  const [activeTab, setActiveTab] = useState<"pending" | "history">("pending");
  const [historyTab, setHistoryTab] = useState<"transfers" | "online" | null>(null);
  const effectiveHistoryTab: "transfers" | "online" =
    historyTab ?? (myTransfers.length > 0 ? "transfers" : transactions.length > 0 ? "online" : "transfers");

  useEffect(() => {
    const tabParam = searchParams.get("tab");
    if (tabParam === "pending" || tabParam === "history") {
      setActiveTab(tabParam);
    }
  }, [searchParams]);

  /* ─── Reset on bfcache restore (user pressed browser back from Paystack) ─── */
  useEffect(() => {
    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        // Page restored from bfcache — clear stale processing state
        setProcessingId(null);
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

  /* ─── Data Fetching ─── */
  useEffect(() => {
    if (!user) return; // wait for auth to initialise after full-page redirect
    const reference = searchParams.get("reference");
    if (reference) {
      verifyPayment(reference);
    } else {
      // User returned without a reference (e.g. cancelled Paystack page) — reset loading state
      setProcessingId(null);
      if (skipFetch.current) {
        // verifyPayment already refreshed data; skip this duplicate effect run
        skipFetch.current = false;
        return;
      }
      fetchPayments();
      fetchTransactions();
      fetchBankAccounts();
      fetchMyTransfers();
      fetchPlatformSettings();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, searchParams]);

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

  const fetchPayments = async (overrideSessionId?: string) => {
    try {
      setLoading(true);
      const token = await getAccessToken();
      let targetSessionId = overrideSessionId ?? selectedSessionId;
      let isPastSession = false;

      if (!targetSessionId || sessionOptions.length === 0) {
        const sessListRes = await fetch(getApiUrl("/api/v1/payments/sessions"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (sessListRes.ok) {
          const sessData = await sessListRes.json();
          const opts: PaymentSessionOption[] = sessData.sessions || [];
          setSessionOptions(opts);
          const defActive = sessData.activeSessionId || opts.find((o) => o.isActive)?.id || opts[0]?.id || "";
          setActiveSessionId(defActive);
          if (!targetSessionId) targetSessionId = defActive;
          const chosen = opts.find((o) => o.id === targetSessionId);
          isPastSession = Boolean(chosen && !chosen.isActive);
        } else {
          const sessionRes = await fetch(getApiUrl("/api/v1/sessions/active"), {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (!sessionRes.ok) throw new Error("Failed to fetch session");
          const session = await sessionRes.json();
          targetSessionId = session.id || session._id;
          setActiveSessionId(targetSessionId);
        }
      } else {
        const chosen = sessionOptions.find((o) => o.id === targetSessionId);
        isPastSession = Boolean(chosen && !chosen.isActive);
      }

      if (targetSessionId) setSelectedSessionId(targetSessionId);

      const query = new URLSearchParams();
      if (targetSessionId) query.set("session_id", targetSessionId);
      if (isPastSession) query.set("basic_dues_only", "true");

      const res = await fetch(getApiUrl(`/api/v1/payments/?${query.toString()}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Failed to fetch payments");
      const payData = await res.json();
      setPayments(payData.items ?? payData);
    } catch {
      setFetchError("Failed to load payments. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleSelectSession = (sessionId: string) => {
    if (sessionId === selectedSessionId) return;
    setSelectedSessionId(sessionId);
    setFetchError(null);
    void fetchPayments(sessionId);
  };

  const fetchTransactions = async () => {
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/paystack/transactions"), { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error("Failed to fetch transactions");
      setTransactions(await res.json());
    } catch (error) {
    }
  };

  const fetchBankAccounts = async () => {
    try {
      const accounts = await listBankAccounts(true);
      setBankAccounts(accounts);
    } catch (error) {
    }
  };

  const fetchMyTransfers = async () => {
    try {
      const transfers = await getMyTransfers();
      setMyTransfers(transfers);
    } catch (error) {
    }
  };

  const initiatePayment = async (payment: Payment) => {
    if (processingId) return;
    setProcessingId(payment.id || payment._id || "");
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/paystack/initialize"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ amount: payment.amount, paymentId: payment.id || payment._id }),
      });
      if (!res.ok) { const error = await res.json(); throw new Error(error.detail || "Failed to initialize payment"); }
      const data = await res.json();
      // Redirect to Paystack payment page (same approach as events page)
      if (data.authorizationUrl) {
        window.location.href = data.authorizationUrl;
      } else {
        throw new Error("No payment URL returned");
      }
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : "Failed to initiate payment";
      toast.error("Payment Error", { description: errorMessage });
      setProcessingId(null);
    }
  };

  const verifyPayment = async (reference: string) => {
    setVerifying(true);
    try {
      const token = await getAccessToken();
      const endpoint = reference.includes("-BCH-")
        ? `/api/v1/bachs/verify/${reference}`
        : `/api/v1/paystack/verify/${reference}`;
      const res = await fetch(getApiUrl(endpoint), { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error("Failed to verify payment");
      const data = await res.json();
      if (data.status === "success" || data.status === "verified") {
        toast.success("Payment Verified", { description: "Your payment has been verified successfully!" });
      } else if (data.status === "failed") {
        toast.error("Payment Declined", { description: "Your payment was declined. Please try again or use a different payment method." });
      } else if (data.status === "abandoned") {
        toast.warning("Payment Cancelled", { description: "You cancelled the payment. No charges were made." });
      } else {
        toast.warning("Payment Pending", { description: `Your payment is being processed. Please check back shortly.` });
      }
    } catch (error) {
      toast.error("Verification Failed", { description: "Could not verify your payment. Please check your payment history or contact support." });
    } finally {
      // Tell the useEffect not to re-fetch when router.replace fires
      skipFetch.current = true;
      router.replace("/dashboard/payments");
      setVerifying(false);
      setProcessingId(null);
      // Refresh ALL data regardless of outcome (page re-mounts fresh after redirect)
      fetchPayments();
      fetchTransactions();
      fetchBankAccounts();
      fetchMyTransfers();
      fetchPlatformSettings();
    }
  };

  const downloadReceipt = async (reference: string) => {
    setDownloadingReceipt(reference);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/paystack/receipt/pdf?reference=${encodeURIComponent(reference)}`), { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) {
        const error = await res.json().catch(() => ({ detail: "Download failed" }));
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
      toast.success("Download Complete", { description: "Receipt downloaded successfully" });
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : "Failed to download receipt";
      toast.error("Download Failed", { description: errorMessage });
    } finally {
      setDownloadingReceipt(null);
    }
  };

  const resendReceipt = async (reference: string) => {
    setResendingReceipt(reference);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/paystack/receipt/resend?reference=${encodeURIComponent(reference)}`), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const error = await res.json().catch(() => ({ detail: "Failed to resend" }));
        throw new Error(error.detail || "Failed to resend receipt");
      }
      toast.success("Receipt sent to your email!");
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : "Failed to resend receipt";
      toast.error(errorMessage);
    } finally {
      setResendingReceipt(null);
    }
  };

  // ─── Bank Transfer Submission ────────────────────────────────
  const openTransferModal = (payment: Payment) => {
    setTransferForm({
      bankAccountId: bankAccounts[0]?._id || "",
      senderName: user ? `${user.firstName} ${user.lastName}`.trim() : "",
      senderBank: "",
      transactionReference: "",
      transferDate: new Date().toISOString().split("T")[0],
      narration: "",
    });
    setRefExistsError("");
    setShowConfirmModal(false);
    setShowTransferModal(payment);
  };

  const handleReferenceBlur = async () => {
    const ref = transferForm.transactionReference.trim();
    if (!ref) return;
    setCheckingRef(true);
    setRefExistsError("");
    try {
      const result = await checkTransactionReference(ref);
      if (result.exists) {
        setRefExistsError("This reference has already been used for a previous submission. Please check and enter the correct reference.");
      }
    } catch {
      // non-critical — backend will catch it on submit anyway
    } finally {
      setCheckingRef(false);
    }
  };

  const handleTransferSubmit = () => {
    if (!showTransferModal || transferSubmitting) return;
    if (!transferForm.bankAccountId) {
      toast.error("Account Required", { description: "Please select a destination bank account." });
      return;
    }
    if (!transferForm.senderName || !transferForm.senderBank || !transferForm.transferDate) {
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
    setShowConfirmModal(true);
  };

  const doConfirmedTransferSubmit = async () => {
    if (!showTransferModal || transferSubmitting) return;
    if (!receiptImage) {
      toast.error("Receipt Required", { description: "Please upload your receipt screenshot before submitting." });
      return;
    }
    if (!transferForm.bankAccountId) {
      toast.error("Account Required", { description: "Please select a destination bank account." });
      return;
    }
    const payment = showTransferModal;
    const paymentId = payment.id || payment._id || "";
    if (!paymentId) {
      toast.error("Error", { description: "Could not identify the payment. Please refresh and try again." });
      return;
    }
    setShowConfirmModal(false);
    setTransferSubmitting(true);
    try {
      const result = await submitTransferProof({
        paymentId,
        bankAccountId: transferForm.bankAccountId,
        amount: payment.amount,
        senderName: transferForm.senderName,
        senderBank: transferForm.senderBank,
        transactionReference: transferForm.transactionReference.trim() || undefined,
        transferDate: transferForm.transferDate,
        narration: transferForm.narration || undefined,
      });

      // Upload receipt image (mandatory)
      if (!result._id) {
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
        // Roll back orphaned transfer so user is not stuck in pending without receipt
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
      setShowTransferModal(null);
      fetchMyTransfers();
    } catch (error: unknown) {
      let msg = "Failed to submit transfer proof";
      if (error instanceof Error) {
        msg = error.message;
      } else if (typeof error === "object" && error !== null && "detail" in error) {
        msg = String((error as { detail: string }).detail);
      }
      toast.error("Submission Failed", { description: msg });
    } finally {
      setTransferSubmitting(false);
    }
  };

  // Check if a payment has a pending bank transfer
  const getPendingTransfer = (paymentId: string) => myTransfers.find(t => t.paymentId === paymentId && t.status === "pending");

  const pendingPayments = payments.filter((p) => !p.hasPaid);
  const paidPayments = payments.filter((p) => p.hasPaid);
  const selectedSession = sessionOptions.find((s) => s.id === selectedSessionId);
  const isViewingPastSession = Boolean(selectedSession && !selectedSession.isActive);
  const activeSessionName =
    selectedSession?.name ||
    sessionOptions.find((s) => s.id === activeSessionId)?.name ||
    "Current Session";

  /* ─── Render ─── */
  const totalPaidAmt = paidPayments.reduce((s, p) => s + p.amount, 0);
  const totalOutstandingAmt = pendingPayments.reduce((s, p) => s + p.amount, 0);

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
                Student Treasury{payments.length > 0 ? ` · ${paidPayments.length}/${payments.length} Settled` : ""}
              </span>

              <TextReveal
                as="h1"
                trigger="onAppear"
                duration={140}
                pause={0}
                delay={0}
                text="Payments & Dues."
                revealColor="#F02B42"
                revealColor2="#FFFFFF"
                beforeColor="rgba(255,255,255,0.14)"
                afterColor="#FFFFFF"
                className="font-display font-normal tracking-[-0.035em] text-4xl sm:text-5xl lg:text-6xl leading-[1.02] text-white"
              />

              <p className="text-sm sm:text-base text-white/65 max-w-lg leading-relaxed">
                {pendingPayments.length > 0 ? (
                  <>
                    <span className="text-[#E0B434] font-semibold">
                      {pendingPayments.length} pending {pendingPayments.length === 1 ? "due" : "dues"}
                    </span>{" "}
                    (₦{totalOutstandingAmt.toLocaleString()}) ready to clear online or via bank transfer.
                  </>
                ) : (
                  "Settle departmental dues, submit transfer proofs, and download receipts."
                )}
              </p>

              {/* Clean labeled segmented view switch */}
              <div className="flex flex-col items-center gap-1.5 pt-4">
                <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-white/45">
                  Switch View
                </span>
                <div
                  role="tablist"
                  aria-label="Payments view"
                  className="inline-flex max-w-full items-stretch border border-white/20 bg-white/[0.04] p-0.5"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "pending"}
                    data-cursor="button"
                    onClick={() => setActiveTab("pending")}
                    className={`px-3.5 sm:px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
                      activeTab === "pending"
                        ? "bg-[#F02B42] text-white"
                        : "text-white/75 hover:text-white hover:bg-white/[0.06]"
                    }`}
                  >
                    Pending Dues ({pendingPayments.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "history"}
                    data-cursor="button"
                    onClick={() => setActiveTab("history")}
                    className={`px-3.5 sm:px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
                      activeTab === "history"
                        ? "bg-[#3EA898] text-[#070707]"
                        : "text-white/75 hover:text-white hover:bg-white/[0.06]"
                    }`}
                  >
                    History ({transactions.length + myTransfers.length})
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Full-width 4-tile IESA signal palette summary strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-[#070707]">
          {[
            { label: "Pending", value: String(pendingPayments.length), bg: "#F02B42", ink: "#FFFFFF" },
            { label: "Settled", value: `₦${totalPaidAmt.toLocaleString()}`, bg: "#84CC3D", ink: "#070707" },
            { label: "Outstanding", value: `₦${totalOutstandingAmt.toLocaleString()}`, bg: "#E0B434", ink: "#070707" },
            { label: "Transactions", value: String(transactions.length + myTransfers.length), bg: "#8E74D1", ink: "#FFFFFF" },
          ].map((tile) => (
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

      {/* ── Architectural Ledger Canvas ── */}
      <section className="relative overflow-x-clip bg-[#F2F2F2]">
        <LinedGrid withTicks />
        <div className="relative z-10 mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-10 py-10 sm:py-14">
          {verifying ? (
            <div className="flex flex-col items-center justify-center py-20">
              <div className="bg-white text-[#070707] border-2 border-[#070707] p-10 max-w-sm text-center space-y-4">
                <GearSpinner size={34} className="text-[#070707] mx-auto" label="Verifying payment" />
                <h3 className="font-display font-bold text-xl text-[#070707]">Verifying Payment</h3>
                <p className="text-sm text-black/60">Confirming transaction reference with the gateway…</p>
              </div>
            </div>
          ) : loading ? (
            <div className="space-y-4">
              {[0, 1, 2].map((n) => (
                <div key={n} className="h-32 bg-white border-2 border-black/15 animate-pulse" />
              ))}
            </div>
          ) : fetchError ? (
            <div className="flex flex-col items-center justify-center py-16">
              <div className="bg-white text-[#070707] border-2 border-[#F02B42] p-8 max-w-md text-center space-y-4">
                <h3 className="font-display font-bold text-[#070707] text-lg">Unable to Load Payments</h3>
                <p className="text-black/60 text-sm">{fetchError}</p>
                <button
                  type="button"
                  onClick={() => { setFetchError(null); fetchPayments(); fetchTransactions(); }}
                  data-cursor="button"
                  className={`${TACTILE_DARK} px-6 py-2.5 text-xs font-bold`}
                >
                  Try Again →
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-10">
              {/* ═══ PENDING DUES ═══ */}
              {activeTab === "pending" && (
                <ScrollFocusReveal maxBlur={4} maxShift={12}>
                  <div className="space-y-5">
                    {/* Academic Session Selector (Active Default + Past Basic Dues) */}
                    {sessionOptions.length > 1 && (
                      <div className="bg-[#0B0B0B] text-white border-2 border-[#070707] p-4 sm:p-5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#E0B434]">
                              Academic Session
                            </span>
                            <p className="text-xs text-white/60 mt-0.5">
                              Current session is selected by default. Pick a past session to clear unpaid Basic Dues.
                            </p>
                          </div>
                          <span className="px-2.5 py-1 border border-white/20 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-white/80">
                            {activeSessionName}{isViewingPastSession ? " · Past Session" : " · Current"}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {sessionOptions.map((sess) => {
                            const isSelected = sess.id === selectedSessionId;
                            const pastPaid = !sess.isActive && sess.basicDues?.hasPaid;
                            const pastPending = !sess.isActive && sess.basicDues?.pendingTransfer;
                            return (
                              <button
                                key={sess.id}
                                type="button"
                                onClick={() => handleSelectSession(sess.id)}
                                className={`inline-flex items-center gap-2 px-3.5 py-2 border font-mono text-[11px] font-bold uppercase tracking-[0.08em] transition-colors cursor-pointer ${
                                  isSelected
                                    ? "bg-white text-[#070707] border-white"
                                    : "bg-white/[0.04] text-white/75 border-white/20 hover:border-white hover:text-white"
                                }`}
                              >
                                <span>{sess.name}</span>
                                {sess.isActive ? (
                                  <span
                                    className={`px-1.5 py-0.5 text-[9px] font-bold leading-none ${
                                      isSelected ? "bg-[#F02B42] text-white" : "bg-[#F02B42]/25 text-[#FF8594]"
                                    }`}
                                  >
                                    NOW
                                  </span>
                                ) : pastPaid ? (
                                  <span
                                    className={`px-1.5 py-0.5 text-[9px] font-bold leading-none ${
                                      isSelected ? "bg-[#84CC3D] text-[#070707]" : "bg-[#84CC3D]/25 text-[#B4EC77]"
                                    }`}
                                  >
                                    PAID
                                  </span>
                                ) : pastPending ? (
                                  <span
                                    className={`px-1.5 py-0.5 text-[9px] font-bold leading-none ${
                                      isSelected ? "bg-[#E0B434] text-[#070707]" : "bg-[#E0B434]/25 text-[#F6D570]"
                                    }`}
                                  >
                                    REVIEW
                                  </span>
                                ) : (
                                  <span
                                    className={`px-1.5 py-0.5 text-[9px] font-bold leading-none ${
                                      isSelected ? "bg-[#070707] text-white" : "bg-white/10 text-white/60"
                                    }`}
                                  >
                                    DUE
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {isViewingPastSession && (
                      <div className="bg-[#FBF6E6] border-2 border-[#070707] border-l-4 border-l-[#E0B434] px-4 py-3 text-xs text-[#070707]">
                        <strong>Past Session Basic Dues ({activeSessionName}):</strong>{" "}
                        Only Basic Dues are shown for previous sessions. Every verified receipt is stamped specifically for the{" "}
                        <strong>{activeSessionName}</strong> academic session.
                      </div>
                    )}

                    <div className="flex items-center justify-between border-b border-black/15 pb-3.5">
                      <div>
                        <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#F02B42]">
                          {isViewingPastSession ? `Past Session · ${activeSessionName}` : `Current Session · ${activeSessionName}`}
                        </span>
                        <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#070707] mt-0.5">
                          Pending Dues ({pendingPayments.length})
                        </h2>
                      </div>
                    </div>

                    {pendingPayments.length === 0 ? (
                      <div className="bg-[#0B0B0B] text-white border-2 border-[#070707] border-t-4 border-t-[#84CC3D] p-10 sm:p-12 text-center space-y-2.5">
                        <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#84CC3D]">Ledger Balanced</span>
                        <p className="font-display font-bold text-2xl text-white">All Caught Up</p>
                        <p className="text-sm text-white/60">
                          {isViewingPastSession
                            ? `No unpaid Basic Dues for the ${activeSessionName} session.`
                            : "No pending departmental dues for this session."}
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-5">
                        {pendingPayments.map((payment, i) => {
                          const pending = getPendingTransfer(payment.id || payment._id || "");
                          return (
                            <StaggerReveal key={payment.id || payment._id} index={i}>
                              <div
                                className={`bg-white text-[#070707] border-2 border-[#070707] border-t-4 p-5 sm:p-7 space-y-5 ${
                                  pending ? "border-t-[#E0B434]" : "border-t-[#F02B42]"
                                }`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 pb-3">
                                  <div className="flex items-center gap-2.5">
                                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-black/50">
                                      #{String(i + 1).padStart(2, "0")} · {payment.category}
                                    </span>
                                    <span className="px-2 py-0.5 bg-[#070707] text-white font-mono text-[9px] font-bold uppercase tracking-wider">
                                      {payment.sessionName || activeSessionName}
                                    </span>
                                    <span
                                      className={`px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider ${
                                        pending ? "bg-[#E0B434] text-[#070707]" : "bg-[#F02B42] text-white"
                                      }`}
                                    >
                                      {pending ? "Under Review" : "Due"}
                                    </span>
                                  </div>
                                  <span className="font-mono text-[11px] font-bold text-[#F02B42] uppercase">
                                    Due {new Date(payment.deadline).toLocaleDateString()}
                                  </span>
                                </div>

                                <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
                                  <div className="space-y-1.5 max-w-2xl">
                                    <h3 className="font-display font-bold text-xl sm:text-2xl text-[#070707]">{payment.title}</h3>
                                    <p className="text-sm text-black/65 leading-relaxed">{payment.description}</p>
                                  </div>

                                  <div className="flex flex-col md:items-end gap-3 shrink-0">
                                    <p className="font-display font-bold text-3xl text-[#070707]">
                                      ₦{payment.amount.toLocaleString()}
                                    </p>

                                    {pending ? (
                                      <span className="px-4 py-2 bg-[#FBF6E6] border border-[#E0B434] font-mono text-[11px] font-bold uppercase tracking-wider text-[#6E5409]">
                                        Transfer Under Review
                                      </span>
                                    ) : (
                                      <div className="flex flex-wrap items-center gap-2.5">
                                        {onlinePaymentEnabled ? (
                                          <button
                                            type="button"
                                            onClick={() => initiatePayment(payment)}
                                            disabled={!!processingId}
                                            data-cursor="button"
                                            className={`${TACTILE_CRIMSON} px-5 py-2.5 text-xs font-bold gap-2 disabled:opacity-50`}
                                          >
                                            {processingId === (payment.id || payment._id) ? (
                                              <>
                                                <GearSpinner size={14} className="text-white" label="Processing" />
                                                <span>Processing...</span>
                                              </>
                                            ) : (
                                              <span>Pay Online →</span>
                                            )}
                                          </button>
                                        ) : (
                                          <span
                                            title="Online payments are currently disabled by admin"
                                            className="px-4 py-2.5 bg-black/[0.06] text-black/40 border border-black/15 font-mono text-[11px] font-bold uppercase cursor-not-allowed"
                                          >
                                            Online Disabled
                                          </span>
                                        )}
                                        {bankAccounts.length > 0 && (
                                          <button
                                            type="button"
                                            onClick={() => openTransferModal(payment)}
                                            data-cursor="button"
                                            className={`${TACTILE_DARK} px-5 py-2.5 text-xs font-bold`}
                                          >
                                            Bank Transfer
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </StaggerReveal>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </ScrollFocusReveal>
              )}

              {/* ═══ PAYMENT HISTORY ═══ */}
              {activeTab === "history" && (
                <ScrollFocusReveal maxBlur={4} maxShift={12}>
                  <div className="space-y-8">
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-black/15 pb-3.5">
                      <div>
                        <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#3EA898]">Verified Archive</span>
                        <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#070707] mt-0.5">
                          Payment History ({transactions.length + myTransfers.length})
                        </h2>
                      </div>

                      {(myTransfers.length > 0 || transactions.length > 0) && (
                        <div className="grid grid-cols-2 sm:inline-flex items-stretch border-2 border-[#070707] bg-white w-full sm:w-auto" role="tablist" aria-label="Payment history type">
                          <button
                            type="button"
                            role="tab"
                            aria-selected={effectiveHistoryTab === "transfers"}
                            onClick={() => setHistoryTab("transfers")}
                            data-cursor="button"
                            className={`px-3 sm:px-3.5 py-2.5 sm:py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] sm:tracking-[0.12em] transition-colors text-center truncate ${
                              effectiveHistoryTab === "transfers"
                                ? "bg-[#3EA898] text-[#070707]"
                                : "text-black/65 hover:bg-black/5 hover:text-[#070707]"
                            }`}
                          >
                            Bank Transfers ({myTransfers.length})
                          </button>
                          <button
                            type="button"
                            role="tab"
                            aria-selected={effectiveHistoryTab === "online"}
                            onClick={() => setHistoryTab("online")}
                            data-cursor="button"
                            className={`px-3 sm:px-3.5 py-2.5 sm:py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] sm:tracking-[0.12em] border-l-2 border-[#070707] transition-colors text-center truncate ${
                              effectiveHistoryTab === "online"
                                ? "bg-[#8E74D1] text-white"
                                : "text-black/65 hover:bg-black/5 hover:text-[#070707]"
                            }`}
                          >
                            Online ({transactions.length})
                          </button>
                        </div>
                      )}
                    </div>

                    {effectiveHistoryTab === "transfers" && (
                      myTransfers.length > 0 ? (
                        <div className="grid grid-cols-1 gap-4">
                          {myTransfers.map((transfer) => {
                            const sCfg = TRANSFER_STATUS_STYLES[transfer.status];
                            return (
                              <div
                                key={transfer._id}
                                className="bg-white text-[#070707] border-2 border-[#070707] border-t-4 border-t-[#3EA898] p-5 sm:p-6 space-y-4"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 pb-3">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="px-2 py-0.5 bg-[#0B0B0B] text-white font-mono text-[9px] font-bold uppercase tracking-wider">
                                      Bank Transfer
                                    </span>
                                    {transfer.sessionName && (
                                      <span className="px-2 py-0.5 border border-[#070707] text-[#070707] font-mono text-[9px] font-bold uppercase tracking-wider">
                                        {transfer.sessionName}
                                      </span>
                                    )}
                                    <span className={`px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${sCfg.bg} ${sCfg.text}`}>
                                      {sCfg.label}
                                    </span>
                                  </div>
                                  <span className="font-mono text-[11px] text-black/50">
                                    {new Date(transfer.createdAt).toLocaleDateString()}
                                  </span>
                                </div>

                                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                                  <div className="space-y-1 min-w-0">
                                    <h4 className="font-display font-bold text-lg text-[#070707] break-words">{transfer.paymentTitle}</h4>
                                    <p className="font-mono text-[11px] text-black/55 break-words">
                                      Ref: <span className="break-all">{transfer.transactionReference}</span> · {transfer.senderName} ({transfer.senderBank})
                                    </p>
                                    <p className="font-mono text-[11px] text-black/55 break-words">
                                      To: {transfer.bankAccountBank} · {transfer.bankAccountNumber}
                                    </p>
                                    {transfer.adminNote && (
                                      <p className={`text-xs font-medium mt-1 break-words ${transfer.status === "rejected" ? "text-[#F02B42]" : "text-[#15574D]"}`}>
                                        Admin note: {transfer.adminNote}
                                      </p>
                                    )}
                                  </div>

                                  <div className="flex flex-col md:items-end gap-2.5 shrink-0">
                                    <p className="font-display font-bold text-2xl text-[#070707]">₦{transfer.amount.toLocaleString()}</p>
                                    {transfer.status === "approved" && (
                                      <div className="flex flex-wrap gap-2">
                                        <Link
                                          href={`/dashboard/receipt?ref=${encodeURIComponent(transfer.transactionReference)}`}
                                          data-cursor="button"
                                          className={`${TACTILE_LIGHT} px-4 py-2 text-xs font-bold`}
                                        >
                                          View
                                        </Link>
                                        <button
                                          type="button"
                                          onClick={() => downloadReceipt(transfer.transactionReference)}
                                          disabled={downloadingReceipt === transfer.transactionReference}
                                          data-cursor="button"
                                          className={`${TACTILE_DARK} px-4 py-2 text-xs font-bold gap-2 disabled:opacity-50`}
                                        >
                                          {downloadingReceipt === transfer.transactionReference ? (
                                            <GearSpinner size={14} className="text-white" label="Downloading PDF" />
                                          ) : null}
                                          <span>{downloadingReceipt === transfer.transactionReference ? "..." : "PDF Receipt"}</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => resendReceipt(transfer.transactionReference)}
                                          disabled={resendingReceipt === transfer.transactionReference}
                                          data-cursor="button"
                                          className={`${TACTILE_LIGHT} px-4 py-2 text-xs font-bold disabled:opacity-50`}
                                        >
                                          {resendingReceipt === transfer.transactionReference ? "..." : "Email"}
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : transactions.length > 0 ? (
                        <div className="bg-[#0B0B0B] text-white border-2 border-[#070707] p-10 text-center space-y-2">
                          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#3EA898]">No Transfers</span>
                          <p className="font-display font-bold text-xl text-white">No Bank Transfers Yet</p>
                          <p className="text-sm text-white/60">Submitted bank transfer proofs will appear here.</p>
                        </div>
                      ) : null
                    )}

                    {effectiveHistoryTab === "online" && (
                      transactions.length > 0 ? (
                        <div className="grid grid-cols-1 gap-4">
                          {transactions.map((txn, i) => (
                            <div
                              key={txn._id}
                              className="bg-white text-[#070707] border-2 border-[#070707] border-t-4 border-t-[#8E74D1] p-5 sm:p-6 space-y-4"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 pb-3">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-mono text-[10px] font-bold text-black/45">
                                    #{String(i + 1).padStart(2, "0")}
                                  </span>
                                  {txn.sessionName && (
                                    <span className="px-2 py-0.5 border border-[#070707] text-[#070707] font-mono text-[9px] font-bold uppercase tracking-wider">
                                      {txn.sessionName}
                                    </span>
                                  )}
                                  <span
                                    className={`px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                                      txn.status === "success"
                                        ? "bg-[#84CC3D] text-[#070707]"
                                        : txn.status === "pending"
                                          ? "bg-[#E0B434] text-[#070707]"
                                          : "bg-[#F02B42] text-white"
                                    }`}
                                  >
                                    {txn.status}
                                  </span>
                                </div>
                                {txn.channel && (
                                  <span className="font-mono text-[10px] uppercase text-black/50">via {txn.channel}</span>
                                )}
                              </div>

                              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                                <div className="space-y-1 min-w-0">
                                  <h4 className="font-display font-bold text-lg text-[#070707] break-words">
                                    {txn.paymentTitle || `Ref: ${txn.reference}`}
                                  </h4>
                                  <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-black/55">
                                    <span className="break-all">Ref: {txn.reference}</span>
                                    <span>Created: {new Date(txn.createdAt).toLocaleString()}</span>
                                    {txn.paidAt && <span>Paid: {new Date(txn.paidAt).toLocaleString()}</span>}
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-3 shrink-0">
                                  <p className="font-display font-bold text-2xl text-[#070707]">₦{txn.amount.toLocaleString()}</p>
                                  {(txn.status === "success" || txn.status === "verified") && (
                                    <div className="flex flex-wrap gap-2">
                                      <Link
                                        href={`/dashboard/receipt?ref=${encodeURIComponent(txn.reference)}`}
                                        data-cursor="button"
                                        className={`${TACTILE_LIGHT} px-4 py-2 text-xs font-bold`}
                                      >
                                        View
                                      </Link>
                                      <button
                                        type="button"
                                        onClick={() => downloadReceipt(txn.reference)}
                                        disabled={downloadingReceipt === txn.reference}
                                        data-cursor="button"
                                        className={`${TACTILE_DARK} px-4 py-2 text-xs font-bold gap-2 disabled:opacity-50`}
                                      >
                                        {downloadingReceipt === txn.reference ? (
                                          <GearSpinner size={14} className="text-white" label="Downloading PDF" />
                                        ) : null}
                                        <span>{downloadingReceipt === txn.reference ? "..." : "PDF Receipt"}</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => resendReceipt(txn.reference)}
                                        disabled={resendingReceipt === txn.reference}
                                        data-cursor="button"
                                        className={`${TACTILE_LIGHT} px-4 py-2 text-xs font-bold disabled:opacity-50`}
                                      >
                                        {resendingReceipt === txn.reference ? "..." : "Email"}
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : myTransfers.length > 0 ? (
                        <div className="bg-[#0B0B0B] text-white border-2 border-[#070707] p-10 text-center space-y-2">
                          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#8E74D1]">No Online Payments</span>
                          <p className="font-display font-bold text-xl text-white">No Online Transactions Yet</p>
                          <p className="text-sm text-white/60">Card and Paystack receipts will appear here.</p>
                        </div>
                      ) : null
                    )}

                    {transactions.length === 0 && myTransfers.length === 0 && (
                      <div className="bg-[#0B0B0B] text-white border-2 border-[#070707] p-10 sm:p-12 text-center space-y-2.5">
                        <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/45">Archive Empty</span>
                        <p className="font-display font-bold text-2xl text-white">No Transactions Yet</p>
                        <p className="text-sm text-white/60">Verified receipts and bank transfers will appear here.</p>
                      </div>
                    )}
                  </div>
                </ScrollFocusReveal>
              )}
            </div>
          )}
        </div>
      </section>

      {/* ═══ BANK TRANSFER MODAL ═══ */}
      <Modal
        isOpen={Boolean(showTransferModal)}
        onClose={() => setShowTransferModal(null)}
        title={showTransferModal ? `Transfer Proof — ₦${showTransferModal.amount.toLocaleString()}` : "Submit Transfer Proof"}
        size="lg"
      >
        {showTransferModal && (
          <div className="space-y-4">
            <p className="text-xs text-black/60 -mt-1 pb-2 border-b border-black/10">
              {showTransferModal.title} · <strong>{showTransferModal.sessionName || activeSessionName}</strong>
            </p>
            {bankAccounts.length === 0 ? (
              <div className="bg-[#FFF1F2] border border-[#F02B42]/40 p-5 text-center">
                <p className="font-bold text-sm text-[#F02B42]">No bank accounts available.</p>
                <p className="text-xs text-black/60 mt-1">Please check back later or contact the admin.</p>
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-black/55">Transfer To (IESA Account)</label>
                  <select
                    title="Select IESA bank account"
                    value={transferForm.bankAccountId}
                    onChange={(e) => setTransferForm({ ...transferForm, bankAccountId: e.target.value })}
                    className="w-full bg-[#FAFAFA] border border-black/25 px-3.5 py-2.5 text-sm text-[#070707] focus:border-[#070707] focus:outline-none transition-colors"
                  >
                    <option value="">Select bank account</option>
                    {bankAccounts.map((acc) => (
                      <option key={acc._id} value={acc._id}>
                        {acc.bankName} — {acc.accountNumber} ({acc.accountName})
                      </option>
                    ))}
                  </select>
                  {transferForm.bankAccountId && (() => {
                    const sel = bankAccounts.find(a => a._id === transferForm.bankAccountId);
                    return sel ? (
                      <div className="bg-[#ECF6F4] border border-[#3EA898]/50 border-l-4 border-l-[#3EA898] p-3.5 flex items-center justify-between gap-3">
                        <div className="space-y-0.5 min-w-0">
                          <p className="font-bold text-sm text-[#070707] truncate">{sel.accountName}</p>
                          <p className="font-mono text-xs text-black/70">{sel.bankName} · {sel.accountNumber}</p>
                          {sel.notes && <p className="text-xs text-black/55 italic">{sel.notes}</p>}
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(sel.accountNumber);
                              setCopiedAccountNo(true);
                              toast.success("Account number copied");
                              setTimeout(() => setCopiedAccountNo(false), 2000);
                            } catch {
                              toast.error("Could not copy account number");
                            }
                          }}
                          className="shrink-0 px-3 py-1.5 border border-[#070707] bg-white hover:bg-[#070707] hover:text-white font-mono text-[10px] font-bold uppercase tracking-[0.1em] transition-colors cursor-pointer"
                        >
                          {copiedAccountNo ? "Copied" : "Copy No."}
                        </button>
                      </div>
                    ) : null;
                  })()}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-black/55">Sender Name</label>
                    <input
                      type="text"
                      value={transferForm.senderName}
                      onChange={(e) => setTransferForm({ ...transferForm, senderName: e.target.value })}
                      placeholder="Name on bank account"
                      className="w-full bg-[#FAFAFA] border border-black/25 px-3.5 py-2.5 text-sm text-[#070707] placeholder:text-black/40 focus:border-[#070707] focus:bg-white focus:outline-none transition-colors"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-black/55">Your Bank</label>
                    <select
                      title="Select your bank"
                      value={transferForm.senderBank}
                      onChange={(e) => setTransferForm({ ...transferForm, senderBank: e.target.value })}
                      className="w-full bg-[#FAFAFA] border border-black/25 px-3.5 py-2.5 text-sm text-[#070707] focus:border-[#070707] focus:outline-none transition-colors"
                    >
                      <option value="">Select your bank</option>
                      {NIGERIAN_BANKS.map((bank) => (
                        <option key={bank} value={bank}>{bank}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-black/55">Reference <span className="text-black/35 font-normal">(optional)</span></label>
                    <div className="relative">
                      <input
                        type="text"
                        value={transferForm.transactionReference}
                        onChange={(e) => { setTransferForm({ ...transferForm, transactionReference: e.target.value }); setRefExistsError(""); }}
                        onBlur={handleReferenceBlur}
                        placeholder="TRF/1234567890"
                        className={`w-full bg-[#FAFAFA] border px-3.5 py-2.5 text-sm text-[#070707] placeholder:text-black/40 focus:outline-none transition-colors ${refExistsError ? "border-[#F02B42]" : "border-black/25 focus:border-[#070707]"}`}
                      />
                      {checkingRef && (
                        <span className="absolute right-3 top-1/2 -translate-y-1/2">
                          <GearSpinner size={12} className="text-black/45" label="Checking reference" />
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-black/55">Transfer Date</label>
                    <input
                      type="date"
                      title="Date of transfer"
                      value={transferForm.transferDate}
                      onChange={(e) => setTransferForm({ ...transferForm, transferDate: e.target.value })}
                      className="w-full bg-[#FAFAFA] border border-black/25 px-3.5 py-2.5 text-sm text-[#070707] focus:border-[#070707] focus:outline-none transition-colors"
                    />
                  </div>
                </div>
                {refExistsError && (
                  <div className="bg-[#FFF1F2] border border-[#F02B42]/40 border-l-4 border-l-[#F02B42] px-3 py-2 text-xs text-[#F02B42]">
                    {refExistsError}
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-black/55">Notes <span className="text-black/35 font-normal">(optional)</span></label>
                  <textarea
                    value={transferForm.narration}
                    onChange={(e) => setTransferForm({ ...transferForm, narration: e.target.value })}
                    placeholder="Any extra detail for verification…"
                    rows={2}
                    className="w-full bg-[#FAFAFA] border border-black/25 px-3.5 py-2.5 text-sm text-[#070707] placeholder:text-black/40 focus:border-[#070707] focus:bg-white focus:outline-none transition-colors resize-none"
                  />
                </div>

                {/* Receipt Upload */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-black/55">
                      Receipt Proof <span className="text-[#F02B42]">(required)</span>
                    </label>
                    <span className="font-mono text-[10px] text-black/45">Image / PDF</span>
                  </div>

                  {receiptProcessing ? (
                    <div className="flex items-center justify-center gap-3 bg-[#FAFAFA] border border-black/20 px-4 py-6">
                      <GearSpinner size={16} className="text-[#070707]" label="Processing receipt" />
                      <span className="font-mono text-xs text-black/65">Processing receipt…</span>
                    </div>
                  ) : receiptImage ? (
                    <div className="space-y-2.5">
                      <div className={`flex items-center gap-3 border px-3.5 py-2.5 ${receiptIsPdf ? "bg-[#FFF1F2] border-[#F02B42]/40" : "bg-[#ECF6F4] border-[#3EA898]/50"}`}>
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-xs text-[#070707] truncate">{receiptImage.name}</p>
                          <p className="font-mono text-[10px] text-black/50">{receiptFileSize || (receiptIsPdf ? "PDF Document" : "Image")}</p>
                        </div>
                        <button
                          type="button"
                          onClick={handleRemoveReceipt}
                          className="px-2 py-1 border border-[#F02B42]/40 text-[#F02B42] font-mono text-[10px] font-bold uppercase hover:bg-[#F02B42] hover:text-white transition-colors"
                        >
                          Remove
                        </button>
                      </div>
                      {receiptPreviewUrl && !receiptIsPdf && (
                        <div className="bg-[#FAFAFA] border border-black/15 p-2">
                          <img src={receiptPreviewUrl} alt="Receipt preview" className="w-full max-h-44 object-contain bg-white" />
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="relative flex items-center justify-between gap-3 bg-[#FAFAFA] border border-dashed border-black/30 px-4 py-4 hover:border-[#070707] transition-colors cursor-pointer">
                      <input
                        type="file"
                        accept="image/*,.heic,.heif,application/pdf,.pdf"
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                        onClick={(e) => { (e.target as HTMLInputElement).value = ""; }}
                        onChange={handleReceiptSelect}
                      />
                      <div className="min-w-0">
                        <span className="font-bold text-xs text-[#070707] block">Upload receipt screenshot or PDF</span>
                        <span className="font-mono text-[10px] text-black/45">JPG, PNG, HEIC, or PDF</span>
                      </div>
                      <span className="px-3 py-1 bg-[#0B0B0B] text-white font-mono text-[10px] font-bold uppercase shrink-0">Browse</span>
                    </div>
                  )}
                  {receiptError && (
                    <p className="text-xs text-[#F02B42] font-medium">{receiptError}</p>
                  )}
                </div>

                <div className="flex flex-col-reverse sm:flex-row gap-3 pt-3 border-t border-black/10">
                  <button
                    type="button"
                    onClick={() => setShowTransferModal(null)}
                    data-cursor="button"
                    className={`flex-1 px-5 py-2.5 text-xs font-bold justify-center ${TACTILE_LIGHT}`}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleTransferSubmit}
                    disabled={transferSubmitting || receiptProcessing || !!refExistsError || !transferForm.bankAccountId || !transferForm.senderName || !transferForm.senderBank || !receiptImage}
                    data-cursor="button"
                    className={`flex-1 px-5 py-2.5 text-xs font-bold justify-center disabled:opacity-45 disabled:cursor-not-allowed ${TACTILE_CRIMSON}`}
                  >
                    {transferSubmitting ? "Submitting..." : receiptProcessing ? "Processing..." : "Review & Submit"}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </Modal>

      {/* ═══ CONFIRM TRANSFER MODAL ═══ */}
      <Modal
        isOpen={Boolean(showConfirmModal && showTransferModal)}
        onClose={() => setShowConfirmModal(false)}
        title="Confirm Submission"
        size="md"
      >
        {showTransferModal && (
          <div className="space-y-4">
            <p className="text-xs text-black/60 -mt-1">Verify your transfer details before sending for review.</p>
            <div className="divide-y divide-black/10 border border-black/15 bg-[#FAFAFA] px-4">
              {[
                { label: "Payment", value: showTransferModal.title },
                { label: "Academic Session", value: showTransferModal.sessionName || activeSessionName },
                { label: "Amount", value: `₦${showTransferModal.amount.toLocaleString()}` },
                { label: "Your Name", value: transferForm.senderName },
                { label: "Your Bank", value: transferForm.senderBank },
                { label: "Reference", value: transferForm.transactionReference || "Not provided" },
                { label: "Receipt", value: receiptImage?.name || "Not attached" },
                { label: "Date", value: new Date(transferForm.transferDate).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) },
                ...(transferForm.narration ? [{ label: "Notes", value: transferForm.narration }] : []),
              ].map(({ label, value }) => (
                <div key={label} className="flex justify-between items-start gap-4 py-2.5">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-black/45 shrink-0">{label}</span>
                  <span className="text-xs font-bold text-[#070707] text-right break-words min-w-0">{value}</span>
                </div>
              ))}
            </div>
            {receiptPreviewUrl && !receiptIsPdf && (
              <div className="bg-[#FAFAFA] border border-black/15 p-2">
                <img src={receiptPreviewUrl} alt="Receipt preview" className="w-full max-h-48 object-contain bg-white" />
              </div>
            )}
            <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2 border-t border-black/10">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                data-cursor="button"
                className={`flex-1 px-5 py-2.5 text-xs font-bold justify-center ${TACTILE_LIGHT}`}
              >
                Go Back
              </button>
              <button
                type="button"
                onClick={doConfirmedTransferSubmit}
                disabled={transferSubmitting}
                data-cursor="button"
                className={`flex-1 px-5 py-2.5 text-xs font-bold justify-center disabled:opacity-45 disabled:cursor-not-allowed ${TACTILE_CRIMSON}`}
              >
                {transferSubmitting ? "Submitting..." : "Yes, Submit"}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
