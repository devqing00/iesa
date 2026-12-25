"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { getPortalDestination } from "@/lib/studentAccess";
import {
  FilmGrainOverlay,
  FooterParticleWordmark,
  HeroToroidalVortexCanvas,
  LinedGrid,
  RollingText,
  ScriptTagline,
} from "./MotionPrimitives";

const FOOTER_NAV = [
  { label: "ABOUT IESA", href: "/about" },
  { label: "EVENTS", href: "/events" },
  { label: "BLOG & INSIGHTS", href: "/blog" },
  { label: "IEPOD", href: "/iepod" },
  { label: "ALUMNI NETWORK", href: "/alumni-network" },
  { label: "LEADERSHIP TEAM", href: "/team" },
  { label: "HISTORY", href: "/history" },
  { label: "CONTACT", href: "/contact" },
];

export function LandingFooter() {
  const { user } = useAuth();
  const portal = user ? getPortalDestination(user) : null;
  const year = new Date().getFullYear();

  return (
    <footer className="relative bg-[#0B0B0B] text-white overflow-hidden border-t border-white/[0.08]">
      <HeroToroidalVortexCanvas variant="footer" />
      <FilmGrainOverlay opacity={0.58} />
      <LinedGrid dark />

      <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-10 pt-14 pb-8">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-y-8 md:gap-0 items-stretch">
          {/* Left column: Navigation list & studio credit matching s12_footer */}
          <div className="flex flex-col justify-between gap-12 md:pr-8">
            <div>
              <p className="nd-label text-white/30 mb-6">NAVIGATION</p>
              <nav className="flex flex-col gap-3" aria-label="Footer navigation">
                {FOOTER_NAV.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    data-cursor="link"
                    className="nd-roll-trigger inline-flex w-fit items-start gap-1.5 text-white/85 hover:text-white transition-colors"
                  >
                    <RollingText text={item.label} className="nd-label" />
                  </Link>
                ))}
              </nav>
            </div>

            <div className="flex items-center gap-3 pt-4">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.08] border border-white/15">
                <Image
                  unoptimized
                  src="/assets/images/logo.svg"
                  alt="IESA"
                  width={18}
                  height={18}
                  className="object-contain brightness-0 invert"
                />
              </div>
              <div className="text-xs leading-tight">
                <p className="font-semibold text-white">Created</p>
                <p className="text-white/50">
                  With purpose at{" "}
                  <a
                    href="https://alexqing.tech"
                    target="_blank"
                    rel="noopener noreferrer"
                    data-cursor="link"
                    className="text-white/80 hover:text-[#F02B42] transition-colors"
                  >
                    Qing
                  </a>
                </p>
              </div>
            </div>
          </div>

          {/* Right 2 columns: Edge-to-edge giant watermark + shoulder metadata + Patung script */}
          <div className="md:col-span-2 flex flex-col justify-between">
            <div className="relative my-auto pt-4 sm:pt-8 pb-6 select-none">
              <div className="flex items-center justify-end gap-5 text-[11px] uppercase tracking-[-0.02em] mb-2 md:mb-0 md:absolute md:top-4 md:right-1 z-20">
                <span className="text-white/40">
                  EST. <strong className="text-white font-semibold">2018</strong>
                </span>
                <span className="text-white/40">
                  CHAPTER{" "}
                  <strong className="text-white font-semibold">
                    UI IBADAN
                  </strong>
                </span>
              </div>

              <FooterParticleWordmark text="iesaui" />
              <ScriptTagline
                text="built around systems."
                trigger="inView"
                delayMs={240}
                charStepMs={32}
                className="pointer-events-none text-[#F02B42] -mt-2 sm:-mt-6 lg:-mt-10 md:text-right pr-1 sm:pr-3 relative z-10"
                style={{
                  fontSize: "clamp(1.75rem, 4.9vw, 4.5rem)",
                  lineHeight: 0.88,
                }}
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-white/[0.08] pt-5 text-[11px] uppercase tracking-[-0.01em] text-white/45 pr-0 sm:pr-14">
              <span>
                2018–{String(year).slice(-2)} © IESA UI · Industrial &amp; Production Engineering
              </span>
              <div className="flex items-center gap-6">
                {portal ? (
                  <>
                    <Link href={portal.href} data-cursor="link" className="hover:text-white transition-colors">
                      {portal.label}
                    </Link>
                    <Link href={portal.profileHref} data-cursor="link" className="hover:text-white transition-colors">
                      PROFILE
                    </Link>
                  </>
                ) : (
                  <>
                    <Link href="/login" data-cursor="link" className="hover:text-white transition-colors">
                      PORTAL LOGIN
                    </Link>
                    <Link href="/register" data-cursor="link" className="hover:text-white transition-colors">
                      REGISTER
                    </Link>
                  </>
                )}
                <Link href="/placements" data-cursor="link" className="hover:text-white transition-colors">
                  IT DIRECTORY
                </Link>
                <Link href="/alumni-network" data-cursor="link" className="hover:text-white transition-colors">
                  ALUMNI
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
