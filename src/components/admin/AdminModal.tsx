"use client";

import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useScrollLock } from "@/hooks/useScrollLock";
import { GearSpinner } from "@/components/ui/GearSpinner";
import {
  TACTILE_CRIMSON,
  TACTILE_GHOST,
  TACTILE_SNOW,
} from "@/components/student/StudentPrimitives";

/* ─── Shared Dark Form Tokens (Phases 2–5) ──────────────────── */

export const ADMIN_LABEL =
  "block font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/55 mb-1.5";

export const ADMIN_INPUT =
  "w-full bg-[#0B0B0E] border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-white/35 focus:border-[#F02B42] focus:outline-none transition-colors";

export const ADMIN_SELECT =
  "w-full bg-[#0B0B0E] border border-white/15 px-3.5 py-2.5 text-sm text-white focus:border-[#F02B42] focus:outline-none transition-colors cursor-pointer [&>option]:bg-[#141418] [&>option]:text-white [&>optgroup]:bg-[#0B0B0E] [&>optgroup]:text-white/55";

export const ADMIN_PANEL =
  "bg-[#121215] border border-white/[0.1] p-4 sm:p-6";

/* ─── AdminModal ─────────────────────────────────────────────── */

export interface AdminModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  kicker?: string;
  accentColor?: string;
  size?: "sm" | "md" | "lg" | "xl" | "full";
  children: React.ReactNode;
  footer?: React.ReactNode;
  closeOnOverlayClick?: boolean;
  closeOnEscape?: boolean;
  showCloseButton?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<AdminModalProps["size"]>, string> = {
  sm: "max-w-sm",
  md: "max-w-lg",
  lg: "max-w-2xl",
  xl: "max-w-3xl",
  full: "max-w-5xl",
};

export function AdminModal({
  isOpen,
  onClose,
  title,
  description,
  kicker,
  accentColor = "#F02B42",
  size = "md",
  children,
  footer,
  closeOnOverlayClick = true,
  closeOnEscape = true,
  showCloseButton = true,
}: AdminModalProps) {
  const onCloseRef = useRef(onClose);
  const closeOnEscapeRef = useRef(closeOnEscape);

  useEffect(() => {
    onCloseRef.current = onClose;
    closeOnEscapeRef.current = closeOnEscape;
  });

  useScrollLock(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (closeOnEscapeRef.current && e.key === "Escape") {
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen]);

  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-sm"
      onClick={(e) => {
        if (closeOnOverlayClick && e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        data-lenis-prevent
        className={`relative w-full ${SIZE_CLASSES[size]} max-h-[90svh] flex flex-col bg-[#141418] text-white border border-white/15 shadow-[0_30px_90px_rgba(0,0,0,0.85)] overflow-hidden`}
        style={{ borderTopWidth: 2, borderTopColor: accentColor }}
      >
        {(title || showCloseButton) && (
          <div className="shrink-0 flex items-start justify-between gap-4 px-5 sm:px-6 py-4 border-b border-dashed border-white/15 bg-[#101014]">
            <div className="min-w-0">
              {kicker && (
                <p
                  className="font-mono text-[9.5px] font-bold uppercase tracking-[0.18em] mb-1"
                  style={{ color: accentColor }}
                >
                  {kicker}
                </p>
              )}
              {title && (
                <h2 className="font-display !font-medium text-lg sm:text-xl tracking-[-0.02em] text-white truncate">
                  {title}
                </h2>
              )}
              {description && (
                <p className="text-xs text-white/55 mt-0.5 truncate">
                  {description}
                </p>
              )}
            </div>

            {showCloseButton && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center border border-white/15 bg-white/[0.04] text-white/70 hover:border-[#F02B42] hover:text-white transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        )}

        <div
          data-lenis-prevent
          className="flex-1 min-h-0 overflow-y-auto minimal-scroll px-5 sm:px-6 py-5"
        >
          {children}
        </div>

        {footer && (
          <div className="shrink-0 flex flex-wrap items-center justify-end gap-2.5 px-5 sm:px-6 py-4 border-t border-dashed border-white/15 bg-[#101014]">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

/* ─── AdminConfirmModal ──────────────────────────────────────── */

export interface AdminConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "warning" | "default";
  isLoading?: boolean;
}

export function AdminConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "default",
  isLoading = false,
}: AdminConfirmModalProps) {
  const accentColor =
    variant === "danger" ? "#F02B42" : variant === "warning" ? "#E0B434" : "#3EA898";

  return (
    <AdminModal
      isOpen={isOpen}
      onClose={() => !isLoading && onClose()}
      title={title}
      kicker={variant === "danger" ? "DESTRUCTIVE ACTION" : "CONFIRMATION"}
      accentColor={accentColor}
      size="sm"
      closeOnOverlayClick={!isLoading}
      closeOnEscape={!isLoading}
      footer={
        <>
          <button
            type="button"
            disabled={isLoading}
            onClick={onClose}
            className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-50 cursor-pointer`}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={isLoading}
            onClick={onConfirm}
            className={`${
              variant === "danger" ? TACTILE_CRIMSON : TACTILE_SNOW
            } nd-tactile-join-right px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer`}
          >
            {isLoading && (
              <GearSpinner
                size={14}
                tone={variant === "danger" ? "light" : "dark"}
                label={confirmLabel}
              />
            )}
            <span>{isLoading ? "Processing..." : confirmLabel}</span>
          </button>
        </>
      }
    >
      <p className="text-sm text-white/75 leading-relaxed">{message}</p>
    </AdminModal>
  );
}
