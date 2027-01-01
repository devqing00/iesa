"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { getApiUrl } from "@/lib/api";
import { GearSpinner } from "@/components/ui/GearSpinner";
import {
  ChevronEyebrow,
  FilmGrainOverlay,
  LinedGrid,
} from "@/components/landing/MotionPrimitives";
import {
  TACTILE_DARK,
  TACTILE_LIGHT,
  TACTILE_TEAL,
} from "@/components/alumni/AlumniPrimitives";

interface ClearanceDue {
  paymentId: string;
  sessionId: string;
  sessionName: string;
  title: string;
  amount: number;
  deadline?: string | null;
  status: "paid" | "pending" | "unpaid";
  transactionReference?: string | null;
  paidAt?: string | null;
  pendingTransferId?: string | null;
}

interface ClearanceReceipt {
  transactionId: string;
  reference: string;
  paymentId: string;
  paymentTitle: string;
  sessionName: string;
  amount: number;
  channel: string;
  category: string;
  paidAt?: string | null;
}

interface ClearanceData {
  isAlumni: boolean;
  outstandingCount: number;
  outstandingTotal: number;
  paidCount: number;
  pendingCount: number;
  dues: ClearanceDue[];
  receipts: ClearanceReceipt[];
}

interface BankAccount {
  _id: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  isActive?: boolean;
  notes?: string;
}

interface PaymentSettings {
  onlinePaymentEnabled: boolean;
  activePaymentGateway: "bachs" | "paystack";
}

function formatNaira(amount: number): string {
  return `₦${Number(amount || 0).toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function AlumniDuesInner() {
  const { user, userProfile, getAccessToken } = useAuth();
  const searchParams = useSearchParams();

  const [data, setData] = useState<ClearanceData | null>(null);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [settings, setSettings] = useState<PaymentSettings>({
    onlinePaymentEnabled: true,
    activePaymentGateway: "bachs",
  });
  const [loading, setLoading] = useState(true);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [downloadingRef, setDownloadingRef] = useState<string | null>(null);

  // Bank transfer modal state
  const [transferDue, setTransferDue] = useState<ClearanceDue | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [senderName, setSenderName] = useState("");
  const [senderBank, setSenderBank] = useState("");
  const [txRef, setTxRef] = useState("");
  const [transferDate, setTransferDate] = useState(
    () => new Date().toISOString().split("T")[0],
  );
  const [narration, setNarration] = useState("");
  const [submittingTransfer, setSubmittingTransfer] = useState(false);

  const loadAll = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const token = await getAccessToken();
      const headers = { Authorization: `Bearer ${token}` };
      const [clearRes, accRes, setRes] = await Promise.all([
        fetch(getApiUrl("/api/v1/payments/alumni/clearance"), { headers }),
        fetch(getApiUrl("/api/v1/bank-transfers/accounts"), { headers }),
        fetch(getApiUrl("/api/v1/settings/"), { headers }),
      ]);
      if (clearRes.ok) {
        setData(await clearRes.json());
      }
      if (accRes.ok) {
        const raw = await accRes.json();
        const active = (Array.isArray(raw) ? raw : []).filter(
          (a: BankAccount) => a.isActive !== false,
        );
        setAccounts(active);
        if (active.length > 0 && !selectedAccountId) {
          setSelectedAccountId(active[0]._id);
        }
      }
      if (setRes.ok) {
        setSettings(await setRes.json());
      }
    } catch {
      toast.error("Failed to load dues clearance data");
    } finally {
      setLoading(false);
    }
  }, [user, getAccessToken, selectedAccountId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Pre-fill sender name from profile
  useEffect(() => {
    if (userProfile && !senderName) {
      setSenderName(`${userProfile.firstName || ""} ${userProfile.lastName || ""}`.trim());
    }
  }, [userProfile, senderName]);

  // Handle gateway callback return (?reference=...&gateway=bachs|paystack)
  useEffect(() => {
    const ref = searchParams.get("reference");
    const statusParam = searchParams.get("status");
    const gateway = searchParams.get("gateway") || settings.activePaymentGateway;

    if (statusParam === "cancelled") {
      toast.message("Checkout cancelled", {
        description: "No charge was completed. You can retry anytime.",
      });
      return;
    }
    if (!ref || !user) return;

    const verifyPayment = async () => {
      try {
        const token = await getAccessToken();
        const verifyUrl =
          gateway === "paystack"
            ? getApiUrl(`/api/v1/paystack/verify/${encodeURIComponent(ref)}`)
            : getApiUrl(`/api/v1/bachs/verify/${encodeURIComponent(ref)}`);
        const res = await fetch(verifyUrl, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          toast.success("Payment verified", {
            description: "Your official receipt is ready below.",
          });
          await loadAll();
        } else {
          toast.error("Could not confirm payment yet", {
            description: "Please refresh in a few seconds.",
          });
        }
      } catch {
        toast.error("Verification request failed");
      }
    };
    void verifyPayment();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, user]);

  const handlePayOnline = async (due: ClearanceDue) => {
    if (!user) return;
    setPayingId(due.paymentId);
    try {
      const token = await getAccessToken();
      const usePaystack = settings.activePaymentGateway === "paystack";
      const url = usePaystack
        ? getApiUrl("/api/v1/paystack/initialize")
        : getApiUrl("/api/v1/bachs/initialize");
      const body = usePaystack
        ? { paymentId: due.paymentId, amount: due.amount }
        : { paymentId: due.paymentId, currency: "NGN" };

      const res = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Could not start online checkout");
      }
      const result = await res.json();
      if (result.authorizationUrl) {
        window.location.href = result.authorizationUrl;
      } else {
        throw new Error("Missing checkout link from gateway");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Payment failed to start");
      setPayingId(null);
    }
  };

  const handleSubmitTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferDue || !user) return;
    if (!selectedAccountId || !senderName.trim() || !senderBank.trim()) {
      toast.error("Fill in all required transfer details");
      return;
    }

    setSubmittingTransfer(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/bank-transfers/submit"), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          paymentId: transferDue.paymentId,
          bankAccountId: selectedAccountId,
          amount: transferDue.amount,
          senderName: senderName.trim(),
          senderBank: senderBank.trim(),
          transactionReference: txRef.trim() || undefined,
          transferDate,
          narration: narration.trim() || `Alumni Basic Dues clearance (${transferDue.sessionName})`,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Transfer submission failed");
      }
      toast.success("Transfer proof submitted", {
        description: "The Finance team will review and issue your official receipt.",
      });
      setTransferDue(null);
      setTxRef("");
      setNarration("");
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Submission failed");
    } finally {
      setSubmittingTransfer(false);
    }
  };

  const handleDownloadPdf = async (reference: string) => {
    setDownloadingRef(reference);
    try {
      const token = await getAccessToken();
      const res = await fetch(
        getApiUrl(`/api/v1/paystack/receipt/pdf?reference=${encodeURIComponent(reference)}`),
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (!res.ok) throw new Error("Failed to download PDF");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `IESAUI_Receipt_${reference}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error("PDF download failed");
    } finally {
      setDownloadingRef(null);
    }
  };

  const outstandingDues = (data?.dues || []).filter((d) => d.status !== "paid");
  const allCleared = !loading && (data?.outstandingCount || 0) === 0;

  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#111111]">
      {/* Dark Architectural Hero */}
      <section className="relative bg-[#070707] text-white overflow-hidden border-b border-white/[0.08]">
        <FilmGrainOverlay opacity={0.45} />
        <LinedGrid dark />
        <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10 py-14 sm:py-16 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <ChevronEyebrow tag="CLEARANCE" sub="DUES & RECEIPTS" dark />
            <Link
              href="/alumni/dashboard"
              className="font-mono text-[10.5px] font-bold uppercase tracking-[0.14em] text-white/65 hover:text-white transition-colors"
            >
              ← Back to Alumni Desk
            </Link>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <h1 className="font-display font-bold text-3xl sm:text-5xl tracking-[-0.04em] leading-[1.02]">
                Dues Clearance &amp; Official Receipts
              </h1>
              <p className="text-sm sm:text-base text-white/65">
                Settle any outstanding Basic Dues from your active student sessions and download verified PDF receipts for departmental clearance.
              </p>
            </div>

            {!loading && data && (
              <div className="flex flex-wrap gap-3">
                <div className="border border-white/15 bg-white/[0.04] px-4 py-3 min-w-[140px]">
                  <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-white/50">
                    Outstanding
                  </p>
                  <p className="font-display font-bold text-2xl text-white mt-0.5">
                    {formatNaira(data.outstandingTotal)}
                  </p>
                </div>
                <div className="border border-white/15 bg-white/[0.04] px-4 py-3 min-w-[120px]">
                  <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-white/50">
                    Receipts
                  </p>
                  <p className="font-display font-bold text-2xl text-[#84CC3D] mt-0.5">
                    {data.receipts.length}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-[1440px] px-5 sm:px-10 py-12 space-y-12">
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3">
            <GearSpinner size={38} className="text-[#070707]" label="Loading dues" />
            <p className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-black/55">
              Checking your session records
            </p>
          </div>
        ) : (
          <>
            {/* Section 1: Outstanding Basic Dues */}
            <section className="space-y-5">
              <div className="flex items-center justify-between border-b-2 border-[#070707] pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="h-2.5 w-2.5 bg-[#F02B42]" />
                  <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.16em]">
                    01 // Outstanding Basic Dues
                  </h2>
                </div>
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-black/50">
                  {outstandingDues.length} item{outstandingDues.length === 1 ? "" : "s"}
                </span>
              </div>

              {allCleared ? (
                <div className="border-2 border-[#070707] border-l-[6px] border-l-[#84CC3D] bg-[#F7FCF1] p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <span className="inline-block px-2 py-0.5 bg-[#84CC3D] text-[#070707] font-mono text-[9.5px] font-bold uppercase tracking-[0.14em]">
                      Cleared
                    </span>
                    <h3 className="font-display font-bold text-xl text-[#070707]">
                      All Departmental Dues Cleared
                    </h3>
                    <p className="text-sm text-black/65">
                      No unpaid Basic Dues remain for any session you were enrolled in. Download your verified receipts below anytime.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {outstandingDues.map((due) => {
                    const isPending = due.status === "pending";
                    return (
                      <div
                        key={due.paymentId}
                        className="bg-white border-2 border-[#070707] p-6 flex flex-col justify-between gap-5"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="px-2 py-0.5 bg-[#070707] text-white font-mono text-[10px] font-bold uppercase tracking-[0.12em]">
                              Session {due.sessionName}
                            </span>
                            <span
                              className={`px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] border border-[#070707] ${
                                isPending
                                  ? "bg-[#E0B434] text-[#070707]"
                                  : "bg-[#F02B42] text-white"
                              }`}
                            >
                              {isPending ? "Under Review" : "Unpaid"}
                            </span>
                          </div>
                          <h3 className="font-display font-bold text-xl text-[#070707]">
                            {due.title}
                          </h3>
                          <p className="font-display font-bold text-3xl tracking-[-0.03em] text-[#070707]">
                            {formatNaira(due.amount)}
                          </p>
                        </div>

                        {isPending ? (
                          <div className="border-t border-dashed border-black/15 pt-4 text-xs text-black/65">
                            Bank transfer proof submitted and waiting for Finance verification. Your receipt will appear automatically once approved.
                          </div>
                        ) : (
                          <div className="flex flex-wrap gap-2.5 border-t border-dashed border-black/15 pt-4">
                            {settings.onlinePaymentEnabled && (
                              <button
                                type="button"
                                disabled={payingId === due.paymentId}
                                onClick={() => handlePayOnline(due)}
                                className={`${TACTILE_TEAL} px-4 py-2 text-xs font-bold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer`}
                              >
                                {payingId === due.paymentId && (
                                  <GearSpinner size={13} label="Starting checkout" />
                                )}
                                <span>
                                  {payingId === due.paymentId ? "Starting..." : "Pay Online"}
                                </span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setTransferDue(due)}
                              className={`${TACTILE_LIGHT} px-4 py-2 text-xs font-bold cursor-pointer`}
                            >
                              Pay via Bank Transfer
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Section 2: Official Receipts Archive */}
            <section className="space-y-5">
              <div className="flex items-center justify-between border-b-2 border-[#070707] pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="h-2.5 w-2.5 bg-[#3EA898]" />
                  <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.16em]">
                    02 // Official Receipts Archive
                  </h2>
                </div>
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-black/50">
                  {data?.receipts.length || 0} receipt{(data?.receipts.length || 0) === 1 ? "" : "s"}
                </span>
              </div>

              {(data?.receipts || []).length === 0 ? (
                <div className="border-2 border-dashed border-black/15 p-10 text-center text-sm text-black/55">
                  No verified payment receipts found on your account yet.
                </div>
              ) : (
                <div className="border-2 border-[#070707] overflow-x-auto bg-white">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-[#070707] text-white font-mono text-[10px] uppercase tracking-[0.14em]">
                      <tr>
                        <th className="px-4 py-3">Item</th>
                        <th className="px-4 py-3">Session</th>
                        <th className="px-4 py-3">Amount</th>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/10">
                      {data!.receipts.map((r) => (
                        <tr key={r.transactionId} className="hover:bg-[#FAFAFA]">
                          <td className="px-4 py-3.5">
                            <p className="font-bold text-[#070707]">{r.paymentTitle}</p>
                            <p className="font-mono text-[10px] text-black/45">{r.reference}</p>
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs text-black/70">
                            {r.sessionName || "—"}
                          </td>
                          <td className="px-4 py-3.5 font-bold text-[#070707]">
                            {formatNaira(r.amount)}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs text-black/60">
                            {formatShortDate(r.paidAt)}
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex items-center justify-end gap-2">
                              <Link
                                href={`/alumni/receipt?ref=${encodeURIComponent(r.reference)}`}
                                className={`${TACTILE_LIGHT} px-3 py-1.5 text-[11px] font-bold`}
                              >
                                View
                              </Link>
                              <button
                                type="button"
                                disabled={downloadingRef === r.reference}
                                onClick={() => handleDownloadPdf(r.reference)}
                                className={`${TACTILE_DARK} px-3 py-1.5 text-[11px] font-bold disabled:opacity-50 cursor-pointer`}
                              >
                                {downloadingRef === r.reference ? "..." : "PDF"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>

      {/* Bank Transfer Modal */}
      {transferDue && (
        <div
          className="fixed inset-0 z-[80] bg-black/70 flex items-center justify-center p-4"
          onClick={() => !submittingTransfer && setTransferDue(null)}
        >
          <div
            className="w-full max-w-lg bg-white border-2 border-[#070707] shadow-[8px_8px_0_0_#070707] max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#070707] text-white px-6 py-5 flex items-center justify-between gap-4 border-b-2 border-[#3EA898]">
              <div>
                <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-[#3EA898]">
                  Bank Transfer Clearance
                </p>
                <h3 className="font-display font-bold text-lg">
                  {transferDue.title} · {transferDue.sessionName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setTransferDue(null)}
                className="font-mono text-xs text-white/60 hover:text-white cursor-pointer"
              >
                CLOSE
              </button>
            </div>

            <form onSubmit={handleSubmitTransfer} className="p-6 space-y-4">
              <div className="p-4 bg-[#FAFAFA] border border-black/15 space-y-2">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-black/50">
                  Transfer exactly {formatNaira(transferDue.amount)} to:
                </p>
                {accounts.length === 0 ? (
                  <p className="text-xs text-[#F02B42]">
                    No active bank accounts configured. Contact support@iesaui.org.
                  </p>
                ) : (
                  <select
                    value={selectedAccountId}
                    onChange={(e) => setSelectedAccountId(e.target.value)}
                    className="w-full border border-[#070707] bg-white px-3 py-2 text-xs font-mono"
                    required
                  >
                    {accounts.map((a) => (
                      <option key={a._id} value={a._id}>
                        {a.bankName} — {a.accountNumber} ({a.accountName})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-black/60 mb-1">
                    Sender Name *
                  </label>
                  <input
                    required
                    value={senderName}
                    onChange={(e) => setSenderName(e.target.value)}
                    className="w-full border border-[#070707] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-black/60 mb-1">
                    Sender Bank *
                  </label>
                  <input
                    required
                    placeholder="e.g. GTBank, OPay"
                    value={senderBank}
                    onChange={(e) => setSenderBank(e.target.value)}
                    className="w-full border border-[#070707] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-black/60 mb-1">
                    Transfer Date *
                  </label>
                  <input
                    required
                    type="date"
                    value={transferDate}
                    onChange={(e) => setTransferDate(e.target.value)}
                    className="w-full border border-[#070707] px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-black/60 mb-1">
                    Reference / Session ID
                  </label>
                  <input
                    value={txRef}
                    onChange={(e) => setTxRef(e.target.value)}
                    placeholder="Optional"
                    className="w-full border border-[#070707] px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-black/60 mb-1">
                  Narration
                </label>
                <input
                  value={narration}
                  onChange={(e) => setNarration(e.target.value)}
                  placeholder={`Basic Dues ${transferDue.sessionName}`}
                  className="w-full border border-[#070707] px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setTransferDue(null)}
                  className={`${TACTILE_LIGHT} px-4 py-2 text-xs font-bold cursor-pointer`}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingTransfer || accounts.length === 0}
                  className={`${TACTILE_DARK} px-5 py-2 text-xs font-bold disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer`}
                >
                  {submittingTransfer && <GearSpinner size={13} className="text-white" label="Submitting" />}
                  <span>{submittingTransfer ? "Submitting..." : "Submit Proof"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AlumniDuesPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[60vh] bg-white flex items-center justify-center">
          <GearSpinner size={34} className="text-[#070707]" label="Loading dues" />
        </div>
      }
    >
      <AlumniDuesInner />
    </Suspense>
  );
}
