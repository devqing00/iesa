"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { toast } from "sonner";
import { TextReveal } from "@/components/landing/TextReveal";
import {
  BrandSocialIcon,
  ChevronEyebrow,
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
  NeidenCursor,
  ProgressiveBottomBlur,
  RollingText,
  ScrollEdgeProgressAndTopBtn,
  SmoothScrollController,
  StaggerReveal,
} from "@/components/landing/MotionPrimitives";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { Alumni3DIcon } from "@/components/alumni/AlumniPrimitives";
import { QuickFaqSection } from "@/components/landing/SharedSections";
import {
  CopyEmailLink,
  PUBLIC_CONTACT_EMAIL,
  PUBLIC_SUPPORT_EMAIL,
  PUBLIC_CONTACT_PHONE,
  PUBLIC_CONTACT_PHONE_HREF,
} from "@/components/landing/CopyEmailLink";
import {
  sanitizeContactText,
  validateContactField,
  validateContactForm,
  type ContactField,
  type ContactFieldErrors,
} from "@/lib/contactValidation";
import { getApiUrl } from "@/lib/api";
import "@/styles/neiden.css";

const PARTNER_VOICES = [
  {
    badge: "IEPOD.",
    quote:
      "\"Working with IESA UI during IEPOD introduced our engineers to sharp UI students ready for real factory floor challenges.\"",
    name: "Engr. Babatunde Balogun",
    role: "Plant Operations Lead · Industry Partner",
    img: "/images/landing/avatar-male-2.jpg",
  },
  {
    badge: "TIMP",
    quote:
      "\"The student hub, mentorship matching, and workshops are run with impressive care by the chapter team.\"",
    name: "Adebisi Folarin",
    role: "TIMP Mentor · 500L IPE",
    img: "/images/landing/avatar-female-1.jpg",
  },
];

export default function ContactPage() {
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    subject: "",
    message: "",
    website: "", // Honeypot trap
  });
  const [fieldErrors, setFieldErrors] = useState<ContactFieldErrors>({});
  const [touched, setTouched] = useState<Partial<Record<ContactField, boolean>>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  const handleFieldChange = (field: ContactField, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (sent) setSent(false);
    if (touched[field]) {
      const err = validateContactField(field, value);
      setFieldErrors((prev) => ({ ...prev, [field]: err }));
    }
  };

  const handleBlur = (field: ContactField) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    const err = validateContactField(field, formData[field]);
    setFieldErrors((prev) => ({ ...prev, [field]: err }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = {
      name: sanitizeContactText(formData.name, 100),
      email: formData.email.trim().toLowerCase(),
      subject: sanitizeContactText(formData.subject, 200),
      message: sanitizeContactText(formData.message, 5000, true),
    };
    const errors = validateContactForm(cleaned);
    if (Object.keys(errors).length > 0) {
      setTouched({ name: true, email: true, subject: true, message: true });
      setFieldErrors(errors);
      const firstError = Object.values(errors)[0];
      toast.error("Please check your message", {
        description: firstError || "Some fields contain invalid or unreadable text.",
      });
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);
    try {
      const res = await fetch(getApiUrl("/api/v1/contact"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...cleaned, website: formData.website }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        const detail =
          typeof err?.detail === "string"
            ? err.detail
            : Array.isArray(err?.detail) && err.detail[0]?.msg
              ? String(err.detail[0].msg)
              : "Failed to send message";
        throw new Error(detail);
      }
      toast.success("Message Sent", {
        description: "We'll get back to you soon.",
      });
      setSent(true);
      setTouched({});
      setFieldErrors({});
      setFormData({ name: "", email: "", subject: "", message: "", website: "" });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to send message";
      toast.error("Send Failed", { description: msg });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="nd-root nd-font-sans relative min-h-screen bg-[#111111] text-white selection:bg-[#F02B42] selection:text-white overflow-x-clip">
      <SmoothScrollController />
      <NeidenCursor />
      <ProgressiveBottomBlur />
      <ScrollEdgeProgressAndTopBtn />
      <LandingHeader />

      <main id="main-content" className="relative">
        {/* 1. Dark Atmospheric Hero + Integrated Inquiry Form (page_146) */}
        <section className="relative bg-[#111111] text-white pt-24 sm:pt-36 lg:pt-44 pb-14 sm:pb-24 overflow-hidden">
          <div aria-hidden="true" className="absolute inset-0 z-0">
            <Image
              unoptimized
              src="/images/landing/community-gathering.jpg"
              alt=""
              fill
              priority
              sizes="100vw"
              className="object-cover opacity-35 grayscale contrast-115 scale-[1.03]"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-black/75 via-[#111111]/70 to-[#111111]" />
          </div>
          <HeroToroidalVortexCanvas variant="footer" />
          <FilmGrainOverlay opacity={0.58} />
          <LinedGrid dark />

          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
            {/* Hero Display Title Row */}
            <div className="pb-12 sm:pb-16">
              <div className="lg:w-2/3 lg:ml-[33.33%]">
                <ChevronEyebrow tag="CONTACT US" sub="DEPT. DESK" dark />
              </div>
              <TextReveal
                as="h1"
                text="Start With A Conversation"
                revealColor="#D96846"
                revealColor2="#FFFFFF"
                beforeColor="rgba(255,255,255,0.16)"
                afterColor="#FFFFFF"
                className="text-[clamp(2.5rem,6.5vw,5.4rem)] font-semibold tracking-[-0.045em] leading-[1.02] text-white mt-5"
              />
            </div>

            {/* Form & Status aligned to Columns 2..3 matching page_146 */}
            <div className="grid grid-cols-1 lg:grid-cols-3 lg:gap-0 pt-2">
              <div className="hidden lg:flex flex-col justify-between pr-8 py-2">
                <div className="pt-2">
                  <Alumni3DIcon kind="grant" size={96} highlight="crimson" />
                </div>
                <div className="inline-flex items-center justify-between gap-4 bg-white text-black px-5 py-3.5 max-w-[300px]">
                  <span className="nd-label text-[10px]">
                    EXECUTIVE DESK
                  </span>
                  <span className="flex items-center gap-1" aria-hidden="true">
                    <span className="h-2.5 w-0.5 bg-[#84CC3D]" />
                    <span className="h-2.5 w-0.5 bg-[#3EA898]" />
                    <span className="h-2.5 w-0.5 bg-[#D96846]" />
                  </span>
                  <span className="nd-label text-[10px] text-black/65">
                    RESPONSE &lt; 24H
                  </span>
                </div>
              </div>

              <div className="lg:col-span-2 space-y-8">
                <p className="text-sm sm:text-base text-white/70 max-w-md leading-relaxed">
                  Questions about IPE at UI, workshops, mentorship, or IEPOD
                  partnerships? Send us a quick message below.
                </p>

                <form onSubmit={handleSubmit} noValidate className="space-y-5">
                  {/* Honeypot field — hidden from humans, traps automated bots */}
                  <div className="absolute -left-[9999px] h-0 w-0 overflow-hidden" aria-hidden="true">
                    <label htmlFor="contact-website">Website</label>
                    <input
                      id="contact-website"
                      type="text"
                      tabIndex={-1}
                      autoComplete="off"
                      value={formData.website}
                      onChange={(e) =>
                        setFormData((prev) => ({ ...prev, website: e.target.value }))
                      }
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="contact-name"
                        className="block nd-label text-[10px] text-white/55 mb-2 text-right"
                      >
                        NAME
                      </label>
                      <div
                        className={`nd-corner-tri nd-focus-line border bg-black/35 backdrop-blur-sm transition-colors ${
                          fieldErrors.name ? "border-[#F02B42]" : "border-white/[0.15]"
                        }`}
                      >
                        <input
                          id="contact-name"
                          type="text"
                          required
                          maxLength={100}
                          value={formData.name}
                          onChange={(e) => handleFieldChange("name", e.target.value)}
                          onBlur={() => handleBlur("name")}
                          aria-invalid={Boolean(fieldErrors.name)}
                          placeholder="Your full name"
                          className="w-full h-12 bg-transparent px-4 text-xs text-white placeholder:text-white/35 focus:outline-none"
                        />
                      </div>
                      {fieldErrors.name && (
                        <p role="alert" className="mt-1.5 text-[11px] font-medium text-[#FF8A96]">
                          {fieldErrors.name}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="contact-email"
                        className="block nd-label text-[10px] text-white/55 mb-2 text-right"
                      >
                        EMAIL
                      </label>
                      <div
                        className={`nd-corner-tri nd-focus-line border bg-black/35 backdrop-blur-sm transition-colors ${
                          fieldErrors.email ? "border-[#F02B42]" : "border-white/[0.15]"
                        }`}
                      >
                        <input
                          id="contact-email"
                          type="email"
                          required
                          value={formData.email}
                          onChange={(e) => handleFieldChange("email", e.target.value)}
                          onBlur={() => handleBlur("email")}
                          aria-invalid={Boolean(fieldErrors.email)}
                          placeholder="student@ui.edu.ng"
                          className="w-full h-12 bg-transparent px-4 text-xs text-white placeholder:text-white/35 focus:outline-none"
                        />
                      </div>
                      {fieldErrors.email && (
                        <p role="alert" className="mt-1.5 text-[11px] font-medium text-[#FF8A96]">
                          {fieldErrors.email}
                        </p>
                      )}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="contact-subject"
                      className="block nd-label text-[10px] text-white/55 mb-2 text-right"
                    >
                      SUBJECT
                    </label>
                    <div
                      className={`nd-corner-tri border bg-black/35 backdrop-blur-sm focus-within:border-[#D96846] transition-colors ${
                        fieldErrors.subject ? "border-[#F02B42]" : "border-white/[0.15]"
                      }`}
                    >
                      <input
                        id="contact-subject"
                        type="text"
                        required
                        maxLength={200}
                        value={formData.subject}
                        onChange={(e) => handleFieldChange("subject", e.target.value)}
                        onBlur={() => handleBlur("subject")}
                        aria-invalid={Boolean(fieldErrors.subject)}
                        placeholder="e.g. Workshop, internship, research, partnership"
                        className="w-full h-12 bg-transparent px-4 text-xs text-white placeholder:text-white/35 focus:outline-none"
                      />
                    </div>
                    {fieldErrors.subject && (
                      <p role="alert" className="mt-1.5 text-[11px] font-medium text-[#FF8A96]">
                        {fieldErrors.subject}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="contact-message"
                      className="block nd-label text-[10px] text-white/55 mb-2 text-right"
                    >
                      MESSAGE
                    </label>
                    <div
                      className={`nd-corner-tri border bg-black/35 backdrop-blur-sm focus-within:border-[#D96846] transition-colors ${
                        fieldErrors.message ? "border-[#F02B42]" : "border-white/[0.16]"
                      }`}
                    >
                      <textarea
                        id="contact-message"
                        rows={4}
                        required
                        maxLength={5000}
                        value={formData.message}
                        onChange={(e) => handleFieldChange("message", e.target.value)}
                        onBlur={() => handleBlur("message")}
                        aria-invalid={Boolean(fieldErrors.message)}
                        placeholder="Your message or partnership details..."
                        className="w-full bg-transparent px-4 py-3 text-xs text-white placeholder:text-white/35 focus:outline-none resize-none"
                      />
                    </div>
                    {fieldErrors.message && (
                      <p role="alert" className="mt-1.5 text-[11px] font-medium text-[#FF8A96]">
                        {fieldErrors.message}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center pt-1">
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      data-cursor="button"
                      className="nd-tactile nd-tactile-coral nd-roll-trigger group inline-flex items-center justify-between gap-6 px-7 py-4"
                    >
                      <RollingText
                        text={
                          isSubmitting
                            ? "SENDING MESSAGE..."
                            : sent
                              ? "MESSAGE SENT ✓"
                              : "START CONVERSATION"
                        }
                        className="nd-label"
                      />
                      <span aria-hidden="true">+</span>
                    </button>

                    <div className="sm:pl-4">
                      <p className="nd-label text-[10px] text-white/40">
                        OFFICE HOURS
                      </p>
                      <p className="nd-label text-xs text-white/85 mt-1">
                        MON–FRI · 09:00 – 17:00 WAT
                      </p>
                    </div>
                  </div>
                </form>
              </div>
            </div>
          </div>
        </section>

        {/* 2. White Direct Contacts + Partner Proof Grid (matching page_157) */}
        <section className="relative bg-[#F5F5F5] text-black py-16 sm:py-24 border-t border-black/[0.08] overflow-hidden">
          <LinedGrid />

          <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-y-10 lg:gap-0 items-stretch">
              {/* Col 1: Direct Desk Channels */}
              <div className="lg:pr-10 flex flex-col justify-between gap-10">
                <div>
                  <p className="nd-label text-black/45 mb-5">CONTACTS</p>
                  <div className="space-y-3">
                    <div>
                      <p className="nd-label text-[9.5px] text-black/40 mb-1">GENERAL &amp; PARTNERSHIPS</p>
                      <div className="text-xl sm:text-2xl font-semibold tracking-[-0.03em] text-black leading-tight">
                        <CopyEmailLink email={PUBLIC_CONTACT_EMAIL} />
                      </div>
                    </div>
                    <div>
                      <p className="nd-label text-[9.5px] text-black/40 mb-1">PORTAL &amp; TECHNICAL HELP</p>
                      <div className="text-base sm:text-lg font-medium tracking-[-0.02em] text-black/80 leading-tight">
                        <CopyEmailLink email={PUBLIC_SUPPORT_EMAIL} />
                      </div>
                    </div>
                  </div>
                  <a
                    href={PUBLIC_CONTACT_PHONE_HREF}
                    data-cursor="link"
                    className="inline-block text-base text-black/70 hover:text-[#872E15] mt-2 transition-colors"
                  >
                    {PUBLIC_CONTACT_PHONE}
                  </a>
                  <p className="text-xs text-black/50 mt-4 max-w-xs leading-relaxed">
                    IESA Secretariat, Department of Industrial &amp; Production
                    Engineering, Faculty of Technology, University of Ibadan.
                  </p>
                </div>

                <div className="space-y-4">
                  <p className="nd-label text-black/40 text-[10px]">SOCIALS</p>
                  <div className="flex flex-wrap items-center gap-3 text-black/80">
                    <a
                      href="https://twitter.com/iesa_ui"
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="IESA on X"
                      data-cursor="link"
                      className="inline-flex h-9 w-9 items-center justify-center bg-white border border-black/[0.08] hover:border-[#D96846] hover:text-[#872E15] transition-colors"
                    >
                      <BrandSocialIcon name="x" size={13} />
                    </a>
                    <a
                      href="https://instagram.com/iesa_ui"
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="IESA on Instagram"
                      data-cursor="link"
                      className="inline-flex h-9 w-9 items-center justify-center bg-white border border-black/[0.08] hover:border-[#3EA898] hover:text-[#15574D] transition-colors"
                    >
                      <BrandSocialIcon name="instagram" size={14} />
                    </a>
                    <a
                      href="https://linkedin.com/company/iesa-ui"
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="IESA on LinkedIn"
                      data-cursor="link"
                      className="inline-flex h-9 w-9 items-center justify-center bg-white border border-black/[0.08] hover:border-[#8E74D1] hover:text-[#4B3682] transition-colors"
                    >
                      <BrandSocialIcon name="linkedin" size={14} />
                    </a>
                    <Link
                      href="/about"
                      aria-label="About IESA"
                      data-cursor="link"
                      className="nd-label text-[10px] px-3 h-9 inline-flex items-center bg-white border border-black/[0.08] hover:border-[#84CC3D] hover:bg-[#F2F7EB] hover:text-[#2D4B0C] transition-colors"
                    >
                      CHAPTER INFO →
                    </Link>
                  </div>
                </div>
              </div>

              {/* Col 2 & 3: Partner / Mentor Proof Plates matching page_157 */}
              {PARTNER_VOICES.map((voice, idx) => (
                <StaggerReveal
                  key={voice.name}
                  index={idx}
                  stepMs={90}
                  className="lg:pl-2 pb-2"
                >
                  <div
                    className={`nd-depth ${
                      idx === 0 ? "nd-depth-coral" : "nd-depth-lime"
                    } relative aspect-square w-full bg-[#121212] text-white group`}
                  >
                    <div className="relative h-full w-full overflow-hidden">
                    <Image
                      unoptimized
                      src={voice.img}
                      alt={voice.name}
                      fill
                      sizes="(max-width: 1024px) 100vw, 450px"
                      className="object-cover opacity-75 brightness-75 transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.04]"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/25"
                    />
                    <div className="relative z-10 flex h-full flex-col justify-between p-6 sm:p-8">
                      <div className="flex items-center justify-between">
                        <span
                          className={`px-2.5 py-1 text-sm font-bold tracking-[-0.03em] ${
                            idx === 0
                              ? "bg-[#D96846] text-[#070707]"
                              : "bg-[#84CC3D] text-[#070707]"
                          }`}
                        >
                          {voice.badge}
                        </span>
                        <span
                          aria-label="5 out of 5 rating"
                          className="text-xs tracking-[0.2em] text-[#E0B434]"
                        >
                          ★★★★★
                        </span>
                      </div>

                      <div>
                        <p className="text-sm sm:text-[15px] leading-relaxed text-white/90 font-medium mb-6">
                          {voice.quote}
                        </p>
                        <p className="text-xs font-semibold text-white">
                          {voice.name}
                        </p>
                        <p className="text-[11px] text-white/60 mt-0.5">
                          {voice.role}
                        </p>
                      </div>
                    </div>
                    </div>
                  </div>
                </StaggerReveal>
              ))}
            </div>
          </div>
        </section>

        {/* 3. White FAQ Accordion (matching page_165) */}
        <QuickFaqSection />
      </main>

      <LandingFooter />
    </div>
  );
}
