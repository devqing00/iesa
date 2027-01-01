"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { getReceiptData, ReceiptData, getApiUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { IesaLogo } from "@/components/ui/IesaLogo";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { TACTILE_DARK, TACTILE_LIGHT } from "@/components/student/StudentPrimitives";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";

function ReceiptContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { getAccessToken } = useAuth();

  const reference = searchParams.get("ref");

  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  useEffect(() => {
    if (!reference) {
      setError("No transaction reference provided");
      setLoading(false);
      return;
    }

    const fetchReceipt = async () => {
      try {
        const data = await getReceiptData(reference);
        setReceipt(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load receipt");
      } finally {
        setLoading(false);
      }
    };

    void fetchReceipt();
  }, [reference]);

  useEffect(() => {
    if (!receipt) return;
    const prevTitle = document.title;
    const sess = receipt.sessionName || receipt.payment.sessionName || null;
    document.title = `IESAUI Payment Receipt - ${receipt.reference}`;
    const setMeta = (name: string, content: string) => {
      let tag = document.querySelector(`meta[name="${name}"]`) as HTMLMetaElement | null;
      if (!tag) {
        tag = document.createElement("meta");
        tag.setAttribute("name", name);
        document.head.appendChild(tag);
      }
      tag.setAttribute("content", content);
    };
    setMeta("author", "IESAUI — Dept. of Industrial & Production Engineering, University of Ibadan");
    setMeta("description", `Official Payment Receipt | ${receipt.payment.title}${sess ? ` | Session ${sess}` : ""} | Ref ${receipt.reference}`);
    setMeta("keywords", ["IESAUI", "University of Ibadan", "IPE", "Receipt", sess || "", receipt.reference].filter(Boolean).join(", "));
    return () => {
      document.title = prevTitle;
    };
  }, [receipt]);

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPdf = async () => {
    if (!reference) return;
    setDownloadingPdf(true);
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
      toast.error("Download failed", { description: "Please try Print / Save PDF instead." });
    } finally {
      setDownloadingPdf(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] bg-[#F2F2F2] flex items-center justify-center">
        <div className="text-center space-y-3">
          <GearSpinner size={34} className="text-[#070707] mx-auto" label="Loading receipt" />
          <p className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-black/60">
            Loading receipt...
          </p>
        </div>
      </div>
    );
  }

  if (error || !receipt) {
    return (
      <div className="min-h-[60vh] bg-[#F2F2F2] flex items-center justify-center px-4 py-12">
        <div className="bg-white border-2 border-[#070707] border-t-4 border-t-[#F02B42] p-8 max-w-md w-full text-center space-y-4">
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#F02B42]">
            Receipt Unavailable
          </span>
          <h2 className="font-display font-bold text-2xl text-[#070707]">Receipt Not Found</h2>
          <p className="text-sm text-black/65">
            {error || "This receipt does not exist or you do not have access to view it."}
          </p>
          <button
            type="button"
            onClick={() => router.push("/dashboard/payments")}
            className={`${TACTILE_DARK} px-6 py-2.5 text-xs font-bold`}
          >
            Back to Payments
          </button>
        </div>
      </div>
    );
  }

  const formatDate = (dateString: string) =>
    new Date(dateString).toLocaleDateString("en-NG", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

  const formatAmount = (amount: number) => `₦${Number(amount).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const sessionLabel = receipt.sessionName || receipt.payment.sessionName || null;
  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : (process.env.NEXT_PUBLIC_SITE_URL || "https://iesaui.org").replace(/\/$/, "");
  const receiptUrl = `${origin}/dashboard/receipt?ref=${encodeURIComponent(receipt.reference)}`;

  return (
    <>
      <style jsx global>{`
        @media print {
          body { background: #ffffff !important; }
          .no-print, nav, aside, header, footer { display: none !important; }
          .print-page {
            box-shadow: none !important;
            border: 2px solid #070707 !important;
            margin: 0 !important;
            max-width: 100% !important;
          }
          main { margin: 0 !important; padding: 0 !important; }
        }
      `}</style>

      <div className="min-h-screen bg-[#F2F2F2] py-8 px-4 sm:px-6 print:bg-white print:py-0">
        {/* Action bar */}
        <div className="no-print max-w-3xl mx-auto mb-6 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => router.back()}
            className={`${TACTILE_LIGHT} px-4 py-2 text-xs font-bold`}
          >
            ← Back
          </button>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={downloadingPdf}
              className={`${TACTILE_DARK} px-5 py-2 text-xs font-bold gap-2 disabled:opacity-50`}
            >
              {downloadingPdf ? <GearSpinner size={14} className="text-white" label="Downloading PDF" /> : null}
              <span>{downloadingPdf ? "Downloading..." : "Download PDF"}</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className={`${TACTILE_LIGHT} px-5 py-2 text-xs font-bold`}
            >
              Print
            </button>
          </div>
        </div>

        {/* Swiss-Brutalist Receipt Sheet */}
        <div
          className="print-page relative max-w-3xl mx-auto bg-white border-2 border-[#070707] shadow-[6px_6px_0_0_#070707]"
          data-doc-type="iesaui-payment-receipt"
          data-doc-reference={receipt.reference}
          data-doc-session={sessionLabel || "current"}
          data-doc-issuer="IESAUI — Dept. of Industrial & Production Engineering, University of Ibadan"
        >
          {/* 5-segment Swiss signal bar */}
          <div className="grid grid-cols-5 h-2">
            <div className="bg-[#F02B42]" />
            <div className="bg-[#E0B434]" />
            <div className="bg-[#84CC3D]" />
            <div className="bg-[#3EA898]" />
            <div className="bg-[#8E74D1]" />
          </div>

          {/* Obsidian masthead */}
          <div className="bg-[#070707] text-white px-6 sm:px-9 py-7 border-b-2 border-[#F02B42] flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="flex items-center gap-4">
              <div className="shrink-0 bg-white border-2 border-white p-1.5 flex items-center justify-center">
                <IesaLogo size={40} />
              </div>
              <div>
                <p className="font-display font-bold text-2xl tracking-[-0.04em] leading-none">
                  iesaui<span className="text-[#F02B42]">®</span>
                </p>
                <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-white/55 mt-1">
                  Industrial &amp; Production Engineering · University of Ibadan
                </p>
              </div>
            </div>
            <div className="sm:text-right space-y-1.5">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#84CC3D]">
                {receipt.isEventPayment ? "Event Payment Receipt" : "Official Payment Receipt"}
              </p>
              {sessionLabel && (
                <span className="inline-block bg-[#84CC3D] text-[#070707] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em]">
                  Session: {sessionLabel}
                </span>
              )}
            </div>
          </div>

          {/* Monumental amount slab */}
          <div className="px-6 sm:px-9 py-7 border-b-2 border-dashed border-black/20 bg-[#FAFAFA] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1.5">
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-black/50">
                00 // Total Amount Settled
              </span>
              <p className="font-display font-bold text-4xl sm:text-5xl tracking-[-0.04em] text-[#070707] leading-none">
                {formatAmount(receipt.payment.amount)}
              </p>
            </div>
            <div className="flex flex-col sm:items-end gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#84CC3D] border border-[#070707] font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#070707]">
                Paid · {receipt.transaction.status}
              </span>
              <p className="font-mono text-[11px] text-black/60 break-all">
                Ref: {receipt.reference}
              </p>
            </div>
          </div>

          {/* Structured ledger sections */}
          <div className="relative px-6 sm:px-9 py-8 space-y-8 overflow-hidden">
            {/* Subtle background logo watermark */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/assets/images/logo.png"
              alt=""
              aria-hidden="true"
              className="pointer-events-none select-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-[8deg] w-64 h-64 sm:w-72 sm:h-72 opacity-[0.075] print:opacity-[0.085]"
            />
            {receipt.isEventPayment && receipt.event && (
              <section className="space-y-3">
                <div className="flex items-center gap-2.5 border-b-2 border-[#070707] pb-2">
                  <span className="h-2.5 w-2.5 bg-[#8E74D1]" />
                  <h2 className="font-mono text-[10.5px] font-bold uppercase tracking-[0.16em] text-[#070707]">
                    Event Details
                  </h2>
                </div>
                <div className="divide-y divide-black/10 text-sm">
                  <div className="flex justify-between gap-4 py-2.5">
                    <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-black/50">Event</span>
                    <span className="font-bold text-[#070707] text-right">{receipt.event.title}</span>
                  </div>
                  {receipt.event.date && (
                    <div className="flex justify-between gap-4 py-2.5">
                      <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-black/50">Date</span>
                      <span className="font-bold text-[#070707] text-right">{formatDate(receipt.event.date)}</span>
                    </div>
                  )}
                  {receipt.event.location && (
                    <div className="flex justify-between gap-4 py-2.5">
                      <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-black/50">Venue</span>
                      <span className="font-bold text-[#070707] text-right">{receipt.event.location}</span>
                    </div>
                  )}
                </div>
              </section>
            )}

            <section className="relative z-10 space-y-3">
              <div className="flex items-center gap-2.5 border-b-2 border-[#070707] pb-2">
                <span className="h-2.5 w-2.5 bg-[#3EA898]" />
                <h2 className="font-mono text-[10.5px] font-bold uppercase tracking-[0.16em] text-[#070707]">
                  01 // Payer Record
                </h2>
              </div>
              <div className="divide-y divide-black/10 text-sm">
                {[
                  { label: "Full Name", value: receipt.student.name },
                  { label: "Matric Number", value: receipt.student.matricNumber || "N/A" },
                  { label: "Level", value: receipt.student.level },
                  { label: "Department", value: receipt.student.department },
                ].map((row) => (
                  <div key={row.label} className="flex justify-between gap-4 py-2.5">
                    <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-black/50">{row.label}</span>
                    <span className="font-bold text-[#070707] text-right">{row.value}</span>
                  </div>
                ))}
              </div>
            </section>

            <section className="relative z-10 space-y-3">
              <div className="flex items-center gap-2.5 border-b-2 border-[#070707] pb-2">
                <span className="h-2.5 w-2.5 bg-[#F02B42]" />
                <h2 className="font-mono text-[10.5px] font-bold uppercase tracking-[0.16em] text-[#070707]">
                  02 // Payment Specification
                </h2>
              </div>
              <div className="divide-y divide-black/10 text-sm">
                {[
                  ...(sessionLabel ? [{ label: "Academic Session", value: sessionLabel }] : []),
                  { label: "Payment Item", value: receipt.payment.title },
                  { label: "Category", value: receipt.payment.category },
                  { label: "Method", value: receipt.transaction.method },
                  { label: "Reference", value: receipt.transaction.reference, mono: true },
                  { label: "Date & Time", value: receipt.transaction.date ? formatDate(receipt.transaction.date) : "N/A" },
                  ...(receipt.transaction.bankAccount
                    ? [
                        { label: "Destination Bank", value: receipt.transaction.bankAccount.bank },
                        { label: "Account Number", value: receipt.transaction.bankAccount.accountNumber, mono: true },
                        { label: "Account Name", value: receipt.transaction.bankAccount.accountName },
                      ]
                    : []),
                ].map((row) => (
                  <div key={row.label} className="flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4 py-2.5">
                    <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-black/50 shrink-0">
                      {row.label}
                    </span>
                    <span className={`font-bold text-[#070707] sm:text-right break-all ${row.mono ? "font-mono text-xs" : ""}`}>
                      {row.value}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* QR Verification Strip (1:1 parity with PDF) */}
          <div className="border-t-2 border-dashed border-black/15 px-6 sm:px-9 py-5 flex items-center justify-between gap-5 bg-white">
            <div className="space-y-1 min-w-0">
              <p className="font-display font-bold text-sm text-[#070707]">Scan to verify this receipt</p>
              <p className="text-xs text-black/55">
                Opens this official receipt page directly. No physical signature required.
              </p>
              {receipt.transactionId && (
                <p className="font-mono text-[10px] text-black/40 truncate">
                  TXN ID: {receipt.transactionId}
                </p>
              )}
            </div>
            <div className="shrink-0 bg-white border-[1.5px] border-[#070707] p-1.5">
              <QRCodeSVG value={receiptUrl} size={64} level="M" fgColor="#070707" bgColor="#FFFFFF" />
            </div>
          </div>

          {/* Dark architectural footer */}
          <div className="bg-[#070707] text-white/65 px-6 sm:px-9 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 font-mono text-[9.5px] uppercase tracking-[0.1em]">
            <span>iesaui® · Verified Electronically · No signature required</span>
            <span>Generated {new Date().toLocaleDateString("en-NG")}</span>
          </div>
        </div>
      </div>
    </>
  );
}

export default function ReceiptPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[60vh] bg-[#F2F2F2] flex items-center justify-center">
          <GearSpinner size={30} className="text-[#070707]" label="Loading receipt" />
        </div>
      }
    >
      <ReceiptContent />
    </Suspense>
  );
}
