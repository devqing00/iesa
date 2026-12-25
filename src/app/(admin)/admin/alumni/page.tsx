"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Check,
  Download,
  ExternalLink,
  Eye,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { getApiUrl } from "@/lib/api";
import { withAuth } from "@/lib/withAuth";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { ToolHelpModal, useToolHelp } from "@/components/ui/ToolHelpModal";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import {
  ADMIN_INPUT,
  ADMIN_PANEL,
} from "@/components/admin/AdminModal";
import {
  TACTILE_CRIMSON,
  TACTILE_GHOST,
  TACTILE_SNOW,
} from "@/components/student/StudentPrimitives";

interface PendingAlumnus {
  id: string;
  firstName: string;
  lastName: string;
  email?: string;
  matricNumber?: string | null;
  phone?: string | null;
  graduationYear?: number | null;
  currentRole?: string | null;
  currentCompany?: string | null;
  location?: string | null;
  linkedinUrl?: string | null;
  status: string;
  note?: string | null;
  createdAt?: string | null;
}

interface PartnerInquiry {
  id: string;
  name?: string;
  email?: string;
  subject?: string;
  message?: string;
  status: "unread" | "read" | "replied";
  adminNote?: string | null;
  createdAt?: string | null;
}

interface ContributionOffer {
  id: string;
  alumniName?: string;
  alumniEmail?: string;
  alumniGradYear?: number | null;
  offerType: string;
  title: string;
  organization?: string | null;
  preferredTimeline?: string | null;
  location?: string | null;
  details: string;
  status: "pending" | "scheduled" | "completed" | "declined";
  adminNote?: string | null;
  createdAt?: string | null;
}

interface SupportFund {
  id: string;
  title: string;
  targetAmount?: number;
  raisedAmount?: number;
  supportersCount?: number;
}

interface DonationItem {
  id: string;
  reference?: string;
  bankTransferReference?: string | null;
  donorName?: string;
  donorEmail?: string;
  donorGradYear?: number | null;
  fundTitle?: string;
  amount: number;
  currency?: string;
  status: string;
  paymentMethod?: string;
  note?: string | null;
  showOnDonorRoll?: boolean;
  adminNote?: string | null;
  verifiedAt?: string | null;
  createdAt?: string | null;
}

interface OpsData {
  pendingAlumni: PendingAlumnus[];
  partnerInquiries: PartnerInquiry[];
  contributionOffers: ContributionOffer[];
  donationsSummary: {
    totalRaised: number;
    verifiedCount: number;
    pendingAmount?: number;
    pendingCount?: number;
    failedCount?: number;
    byCause?: { fundTitle: string; raisedAmount: number; verifiedCount: number }[];
    donations?: DonationItem[];
    recentDonations: DonationItem[];
  };
}

type AlumniTab = "verifications" | "inquiries" | "offers" | "donations" | "support";

function AdminAlumniPage() {
  const { getAccessToken } = useAuth();
  const { showHelp, openHelp, closeHelp } = useToolHelp("admin-alumni");
  const [tab, setTab] = useState<AlumniTab>("verifications");
  const [data, setData] = useState<OpsData | null>(null);
  const [funds, setFunds] = useState<SupportFund[]>([]);
  const [loading, setLoading] = useState(true);
  const [actingId, setActingId] = useState<string | null>(null);
  const [targetEdits, setTargetEdits] = useState<Record<string, string>>({});
  const [donationFilter, setDonationFilter] = useState<"all" | "verified" | "pending" | "failed">("all");
  const [donationSearch, setDonationSearch] = useState("");
  const [alumniSearch, setAlumniSearch] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getAccessToken();
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const [opsRes, fundsRes] = await Promise.all([
        fetch(getApiUrl("/api/v1/alumni/ops/overview"), { headers }),
        fetch(getApiUrl("/api/v1/bachs/support-funds"), { headers }),
      ]);
      if (opsRes.ok) setData((await opsRes.json()) as OpsData);
      if (fundsRes.ok) {
        const fJson = (await fundsRes.json()) as { funds?: SupportFund[] };
        const fList = Array.isArray(fJson?.funds) ? fJson.funds : [];
        setFunds(fList);
        const edits: Record<string, string> = {};
        fList.forEach((f) => {
          edits[f.id] = String(f.targetAmount || 500000);
        });
        setTargetEdits(edits);
      }
    } finally {
      setLoading(false);
    }
  }, [getAccessToken]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleVerification = async (userId: string, action: "approve" | "reject") => {
    setActingId(userId);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/alumni/ops/verifications/${userId}`), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) throw new Error("Failed");
      toast.success(
        action === "approve" ? "Alumnus verified" : "Verification declined",
      );
      await loadAll();
    } catch {
      toast.error("Could not update verification status");
    } finally {
      setActingId(null);
    }
  };

  const handleInquiryStatus = async (inquiryId: string, status: "read" | "replied") => {
    setActingId(inquiryId);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/alumni/ops/inquiries/${inquiryId}`), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error("Failed");
      toast.success(`Inquiry marked as ${status}`);
      await loadAll();
    } catch {
      toast.error("Could not update inquiry");
    } finally {
      setActingId(null);
    }
  };

  const handleOfferStatus = async (
    offerId: string,
    status: "scheduled" | "completed" | "declined",
  ) => {
    setActingId(offerId);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/alumni/ops/contributions/${offerId}`), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error("Failed");
      toast.success(`Offer marked as ${status}`);
      await loadAll();
    } catch {
      toast.error("Could not update offer");
    } finally {
      setActingId(null);
    }
  };

  const handleSaveTarget = async (fund: SupportFund) => {
    const val = Number(targetEdits[fund.id]);
    if (!Number.isFinite(val) || val < 10000) {
      toast.error("Target must be at least ₦10,000");
      return;
    }
    setActingId(fund.id);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/bachs/support-causes/${fund.id}/target`), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ title: fund.title, targetAmount: val }),
      });
      if (!res.ok) throw new Error("Failed");
      toast.success(`Updated target for ${fund.title}`);
      await loadAll();
    } catch {
      toast.error("Could not update cause target");
    } finally {
      setActingId(null);
    }
  };

  const handleDonationAction = async (txId: string, action: "verify" | "decline") => {
    setActingId(txId);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/alumni/ops/donations/${txId}`), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) throw new Error("Failed");
      toast.success(
        action === "verify"
          ? "Donation verified and receipt ready"
          : "Donation claim declined",
      );
      await loadAll();
    } catch {
      toast.error("Could not update donation status");
    } finally {
      setActingId(null);
    }
  };

  const handleDownloadReceiptPdf = async (reference: string) => {
    setActingId(`pdf-${reference}`);
    try {
      const token = await getAccessToken();
      const res = await fetch(
        getApiUrl(`/api/v1/bachs/receipt/pdf?reference=${encodeURIComponent(reference)}`),
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        },
      );
      if (!res.ok) {
        let msg = "Could not download receipt PDF";
        try {
          const errData = (await res.json()) as { detail?: string };
          if (errData.detail) msg = errData.detail;
        } catch {
          // keep default message
        }
        throw new Error(msg);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `IESA-Receipt-${reference}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not download receipt PDF");
    } finally {
      setActingId(null);
    }
  };

  const handleExportDonationsCsv = () => {
    const rows = data?.donationsSummary?.donations || data?.donationsSummary?.recentDonations || [];
    if (rows.length === 0) {
      toast.info("No donation records to export");
      return;
    }
    const headers = [
      "Reference",
      "BankRef",
      "DonorName",
      "DonorEmail",
      "GradYear",
      "Cause",
      "Method",
      "Amount",
      "Currency",
      "Status",
      "DonorRoll",
      "Note",
      "CreatedAt",
      "VerifiedAt",
    ];
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = [
      headers.join(","),
      ...rows.map((r) =>
        [
          r.reference,
          r.bankTransferReference || "",
          r.donorName,
          r.donorEmail || "",
          r.donorGradYear || "",
          r.fundTitle,
          r.paymentMethod || "online",
          r.amount,
          r.currency || "NGN",
          r.status,
          r.showOnDonorRoll === false ? "Anonymous" : "Public",
          r.note || "",
          r.createdAt || "",
          r.verifiedAt || "",
        ]
          .map(esc)
          .join(","),
      ),
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `iesaui-alumni-donations-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const pendingCount = (data?.pendingAlumni || []).filter((a) => a.status === "pending").length;
  const unreadInquiries = (data?.partnerInquiries || []).filter((i) => i.status === "unread").length;
  const pendingOffers = (data?.contributionOffers || []).filter((o) => o.status === "pending").length;
  const pendingDonationsCount = data?.donationsSummary?.pendingCount || 0;
  const allDonations = data?.donationsSummary?.donations || [];

  const filteredDonations = allDonations.filter((d) => {
    if (donationFilter !== "all") {
      if (donationFilter === "failed" && !["failed", "declined", "reversed"].includes(d.status)) {
        return false;
      }
      if (donationFilter !== "failed" && d.status !== donationFilter) {
        return false;
      }
    }
    const q = donationSearch.trim().toLowerCase();
    if (!q) return true;
    return [d.donorName, d.donorEmail, d.fundTitle, d.reference, d.bankTransferReference, d.note]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(q));
  });

  const filteredPendingAlumni = (data?.pendingAlumni || []).filter((al) => {
    const q = alumniSearch.trim().toLowerCase();
    if (!q) return true;
    return [
      `${al.firstName} ${al.lastName}`,
      al.email,
      al.matricNumber,
      al.graduationYear ? String(al.graduationYear) : "",
      al.currentCompany,
      al.currentRole,
    ]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(q));
  });

  return (
    <div className="space-y-6">
      <ToolHelpModal toolId="admin-alumni" isOpen={showHelp} onClose={closeHelp} />
      <AdminPageHeader
        kicker="IESAUI® · ALUMNI RELATIONS"
        title="Alumni Desk."
        subtitle="Verify returning graduates, manage partner inquiries, coordinate talks and plant tours, and oversee chapter support funds."
        action={
          <div className="flex items-center gap-[6px]">
            <button
              type="button"
              onClick={handleExportDonationsCsv}
              className={`${TACTILE_SNOW} nd-tactile-join-left inline-flex items-center gap-1.5 px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => void loadAll()}
              disabled={loading}
              className={`${TACTILE_GHOST} nd-tactile-join-mid inline-flex items-center gap-1.5 px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-45 cursor-pointer`}
            >
              {loading ? (
                <GearSpinner size={12} tone="light" label="Refreshing" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={openHelp}
              className={`${TACTILE_GHOST} nd-tactile-join-right inline-flex items-center gap-1.5 px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              <span>Guide</span>
            </button>
          </div>
        }
        metrics={[
          {
            label: "Verified Donations",
            value: `₦${Number(data?.donationsSummary?.totalRaised || 0).toLocaleString()}`,
            sublabel: `${data?.donationsSummary?.verifiedCount || 0} confirmed gifts`,
            accentColor: "#84CC3D",
          },
          {
            label: "Pending Alumni",
            value: String(pendingCount),
            sublabel: "Awaiting verification",
            accentColor: "#E0B434",
          },
          {
            label: "Unread Inquiries",
            value: String(unreadInquiries),
            sublabel: "Partner & recruiter notes",
            accentColor: "#F02B42",
          },
          {
            label: "Talks & Tours",
            value: String(pendingOffers),
            sublabel: "New contribution offers",
            accentColor: "#3EA898",
          },
        ]}
      />

      {/* Sharp Tab Bar */}
      <div className="flex flex-wrap gap-1 border border-white/15 bg-[#121215] p-1">
        {(
          [
            { key: "verifications", label: `Pending Alumni (${pendingCount})` },
            { key: "inquiries", label: `Partners (${unreadInquiries})` },
            { key: "offers", label: `Talks & Tours (${pendingOffers})` },
            {
              key: "donations",
              label: `Donations (${allDonations.length}${
                pendingDonationsCount > 0 ? ` · ${pendingDonationsCount}` : ""
              })`,
            },
            { key: "support", label: "Cause Targets" },
          ] as const
        ).map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`px-3.5 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] transition-colors cursor-pointer ${
              tab === item.key
                ? "bg-white text-[#070707]"
                : "text-white/60 hover:text-white hover:bg-[#1E1E24]"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className={`${ADMIN_PANEL} py-20 flex flex-col items-center justify-center gap-3`}>
          <GearSpinner size={32} tone="light" label="Loading alumni desk" />
          <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/50">
            Loading alumni operations...
          </p>
        </div>
      ) : tab === "verifications" ? (
        <div className="space-y-3">
          {(data?.pendingAlumni || []).length > 0 && (
            <div className="relative max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-white/40" />
              <input
                type="text"
                value={alumniSearch}
                onChange={(e) => setAlumniSearch(e.target.value)}
                placeholder="Search name, email, matric number, or year..."
                className={`${ADMIN_INPUT} pl-9`}
              />
            </div>
          )}
          {filteredPendingAlumni.length === 0 ? (
            <div className={`${ADMIN_PANEL} py-14 text-center font-mono text-[11px] uppercase tracking-[0.12em] text-white/45`}>
              {(data?.pendingAlumni || []).length === 0
                ? "No pending alumni verification requests."
                : "No pending alumni match your search."}
            </div>
          ) : (
            filteredPendingAlumni.map((al) => (
              <article
                key={al.id}
                className="bg-[#121215] border border-white/[0.1] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display font-medium text-lg text-white">
                      {al.firstName} {al.lastName}
                    </span>
                    <span className="px-2 py-0.5 border border-[#E0B434]/45 bg-[#E0B434]/12 text-[#F6D570] font-mono text-[9.5px] font-bold uppercase tracking-[0.1em]">
                      Class of {al.graduationYear || "Unknown"} · {al.status}
                    </span>
                  </div>
                  <p className="text-xs text-white/75">
                    {al.currentRole || "Graduate"}
                    {al.currentCompany ? ` at ${al.currentCompany}` : ""}
                    {al.location ? ` · ${al.location}` : ""}
                  </p>
                  <p className="font-mono text-[10px] text-white/45">
                    {al.email}
                    {al.matricNumber ? ` · Matric: ${al.matricNumber}` : ""}
                    {al.phone ? ` · ${al.phone}` : ""}
                  </p>
                  {al.linkedinUrl && (
                    <a
                      href={al.linkedinUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.1em] text-[#3EA898] hover:underline pt-1"
                    >
                      <span>Verify LinkedIn Profile</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>

                <div className="flex items-center gap-[6px] shrink-0">
                  <button
                    type="button"
                    disabled={actingId === al.id}
                    onClick={() => void handleVerification(al.id, "approve")}
                    className={`${TACTILE_SNOW} nd-tactile-join-left inline-flex items-center gap-1.5 px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] disabled:opacity-45 cursor-pointer`}
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Approve</span>
                  </button>
                  <button
                    type="button"
                    disabled={actingId === al.id}
                    onClick={() => void handleVerification(al.id, "reject")}
                    className={`${TACTILE_CRIMSON} nd-tactile-join-right inline-flex items-center gap-1.5 px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] disabled:opacity-45 cursor-pointer`}
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Decline</span>
                  </button>
                </div>
              </article>
            ))
          )}
        </div>
      ) : tab === "inquiries" ? (
        <div className="space-y-3">
          {(data?.partnerInquiries || []).length === 0 ? (
            <div className={`${ADMIN_PANEL} py-14 text-center font-mono text-[11px] uppercase tracking-[0.12em] text-white/45`}>
              No external partner inquiries yet.
            </div>
          ) : (
            data?.partnerInquiries.map((inq) => (
              <article
                key={inq.id}
                className="bg-[#121215] border border-white/[0.1] p-5 space-y-3"
                style={
                  inq.status === "unread"
                    ? { borderLeftWidth: 3, borderLeftColor: "#F02B42" }
                    : undefined
                }
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display font-medium text-lg text-white">
                      {inq.subject}
                    </h3>
                    <p className="font-mono text-[10px] text-white/50">
                      {inq.name} · {inq.email}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 border border-white/15 bg-white/[0.06] font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] text-white/80">
                    {inq.status}
                  </span>
                </div>
                <p className="text-sm text-white/75 bg-[#0B0B0E] border border-white/10 p-3.5 leading-relaxed">
                  {inq.message}
                </p>
                <div className="flex flex-wrap items-center gap-[6px]">
                  {inq.email && (
                    <a
                      href={`mailto:${inq.email}?subject=${encodeURIComponent(`Re: ${inq.subject || "UI IPE Partnership"}`)}`}
                      className={`${TACTILE_CRIMSON} nd-tactile-join-left inline-flex items-center gap-1.5 px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em]`}
                    >
                      <span>Reply via Email</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  {inq.status !== "replied" && (
                    <button
                      type="button"
                      disabled={actingId === inq.id}
                      onClick={() => void handleInquiryStatus(inq.id, "replied")}
                      className={`${TACTILE_SNOW} ${inq.status === "unread" ? "nd-tactile-join-mid" : "nd-tactile-join-right"} px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] disabled:opacity-45 cursor-pointer`}
                    >
                      Mark Replied
                    </button>
                  )}
                  {inq.status === "unread" && (
                    <button
                      type="button"
                      disabled={actingId === inq.id}
                      onClick={() => void handleInquiryStatus(inq.id, "read")}
                      className={`${TACTILE_GHOST} nd-tactile-join-right inline-flex items-center gap-1.5 px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] disabled:opacity-45 cursor-pointer`}
                    >
                      <Eye className="h-3 w-3" />
                      <span>Mark Read</span>
                    </button>
                  )}
                </div>
              </article>
            ))
          )}
        </div>
      ) : tab === "offers" ? (
        <div className="space-y-3">
          {(data?.contributionOffers || []).length === 0 ? (
            <div className={`${ADMIN_PANEL} py-14 text-center font-mono text-[11px] uppercase tracking-[0.12em] text-white/45`}>
              No workshop, plant tour, or speaking offers yet.
            </div>
          ) : (
            data?.contributionOffers.map((off) => (
              <article
                key={off.id}
                className="bg-[#121215] border border-white/[0.1] p-5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#3EA898]">
                      {off.offerType}
                    </span>
                    <h3 className="font-display font-medium text-lg text-white">
                      {off.title}
                    </h3>
                    <p className="font-mono text-[10px] text-white/50">
                      {off.alumniName}
                      {off.alumniGradYear ? ` (Class of ${off.alumniGradYear})` : ""}
                      {off.organization ? ` · ${off.organization}` : ""}
                      {off.preferredTimeline ? ` · ${off.preferredTimeline}` : ""}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 border border-[#3EA898]/45 bg-[#3EA898]/15 text-[#7DE2D1] font-mono text-[9.5px] font-bold uppercase tracking-[0.1em]">
                    {off.status}
                  </span>
                </div>
                <p className="text-sm text-white/75 bg-[#0B0B0E] border border-white/10 p-3.5 leading-relaxed">
                  {off.details}
                </p>
                <div className="flex flex-wrap items-center gap-[6px]">
                  {off.status === "pending" && (
                    <>
                      <button
                        type="button"
                        disabled={actingId === off.id}
                        onClick={() => void handleOfferStatus(off.id, "scheduled")}
                        className={`${TACTILE_SNOW} nd-tactile-join-left px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] disabled:opacity-45 cursor-pointer`}
                      >
                        Mark Scheduled
                      </button>
                      <button
                        type="button"
                        disabled={actingId === off.id}
                        onClick={() => void handleOfferStatus(off.id, "declined")}
                        className={`${TACTILE_CRIMSON} nd-tactile-join-mid px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] disabled:opacity-45 cursor-pointer`}
                      >
                        Decline
                      </button>
                    </>
                  )}
                  {off.status === "scheduled" && (
                    <button
                      type="button"
                      disabled={actingId === off.id}
                      onClick={() => void handleOfferStatus(off.id, "completed")}
                      className={`${TACTILE_SNOW} nd-tactile-join-left px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] disabled:opacity-45 cursor-pointer`}
                    >
                      Mark Completed
                    </button>
                  )}
                  {off.alumniEmail && (
                    <a
                      href={`mailto:${off.alumniEmail}`}
                      className={`${TACTILE_GHOST} ${
                        off.status === "pending" || off.status === "scheduled"
                          ? "nd-tactile-join-right"
                          : ""
                      } inline-flex items-center gap-1.5 px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em]`}
                    >
                      <span>Coordinate via Email</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </article>
            ))
          )}
        </div>
      ) : tab === "donations" ? (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className={ADMIN_PANEL}>
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-white/50">
                Verified Raised
              </p>
              <p className="font-display font-medium text-2xl text-[#84CC3D] mt-1 tabular-nums">
                ₦{Number(data?.donationsSummary?.totalRaised || 0).toLocaleString()}
              </p>
              <p className="font-mono text-[10px] text-white/45 mt-1">
                {data?.donationsSummary?.verifiedCount || 0} confirmed gift(s)
              </p>
            </div>
            <div className={ADMIN_PANEL}>
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-white/50">
                Pending Bank Claims
              </p>
              <p className="font-display font-medium text-2xl text-[#E0B434] mt-1 tabular-nums">
                ₦{Number(data?.donationsSummary?.pendingAmount || 0).toLocaleString()}
              </p>
              <p className="font-mono text-[10px] text-white/45 mt-1">
                {pendingDonationsCount} awaiting review
              </p>
            </div>
            <div className={ADMIN_PANEL}>
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-white/50">
                Failed / Declined
              </p>
              <p className="font-display font-medium text-2xl text-[#FF8A96] mt-1 tabular-nums">
                {data?.donationsSummary?.failedCount || 0}
              </p>
              <p className="font-mono text-[10px] text-white/45 mt-1">
                Uncompleted records
              </p>
            </div>
          </div>

          {(data?.donationsSummary?.byCause || []).length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              {data?.donationsSummary?.byCause?.map((c) => (
                <div key={c.fundTitle} className="bg-[#0B0B0E] border border-white/12 p-4 space-y-1">
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[#3EA898]">
                    {c.verifiedCount} verified gift{c.verifiedCount === 1 ? "" : "s"}
                  </span>
                  <h4 className="font-display font-medium text-base text-white">{c.fundTitle}</h4>
                  <p className="font-mono text-sm font-bold text-[#84CC3D] tabular-nums">
                    ₦{Number(c.raisedAmount || 0).toLocaleString()}
                  </p>
                </div>
              ))}
            </div>
          )}

          <div className={`${ADMIN_PANEL} flex flex-col md:flex-row md:items-center justify-between gap-3`}>
            <div className="flex flex-wrap gap-1.5">
              {(["all", "verified", "pending", "failed"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setDonationFilter(st)}
                  className={`px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] border transition-colors cursor-pointer ${
                    donationFilter === st
                      ? "bg-white text-[#070707] border-white"
                      : "bg-[#0B0B0E] text-white/60 border-white/15 hover:border-white/40 hover:text-white"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            <div className="relative md:w-80">
              <Search className="h-3.5 w-3.5 text-white/40 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={donationSearch}
                onChange={(e) => setDonationSearch(e.target.value)}
                placeholder="Search donor, email, cause, ref..."
                className={`${ADMIN_INPUT} !pl-9 !py-2 !text-xs`}
              />
            </div>
          </div>

          {filteredDonations.length === 0 ? (
            <div className={`${ADMIN_PANEL} py-12 text-center font-mono text-[11px] uppercase tracking-[0.12em] text-white/45`}>
              No donation transactions match your filter.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredDonations.map((d) => (
                <article
                  key={d.id}
                  className="bg-[#121215] border border-white/[0.1] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display font-medium text-base text-white">
                        {d.donorName || "IESA Supporter"}
                        {d.donorGradYear ? ` (Class of ${d.donorGradYear})` : ""}
                      </h3>
                      <span
                        className={`px-2 py-0.5 border font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] ${
                          d.status === "verified"
                            ? "border-[#84CC3D]/45 bg-[#84CC3D]/12 text-[#84CC3D]"
                            : d.status === "pending"
                              ? "border-[#E0B434]/45 bg-[#E0B434]/12 text-[#F6D570]"
                              : "border-[#F02B42]/45 bg-[#F02B42]/12 text-[#FF8A96]"
                        }`}
                      >
                        {d.status}
                      </span>
                      <span className="px-2 py-0.5 border border-white/15 bg-white/[0.05] font-mono text-[9.5px] uppercase text-white/65">
                        {d.paymentMethod === "bank_transfer" ? "Bank Transfer" : "Online"}
                      </span>
                      <span className="font-mono text-[9.5px] uppercase text-white/40">
                        {d.showOnDonorRoll === false ? "Anonymous" : "Public Roll"}
                      </span>
                    </div>
                    <p className="text-xs text-white/75">
                      {d.fundTitle} ·{" "}
                      <span className="font-mono font-bold text-[#3EA898] tabular-nums">
                        ₦{Number(d.amount || 0).toLocaleString()}
                      </span>
                    </p>
                    <p className="font-mono text-[10px] text-white/45 break-all">
                      Ref: {d.reference}
                      {d.bankTransferReference ? ` · Bank Ref: ${d.bankTransferReference}` : ""}
                      {d.donorEmail ? ` · ${d.donorEmail}` : ""}
                      {d.createdAt ? ` · ${new Date(d.createdAt).toLocaleString("en-NG")}` : ""}
                    </p>
                    {d.note && (
                      <p className="text-xs text-white/65 italic">&ldquo;{d.note}&rdquo;</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-[6px] shrink-0">
                    {d.status === "pending" && d.paymentMethod === "bank_transfer" && (
                      <>
                        <button
                          type="button"
                          disabled={actingId === d.id}
                          onClick={() => void handleDonationAction(d.id, "verify")}
                          className={`${TACTILE_SNOW} nd-tactile-join-left px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] disabled:opacity-45 cursor-pointer`}
                        >
                          Confirm Transfer
                        </button>
                        <button
                          type="button"
                          disabled={actingId === d.id}
                          onClick={() => void handleDonationAction(d.id, "decline")}
                          className={`${TACTILE_CRIMSON} nd-tactile-join-right px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] disabled:opacity-45 cursor-pointer`}
                        >
                          Decline
                        </button>
                      </>
                    )}
                    {d.status === "verified" && d.reference && (
                      <button
                        type="button"
                        disabled={actingId === `pdf-${d.reference}`}
                        onClick={() => void handleDownloadReceiptPdf(d.reference!)}
                        className={`${TACTILE_GHOST} inline-flex items-center gap-1.5 px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] disabled:opacity-45 cursor-pointer`}
                      >
                        <Download className="h-3 w-3" />
                        <span>{actingId === `pdf-${d.reference}` ? "Loading..." : "Receipt PDF"}</span>
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-3.5">
            {funds.map((fund) => (
              <div key={fund.id} className={`${ADMIN_PANEL} space-y-3`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display font-medium text-lg text-white">{fund.title}</h3>
                  <span className="font-mono text-[10.5px] font-bold text-[#3EA898] tabular-nums">
                    ₦{Number(fund.raisedAmount || 0).toLocaleString()} raised ({fund.supportersCount || 0} gifts)
                  </span>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <input
                    type="number"
                    min={10000}
                    step={50000}
                    value={targetEdits[fund.id] ?? "500000"}
                    onChange={(e) =>
                      setTargetEdits((prev) => ({ ...prev, [fund.id]: e.target.value }))
                    }
                    className={`${ADMIN_INPUT} font-mono font-bold`}
                  />
                  <button
                    type="button"
                    disabled={actingId === fund.id}
                    onClick={() => void handleSaveTarget(fund)}
                    className={`${TACTILE_SNOW} shrink-0 px-5 py-2.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] disabled:opacity-45 cursor-pointer`}
                  >
                    Save Goal
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className={`lg:col-span-5 ${ADMIN_PANEL} space-y-3`}>
            <h3 className="font-display font-medium text-lg text-white">
              Recent Verified Gifts ({data?.donationsSummary?.verifiedCount || 0})
            </h3>
            {(data?.donationsSummary?.recentDonations || []).length === 0 ? (
              <p className="text-xs text-white/45">No verified donations recorded yet.</p>
            ) : (
              <div
                data-lenis-prevent
                className="space-y-2 max-h-80 overflow-y-auto minimal-scroll"
              >
                {data?.donationsSummary.recentDonations.map((d) => (
                  <div
                    key={d.id}
                    className="bg-[#0B0B0E] border border-white/10 p-3 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-white truncate">
                        {d.donorName || "Alumnus"}
                      </p>
                      <p className="font-mono text-[10px] text-white/45 truncate">
                        {d.fundTitle}
                      </p>
                    </div>
                    <span className="font-mono text-xs font-bold text-[#84CC3D] tabular-nums shrink-0">
                      ₦{Number(d.amount || 0).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default withAuth(AdminAlumniPage, {
  anyPermission: [
    "user:view_all",
    "event:create",
    "announcement:create",
    "session:view",
    "payment:view_all",
    "bank_transfer:review",
  ],
});
