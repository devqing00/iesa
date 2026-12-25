"use client";

import React, { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { TextReveal } from "@/components/landing/TextReveal";
import {
  ChevronEyebrow,
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
  RollingText,
  StaggerReveal,
} from "@/components/landing/MotionPrimitives";
import {
  CopyEmailLink,
  PUBLIC_CONTACT_PHONE,
  PUBLIC_CONTACT_PHONE_HREF,
} from "@/components/landing/CopyEmailLink";
import { getApiUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { getPortalDestination } from "@/lib/studentAccess";
import { PUBLIC_SIGNALS, type PublicSignalKey } from "@/lib/publicPalette";

const FAQ_SIGNAL_CYCLE: PublicSignalKey[] = [
  "crimson",
  "lime",
  "teal",
  "lavender",
  "sunny",
];

const LETS_TALK_BARS = [
  "bg-[#F02B42]",
  "bg-[#84CC3D]",
  "bg-[#3EA898]",
  "bg-[#8E74D1]",
  "bg-[#E0B434]",
  "bg-white/25",
];

export interface FaqEntry {
  num: string;
  question: string;
  answer: string;
  badge?: "Frequently asked" | "Important";
}

export const DEFAULT_IESA_FAQS: FaqEntry[] = [
  {
    num: "01.",
    question: "HOW DO I SIGN UP FOR IESA EVENTS?",
    answer:
      "UI IPE students can RSVP inside their student dashboard in one click, while guests and partners can register through our open event form.",
    badge: "Frequently asked",
  },
  {
    num: "02.",
    question: "CAN STUDENTS OUTSIDE IPE ATTEND IEPOD OR WORKSHOPS?",
    answer:
      "Yes! Our main IEPOD open day, career talks, and open workshops welcome engineering and science students across UI unless noted otherwise.",
  },
  {
    num: "03.",
    question: "HOW DO PAID PLANT TOURS AND DINNER TICKETS WORK?",
    answer:
      "Events with a small transport or dinner fee show the exact ₦ amount upfront and create a quick QR pass right inside your portal.",
  },
  {
    num: "04.",
    question: "WHEN DO FACTORY TOURS USUALLY HOLD?",
    answer:
      "Factory tours take place mid-semester at bottling, manufacturing, and logistics sites around Ibadan and Lagos, with travel details shared ahead.",
    badge: "Important",
  },
  {
    num: "05.",
    question: "HOW CAN ALUMNI OR COMPANIES SPONSOR A SESSION?",
    answer:
      "Alumni and industry partners can reach the executive desk to host workshops, sponsor prizes, or speak at our yearly IEPOD Summit.",
  },
];

export function QuickFaqSection({
  items = DEFAULT_IESA_FAQS,
  eyebrowTag = "FAQ",
  eyebrowSub = "HELP DESK",
}: {
  items?: FaqEntry[];
  eyebrowTag?: string;
  eyebrowSub?: string;
}) {
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  return (
    <section className="relative bg-white text-black py-20 sm:py-28 border-t border-black/[0.08] overflow-hidden">
      <LinedGrid />

      <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-12 lg:gap-0">
          {/* Col 1: Heading & Quick Support CTA */}
          <div className="lg:pr-10 flex flex-col justify-between gap-10">
            <div>
              <ChevronEyebrow tag={eyebrowTag} sub={eyebrowSub} />
              <TextReveal
                as="h2"
                text="Quick answers."
                revealColor="#F02B42"
                revealColor2="#111111"
                beforeColor="rgba(17,17,17,0.14)"
                afterColor="#111111"
                className="nd-display-lg text-black mt-6 mb-4"
              />
              <p className="text-sm text-black/55 max-w-xs leading-relaxed">
                Short answers to the questions UI IPE students and guests ask
                most often.
              </p>
            </div>

            <div className="max-w-xs">
              <p className="text-base font-semibold tracking-[-0.02em] text-black">
                Still have questions?
              </p>
              <p className="text-xs text-black/55 mt-1 mb-5">
                Reach the executive desk and we&apos;ll help you out.
              </p>
              <a
                href="#lets-talk"
                data-cursor="button"
                className="nd-tactile nd-tactile-dark nd-roll-trigger group inline-flex w-full sm:w-auto min-w-[240px] items-center justify-between gap-6 px-6 py-4"
              >
                <RollingText text="LET'S CLEAR IT UP" className="nd-label" />
                <span aria-hidden="true" className="text-sm leading-none">
                  +
                </span>
              </a>
            </div>
          </div>

          {/* Col 2..3: Hairline Accordion Rows matching page_094.png */}
          <div className="lg:col-span-2 border-t border-black/[0.08]">
            {items.map((item, idx) => {
              const isOpen = openIdx === idx;
              return (
                <StaggerReveal
                  key={item.num + item.question}
                  index={idx}
                  stepMs={60}
                  className="border-b border-black/[0.08]"
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenIdx(isOpen ? null : idx)}
                    className="w-full py-6 px-2 sm:px-5 flex items-center justify-between gap-4 text-left group hover:bg-black/[0.015] transition-colors duration-300"
                  >
                    <div className="flex items-start sm:items-center gap-4 sm:gap-6 min-w-0">
                      <span
                        className={`inline-flex h-8 w-8 shrink-0 items-center justify-center nd-label transition-colors duration-300 ${
                          isOpen
                            ? PUBLIC_SIGNALS[
                                FAQ_SIGNAL_CYCLE[idx % FAQ_SIGNAL_CYCLE.length]
                              ].badgeCls
                            : "bg-[#F2F2F2] text-black/65 group-hover:bg-black group-hover:text-white"
                        }`}
                      >
                        {item.num}
                      </span>
                      <span className="text-xs sm:text-[13px] font-semibold uppercase tracking-[-0.01em] text-black group-hover:text-[#070707] transition-colors duration-300">
                        {item.question}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {item.badge && (
                        <span
                          className={`hidden sm:inline-block px-2.5 py-1 text-[10px] font-medium tracking-[-0.02em] ${
                            item.badge === "Important"
                              ? "bg-[#F02B42] text-white"
                              : "bg-[#F2F7EB] text-[#2D4B0C] border border-[#84CC3D]/40"
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                      <span
                        aria-hidden="true"
                        className={`text-base text-black/50 transition-transform duration-300 ${
                          isOpen ? "rotate-45 text-[#F02B42]" : ""
                        }`}
                      >
                        +
                      </span>
                    </div>
                  </button>

                  <div
                    className={`grid transition-all duration-300 ease-out ${
                      isOpen
                        ? "grid-rows-[1fr] opacity-100"
                        : "grid-rows-[0fr] opacity-0"
                    }`}
                  >
                    <div className="overflow-hidden">
                      <p className="px-2 sm:px-5 pb-6 sm:pl-[76px] text-sm text-black/60 leading-relaxed max-w-2xl">
                        {item.answer}
                      </p>
                    </div>
                  </div>
                </StaggerReveal>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

export function LetsTalkSection({
  sessionName,
  eyebrowTag = "JOIN IESA",
  eyebrowSub = "DEPT. DESK",
  accentHex = "#F02B42",
  accentVariant = "snow",
}: {
  sessionName?: string | null;
  eyebrowTag?: string;
  eyebrowSub?: string;
  accentHex?: string;
  accentVariant?:
    | "snow"
    | "crimson"
    | "lime"
    | "teal"
    | "lavender"
    | "sunny"
    | "coral";
}) {
  const { user } = useAuth();
  const portal = user ? getPortalDestination(user) : null;
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactMessage, setContactMessage] = useState("");
  const [contactSent, setContactSent] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactName.trim() || !contactEmail.trim()) return;
    if (contactMessage.trim().length < 10) {
      toast.error("Please write at least 10 characters in your message.");
      return;
    }
    setIsSubmitting(true);
    try {
      const fullMessage = contactPhone.trim()
        ? `Phone / Matric: ${contactPhone.trim()}\n\n${contactMessage.trim()}`
        : contactMessage.trim();
      const res = await fetch(getApiUrl("/api/v1/contact"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: contactName.trim(),
          email: contactEmail.trim(),
          subject: `${eyebrowTag} Inquiry`,
          message: fullMessage,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.detail || "Could not send message right now.");
      }
      setContactSent(true);
      setContactName("");
      setContactPhone("");
      setContactEmail("");
      setContactMessage("");
      toast.success("Message received. We'll reply soon.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send message.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section
      id="lets-talk"
      className="relative bg-[#111111] text-white py-20 sm:py-24 border-t border-white/[0.08] overflow-hidden"
    >
      <HeroToroidalVortexCanvas variant="footer" />
      <FilmGrainOverlay opacity={0.54} />
      <LinedGrid dark />

      <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-10 lg:gap-0 pb-14 border-b border-white/[0.08] items-end">
          <div className="lg:pr-8">
            <ChevronEyebrow tag={eyebrowTag} sub={eyebrowSub} dark />
            <p className="mt-4 text-sm text-white/55 max-w-xs leading-relaxed">
              Whether starting 100L orientation or partnering for IEPOD, our
              executive desk is open.
            </p>
          </div>
          <div className="lg:col-span-2 flex flex-col sm:flex-row sm:items-end justify-between gap-6">
            <TextReveal
              as="h2"
              text="Let's Talk"
              revealColor={accentHex}
              revealColor2="#FFFFFF"
              beforeColor="rgba(255,255,255,0.14)"
              afterColor="#FFFFFF"
              className="nd-display-lg text-white"
            />
            <div className="flex items-center gap-3">
              <span className="nd-label text-white/80">
                SESSION{" "}
                <span className="text-white/45">
                  {sessionName ? `${sessionName} OPEN` : "2025/26 OPEN"}
                </span>
              </span>
              <div className="hidden sm:flex items-center gap-[3px]" aria-hidden="true">
                {LETS_TALK_BARS.map((color, bar) => (
                  <span key={bar} className={`h-3 w-[3px] ${color}`} />
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-10 lg:gap-0 pt-12">
          <div className="flex flex-col justify-between gap-8 lg:pr-8">
            <div>
              <p className="nd-label text-white/35 mb-4">CHAPTER DESK</p>
              <p className="text-xl font-medium tracking-[-0.03em] text-white">
                Department of IPE
              </p>
              <div className="mt-2 space-y-1.5">
                <div>
                  <CopyEmailLink dark className="text-sm sm:text-base" />
                </div>
                <a
                  href={PUBLIC_CONTACT_PHONE_HREF}
                  data-cursor="link"
                  className="block text-sm text-white/70 hover:text-white transition-colors"
                >
                  {PUBLIC_CONTACT_PHONE}
                </a>
              </div>
              <p className="text-xs text-white/40 mt-3 leading-relaxed">
                Faculty of Technology, University of Ibadan, Nigeria
              </p>
            </div>
            <p className="nd-label text-white/40">MON–FRI · 09:00–17:00 WAT</p>
          </div>

          <form onSubmit={handleContactSubmit} className="lg:col-span-2 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="nd-corner-tri nd-focus-line border border-white/[0.12] bg-white/[0.03] transition-colors">
                <input
                  type="text"
                  required
                  aria-label="Your name"
                  value={contactName}
                  onChange={(e) => {
                    setContactName(e.target.value);
                    if (contactSent) setContactSent(false);
                  }}
                  placeholder="NAME"
                  className="w-full h-12 bg-transparent px-4 text-xs text-white placeholder:text-white/30 focus:outline-none"
                />
              </div>
              <div className="nd-corner-tri nd-focus-line border border-white/[0.12] bg-white/[0.03] transition-colors">
                <input
                  type="text"
                  aria-label="Matric or phone"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="MATRIC / PHONE"
                  className="w-full h-12 bg-transparent px-4 text-xs text-white placeholder:text-white/30 focus:outline-none"
                />
              </div>
            </div>
            <div className="nd-corner-tri border border-white/[0.12] bg-white/[0.03] focus-within:border-[#F02B42] transition-colors">
              <input
                type="email"
                required
                aria-label="Email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="EMAIL (student@ui.edu.ng)"
                className="w-full h-12 bg-transparent px-4 text-xs text-white placeholder:text-white/30 focus:outline-none"
              />
            </div>
            <div className="nd-corner-tri border border-white/[0.14] bg-white/[0.03] focus-within:border-[#F02B42] transition-colors">
              <textarea
                rows={3}
                required
                minLength={10}
                aria-label="Message"
                value={contactMessage}
                onChange={(e) => setContactMessage(e.target.value)}
                placeholder="Your inquiry or sponsorship note..."
                className="w-full bg-transparent px-4 py-3 text-xs text-white placeholder:text-white/30 focus:outline-none resize-none"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <button
                type="submit"
                disabled={
                  isSubmitting ||
                  !contactName.trim() ||
                  !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim()) ||
                  contactMessage.trim().length < 10
                }
                data-cursor="button"
                className={`nd-tactile nd-tactile-${accentVariant} nd-roll-trigger group inline-flex items-center justify-between gap-6 px-7 py-4 sm:min-w-[260px]`}
              >
                <RollingText
                  text={
                    isSubmitting
                      ? "SENDING..."
                      : contactSent
                        ? "MESSAGE RECEIVED"
                        : "START CONVERSATION"
                  }
                  className="nd-label"
                />
                <span aria-hidden="true">{contactSent ? "✓" : "+"}</span>
              </button>
              <Link
                href={portal ? portal.href : "/register"}
                data-cursor="link"
                className="nd-label text-white/65 hover:text-[#F02B42] transition-colors"
              >
                {portal ? `${portal.actionLabel} →` : "CREATE STUDENT ACCOUNT →"}
              </Link>
            </div>
          </form>
        </div>
      </div>
    </section>
  );
}
