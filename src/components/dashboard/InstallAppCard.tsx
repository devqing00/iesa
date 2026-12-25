"use client";

import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { useInstallPrompt } from "@/hooks/useInstallPrompt";

const emptySubscribe = () => () => {};

export default function InstallAppCard() {
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const {
    canInstall,
    isIosSafari,
    shouldShowInstallCard,
    promptInstall,
    snoozeInstallPrompt,
    dismissInstallPrompt,
  } = useInstallPrompt();

  if (!mounted || !shouldShowInstallCard) return null;

  const onInstallClick = async () => {
    const result = await promptInstall();
    if (result.outcome === "accepted") {
      toast.success("App installed", {
        description: "IESA is now available on your home screen.",
      });
      return;
    }

    toast.info("Install prompt dismissed", {
      description: "You can install any time from this popup.",
    });
    snoozeInstallPrompt(24);
  };

  return createPortal(
    <aside
      aria-label="Install IESA app"
      className="fixed bottom-4 left-4 z-[55] w-[calc(100vw-6rem)] max-w-[320px]"
    >
      <div className="nd-depth nd-depth-dark nd-modal-in bg-[#0B0B0B] text-white">
      <div aria-hidden="true" className="h-[2px] w-full bg-[#84CC3D]" />

      <div className="p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center bg-[#84CC3D] text-[#070707]">
              <svg
                aria-hidden="true"
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <path d="M3.75 5.25A2.25 2.25 0 0 1 6 3h12a2.25 2.25 0 0 1 2.25 2.25v13.5A2.25 2.25 0 0 1 18 21H6a2.25 2.25 0 0 1-2.25-2.25V5.25ZM12 18a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Z" />
              </svg>
            </div>
            <div className="min-w-0">
              <p className="nd-label text-[9px] text-[#84CC3D]">APP SHORTCUT</p>
              <h3 className="font-display !font-semibold text-sm leading-tight text-white mt-0.5">
                Install IESA App
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={dismissInstallPrompt}
            aria-label="Dismiss install prompt"
            className="shrink-0 inline-flex h-6 w-6 items-center justify-center border border-white/15 text-white/55 hover:border-white hover:text-white transition-colors"
          >
            <svg
              aria-hidden="true"
              className="h-3.5 w-3.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path strokeLinecap="square" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {canInstall ? (
          <p className="text-xs text-white/65 leading-relaxed">
            Pin IESA to your home screen for faster full-screen access.
          </p>
        ) : isIosSafari ? (
          <p className="text-xs text-white/65 leading-relaxed">
            On Safari: tap <strong className="text-white">Share</strong> →{" "}
            <strong className="text-white">Add to Home Screen</strong>.
          </p>
        ) : (
          <p className="text-xs text-white/65 leading-relaxed">
            Quick-install is unavailable in this browser right now.
          </p>
        )}

        <div className="flex items-center gap-2 pt-0.5 pb-1">
          {canInstall && (
            <button
              type="button"
              data-cursor="button"
              onClick={() => {
                void onInstallClick();
              }}
              className="nd-tactile nd-tactile-lime nd-tactile-sm flex-1 px-3 py-2 text-xs font-bold"
            >
              Install App
            </button>
          )}
          <button
            type="button"
            data-cursor="button"
            onClick={() => snoozeInstallPrompt(24)}
            className="nd-tactile nd-tactile-ghost nd-tactile-sm px-3 py-2 text-xs font-bold"
          >
            Later
          </button>
        </div>
      </div>
      </div>
    </aside>,
    document.body
  );
}
