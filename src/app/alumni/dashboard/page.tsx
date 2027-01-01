"use client";

import React, { useCallback, useEffect, useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { getApiUrl } from "@/lib/api";
import {
  ChevronEyebrow,
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
  OdometerNumber,
  ScrollFocusReveal,
  StaggerReveal,
} from "@/components/landing/MotionPrimitives";
import { TextReveal } from "@/components/landing/TextReveal";
import FestiveCelebrationBurst from "@/components/ui/FestiveCelebrationBurst";
import { useFestive } from "@/context/FestiveContext";
import { getFestiveGreeting } from "@/lib/festive";
import {
  Alumni3DIcon,
  AlumniToggle,
  ChamferFrame,
  TACTILE_CRIMSON,
  TACTILE_DARK,
  TACTILE_GHOST,
  TACTILE_LIGHT,
  TACTILE_SNOW,
  TACTILE_TEAL,
} from "@/components/alumni/AlumniPrimitives";
import { getSignalByIndex } from "@/lib/publicPalette";
import { PUBLIC_CONTACT_PHONE } from "@/components/landing/CopyEmailLink";

interface CampusPulse {
  activeSession?: {
    id: string;
    name: string;
  } | null;
  upcomingEvents: {
    id: string;
    title: string;
    category: string;
    date?: string | null;
    location?: string;
  }[];
  recentPress: {
    id: string;
    title: string;
    slug: string;
    category?: string;
    authorName?: string;
  }[];
  incomingMentorshipCount: number;
  openOpportunitiesCount: number;
}

interface MentorshipReq {
  id: string;
  studentName: string;
  studentLevel?: string | null;
  topic: string;
  preferredFormat: string;
  message: string;
  status: string;
}

interface SupportFund {
  id: string;
  title: string;
  description: string;
  suggestedAmounts: number[];
  targetAmount?: number;
  raisedAmount?: number;
  supportersCount?: number;
}

interface DonorRollEntry {
  id: string;
  displayName: string;
  gradYear?: number | null;
  fundTitle: string;
  amount: number;
  note?: string | null;
  createdAt?: string | null;
}

interface ContributionOffer {
  id: string;
  offerType: string;
  title: string;
  status: string;
  preferredTimeline?: string | null;
  adminNote?: string | null;
}

interface DonationRecord {
  id: string;
  reference: string;
  amount: number;
  currency: string;
  fundTitle: string;
  status: string;
  paymentMethod?: string;
  note?: string | null;
  showOnDonorRoll?: boolean;
  verifiedAt?: string | null;
  createdAt?: string | null;
}

interface DonationPersonalSummary {
  totalDonated: number;
  verifiedCount: number;
  pendingAmount: number;
  pendingCount: number;
}

interface ClassLeaderboardRow {
  rank: number;
  graduationYear: number;
  raisedAmount: number;
  giftsCount: number;
  verifiedAlumniCount: number;
  mentorsCount: number;
}

interface BankTransferInfo {
  bankName: string;
  accountNumber: string;
  accountName: string;
}

const ALUMNI_MARQUEE = [
  "SIWES & INTERNSHIPS",
  "CAREER ADVICE",
  "GRADUATE REFERRALS",
  "CHAPTER PROJECTS",
  "LAB & WORKSHOP GRANTS",
  "UI INDUSTRIAL ENGINEERING",
];

function AlumniDashboardInner() {
  const searchParams = useSearchParams();
  const { user, getAccessToken, refreshProfile } = useAuth();
  const { season } = useFestive();
  const [pulse, setPulse] = useState<CampusPulse | null>(null);
  const [requests, setRequests] = useState<MentorshipReq[]>([]);
  const [funds, setFunds] = useState<SupportFund[]>([]);
  const [leaderboard, setLeaderboard] = useState<ClassLeaderboardRow[]>([]);
  const [showOnboardingModal, setShowOnboardingModal] = useState(false);
  const [obPhone, setObPhone] = useState("");
  const [obRole, setObRole] = useState("");
  const [obCompany, setObCompany] = useState("");
  const [obIndustry, setObIndustry] = useState("");
  const [obLocation, setObLocation] = useState("");
  const [obLinkedin, setObLinkedin] = useState("");
  const [obMentor, setObMentor] = useState(true);
  const [obRefer, setObRefer] = useState(true);
  const [savingOnboarding, setSavingOnboarding] = useState(false);
  const [chapterTotalRaised, setChapterTotalRaised] = useState(0);
  const [chapterVerifiedGiftsCount, setChapterVerifiedGiftsCount] = useState(0);
  const [myDonationSummary, setMyDonationSummary] = useState<DonationPersonalSummary>({
    totalDonated: 0,
    verifiedCount: 0,
    pendingAmount: 0,
    pendingCount: 0,
  });
  const [myDonations, setMyDonations] = useState<DonationRecord[]>([]);
  const [donorRoll, setDonorRoll] = useState<DonorRollEntry[]>([]);
  const [bankTransfers, setBankTransfers] = useState<BankTransferInfo[]>([]);
  const [onlineCheckoutReady, setOnlineCheckoutReady] = useState(true);
  const [loading, setLoading] = useState(true);
  const [clearanceInfo, setClearanceInfo] = useState<{
    outstandingCount: number;
    outstandingTotal: number;
  }>({ outstandingCount: 0, outstandingTotal: 0 });
  const [academicMode, setAcademicMode] = useState<{
    isHolidayMode: boolean;
    holidayLabel?: string | null;
    expectedResumptionDate?: string | null;
  } | null>(null);

  const [activeFund, setActiveFund] = useState<SupportFund | null>(null);
  const [donationAmount, setDonationAmount] = useState("10000");
  const [donationNote, setDonationNote] = useState("");
  const [showOnDonorRoll, setShowOnDonorRoll] = useState(user?.showOnDonorRoll ?? true);
  const [donating, setDonating] = useState(false);
  const [showTransferClaimForm, setShowTransferClaimForm] = useState(false);
  const [transferReferenceInput, setTransferReferenceInput] = useState("");
  const [submittingTransferClaim, setSubmittingTransferClaim] = useState(false);
  const [checkingRef, setCheckingRef] = useState<string | null>(null);
  const [downloadingRef, setDownloadingRef] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Give Back Beyond Money state
  const [myOffers, setMyOffers] = useState<ContributionOffer[]>([]);
  const [showOfferForm, setShowOfferForm] = useState(false);
  const [offerType, setOfferType] = useState<
    "Factory / Plant Tour" | "Technical Workshop / Talk" | "IEPOD Judge / Panelist" | "Project / Cohort Sponsorship"
  >("Technical Workshop / Talk");
  const [offerTitle, setOfferTitle] = useState("");
  const [offerOrg, setOfferOrg] = useState(user?.currentCompany || "");
  const [offerTimeline, setOfferTimeline] = useState("");
  const [offerLocation, setOfferLocation] = useState(user?.location || "");
  const [offerDetails, setOfferDetails] = useState("");
  const [submittingOffer, setSubmittingOffer] = useState(false);

  useEffect(() => {
    if (user) {
      setShowOnDonorRoll(user.showOnDonorRoll ?? true);
      if (!offerOrg && user.currentCompany) setOfferOrg(user.currentCompany);
      if (!offerLocation && user.location) setOfferLocation(user.location);
      const needsCareerInfo = !user.currentRole || !user.currentCompany || !user.industry;
      if (user.hasCompletedOnboarding === false && needsCareerInfo) {
        try {
          if (!sessionStorage.getItem(`alumni_ob_dismissed_${user.id}`)) {
            setObPhone(user.phone || "");
            setObRole(user.currentRole || "");
            setObCompany(user.currentCompany || "");
            setObIndustry(user.industry || "");
            setObLocation(user.location || "");
            setObLinkedin(user.linkedinUrl || "");
            setShowOnboardingModal(true);
          }
        } catch {
          setShowOnboardingModal(true);
        }
      }
    }
  }, [user, offerOrg, offerLocation]);

  const loadDashboard = useCallback(async () => {
    if (!user?.id) return;
    setLoadError(null);
    try {
      const token = await getAccessToken();
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

      const [pulseRes, reqRes, supportRes, offerRes, lbRes, clearRes, modeRes] = await Promise.all([
        fetch(getApiUrl("/api/v1/alumni/campus-pulse"), { headers }),
        fetch(getApiUrl("/api/v1/alumni/mentorship-requests"), { headers }),
        fetch(getApiUrl("/api/v1/bachs/support-funds"), { headers }),
        fetch(getApiUrl("/api/v1/alumni/contribute-offer"), { headers }),
        fetch(getApiUrl("/api/v1/alumni/class-leaderboard"), { headers }),
        fetch(getApiUrl("/api/v1/payments/alumni/clearance"), { headers }),
        fetch(getApiUrl("/api/v1/settings/academic-mode")),
      ]);

      if (clearRes.ok) {
        const cData = await clearRes.json();
        setClearanceInfo({
          outstandingCount: Number(cData?.outstandingCount || 0),
          outstandingTotal: Number(cData?.outstandingTotal || 0),
        });
      }
      if (modeRes.ok) {
        setAcademicMode(await modeRes.json());
      }

      if (!pulseRes.ok && !reqRes.ok && !supportRes.ok) {
        setLoadError("Could not load your alumni dashboard right now.");
      }
      if (pulseRes.ok) setPulse(await pulseRes.json());
      if (reqRes.ok) {
        const reqData = await reqRes.json();
        setRequests(Array.isArray(reqData?.incoming) ? reqData.incoming : []);
      }
      if (supportRes.ok) {
        const sData = await supportRes.json();
        const fundList: SupportFund[] = Array.isArray(sData?.funds) ? sData.funds : [];
        setFunds(fundList);
        if (fundList.length > 0) {
          setActiveFund((prev) => prev ?? fundList[0]);
        }
        setChapterTotalRaised(Number(sData?.chapterTotalRaised || 0));
        setChapterVerifiedGiftsCount(Number(sData?.chapterVerifiedGiftsCount || 0));
        if (sData?.mySummary) {
          setMyDonationSummary({
            totalDonated: Number(sData.mySummary.totalDonated || 0),
            verifiedCount: Number(sData.mySummary.verifiedCount || 0),
            pendingAmount: Number(sData.mySummary.pendingAmount || 0),
            pendingCount: Number(sData.mySummary.pendingCount || 0),
          });
        }
        setMyDonations(Array.isArray(sData?.myDonations) ? sData.myDonations : []);
        setDonorRoll(Array.isArray(sData?.donorRoll) ? sData.donorRoll : []);
        setBankTransfers(Array.isArray(sData?.transferOptions) ? sData.transferOptions : []);
        setOnlineCheckoutReady(Boolean(sData?.onlineCheckoutReady ?? true));
      }
      if (offerRes.ok) {
        const oData = await offerRes.json();
        setMyOffers(Array.isArray(oData) ? oData : []);
      }
      if (lbRes.ok) {
        const lbData = await lbRes.json();
        setLeaderboard(Array.isArray(lbData?.leaderboard) ? lbData.leaderboard : []);
      }
    } catch {
      setLoadError("Could not connect to the server. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }, [user?.id, getAccessToken]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  // Verify donation return redirect
  useEffect(() => {
    const ref = searchParams?.get("reference");
    if (!ref || !user?.id) return;
    getAccessToken().then((token) =>
      fetch(getApiUrl(`/api/v1/bachs/verify/${encodeURIComponent(ref)}`), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((res) => {
          if (res?.status === "verified" || res?.status === "success") {
            toast.success("Thank you for your donation! Receipt saved.");
            loadDashboard();
          }
        })
        .catch(() => {})
    );
  }, [searchParams, user?.id, getAccessToken, loadDashboard]);

  const handleDonate = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(donationAmount);
    if (!Number.isFinite(numeric) || numeric < 500) {
      toast.error("Please enter at least ₦500.");
      return;
    }
    setDonating(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/bachs/donate"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          amount: numeric,
          fundTitle: activeFund?.title || "General Chapter Support",
          fundId: activeFund?.id,
          note: donationNote.trim() || undefined,
          currency: "NGN",
          showOnDonorRoll,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg =
          data?.error?.message ||
          data?.detail ||
          "Could not start online checkout";
        if (String(msg).toLowerCase().includes("localhost")) {
          setShowTransferClaimForm(true);
        }
        throw new Error(msg);
      }
      if (data.authorizationUrl) {
        window.location.href = data.authorizationUrl;
        return;
      }
      toast.success("Checkout ready.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not process donation right now");
    } finally {
      setDonating(false);
    }
  };

  const handleBankTransferClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(donationAmount);
    if (!Number.isFinite(numeric) || numeric < 500) {
      toast.error("Please enter at least ₦500.");
      return;
    }
    setSubmittingTransferClaim(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/bachs/donate/bank-transfer"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          amount: numeric,
          fundTitle: activeFund?.title || "General Chapter Support",
          fundId: activeFund?.id,
          transferReference: transferReferenceInput.trim() || undefined,
          note: donationNote.trim() || undefined,
          currency: "NGN",
          showOnDonorRoll,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.detail || "Could not record bank transfer claim");
      toast.success("Bank transfer logged! Admin/Finance will confirm it shortly.");
      setTransferReferenceInput("");
      setDonationNote("");
      setShowTransferClaimForm(false);
      await loadDashboard();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not record bank transfer");
    } finally {
      setSubmittingTransferClaim(false);
    }
  };

  const handleCheckDonationStatus = async (reference: string) => {
    setCheckingRef(reference);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/bachs/verify/${encodeURIComponent(reference)}`), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json().catch(() => ({}));
      if (data?.status === "verified" || data?.status === "success") {
        toast.success("Donation verified and added to your receipts!");
      } else {
        toast.info(`Current status: ${data?.status || "pending verification"}`);
      }
      await loadDashboard();
    } catch {
      toast.error("Could not refresh payment status right now.");
    } finally {
      setCheckingRef(null);
    }
  };

  const handleDownloadReceipt = async (reference: string) => {
    setDownloadingRef(reference);
    try {
      const token = await getAccessToken();
      const res = await fetch(
        getApiUrl(`/api/v1/bachs/receipt/pdf?reference=${encodeURIComponent(reference)}`),
        { headers: token ? { Authorization: `Bearer ${token}` } : {} }
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.detail || "Could not download PDF receipt");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `IESA_Receipt_${reference}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not download PDF receipt");
    } finally {
      setDownloadingRef(null);
    }
  };

  const handleSubmitOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingOffer(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/alumni/contribute-offer"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          offerType,
          title: offerTitle,
          organization: offerOrg.trim() || undefined,
          preferredTimeline: offerTimeline.trim() || undefined,
          location: offerLocation.trim() || undefined,
          details: offerDetails,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.detail || "Could not submit offer");
      toast.success("Thank you! Your offer reached Alumni Relations & Chapter Leads.");
      setOfferTitle("");
      setOfferDetails("");
      setOfferTimeline("");
      setShowOfferForm(false);
      await loadDashboard();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not submit offer");
    } finally {
      setSubmittingOffer(false);
    }
  };

  const handleSubmitOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingOnboarding(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/users/me"), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          phone: obPhone.replace(/[\s()-]/g, "").trim() || undefined,
          currentRole: obRole.trim() || undefined,
          currentCompany: obCompany.trim() || undefined,
          industry: obIndustry.trim() || undefined,
          location: obLocation.trim() || undefined,
          linkedinUrl: obLinkedin.trim() || undefined,
          openToMentorship: obMentor,
          openToReferrals: obRefer,
          hasCompletedOnboarding: true,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.detail || "Could not save onboarding profile");
      await refreshProfile();
      setShowOnboardingModal(false);
      toast.success("Career card saved! Welcome to the Alumni Network.");
      await loadDashboard();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save career profile");
    } finally {
      setSavingOnboarding(false);
    }
  };

  const pendingRequests = requests.filter((r) => r.status === "pending");
  const isPendingVerification = user?.alumniVerificationStatus === "pending";
  const profileIncomplete = !user?.currentCompany || !user?.graduationYear || !user?.industry;

  return (
    <div className="min-h-screen bg-[#F2F2F2] text-[#070707]">
      {/* ── Architectural Obsidian Hero + Asymmetric Chamfer Tile ── */}
      <section className="relative bg-[#070707] text-white border-b border-white/[0.12] overflow-x-clip">
        <HeroToroidalVortexCanvas variant="hero" />
        <FilmGrainOverlay opacity={0.5} />
        <LinedGrid dark withTicks />

        <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10 py-12 sm:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-end">
            <div className="lg:col-span-8 space-y-6">
              <FestiveCelebrationBurst audience="alumni" />
              <ChevronEyebrow
                tag={`ALUMNI HOME · ${pulse?.activeSession?.name || "2025/2026"}${academicMode?.isHolidayMode ? " · SESSION BREAK" : ""}`}
                sub="UI IPE"
                dark
              />

              <TextReveal
                as="h1"
                trigger="onAppear"
                duration={140}
                pause={0}
                delay={0}
                text={getFestiveGreeting({
                  audience: "alumni",
                  name: season
                    ? user?.firstName
                      ? `Engr. ${user.firstName}`
                      : "Alumnus"
                    : user?.firstName || "Alumnus",
                  fallbackGreeting: "Welcome back",
                  season,
                })}
                revealColor="#F02B42"
                revealColor2="#FFFFFF"
                beforeColor="rgba(255,255,255,0.12)"
                afterColor="#FFFFFF"
                className="font-display font-bold tracking-[-0.04em] text-4xl sm:text-5xl lg:text-6xl leading-[0.95] text-white"
              />

              <p className="text-sm sm:text-base text-white/70 max-w-2xl leading-relaxed">
                Share internships with UI Industrial Engineering students, respond to mentorship
                requests, connect with fellow graduates, or back department projects.
              </p>

              {/* Tapered-Shadow Keycap Actions */}
              <div className="flex flex-wrap items-center gap-4 pt-2 pb-2">
                {academicMode?.isHolidayMode && (
                  <div className="w-full max-w-2xl mb-1 border border-[#3EA898]/60 bg-[#3EA898]/12 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#7EE0D0]">
                        {academicMode.holidayLabel || "Session Break"} · Peak Placement Window
                      </p>
                      <p className="text-xs sm:text-sm text-white/90">
                        200L SWEP, 300L SIWES &amp; 400L IT students are looking for placements right now.
                      </p>
                    </div>
                    <Link
                      href="/alumni/opportunities"
                      className="shrink-0 inline-flex items-center gap-2 bg-[#3EA898] text-[#070707] px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] hover:bg-white transition-colors"
                    >
                      <span>Post Opening</span>
                      <span aria-hidden="true">→</span>
                    </Link>
                  </div>
                )}
                {clearanceInfo.outstandingCount > 0 && (
                  <div className="w-full max-w-2xl mb-1 border border-[#E0B434]/60 bg-[#E0B434]/12 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#F5D66F]">
                        Departmental Dues Clearance
                      </p>
                      <p className="text-xs sm:text-sm text-white/90">
                        {clearanceInfo.outstandingCount} outstanding Basic Due
                        {clearanceInfo.outstandingCount === 1 ? "" : "s"} ·{" "}
                        <span className="font-bold">
                          ₦{clearanceInfo.outstandingTotal.toLocaleString("en-NG")}
                        </span>
                      </p>
                    </div>
                    <Link
                      href="/alumni/dues"
                      className="shrink-0 inline-flex items-center gap-2 bg-[#E0B434] text-[#070707] px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] hover:bg-white transition-colors"
                    >
                      <span>Settle &amp; Download Receipt</span>
                      <span aria-hidden="true">→</span>
                    </Link>
                  </div>
                )}
                <Link
                  href="/alumni/opportunities"
                  data-cursor="button"
                  className={`${TACTILE_CRIMSON} gap-3 px-6 py-4 font-bold text-sm`}
                >
                  <span>Post a Job or SIWES</span>
                  <span aria-hidden="true">+</span>
                </Link>
                <Link
                  href="/alumni/directory"
                  data-cursor="button"
                  className={`${TACTILE_SNOW} gap-3 px-6 py-4 font-bold text-sm`}
                >
                  <span>Browse Alumni Directory</span>
                  <span aria-hidden="true">→</span>
                </Link>
                <a
                  href="#support"
                  data-cursor="button"
                  className={`${TACTILE_GHOST} gap-3 px-6 py-4 font-bold text-sm`}
                >
                  <span>Chapter Support</span>
                  <span aria-hidden="true">↓</span>
                </a>
              </div>
            </div>

            {/* Chamfered Desk Snapshot with Big Highlighted 3D Gear Icon */}
            <div className="lg:col-span-4">
              <ChamferFrame
                corner="tl"
                borderColor="#8E1121"
                depthColor="#8E1121"
                surfaceClassName="bg-[#101010] text-white group"
                contentClassName="pt-9 pb-6 px-6 sm:px-7"
                centeredDepth
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <span className="nd-label text-[10px] text-[#F02B42]">
                      AT A GLANCE
                    </span>
                    <p className="font-display font-bold text-xl text-white">
                      Quick Summary
                    </p>
                    <p className="text-xs text-white/55">
                      {user?.currentRole || "UI IPE Graduate"}
                      {user?.graduationYear ? ` · Class of ${user.graduationYear}` : ""}
                    </p>
                  </div>
                  <Alumni3DIcon kind="network" size={102} highlight="crimson" />
                </div>

                <div className="mt-6 grid grid-cols-2 border-t border-white/15 pt-4 gap-4">
                  <div>
                    <span className="block text-[10px] uppercase tracking-wider text-white/45">
                      Mentorship
                    </span>
                    <span className="font-display font-bold text-3xl text-white">
                      <OdometerNumber
                        key={`req-${pendingRequests.length}`}
                        value={String(pendingRequests.length).padStart(2, "0")}
                      />
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] uppercase tracking-wider text-white/45">
                      Open Listings
                    </span>
                    <span className="font-display font-bold text-3xl text-[#F02B42]">
                      <OdometerNumber
                        key={`opp-${pulse?.openOpportunitiesCount ?? 0}`}
                        value={String(pulse?.openOpportunitiesCount ?? 0).padStart(2, "0")}
                      />
                    </span>
                  </div>
                </div>
              </ChamferFrame>
            </div>
          </div>

          {isPendingVerification && (
            <div className="mt-8">
              <ChamferFrame
                corner="tr"
                borderColor="#8E1121"
                depthColor="#8E1121"
                surfaceClassName="bg-[#161012] text-white"
                contentClassName="p-4 sm:px-6 sm:py-5 pr-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                centeredDepth
              >
                <p className="text-xs sm:text-sm text-white/85">
                  <strong className="text-[#F02B42] mr-2">VERIFICATION IN REVIEW:</strong>
                  UI IPE Alumni Relations is confirming your graduation record. While reviewing,
                  you can update your career card, browse graduates, or support chapter grants.
                </p>
                <Link
                  href="/alumni/mentorship"
                  data-cursor="button"
                  className={`shrink-0 ${TACTILE_SNOW} px-5 py-2.5 font-bold text-xs`}
                >
                  Update Career Proof →
                </Link>
              </ChamferFrame>
            </div>
          )}

          {profileIncomplete && !isPendingVerification && (
            <div className="mt-8">
              <ChamferFrame
                corner="tr"
                borderColor="#8E1121"
                depthColor="#8E1121"
                surfaceClassName="bg-[#161012] text-white"
                contentClassName="p-4 sm:px-6 sm:py-5 pr-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                centeredDepth
              >
                <p className="text-xs sm:text-sm text-white/85">
                  <strong className="text-[#F02B42] mr-2">PROFILE INCOMPLETE:</strong>
                  Add your company, graduation year, and industry so fellow UI IPE graduates can
                  find and message you.
                </p>
                <Link
                  href="/alumni/mentorship"
                  data-cursor="button"
                  className={`shrink-0 ${TACTILE_SNOW} px-5 py-2.5 font-bold text-xs`}
                >
                  Complete Profile →
                </Link>
              </ChamferFrame>
            </div>
          )}
        </div>

        {/* Kinetic Ticker Ribbon echoing Homepage Architectural Scroll */}
        <div className="relative z-10 border-t border-white/10 bg-[#040404]/90 py-2.5 overflow-hidden nd-marquee-pause">
          <div className="nd-marquee-track items-center gap-10">
            {[...ALUMNI_MARQUEE, ...ALUMNI_MARQUEE].map((item, idx) => (
              <div key={idx} className="inline-flex items-center gap-10 whitespace-nowrap">
                <span className="nd-label text-[10px] text-white/60">{item}</span>
                <span className={`h-1.5 w-1.5 ${getSignalByIndex(idx).barCls}`} aria-hidden="true" />
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Architectural Bento Portals Strip (Mixed Dark, Paper, Crimson + Big 3D Highlights) ── */}
      <section className="relative border-b border-black/15 bg-white overflow-x-clip">
        <LinedGrid withTicks />
        <div className="relative z-10 mx-auto max-w-[1440px]">
          <div className="grid grid-cols-1 md:grid-cols-12 border-x border-black/10 divide-y md:divide-y-0 md:divide-x divide-black/15">
            {/* Tile 1: Dark Grain Jobs Portal (5 cols) */}
            <StaggerReveal
              index={0}
              className="md:col-span-5 relative bg-[#0B0B0B] text-white p-7 sm:p-9 flex flex-col justify-between gap-8 group overflow-hidden"
            >
              <FilmGrainOverlay opacity={0.45} />
              <div className="relative z-10 flex items-start justify-between gap-4">
                <div className="space-y-2">
                  <span className="nd-label text-[10px] text-[#F02B42]">01 / PIPELINE</span>
                  <h2 className="font-display font-bold text-2xl sm:text-3xl text-white tracking-[-0.03em]">
                    Post Jobs & SIWES
                  </h2>
                  <p className="text-sm text-white/65 max-w-xs leading-relaxed">
                    Put internships, entry-level roles, and direct referrals straight onto student
                    dashboards.
                  </p>
                </div>
                <Alumni3DIcon kind="briefcase" size={126} highlight="crimson" />
              </div>

              <div className="relative z-10 pb-2">
                <Link
                  href="/alumni/opportunities"
                  data-cursor="button"
                  className={`${TACTILE_CRIMSON} gap-3 px-5 py-3 font-bold text-xs`}
                >
                  <span>Manage Openings</span>
                  <span>→</span>
                </Link>
              </div>
            </StaggerReveal>

            {/* Tile 2: Editorial Light Mentorship Inbox (4 cols) */}
            <StaggerReveal
              index={1}
              className="md:col-span-4 relative bg-[#FAFAFA]/95 p-7 sm:p-9 flex flex-col justify-between gap-8 group"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-2">
                  <span className="nd-label text-[10px] text-[#15574D]">02 / MENTORSHIP</span>
                  <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#070707] tracking-[-0.03em]">
                    Mentorship
                  </h2>
                  <p className="text-sm text-black/65 leading-relaxed">
                    Accept student requests, review CVs, and share your calendar or call link.
                  </p>
                </div>
                <Alumni3DIcon kind="mentorship" size={118} highlight="dark" />
              </div>

              <div className="flex items-center justify-between pb-2">
                <Link
                  href="/alumni/mentorship?tab=inbox"
                  data-cursor="button"
                  className={`${TACTILE_TEAL} gap-3 px-5 py-3 font-bold text-xs`}
                >
                  <span>Open Inbox ({pendingRequests.length})</span>
                  <span>→</span>
                </Link>
              </div>
            </StaggerReveal>

            {/* Tile 3: Crimson Chapter Backing Tile (3 cols) */}
            <StaggerReveal
              index={2}
              className="md:col-span-3 relative bg-[#F02B42] text-white p-7 sm:p-9 flex flex-col justify-between gap-8 group"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-2">
                  <span className="nd-label text-[10px] text-white/85">03 / SUPPORT</span>
                  <h2 className="font-display font-bold text-2xl text-white tracking-[-0.03em]">
                    Fund IPE
                  </h2>
                </div>
                <Alumni3DIcon kind="grant" size={112} highlight="white" />
              </div>

              <p className="text-xs sm:text-sm text-white/95 leading-relaxed">
                Support lab equipment upgrades and undergraduate SIWES grants at any amount.
              </p>

              <div className="pb-2">
                <a
                  href="#support"
                  data-cursor="button"
                  className={`w-full ${TACTILE_LIGHT} gap-2 px-5 py-3 font-bold text-xs`}
                >
                  <span>Back a Cause</span>
                  <span>↓</span>
                </a>
              </div>
            </StaggerReveal>
          </div>
        </div>
      </section>

      {/* ── Main Content on Architectural Blueprint Gridlines ─────── */}
      <main className="relative overflow-x-clip">
        <LinedGrid withTicks />

        <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10 py-14 sm:py-16 space-y-16">
          {loadError && (
            <div className="border-2 border-[#8E1121] bg-[#FFF1F2] p-4 sm:px-6 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs sm:text-sm font-bold text-[#8E1121]">{loadError}</p>
              <button
                type="button"
                data-cursor="button"
                onClick={() => loadDashboard()}
                className={`px-4 py-2 text-xs font-bold ${TACTILE_DARK}`}
              >
                Retry ↻
              </button>
            </div>
          )}

          {/* Two-Column Chamfered Split Bento */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left: Student Mentorship Requests (7 cols) */}
            <StaggerReveal index={0} className="lg:col-span-7">
              <ChamferFrame
                corner="tl"
                borderColor="#070707"
                depthColor="#070707"
                surfaceClassName="bg-white text-[#070707]"
                contentClassName="pt-9 pb-7 px-6 sm:px-8 space-y-6"
                centeredDepth
              >
                <div className="flex items-start justify-between gap-4 border-b border-black/15 pb-5">
                  <div>
                    <span className="nd-label text-[10px] text-[#F02B42]">
                      MENTORSHIP INBOX
                    </span>
                    <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#070707] mt-1">
                      Mentorship Requests
                    </h2>
                  </div>
                  <span className="shrink-0 px-3 py-1.5 rounded-none bg-[#070707] text-white text-xs font-bold">
                    {pendingRequests.length} Pending
                  </span>
                </div>

                {loading ? (
                  <div className="space-y-3">
                    {[0, 1].map((i) => (
                      <div key={i} className="h-24 bg-black/5 animate-pulse" />
                    ))}
                  </div>
                ) : pendingRequests.length === 0 ? (
                  <div className="border-2 border-dashed border-black/20 p-6 space-y-3 bg-[#FAFAFA]">
                    <p className="text-sm font-medium text-black/75">
                      No pending student requests right now. Make sure your availability toggle is on
                      so students can find you.
                    </p>
                    <Link
                      href="/alumni/mentorship"
                      className="inline-flex items-center gap-2 text-xs font-bold text-[#F02B42] hover:underline"
                    >
                      Manage my availability →
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {pendingRequests.slice(0, 3).map((req) => (
                      <div
                        key={req.id}
                        className="border-2 border-[#070707] bg-[#FAFAFA] p-4 sm:p-5 space-y-2 transition-transform duration-300 hover:-translate-y-0.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-sm text-[#070707]">
                            {req.studentName}
                            {req.studentLevel ? ` (${req.studentLevel})` : ""}
                          </span>
                          <span className="px-2 py-0.5 bg-[#070707] text-white text-[10px] font-bold uppercase tracking-wider">
                            {req.preferredFormat}
                          </span>
                        </div>
                        <p className="text-xs font-bold text-[#F02B42] uppercase tracking-wider">
                          {req.topic}
                        </p>
                        <p className="text-sm text-black/75 line-clamp-2">{req.message}</p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="pb-2">
                  <Link
                    href="/alumni/mentorship?tab=inbox"
                    data-cursor="button"
                    className={`w-full py-3.5 px-5 font-bold text-sm gap-2 ${TACTILE_DARK}`}
                  >
                    <span>Open Mentorship Inbox</span>
                    <span>→</span>
                  </Link>
                </div>
              </ChamferFrame>
            </StaggerReveal>

            {/* Right: Campus Updates (5 cols) */}
            <StaggerReveal index={1} className="lg:col-span-5">
              <ChamferFrame
                corner="tr"
                borderColor="#070707"
                depthColor="#070707"
                surfaceClassName="bg-white text-[#070707]"
                contentClassName="pt-7 pb-7 px-6 sm:px-8 pr-10 space-y-6"
                centeredDepth
              >
                <div className="border-b border-black/15 pb-5">
                  <span className="nd-label text-[10px] text-black/50">ON CAMPUS</span>
                  <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#070707] mt-1">
                    On Campus Right Now
                  </h2>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-black/60">
                      Upcoming Events
                    </span>
                    <Link
                      href="/events"
                      className="text-xs font-bold text-[#F02B42] hover:underline"
                    >
                      All Events ↗
                    </Link>
                  </div>

                  {pulse?.upcomingEvents && pulse.upcomingEvents.length > 0 ? (
                    <div className="space-y-2.5">
                      {pulse.upcomingEvents.slice(0, 3).map((ev) => (
                        <Link
                          key={ev.id}
                          href="/events"
                          className="block border-2 border-black/15 hover:border-[#070707] bg-[#FAFAFA] p-3.5 transition-colors"
                        >
                          <p className="font-bold text-sm text-[#070707]">{ev.title}</p>
                          <p className="text-xs text-black/55 mt-0.5">
                            {ev.date ? new Date(ev.date).toLocaleDateString() : "Upcoming"} ·{" "}
                            {ev.location || "UI Ibadan"}
                          </p>
                        </Link>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-black/55 bg-[#FAFAFA] border border-black/15 p-3.5">
                      No upcoming events scheduled right now.
                    </p>
                  )}
                </div>

                <div className="space-y-3 pt-2 border-t border-black/10">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-black/60">
                      Student Press Stories
                    </span>
                    <Link href="/blog" className="text-xs font-bold text-[#F02B42] hover:underline">
                      Read Blog ↗
                    </Link>
                  </div>

                  {pulse?.recentPress && pulse.recentPress.length > 0 ? (
                    <div className="space-y-2">
                      {pulse.recentPress.slice(0, 2).map((post) => (
                        <Link
                          key={post.id}
                          href={`/blog/${post.slug}`}
                          className="block border-2 border-black/15 hover:border-[#070707] bg-[#FAFAFA] p-3.5 transition-colors"
                        >
                          <p className="font-bold text-sm text-[#070707] line-clamp-1">{post.title}</p>
                          {post.authorName && (
                            <p className="text-xs text-black/55 mt-0.5">By {post.authorName}</p>
                          )}
                        </Link>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-black/55 bg-[#FAFAFA] border border-black/15 p-3.5">
                      No published articles yet.
                    </p>
                  )}
                </div>
              </ChamferFrame>
            </StaggerReveal>
          </section>

          {/* ── Beyond Funding: Talks, Plant Tours & IEPOD Judging ─────── */}
          <ScrollFocusReveal maxBlur={5} maxShift={16}>
            <section>
              <ChamferFrame
                corner="tr"
                borderColor="#070707"
                depthColor="#070707"
                surfaceClassName="bg-white text-[#070707]"
                contentClassName="p-6 sm:p-8 pr-10 space-y-6"
                centeredDepth
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-black/15 pb-5">
                  <div>
                    <span className="nd-label text-[10px] text-[#4B3682]">
                      BEYOND FINANCIAL SUPPORT
                    </span>
                    <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#070707] mt-1">
                      Offer a Workshop, Plant Tour, or IEPOD Session
                    </h2>
                    <p className="text-sm text-black/65 mt-1 max-w-2xl">
                      Host students at your plant/office, teach a practical engineering session, or
                      join the IEPOD judging panel.
                    </p>
                  </div>
                  <div className="pb-1">
                    <button
                      type="button"
                      data-cursor="button"
                      disabled={isPendingVerification}
                      onClick={() => setShowOfferForm((v) => !v)}
                      className={`px-5 py-3 text-xs font-bold disabled:opacity-50 ${
                        showOfferForm ? TACTILE_LIGHT : TACTILE_DARK
                      }`}
                    >
                      {showOfferForm ? "Close Form ×" : "+ Offer a Session or Tour"}
                    </button>
                  </div>
                </div>

                {showOfferForm && (
                  <form onSubmit={handleSubmitOffer} className="space-y-4 bg-[#FAFAFA] border-2 border-[#070707] p-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <select
                        value={offerType}
                        onChange={(e) => setOfferType(e.target.value as typeof offerType)}
                        className="px-3.5 py-3 rounded-none border-2 border-[#070707] bg-white text-xs font-bold"
                      >
                        <option value="Technical Workshop / Talk">Technical Workshop / Talk</option>
                        <option value="Factory / Plant Tour">Factory / Plant Tour</option>
                        <option value="IEPOD Judge / Panelist">IEPOD Judge / Panelist</option>
                        <option value="Project / Cohort Sponsorship">Project / Cohort Sponsorship</option>
                      </select>
                      <input
                        required
                        minLength={4}
                        value={offerTitle}
                        onChange={(e) => setOfferTitle(e.target.value)}
                        placeholder="Title (e.g. Lean Operations Tour)"
                        className="px-3.5 py-3 rounded-none border-2 border-[#070707] bg-white text-xs"
                      />
                      <input
                        value={offerOrg}
                        onChange={(e) => setOfferOrg(e.target.value)}
                        placeholder="Organization / Plant"
                        className="px-3.5 py-3 rounded-none border-2 border-[#070707] bg-white text-xs"
                      />
                      <input
                        value={offerTimeline}
                        onChange={(e) => setOfferTimeline(e.target.value)}
                        placeholder="Timeline (e.g. Next Semester)"
                        className="px-3.5 py-3 rounded-none border-2 border-[#070707] bg-white text-xs"
                      />
                    </div>
                    <textarea
                      required
                      minLength={15}
                      rows={3}
                      value={offerDetails}
                      onChange={(e) => setOfferDetails(e.target.value)}
                      placeholder="Describe audience size, virtual/in-person details, or how chapter leads should coordinate with you..."
                      className="w-full px-4 py-3 rounded-none border-2 border-[#070707] bg-white text-sm"
                    />
                    <div className="pb-1">
                      <button
                        type="submit"
                        data-cursor="button"
                        disabled={
                          submittingOffer ||
                          offerTitle.trim().length < 4 ||
                          offerDetails.trim().length < 15
                        }
                        className={`px-6 py-3 font-bold text-xs ${TACTILE_CRIMSON}`}
                      >
                        {submittingOffer ? "Submitting..." : "Send Offer to Chapter Organizers →"}
                      </button>
                    </div>
                  </form>
                )}

                {myOffers.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {myOffers.slice(0, 3).map((offer) => (
                      <div
                        key={offer.id}
                        className="border-2 border-black/15 bg-[#FAFAFA] p-4 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#F02B42]">
                            {offer.offerType}
                          </span>
                          <span className="px-2 py-0.5 bg-[#070707] text-white text-[10px] font-bold uppercase">
                            {offer.status}
                          </span>
                        </div>
                        <p className="font-bold text-sm text-[#070707]">{offer.title}</p>
                        {offer.preferredTimeline && (
                          <p className="text-xs text-black/55">{offer.preferredTimeline}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </ChamferFrame>
            </section>
          </ScrollFocusReveal>

          {/* ── Scroll-Triggered Bento: Support & General Donations ─────── */}
          <ScrollFocusReveal maxBlur={6} maxShift={22}>
            <section id="support" className="scroll-mt-16">
              <ChamferFrame
                corner="tl-br"
                borderColor="#070707"
                depthColor="#070707"
                surfaceClassName="bg-white text-[#070707]"
                contentClassName="p-0"
                centeredDepth
              >
                <div className="grid grid-cols-1 lg:grid-cols-12">
                  {/* Dark Grain Left Column showcasing Big Highlighted 3D Grant Icon */}
                  <div className="lg:col-span-5 relative bg-[#0B0B0B] text-white p-8 sm:p-10 pt-10 flex flex-col justify-between gap-8 overflow-hidden group">
                    <FilmGrainOverlay opacity={0.5} />
                    <LinedGrid dark withTicks />

                    <div className="relative z-10 space-y-6">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <span className="inline-block px-3 py-1 bg-[#F02B42] text-white text-[11px] font-bold uppercase tracking-wider">
                            Give Back
                          </span>
                          <h2 className="font-display font-bold text-3xl sm:text-4xl text-white mt-3 leading-[1.02]">
                            Support &amp; Donations
                          </h2>
                        </div>
                        <Alumni3DIcon kind="grant" size={140} highlight="crimson" />
                      </div>

                      <p className="text-sm text-white/75 leading-relaxed">
                        Back student SIWES grants, workshop equipment, and department projects across
                        UI Industrial Engineering.
                      </p>

                      {/* Chapter Total & Personal Giving Telemetry */}
                      <div className="grid grid-cols-2 gap-3 pt-1">
                        <div className="border border-white/15 bg-[#141414] p-3.5">
                          <span className="block nd-label text-[9px] text-white/50">
                            TOTAL RAISED
                          </span>
                          <span className="mt-1 block font-display font-bold text-xl text-white">
                            ₦{chapterTotalRaised.toLocaleString()}
                          </span>
                          <span className="block text-[10px] text-white/50 mt-0.5">
                            {chapterVerifiedGiftsCount} verified gift{chapterVerifiedGiftsCount === 1 ? "" : "s"}
                          </span>
                        </div>
                        <div className="border border-[#F02B42]/50 bg-[#F02B42]/10 p-3.5">
                          <span className="block nd-label text-[9px] text-[#F02B42]">
                            YOUR TOTAL DONATED
                          </span>
                          <span className="mt-1 block font-display font-bold text-xl text-white">
                            ₦{myDonationSummary.totalDonated.toLocaleString()}
                          </span>
                          <span className="block text-[10px] text-white/65 mt-0.5">
                            {myDonationSummary.verifiedCount} verified
                            {myDonationSummary.pendingCount > 0
                              ? ` · ₦${myDonationSummary.pendingAmount.toLocaleString()} pending`
                              : ""}
                          </span>
                        </div>
                      </div>
                    </div>

                    {bankTransfers.length > 0 && (
                      <div className="relative z-10 border-2 border-white/20 bg-[#141414] p-5 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="nd-label text-[10px] text-[#F02B42]">
                            DIRECT BANK TRANSFER OPTION
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowTransferClaimForm((v) => !v)}
                            className="text-[11px] font-bold text-white underline hover:text-[#F02B42]"
                          >
                            {showTransferClaimForm ? "Hide Form ×" : "Already Transferred?"}
                          </button>
                        </div>
                        {bankTransfers.map((acct, idx) => (
                          <div key={idx} className="flex items-center justify-between gap-3 text-xs text-white/80">
                            <div className="space-y-0.5 min-w-0">
                              <p className="font-bold text-white text-sm">
                                {acct.bankName} · {acct.accountNumber}
                              </p>
                              <p className="text-white/55 truncate">{acct.accountName}</p>
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(acct.accountNumber);
                                  toast.success("Account number copied");
                                } catch {
                                  toast.error("Could not copy account number");
                                }
                              }}
                              className="shrink-0 px-3 py-1.5 border border-white/30 bg-white/[0.06] hover:bg-white hover:text-[#070707] font-mono text-[10px] font-bold uppercase tracking-[0.1em] transition-colors cursor-pointer"
                            >
                              Copy No.
                            </button>
                          </div>
                        ))}
                        {showTransferClaimForm && (
                          <form
                            onSubmit={handleBankTransferClaim}
                            className="pt-3 border-t border-white/15 space-y-2.5"
                          >
                            <p className="text-[11px] text-white/70">
                              Log your ₦{Number(donationAmount || 0).toLocaleString()} transfer for{" "}
                              <strong className="text-white">{activeFund?.title || "General Chapter Support"}</strong>{" "}
                              so Finance/Admin can verify &amp; issue your PDF receipt.
                            </p>
                            <input
                              type="text"
                              value={transferReferenceInput}
                              onChange={(e) => setTransferReferenceInput(e.target.value)}
                              maxLength={80}
                              placeholder="Bank session / teller reference (optional)"
                              className="w-full px-3 py-2 rounded-none border border-white/25 bg-[#090909] text-xs text-white placeholder:text-white/40 focus:outline-none focus:border-[#F02B42]"
                            />
                            <button
                              type="submit"
                              disabled={
                                submittingTransferClaim ||
                                !Number.isFinite(Number(donationAmount)) ||
                                Number(donationAmount) < 500
                              }
                              className="w-full py-2.5 bg-[#F02B42] hover:bg-white hover:text-black text-white text-xs font-bold transition-colors disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-[#F02B42] disabled:hover:text-white"
                            >
                              {submittingTransferClaim ? "Logging Transfer..." : "Log Bank Transfer Claim ✓"}
                            </button>
                          </form>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Right White Form Column */}
                  <div className="lg:col-span-7 p-6 sm:p-10 space-y-6 bg-white">
                    <form onSubmit={handleDonate} className="space-y-6">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-black/60 mb-3">
                          1. Choose What You Want to Support
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                          {funds.map((fund) => {
                            const selected = activeFund?.id === fund.id;
                            const target = Number(fund.targetAmount || 0);
                            const raised = Number(fund.raisedAmount || 0);
                            const pct = target > 0 ? Math.min(100, Math.round((raised / target) * 100)) : 0;
                            return (
                              <button
                                key={fund.id}
                                type="button"
                                data-cursor="button"
                                onClick={() => {
                                  setActiveFund(fund);
                                  if (fund.suggestedAmounts?.length) {
                                    setDonationAmount(
                                      String(fund.suggestedAmounts[1] || fund.suggestedAmounts[0])
                                    );
                                  }
                                }}
                                className={`text-left p-4 rounded-none border-2 transition-all duration-150 flex flex-col justify-between gap-3 ${
                                  selected
                                    ? "border-[#8E1121] bg-[#070707] text-white"
                                    : "border-black/20 bg-[#FAFAFA] text-[#070707] hover:border-[#070707]"
                                }`}
                              >
                                <div>
                                  <p className="font-bold text-sm leading-snug">{fund.title}</p>
                                  <p
                                    className={`text-xs mt-1.5 line-clamp-2 ${
                                      selected ? "text-white/75" : "text-black/60"
                                    }`}
                                  >
                                    {fund.description}
                                  </p>
                                </div>

                                {target > 0 && (
                                  <div className="space-y-1 pt-2 border-t border-current/15">
                                    <div className="h-1.5 w-full bg-current/15 overflow-hidden">
                                      <div
                                        className="h-full bg-[#F02B42]"
                                        style={{ width: `${pct}%` }}
                                      />
                                    </div>
                                    <div className="flex items-center justify-between text-[10px] font-bold uppercase">
                                      <span>₦{raised.toLocaleString()} raised</span>
                                      <span className={selected ? "text-white/60" : "text-black/50"}>
                                        {pct}% of ₦{(target / 1000).toLocaleString()}k
                                      </span>
                                    </div>
                                  </div>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-bold uppercase tracking-wider text-black/60 mb-2">
                            2. Amount (NGN)
                          </label>
                          <div className="flex flex-wrap gap-2.5 mb-3 pb-1">
                            {(activeFund?.suggestedAmounts || [5000, 10000, 25000, 50000]).map((amt) => {
                              const isSelected = Number(donationAmount) === amt;
                              return (
                                <button
                                  key={amt}
                                  type="button"
                                  data-cursor="button"
                                  onClick={() => setDonationAmount(String(amt))}
                                  className={`px-3 py-1.5 text-xs font-bold ${
                                    isSelected ? TACTILE_CRIMSON : TACTILE_LIGHT
                                  }`}
                                >
                                  ₦{amt.toLocaleString()}
                                </button>
                              );
                            })}
                          </div>
                          <div className="nd-corner-tri nd-focus-line">
                            <input
                              type="number"
                              min={500}
                              step={500}
                              value={donationAmount}
                              onChange={(e) => setDonationAmount(e.target.value)}
                              className="w-full px-4 py-3 rounded-none border-2 border-[#070707] bg-[#FAFAFA] font-bold text-sm text-[#070707] focus:outline-none focus:bg-white"
                              placeholder="Enter amount (min ₦500)"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-bold uppercase tracking-wider text-black/60 mb-2">
                            Optional Note / Dedication
                          </label>
                          <div className="nd-corner-tri nd-focus-line sm:mt-10">
                            <input
                              type="text"
                              value={donationNote}
                              onChange={(e) => setDonationNote(e.target.value)}
                              maxLength={200}
                              className="w-full px-4 py-3 rounded-none border-2 border-[#070707] bg-[#FAFAFA] text-sm text-[#070707] focus:outline-none focus:bg-white"
                              placeholder="e.g. For 400L Lab Workshop"
                            />
                          </div>
                        </div>
                      </div>

                      <AlumniToggle
                        checked={showOnDonorRoll}
                        onChange={setShowOnDonorRoll}
                        title="Show my name on the Donor Roll"
                        description="Switch off to give anonymously."
                        onLabel="PUBLIC"
                        offLabel="ANON"
                        accent="crimson"
                        compact
                      />

                      <div className="pb-2">
                        <button
                          type="submit"
                          data-cursor="button"
                          disabled={
                            donating ||
                            !onlineCheckoutReady ||
                            !Number.isFinite(Number(donationAmount)) ||
                            Number(donationAmount) < 500
                          }
                          className={`w-full sm:w-auto px-8 py-4 font-bold text-sm ${TACTILE_CRIMSON}`}
                        >
                          {donating
                            ? "Starting Secure Checkout..."
                            : `Donate ₦${Number(donationAmount || 0).toLocaleString()} Now →`}
                        </button>
                      </div>
                    </form>

                    {donorRoll.length > 0 && (
                      <div className="pt-5 border-t border-black/15 space-y-3">
                        <p className="text-xs font-bold uppercase tracking-wider text-black/60">
                          Recent Chapter Supporters
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {donorRoll.slice(0, 4).map((entry) => (
                            <div
                              key={entry.id}
                              className="border border-black/15 bg-[#FAFAFA] px-4 py-2.5 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="font-bold text-xs text-[#070707] truncate">
                                  {entry.displayName}
                                  {entry.gradYear ? ` · '${String(entry.gradYear).slice(-2)}` : ""}
                                </p>
                                <p className="text-[11px] text-black/55 truncate">{entry.fundTitle}</p>
                              </div>
                              <span className="font-bold text-xs text-[#F02B42] shrink-0">
                                ₦{Number(entry.amount || 0).toLocaleString()}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="pt-5 border-t border-black/15 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-bold uppercase tracking-wider text-black/60">
                          Your Contributions Ledger ({myDonations.length})
                        </p>
                        <span className="text-xs font-bold text-[#070707]">
                          Verified Personal Total: ₦{myDonationSummary.totalDonated.toLocaleString()}
                        </span>
                      </div>
                      {myDonations.length === 0 ? (
                        <div className="border border-black/15 bg-[#FAFAFA] px-4 py-4 text-xs text-black/60">
                          You have not made a logged chapter contribution yet. Contributions via online
                          checkout or direct bank transfer appear here with status tracking and downloadable
                          PDF receipts.
                        </div>
                      ) : (
                        <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                          {myDonations.map((d) => {
                            const isVerified = d.status === "verified";
                            const isPending = d.status === "pending";
                            return (
                              <div
                                key={d.id}
                                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-2 border-black/15 bg-[#FAFAFA] px-4 py-3"
                              >
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <p className="font-bold text-xs text-[#070707]">{d.fundTitle}</p>
                                    <span
                                      className={`px-2 py-0.5 text-[10px] font-bold uppercase ${
                                        isVerified
                                          ? "bg-[#070707] text-white"
                                          : isPending
                                            ? "bg-[#F02B42]/15 text-[#F02B42]"
                                            : "bg-black/10 text-black/60"
                                      }`}
                                    >
                                      {d.status}
                                    </span>
                                    <span className="text-[10px] uppercase text-black/45">
                                      {d.paymentMethod === "bank_transfer" ? "Bank Transfer" : "Online"}
                                    </span>
                                  </div>
                                  <p className="text-xs text-black/65 mt-0.5">
                                    ₦{Number(d.amount || 0).toLocaleString()} ·{" "}
                                    {d.createdAt ? new Date(d.createdAt).toLocaleDateString() : "Recorded"} ·{" "}
                                    <span className="font-mono text-[10px] text-black/45">{d.reference}</span>
                                  </p>
                                  {d.note && (
                                    <p className="text-[11px] text-black/55 mt-0.5 italic">
                                      &ldquo;{d.note}&rdquo;
                                    </p>
                                  )}
                                </div>
                                <div className="shrink-0 flex items-center gap-2">
                                  {isVerified ? (
                                    <button
                                      type="button"
                                      disabled={downloadingRef === d.reference}
                                      onClick={() => handleDownloadReceipt(d.reference)}
                                      className={`${TACTILE_LIGHT} px-3 py-1.5 text-[11px] font-bold disabled:opacity-50`}
                                    >
                                      {downloadingRef === d.reference ? "Downloading..." : "PDF Receipt ↓"}
                                    </button>
                                  ) : isPending && d.paymentMethod !== "bank_transfer" ? (
                                    <button
                                      type="button"
                                      disabled={checkingRef === d.reference}
                                      onClick={() => handleCheckDonationStatus(d.reference)}
                                      className={`${TACTILE_LIGHT} px-3 py-1.5 text-[11px] font-bold disabled:opacity-50`}
                                    >
                                      {checkingRef === d.reference ? "Checking..." : "Refresh Status ↻"}
                                    </button>
                                  ) : isPending ? (
                                    <span className="text-[11px] font-bold text-[#F02B42]">
                                      Awaiting Finance Review
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </ChamferFrame>
            </section>
          </ScrollFocusReveal>

          {/* ── Year-over-Year Class Set Mobilization Leaderboard ──────── */}
          {leaderboard.length > 0 && (
            <ScrollFocusReveal maxBlur={5} maxShift={16}>
              <section>
                <ChamferFrame
                  corner="tr"
                  borderColor="#070707"
                  depthColor="#070707"
                  surfaceClassName="bg-[#0B0B0B] text-white"
                  contentClassName="p-6 sm:p-8 pr-10 space-y-5"
                  centeredDepth
                >
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/15 pb-4">
                    <div>
                      <span className="nd-label text-[10px] text-[#F02B42]">
                        CLASS STANDINGS
                      </span>
                      <h2 className="font-display font-bold text-2xl sm:text-3xl text-white mt-1">
                        Graduating Set Leaderboard
                      </h2>
                      <p className="text-xs sm:text-sm text-white/65 mt-1 max-w-xl">
                        Anonymous totals of verified gifts and active mentors grouped by graduating
                        set.
                      </p>
                    </div>
                    {user?.graduationYear && (
                      <a
                        href="#support"
                        data-cursor="button"
                        className={`shrink-0 px-5 py-2.5 text-xs font-bold ${TACTILE_CRIMSON}`}
                      >
                        Back Class of &rsquo;{String(user.graduationYear).slice(-2)} ↑
                      </a>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    {leaderboard.slice(0, 8).map((row) => {
                      const isMySet = user?.graduationYear === row.graduationYear;
                      const isTop = row.rank === 1;
                      return (
                        <div
                          key={row.graduationYear}
                          className={`p-4 border-2 transition-colors ${
                            isMySet
                              ? "border-[#F02B42] bg-[#161012]"
                              : isTop
                                ? "border-[#E0B434] bg-[#16140E]"
                                : "border-white/15 bg-[#141414]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`font-mono text-[11px] font-bold ${
                                isTop ? "text-[#E0B434]" : "text-[#F02B42]"
                              }`}
                            >
                              #{String(row.rank).padStart(2, "0")}
                            </span>
                            {isMySet ? (
                              <span className="px-2 py-0.5 bg-[#F02B42] text-white text-[9px] font-bold uppercase">
                                Your Set
                              </span>
                            ) : isTop ? (
                              <span className="px-2 py-0.5 bg-[#E0B434] text-[#070707] text-[9px] font-bold uppercase">
                                Leading
                              </span>
                            ) : null}
                          </div>
                          <p className="font-display font-bold text-xl text-white mt-1.5">
                            Class of {row.graduationYear}
                          </p>
                          <div className="mt-3 pt-2.5 border-t border-white/10 space-y-1 text-xs">
                            <p className="font-bold text-white">
                              ₦{Number(row.raisedAmount || 0).toLocaleString()} backed
                            </p>
                            <p className="text-white/60">
                              {row.mentorsCount} mentor{row.mentorsCount === 1 ? "" : "s"} ·{" "}
                              {row.verifiedAlumniCount} verified alumni
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </ChamferFrame>
              </section>
            </ScrollFocusReveal>
          )}
        </div>
      </main>

      {/* Google / First-Time Alumni Career Card Onboarding Modal */}
      {showOnboardingModal && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-xl nd-modal-in bg-white border-2 border-[#070707] shadow-[0_24px_80px_rgba(0,0,0,0.6)] p-6 sm:p-8 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 border-b border-black/15 pb-4">
              <div>
                <span className="nd-label text-[10px] text-[#F02B42]">ONE-STEP ALUMNI SETUP</span>
                <h2 className="font-display font-bold text-2xl text-[#070707] mt-1">
                  Complete Your Career Card
                </h2>
                <p className="text-xs text-black/65 mt-1">
                  Add your current role and contact details so students and Alumni Relations can
                  verify and reach you.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  try {
                    if (user?.id) sessionStorage.setItem(`alumni_ob_dismissed_${user.id}`, "1");
                  } catch {
                    // ignore
                  }
                  setShowOnboardingModal(false);
                }}
                className="text-xs font-bold text-black/55 hover:text-black shrink-0"
              >
                Skip for now ×
              </button>
            </div>

            <form onSubmit={handleSubmitOnboarding} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-black/60 mb-1">
                    Current Role *
                  </label>
                  <input
                    required
                    value={obRole}
                    onChange={(e) => setObRole(e.target.value)}
                    placeholder="e.g. Process Engineer"
                    className="w-full px-3.5 py-2.5 rounded-none border-2 border-[#070707] bg-[#FAFAFA] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-black/60 mb-1">
                    Company / Organization *
                  </label>
                  <input
                    required
                    value={obCompany}
                    onChange={(e) => setObCompany(e.target.value)}
                    placeholder="e.g. Shell / Paystack / Nestle"
                    className="w-full px-3.5 py-2.5 rounded-none border-2 border-[#070707] bg-[#FAFAFA] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-black/60 mb-1">
                    Industry Sector *
                  </label>
                  <input
                    required
                    value={obIndustry}
                    onChange={(e) => setObIndustry(e.target.value)}
                    placeholder="e.g. Manufacturing & Supply Chain"
                    className="w-full px-3.5 py-2.5 rounded-none border-2 border-[#070707] bg-[#FAFAFA] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-black/60 mb-1">
                    City &amp; Country
                  </label>
                  <input
                    value={obLocation}
                    onChange={(e) => setObLocation(e.target.value)}
                    placeholder="e.g. Lagos, Nigeria"
                    className="w-full px-3.5 py-2.5 rounded-none border-2 border-[#070707] bg-[#FAFAFA] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-black/60 mb-1">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    value={obPhone}
                    onChange={(e) => setObPhone(e.target.value)}
                    placeholder={PUBLIC_CONTACT_PHONE}
                    className="w-full px-3.5 py-2.5 rounded-none border-2 border-[#070707] bg-[#FAFAFA] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-black/60 mb-1">
                    LinkedIn Profile URL
                  </label>
                  <input
                    value={obLinkedin}
                    onChange={(e) => setObLinkedin(e.target.value)}
                    placeholder="https://linkedin.com/in/..."
                    className="w-full px-3.5 py-2.5 rounded-none border-2 border-[#070707] bg-[#FAFAFA] text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <AlumniToggle
                  checked={obMentor}
                  onChange={setObMentor}
                  title="Open to student mentorship"
                  onLabel="OPEN"
                  offLabel="OFF"
                  accent="teal"
                  compact
                />
                <AlumniToggle
                  checked={obRefer}
                  onChange={setObRefer}
                  title="Open to SIWES / Job referrals"
                  onLabel="OPEN"
                  offLabel="OFF"
                  accent="lime"
                  compact
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                <button
                  type="submit"
                  disabled={
                    savingOnboarding ||
                    !obRole.trim() ||
                    !obCompany.trim() ||
                    !obIndustry.trim()
                  }
                  className={`px-7 py-3.5 text-xs font-bold ${TACTILE_CRIMSON}`}
                >
                  {savingOnboarding ? "Saving Card..." : "Save & Enter Alumni Portal →"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AlumniDashboardPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#070707]" />}>
      <AlumniDashboardInner />
    </Suspense>
  );
}
