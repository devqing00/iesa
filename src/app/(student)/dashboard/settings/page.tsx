"use client";

import { useState, useEffect, type ReactNode } from "react";
import { useAuth } from "@/context/AuthContext";
import { useSession } from "@/context/SessionContext";
import Link from "next/link";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { usePushNotifications } from "@/hooks/usePushNotifications";
import { useInstallPrompt } from "@/hooks/useInstallPrompt";
import {
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
  ScrollFocusReveal,
} from "@/components/landing/MotionPrimitives";
import { TextReveal } from "@/components/landing/TextReveal";
import {
  TACTILE_CRIMSON,
  TACTILE_DARK,
  TACTILE_LIGHT,
} from "@/components/student/StudentPrimitives";

/* ─── Types ──────────────────────────────────────────────── */

type EmailPref = "primary" | "secondary" | "both";
type ChannelPref = "email" | "in_app" | "both";
type NotifCategory = "announcements" | "payments" | "events" | "timetable" | "academic" | "mentoring";

const CATEGORY_META: { key: NotifCategory; label: string; desc: string; color: string; ink: string; icon: ReactNode }[] = [
  {
    key: "announcements",
    label: "Announcements",
    desc: "Department-wide memos & updates",
    color: "#F02B42",
    ink: "#FFFFFF",
    icon: (
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M16.881 4.345A23.112 23.112 0 0 1 8.25 6H7.5a5.25 5.25 0 0 0-.88 10.427 21.593 21.593 0 0 0 1.378 3.948c.215.46.772.626 1.204.403a.75.75 0 0 0 .402-1.203 19.96 19.96 0 0 1-1.062-2.882c.426.07.858.12 1.296.148a.75.75 0 0 0 .746-.435 23.1 23.1 0 0 0 6.247-1.061c.078.443.362.82.756 1.025a1.125 1.125 0 0 0 1.535-.422c.058-.1.103-.207.134-.318a9.04 9.04 0 0 0 .287-2.292c.023-.99-.08-1.98-.287-2.942a1.125 1.125 0 0 0-1.669-.74c-.394.204-.678.582-.756 1.024Z" />
      </svg>
    ),
  },
  {
    key: "payments",
    label: "Payments",
    desc: "Transfer approvals & receipts",
    color: "#84CC3D",
    ink: "#070707",
    icon: (
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M4.5 3.75a3 3 0 0 0-3 3v.75h21v-.75a3 3 0 0 0-3-3h-15Z" />
        <path fillRule="evenodd" d="M22.5 9.75h-21v7.5a3 3 0 0 0 3 3h15a3 3 0 0 0 3-3v-7.5Zm-18 3.75a.75.75 0 0 1 .75-.75h6a.75.75 0 0 1 0 1.5h-6a.75.75 0 0 1-.75-.75Z" clipRule="evenodd" />
      </svg>
    ),
  },
  {
    key: "events",
    label: "Events",
    desc: "New events & reminders",
    color: "#8E74D1",
    ink: "#FFFFFF",
    icon: (
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path fillRule="evenodd" d="M6.75 2.25A.75.75 0 0 1 7.5 3v1.5h9V3A.75.75 0 0 1 18 3v1.5h.75a3 3 0 0 1 3 3v11.25a3 3 0 0 1-3 3H5.25a3 3 0 0 1-3-3V7.5a3 3 0 0 1 3-3H6V3a.75.75 0 0 1 .75-.75Zm13.5 9a1.5 1.5 0 0 0-1.5-1.5H5.25a1.5 1.5 0 0 0-1.5 1.5v7.5a1.5 1.5 0 0 0 1.5 1.5h13.5a1.5 1.5 0 0 0 1.5-1.5v-7.5Z" clipRule="evenodd" />
      </svg>
    ),
  },
  {
    key: "timetable",
    label: "Timetable",
    desc: "Class cancellations & changes",
    color: "#E0B434",
    ink: "#070707",
    icon: (
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path fillRule="evenodd" d="M12 2.25c-5.385 0-9.75 4.365-9.75 9.75s4.365 9.75 9.75 9.75 9.75-4.365 9.75-9.75S17.385 2.25 12 2.25ZM12.75 6a.75.75 0 0 0-1.5 0v6c0 .414.336.75.75.75h4.5a.75.75 0 0 0 0-1.5h-3.75V6Z" clipRule="evenodd" />
      </svg>
    ),
  },
  {
    key: "academic",
    label: "Academic",
    desc: "Enrollments & records",
    color: "#3EA898",
    ink: "#070707",
    icon: (
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M11.7 2.805a.75.75 0 0 1 .6 0A60.65 60.65 0 0 1 22.83 8.72a.75.75 0 0 1-.231 1.337 49.949 49.949 0 0 0-9.902 3.912l-.003.002-.34.18a.75.75 0 0 1-.707 0A50.009 50.009 0 0 0 7.5 12.174v-.224c0-.131.067-.248.172-.311a54.614 54.614 0 0 1 4.653-2.52Z" />
      </svg>
    ),
  },
  {
    key: "mentoring",
    label: "Mentoring",
    desc: "TIMP & alumni chat updates",
    color: "#0B0B0B",
    ink: "#FFFFFF",
    icon: (
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M8.25 6.75a3.75 3.75 0 1 1 7.5 0 3.75 3.75 0 0 1-7.5 0ZM6.31 15.117A6.745 6.745 0 0 1 12 12a6.745 6.745 0 0 1 6.709 7.498.75.75 0 0 1-.372.568A12.696 12.696 0 0 1 12 21.75c-2.305 0-4.47-.612-6.337-1.684a.75.75 0 0 1-.372-.568 6.787 6.787 0 0 1 1.019-4.38Z" />
      </svg>
    ),
  },
];

/* ─── Page ───────────────────────────────────────────────── */

export default function SettingsPage() {
  const { userProfile, firebaseUser, refreshProfile, sendPasswordReset } = useAuth();
  const { allSessions } = useSession();

  const [resetLoading, setResetLoading] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  const [emailPref, setEmailPref] = useState<EmailPref>("primary");
  const [channelPref, setChannelPref] = useState<ChannelPref>("both");
  const [prefLoading, setPrefLoading] = useState(false);
  const [channelLoading, setChannelLoading] = useState(false);

  const defaultCats: Record<NotifCategory, boolean> = {
    announcements: true,
    payments: true,
    events: true,
    timetable: true,
    academic: true,
    mentoring: true,
  };
  const [categories, setCategories] = useState<Record<NotifCategory, boolean>>(defaultCats);
  const [catLoading, setCatLoading] = useState<NotifCategory | null>(null);

  const [hideLastSeen, setHideLastSeen] = useState<boolean>(false);
  const [privacyLoading, setPrivacyLoading] = useState(false);

  useEffect(() => {
    if (userProfile) {
      setEmailPref(userProfile.notificationEmailPreference || "primary");
      setChannelPref(userProfile.notificationChannelPreference || "both");
      if (userProfile.notificationCategories) {
        setCategories({ ...defaultCats, ...userProfile.notificationCategories } as Record<NotifCategory, boolean>);
      }
      setHideLastSeen(Boolean((userProfile as { hideLastSeen?: boolean }).hideLastSeen));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userProfile]);

  const handlePasswordReset = async () => {
    if (!userProfile?.email) return;
    setResetLoading(true);
    try {
      await sendPasswordReset(userProfile.email);
      setResetSent(true);
      toast.success("Password reset email sent.");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to send reset email");
    } finally {
      setResetLoading(false);
    }
  };

  const handleEmailPrefChange = async (pref: EmailPref) => {
    setPrefLoading(true);
    try {
      await api.patch("/api/v1/students/notification-preference", { preference: pref });
      setEmailPref(pref);
      toast.success(`Email preference updated to "${pref}".`);
      refreshProfile?.();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to update preference");
    } finally {
      setPrefLoading(false);
    }
  };

  const handleChannelChange = async (pref: ChannelPref) => {
    setChannelLoading(true);
    try {
      await api.patch("/api/v1/users/me/notification-channel", { preference: pref });
      setChannelPref(pref);
      toast.success(`Notification channel set to "${pref.replace("_", "-")}".`);
      refreshProfile?.();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to update channel");
    } finally {
      setChannelLoading(false);
    }
  };

  const handleCategoryToggle = async (cat: NotifCategory) => {
    const newVal = !categories[cat];
    setCatLoading(cat);
    setCategories((prev) => ({ ...prev, [cat]: newVal }));
    try {
      await api.patch("/api/v1/users/me/notification-categories", { category: cat, enabled: newVal });
      refreshProfile?.();
    } catch (err: unknown) {
      setCategories((prev) => ({ ...prev, [cat]: !newVal }));
      toast.error(err instanceof Error ? err.message : "Failed to update preference");
    } finally {
      setCatLoading(null);
    }
  };

  const handlePrivacyToggle = async () => {
    const newVal = !hideLastSeen;
    setPrivacyLoading(true);
    setHideLastSeen(newVal);
    try {
      await api.patch("/api/v1/users/me", { hideLastSeen: newVal });
      refreshProfile?.();
      toast.success(`Last seen is now ${newVal ? "hidden" : "visible"}.`);
    } catch (err: unknown) {
      setHideLastSeen(!newVal);
      toast.error(err instanceof Error ? err.message : "Failed to update privacy settings");
    } finally {
      setPrivacyLoading(false);
    }
  };

  const hasSecondary = !!userProfile?.secondaryEmail;
  const secondaryVerified = !!userProfile?.secondaryEmailVerified;
  const hasPasswordProvider = !!firebaseUser?.providerData?.some(
    (provider: { providerId?: string }) => provider.providerId === "password",
  );
  const enabledCount = Object.values(categories).filter(Boolean).length;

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
                Portal Preferences
              </span>

              <TextReveal
                as="h1"
                trigger="onAppear"
                duration={140}
                pause={0}
                delay={0}
                text="Settings."
                revealColor="#F02B42"
                revealColor2="#FFFFFF"
                beforeColor="rgba(255,255,255,0.14)"
                afterColor="#FFFFFF"
                className="font-display font-normal tracking-[-0.035em] text-4xl sm:text-5xl lg:text-6xl leading-[1.02] text-white"
              />

              <p className="text-sm sm:text-base text-white/65 max-w-lg leading-relaxed">
                Control notifications, email delivery, privacy, and password security.
              </p>

              <Link
                href="/dashboard/profile"
                data-cursor="button"
                className="px-4 py-2 border border-white/25 font-mono text-[10px] font-bold uppercase tracking-wider text-white/80 hover:text-white hover:bg-white/10 transition-colors mt-2"
              >
                Open Profile →
              </Link>
            </div>
          </div>
        </section>

        {/* Full-width 4-tile signal strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-[#070707]">
          {[
            { label: "Channel", value: channelPref.replace("_", "-"), bg: "#F02B42", ink: "#FFFFFF" },
            { label: "Email Route", value: emailPref, bg: "#8E74D1", ink: "#FFFFFF" },
            { label: "Alerts On", value: `${enabledCount}/6`, bg: "#84CC3D", ink: "#070707" },
            { label: "Last Seen", value: hideLastSeen ? "Hidden" : "Visible", bg: hideLastSeen ? "#E0B434" : "#3EA898", ink: "#070707" },
          ].map((tile) => (
            <div
              key={tile.label}
              className="px-4 sm:px-7 py-4 sm:py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-3 border-black/15 border-r [&:nth-child(2n)]:border-r-0 lg:[&:nth-child(2n)]:border-r lg:last:border-r-0 border-b lg:border-b-0 [&:nth-last-child(-n+2)]:border-b-0 min-w-0"
              style={{ backgroundColor: tile.bg, color: tile.ink }}
            >
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-85">
                {tile.label}
              </span>
              <span className="font-display font-bold text-lg sm:text-2xl leading-none uppercase truncate">
                {tile.value}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* ── Configuration Body ── */}
      <section className="relative overflow-x-clip bg-[#F2F2F2]">
        <LinedGrid withTicks />
        <div className="relative z-10 mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-10 py-8 sm:py-12">
          <ScrollFocusReveal maxBlur={4} maxShift={10}>
            <div className="max-w-4xl mx-auto space-y-6">
              {/* SECTION 1: PASSWORD */}
              {hasPasswordProvider && (
                <div className="bg-white border-2 border-[#070707] border-t-4 border-t-[#F02B42] p-5 sm:p-7 space-y-4">
                  <div className="border-b border-black/10 pb-3">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#B8192C]">01 · Security</span>
                    <h2 className="font-display font-bold text-xl sm:text-2xl text-[#070707] mt-0.5">Password Reset</h2>
                    <p className="text-xs sm:text-sm text-black/60 mt-1 break-all">
                      Send a reset link to {userProfile?.email}
                    </p>
                  </div>
                  {resetSent ? (
                    <div className="bg-[#EAF6DE] border border-[#84CC3D] p-4 text-sm text-[#070707]">
                      <strong>Reset email sent.</strong> Check your inbox to set a new password.
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={handlePasswordReset}
                      disabled={resetLoading}
                      className={`${TACTILE_DARK} px-5 py-2.5 text-xs font-bold disabled:opacity-50`}
                    >
                      {resetLoading ? "Sending…" : "Send Reset Email →"}
                    </button>
                  )}
                </div>
              )}

              {/* SECTION 2: NOTIFICATIONS */}
              <div className="bg-white border-2 border-[#070707] border-t-4 border-t-[#3EA898] p-5 sm:p-7 space-y-7">
                <div className="border-b border-black/10 pb-3">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#15574D]">02 · Notifications</span>
                  <h2 className="font-display font-bold text-xl sm:text-2xl text-[#070707] mt-0.5">Delivery &amp; Alerts</h2>
                  <p className="text-xs sm:text-sm text-black/60 mt-1">
                    Choose how and which updates reach you.
                  </p>
                </div>

                {/* Delivery Channel */}
                <div className="space-y-3">
                  <h3 className="font-display font-bold text-base text-[#070707]">Delivery Channel</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {([
                      { value: "both" as ChannelPref, label: "Both", desc: "Email + In-App" },
                      { value: "email" as ChannelPref, label: "Email Only", desc: "No in-app alerts" },
                      { value: "in_app" as ChannelPref, label: "In-App Only", desc: "Dashboard only" },
                    ]).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => handleChannelChange(opt.value)}
                        disabled={channelLoading}
                        className={`p-4 text-left flex-col !items-start ${
                          channelPref === opt.value ? TACTILE_CRIMSON : TACTILE_LIGHT
                        }`}
                      >
                        <span className="block font-bold text-sm">{opt.label}</span>
                        <span className={`block text-xs mt-0.5 ${channelPref === opt.value ? "text-white/80" : "text-black/55"}`}>
                          {opt.desc}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <PushNotificationToggle />
                <InstallAppSettingsCard />

                {/* Email Recipient */}
                <div className="space-y-3 pt-5 border-t border-black/10">
                  <div>
                    <h3 className="font-display font-bold text-base text-[#070707]">Email Recipient</h3>
                    <p className="text-xs text-black/60 mt-0.5">
                      {hasSecondary
                        ? "Pick which verified email receives notifications."
                        : "Add a secondary email in Profile to route alerts between addresses."}
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {([
                      { value: "primary" as EmailPref, label: "Primary Only", desc: userProfile?.email ?? "—" },
                      {
                        value: "secondary" as EmailPref,
                        label: "Secondary Only",
                        desc: hasSecondary
                          ? `${userProfile?.secondaryEmail}${secondaryVerified ? "" : " (unverified)"}`
                          : "None added",
                        disabled: !hasSecondary || !secondaryVerified,
                      },
                      {
                        value: "both" as EmailPref,
                        label: "Both Emails",
                        desc: "Primary & secondary",
                        disabled: !hasSecondary || !secondaryVerified,
                      },
                    ]).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => handleEmailPrefChange(opt.value)}
                        disabled={prefLoading || opt.disabled}
                        className={`p-4 text-left flex-col !items-start disabled:opacity-45 disabled:cursor-not-allowed ${
                          emailPref === opt.value ? TACTILE_DARK : TACTILE_LIGHT
                        }`}
                      >
                        <span className="block font-bold text-sm">{opt.label}</span>
                        <span className={`block text-xs mt-0.5 truncate max-w-full ${emailPref === opt.value ? "text-white/75" : "text-black/55"}`}>
                          {opt.desc}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Notification Categories */}
                <div className="pt-5 border-t border-black/10 space-y-3">
                  <div>
                    <h3 className="font-display font-bold text-base text-[#070707]">Categories</h3>
                    <p className="text-xs text-black/60 mt-0.5">Toggle each type of notification on or off.</p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {CATEGORY_META.map((cat) => {
                      const enabled = categories[cat.key];
                      const isBusy = catLoading === cat.key;
                      return (
                        <button
                          key={cat.key}
                          type="button"
                          role="switch"
                          aria-checked={enabled}
                          onClick={() => handleCategoryToggle(cat.key)}
                          disabled={isBusy}
                          className={`flex items-center gap-3 p-4 border-2 border-[#070707] text-left transition-colors ${
                            enabled ? "bg-white" : "bg-[#FAFAFA] opacity-70"
                          }`}
                        >
                          <div
                            className="w-9 h-9 flex items-center justify-center shrink-0 border border-[#070707]"
                            style={{
                              backgroundColor: enabled ? cat.color : "#E5E5E5",
                              color: enabled ? cat.ink : "#666666",
                            }}
                          >
                            {cat.icon}
                          </div>
                          <div className="flex-1 min-w-0">
                            <span className="block font-bold text-[#070707] text-sm">{cat.label}</span>
                            <span className="block text-xs text-black/55 mt-0.5">{cat.desc}</span>
                          </div>
                          <span
                            className={`relative inline-flex w-10 h-5 border-2 border-[#070707] shrink-0 transition-colors ${
                              enabled ? "bg-[#84CC3D]" : "bg-black/10"
                            }`}
                          >
                            <span
                              className={`absolute top-0.5 w-3 h-3 bg-[#070707] transition-transform ${
                                enabled ? "translate-x-5" : "translate-x-0.5"
                              }`}
                            />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* SECTION 3: PRIVACY */}
              <div className="bg-white border-2 border-[#070707] border-t-4 border-t-[#8E74D1] p-5 sm:p-7 space-y-4">
                <div className="border-b border-black/10 pb-3">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#5A3FA3]">03 · Privacy</span>
                  <h2 className="font-display font-bold text-xl sm:text-2xl text-[#070707] mt-0.5">Visibility</h2>
                  <p className="text-xs sm:text-sm text-black/60 mt-1">Manage what others see in direct messages.</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={hideLastSeen}
                  onClick={handlePrivacyToggle}
                  disabled={privacyLoading}
                  className="flex items-center justify-between gap-4 p-4 border-2 border-[#070707] w-full text-left bg-[#FAFAFA] hover:bg-white transition-colors"
                >
                  <div>
                    <span className="block font-bold text-sm text-[#070707]">Hide Last Seen Status</span>
                    <span className="block text-xs text-black/60 mt-0.5">
                      When on, others won&apos;t see when you were last active.
                    </span>
                  </div>
                  <span
                    className={`relative inline-flex w-11 h-6 border-2 border-[#070707] shrink-0 transition-colors ${
                      hideLastSeen ? "bg-[#F02B42]" : "bg-black/10"
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 w-4 h-4 bg-[#070707] transition-transform ${
                        hideLastSeen ? "translate-x-5" : "translate-x-0.5"
                      }`}
                    />
                  </span>
                </button>
              </div>

              {/* SECTION 4: PAST SESSIONS REMOVED FOR NOW */}
            </div>
          </ScrollFocusReveal>
        </div>
      </section>
    </div>
  );
}

/* ── Push Notification Toggle ─────────────────────────────── */
function PushNotificationToggle() {
  const { supported, permission, subscribed, loading, error, subscribe, unsubscribe } = usePushNotifications();
  const isBrave = typeof navigator !== "undefined" && !!(navigator as Navigator & { brave?: unknown }).brave;

  if (!supported) return null;

  return (
    <div className="pt-5 border-t border-black/10 space-y-3">
      <div>
        <h3 className="font-display font-bold text-base text-[#070707]">Browser Push Notifications</h3>
        <p className="text-xs text-black/60 mt-0.5">
          Get alerts for memos, deadlines, and class changes even when this tab is closed.
        </p>
      </div>

      {isBrave && (
        <div className="bg-[#FBF6E6] border border-[#E0B434] p-3 text-xs text-[#6E5409] font-medium">
          Brave users: disable Shields for this site and allow Notifications in site settings if push fails.
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        {permission === "denied" ? (
          <div className="bg-[#FFF1F2] border border-[#F02B42]/40 p-3.5 text-xs text-[#070707]">
            <strong>Push blocked.</strong> Re-enable notifications for this site in your browser settings.
          </div>
        ) : subscribed ? (
          <button
            type="button"
            onClick={unsubscribe}
            disabled={loading}
            className={`${TACTILE_LIGHT} px-5 py-2.5 text-xs font-bold disabled:opacity-50`}
          >
            {loading ? "Disabling…" : "Disable Push Notifications"}
          </button>
        ) : (
          <button
            type="button"
            onClick={subscribe}
            disabled={loading}
            className={`${TACTILE_DARK} px-5 py-2.5 text-xs font-bold disabled:opacity-50`}
          >
            {loading ? "Enabling…" : "Enable Push Notifications"}
          </button>
        )}

        {subscribed && (
          <span className="px-2.5 py-1 bg-[#84CC3D] text-[#070707] font-mono text-[10px] font-bold uppercase">
            Active
          </span>
        )}
      </div>

      {error && (
        <div className="p-3 border border-[#F02B42] bg-[#FFF1F2] text-[#B8192C] text-xs font-medium">
          {error}
        </div>
      )}
    </div>
  );
}

/* ── Install App Settings Card ────────────────────────────── */
function InstallAppSettingsCard() {
  const {
    canInstall,
    isIosSafari,
    shouldShowInstallCard,
    promptInstall,
    snoozeInstallPrompt,
    dismissInstallPrompt,
  } = useInstallPrompt();

  if (!shouldShowInstallCard) return null;

  const handleInstall = async () => {
    const result = await promptInstall();
    if (result.outcome === "accepted") {
      toast.success("IESA app installed.");
      return;
    }
    toast.info("Install dismissed — you can install anytime from Settings.");
    snoozeInstallPrompt(24);
  };

  return (
    <div className="pt-5 border-t border-black/10 space-y-3">
      <div>
        <h3 className="font-display font-bold text-base text-[#070707]">Install as App</h3>
        {canInstall ? (
          <p className="text-xs text-black/60 mt-0.5">Launch IESA from your home screen in full-screen mode.</p>
        ) : isIosSafari ? (
          <p className="text-xs text-black/60 mt-0.5">On Safari: tap Share → Add to Home Screen → Add.</p>
        ) : (
          <p className="text-xs text-black/60 mt-0.5">Install is not available on this browser right now.</p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {canInstall && (
          <button
            type="button"
            onClick={() => {
              void handleInstall();
            }}
            className="px-5 py-2.5 bg-[#84CC3D] border-2 border-[#070707] font-mono text-[11px] font-bold uppercase text-[#070707] hover:brightness-95 transition"
          >
            Install App
          </button>
        )}
        <button
          type="button"
          onClick={() => snoozeInstallPrompt(24)}
          className={`${TACTILE_LIGHT} px-4 py-2 text-[11px] font-bold`}
        >
          Remind Tomorrow
        </button>
        <button
          type="button"
          onClick={dismissInstallPrompt}
          className="px-4 py-2 border border-black/20 font-mono text-[10px] font-bold uppercase text-black/60 hover:border-[#070707] hover:text-[#070707] transition"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
