"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { getReceiptData, ReceiptData, getApiUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { IesaLogo } from "@/components/ui/IesaLogo";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { TACTILE_DARK, TACTILE_LIGHT } from "@/components/student/StudentPrimitives";
import { QRCodeSVG } from "qrcode.react";

function formatDate(dateString: string | null | undefined) {
  if (!dateString) return "TBD";
  try {
    return new Date(dateString).toLocaleDateString("en-NG", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  } catch {
    return dateString;
  }
}

function formatTime(dateString: string | null | undefined) {
  if (!dateString) return "";
  try {
    return new Date(dateString).toLocaleTimeString("en-NG", {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function generateTicketId(reference: string) {
  const short = (reference || "").replace(/[^A-Za-z0-9]/g, "").slice(-8).toUpperCase();
  return `IESA-${short || "00000000"}`;
}

function TicketContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, getAccessToken } = useAuth();

  const eventId = searchParams.get("event");
  const reference = searchParams.get("ref");

  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [eventData, setEventData] = useState<{
    title: string;
    date: string;
    endDate?: string;
    location: string;
    category: string;
    imageUrl?: string;
    description?: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const fetchData = async () => {
      try {
        let hasEventData = false;
        if (eventId) {
          try {
            const token = await getAccessToken();
            const res = await fetch(getApiUrl(`/api/v1/events/${eventId}`), {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (res.ok) {
              const data = await res.json();
              hasEventData = true;
              setEventData({
                title: data.title,
                date: data.date,
                endDate: data.endDate,
                location: data.location,
                category: data.category,
                imageUrl: data.imageUrl,
                description: data.description,
              });
            }
          } catch {
            // fallback to receipt event info
          }
        }

        if (reference) {
          try {
            const data = await getReceiptData(reference);
            setReceipt(data);
            if (!hasEventData && data.event) {
              setEventData({
                title: data.event.title,
                date: data.event.date || "",
                location: data.event.location,
                category: data.event.category,
              });
            }
          } catch {
            // non-fatal
          }
        }

        if (!eventId && !reference) {
          setError("Missing event or reference parameters");
        }
      } catch {
        setError("Failed to load ticket information");
      } finally {
        setLoading(false);
      }
    };

    void fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId, reference]);

  useEffect(() => {
    if (!eventData && !receipt) return;
    const prevTitle = document.title;
    const docTitle = eventData?.title || receipt?.event?.title || receipt?.payment?.title || "Event";
    const docLoc = eventData?.location || receipt?.event?.location || "TBD";
    const docCat = eventData?.category || receipt?.event?.category || "Event";
    const docPassId = generateTicketId(reference || eventId || "XXXXX");
    document.title = `IESAUI Event Pass - ${docTitle}`;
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
    setMeta("description", `Official Event Pass | ${docTitle} | ${docLoc} | Pass ${docPassId}`);
    setMeta("keywords", ["IESAUI", "University of Ibadan", "Event Pass", docCat, docPassId].filter(Boolean).join(", "));
    return () => {
      document.title = prevTitle;
    };
  }, [eventData, receipt, reference, eventId]);

  if (loading) {
    return (
      <div className="min-h-[60vh] bg-[#F2F2F2] flex items-center justify-center">
        <div className="text-center space-y-3">
          <GearSpinner size={34} className="text-[#070707] mx-auto" label="Loading ticket" />
          <p className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-black/60">
            Loading pass...
          </p>
        </div>
      </div>
    );
  }

  if (error || (!eventData && !receipt)) {
    return (
      <div className="min-h-[60vh] bg-[#F2F2F2] flex items-center justify-center px-4 py-12">
        <div className="bg-white border-2 border-[#070707] border-t-4 border-t-[#F02B42] p-8 max-w-md w-full text-center space-y-4">
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#F02B42]">
            Pass Unavailable
          </span>
          <h2 className="font-display font-bold text-2xl text-[#070707]">Ticket Not Found</h2>
          <p className="text-sm text-black/65">{error || "This event pass does not exist."}</p>
          <button
            type="button"
            onClick={() => router.push("/dashboard/events")}
            className={`${TACTILE_DARK} px-6 py-2.5 text-xs font-bold`}
          >
            Back to Events
          </button>
        </div>
      </div>
    );
  }

  const title = eventData?.title || receipt?.event?.title || receipt?.payment?.title || "Event";
  const location = eventData?.location || receipt?.event?.location || "TBD";
  const category = eventData?.category || receipt?.event?.category || "Event";
  const date = eventData?.date || receipt?.event?.date || "";
  const ticketId = generateTicketId(reference || eventId || "XXXXX");
  const attendeeName = receipt?.student?.name || (user ? `${user.firstName} ${user.lastName}` : "Attendee");
  const attendeeMatric = receipt?.student?.matricNumber || "";
  const amount = receipt?.payment?.amount;
  const payDate = receipt?.transaction?.date;
  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : (process.env.NEXT_PUBLIC_SITE_URL || "https://iesaui.org").replace(/\/$/, "");
  const passParams = new URLSearchParams();
  if (eventId) passParams.set("event", eventId);
  if (reference) passParams.set("ref", reference);
  const ticketQrUrl = passParams.toString()
    ? `${origin}/dashboard/ticket?${passParams.toString()}`
    : reference
      ? `${origin}/dashboard/receipt?ref=${encodeURIComponent(reference)}`
      : `${origin}/dashboard/events`;

  return (
    <div className="min-h-screen bg-[#F2F2F2] py-8 px-4 print:bg-white print:py-0">
      <div className="max-w-2xl mx-auto">
        {/* Actions */}
        <div className="flex items-center justify-between gap-3 mb-6 print:hidden">
          <button
            type="button"
            onClick={() => router.push("/dashboard/events")}
            className={`${TACTILE_LIGHT} px-4 py-2 text-xs font-bold`}
          >
            ← Events
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className={`${TACTILE_DARK} px-5 py-2 text-xs font-bold`}
          >
            Print Pass
          </button>
        </div>

        {/* Swiss-Brutalist Boarding Pass */}
        <div
          className="bg-white border-2 border-[#070707] shadow-[6px_6px_0_0_#070707]"
          data-doc-type="iesaui-event-pass"
          data-doc-pass-id={ticketId}
          data-doc-issuer="IESAUI — Dept. of Industrial & Production Engineering, University of Ibadan"
        >
          {/* Crimson top bar */}
          <div className="h-2 bg-[#F02B42]" />

          {/* Obsidian Hero */}
          <div className="bg-[#070707] text-white p-6 sm:p-8 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="shrink-0 bg-white border-2 border-white p-1 flex items-center justify-center">
                  <IesaLogo size={30} />
                </div>
                <div>
                  <p className="font-display font-bold text-base leading-none tracking-[-0.03em]">
                    iesaui<span className="text-[#F02B42]">®</span>
                  </p>
                  <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-white/50 mt-0.5">
                    Official Event Pass
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 bg-[#F02B42] font-mono text-[10px] font-bold uppercase tracking-[0.12em]">
                {category}
              </span>
            </div>

            <h1 className="font-display font-bold text-3xl sm:text-4xl tracking-[-0.035em] leading-[1.06]">
              {title}
            </h1>
          </div>

          {/* Perforated tear-line */}
          <div className="border-t-2 border-dashed border-[#070707] relative">
            <span className="absolute -left-2 -top-2 w-4 h-4 bg-[#F2F2F2] border-r-2 border-[#070707] print:hidden" />
            <span className="absolute -right-2 -top-2 w-4 h-4 bg-[#F2F2F2] border-l-2 border-[#070707] print:hidden" />
          </div>

          {/* Pass Body */}
          <div className="relative p-6 sm:p-8 space-y-6 overflow-hidden">
            {/* Subtle background logo watermark */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/assets/images/logo.png"
              alt=""
              aria-hidden="true"
              className="pointer-events-none select-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-[8deg] w-56 h-56 opacity-[0.075] print:opacity-[0.085]"
            />
            <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 gap-5 pb-5 border-b border-black/15">
              <div>
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-black/45 mb-1">
                  Date &amp; Time
                </p>
                <p className="font-display font-bold text-lg text-[#070707] leading-tight">
                  {formatDate(date)}
                </p>
                {formatTime(date) && (
                  <p className="font-mono text-xs text-black/60 mt-0.5">{formatTime(date)}</p>
                )}
              </div>
              <div>
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-black/45 mb-1">
                  Venue
                </p>
                <p className="font-display font-bold text-lg text-[#070707] leading-tight">{location}</p>
              </div>
            </div>

            {/* Attendee + QR Stub */}
            <div className="relative z-10 border-2 border-[#070707] bg-[#FAFAFA] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
              <div className="space-y-3 min-w-0">
                <div>
                  <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-black/45">
                    Attendee
                  </p>
                  <p className="font-display font-bold text-xl text-[#070707] truncate">{attendeeName}</p>
                  {attendeeMatric && (
                    <p className="font-mono text-xs text-black/60">{attendeeMatric}</p>
                  )}
                </div>
                <div>
                  <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-black/45">
                    Pass ID
                  </p>
                  <p className="font-mono text-sm font-bold text-[#070707] tracking-wider">{ticketId}</p>
                </div>
                <span className="inline-block px-2.5 py-0.5 bg-[#84CC3D] border border-[#070707] font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#070707]">
                  Confirmed · Admit One
                </span>
              </div>
              <div className="bg-white border-2 border-[#070707] p-2.5 shrink-0 self-start sm:self-center">
                <QRCodeSVG value={ticketQrUrl} size={112} level="M" fgColor="#070707" bgColor="#FFFFFF" />
              </div>
            </div>

            {amount != null && (
              <div className="flex items-center justify-between border-t border-black/15 pt-4">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-black/45">Amount Paid</p>
                  <p className="font-display font-bold text-2xl text-[#070707]">
                    ₦{Number(amount).toLocaleString()}
                  </p>
                </div>
                {payDate && (
                  <div className="text-right">
                    <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-black/45">Paid On</p>
                    <p className="font-mono text-xs font-bold text-black/75">{formatDate(payDate)}</p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="bg-[#070707] text-white/60 px-6 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-2 font-mono text-[9.5px] uppercase tracking-[0.1em]">
            <span>iesaui® · University of Ibadan</span>
            <span>{reference || ticketId}</span>
          </div>
        </div>

        <p className="text-center font-mono text-[10px] uppercase tracking-[0.12em] text-black/45 mt-5 print:hidden">
          Present this pass (printed or on screen) at the entrance for check-in.
        </p>
      </div>
    </div>
  );
}

export default function TicketPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[60vh] bg-[#F2F2F2] flex items-center justify-center">
          <GearSpinner size={30} className="text-[#070707]" label="Loading pass" />
        </div>
      }
    >
      <TicketContent />
    </Suspense>
  );
}
