"use client";

import { QRCodeSVG } from "qrcode.react";
import { X } from "lucide-react";

interface EventTicketModalProps {
  isOpen: boolean;
  onClose: () => void;
  event: {
    id?: string;
    _id?: string;
    title?: string;
    date?: string;
    time?: string;
    location?: string;
  } | null;
  userId: string;
  reference?: string;
}

export function EventTicketModal({ isOpen, onClose, event, userId, reference }: EventTicketModalProps) {
  if (!isOpen) return null;

  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : (process.env.NEXT_PUBLIC_SITE_URL || "https://iesaui.org").replace(/\/$/, "");
  const eventId = event?.id || event?._id || "";
  const qrUrl = reference
    ? `${origin}/dashboard/receipt?ref=${encodeURIComponent(reference)}`
    : eventId
      ? `${origin}/dashboard/ticket?event=${encodeURIComponent(eventId)}`
      : `${origin}/dashboard/events`;
  void userId;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-[#070707]/80 backdrop-blur-xs" onClick={onClose} />

      <div className="relative bg-white w-full max-w-sm border-2 border-[#070707] shadow-[6px_6px_0_0_#070707] overflow-hidden">
        {/* Top crimson bar */}
        <div className="h-1.5 bg-[#F02B42]" />

        {/* Obsidian Header */}
        <div className="bg-[#070707] text-white px-6 py-6 relative">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close ticket"
            className="absolute top-4 right-4 h-8 w-8 border border-white/25 hover:border-white flex items-center justify-center text-white/75 hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>

          <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#84CC3D] mb-2">
            iesaui® · Event Pass
          </p>
          <h3 className="font-display font-bold text-2xl tracking-[-0.03em] leading-tight pr-8">
            {event?.title || "Event Pass"}
          </h3>
        </div>

        {/* Body */}
        <div className="relative p-7 flex flex-col items-center space-y-5 bg-white overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/assets/images/logo.svg"
            alt=""
            aria-hidden="true"
            className="pointer-events-none select-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-[8deg] w-52 h-52 opacity-[0.045]"
          />
          <div className="relative z-10 bg-white p-3.5 border-2 border-[#070707]">
            <QRCodeSVG value={qrUrl} size={190} level="H" fgColor="#070707" bgColor="#FFFFFF" />
          </div>

          <div className="relative z-10 text-center space-y-1">
            <span className="inline-block px-2.5 py-0.5 bg-[#070707] text-[#84CC3D] font-mono text-[9.5px] font-bold uppercase tracking-[0.14em]">
              Admit One
            </span>
            <p className="font-display font-bold text-base text-[#070707] line-clamp-1 pt-1">
              {event?.title}
            </p>
            <p className="font-mono text-[11px] text-black/55">
              {event?.date ? new Date(event.date).toLocaleDateString("en-NG") : ""}
              {event?.time ? ` · ${event.time}` : ""}
            </p>
          </div>
        </div>

        {/* Dashed tear-off footer */}
        <div className="border-t-2 border-dashed border-[#070707] bg-[#F2F2F2] px-6 py-4 text-center">
          <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-black/60 leading-relaxed">
            Present this code at the entrance for check-in. Do not share this pass.
          </p>
        </div>
      </div>
    </div>
  );
}
