"use client";

import React, { useState } from "react";
import { toast } from "sonner";

export const PUBLIC_CONTACT_EMAIL = "info@iesaui.org";
export const PUBLIC_SUPPORT_EMAIL = "support@iesaui.org";
export const PUBLIC_NOREPLY_EMAIL = "noreply@iesaui.org";
export const PUBLIC_CONTACT_PHONE = "+234 810 866 5787";
export const PUBLIC_CONTACT_PHONE_HREF = "tel:+2348108665787";

export function CopyEmailLink({
  email = PUBLIC_CONTACT_EMAIL,
  dark = false,
  className = "",
}: {
  email?: string;
  dark?: boolean;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(email);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = email;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
    setCopied(true);
    toast.success("Email copied to clipboard");
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      data-cursor="button"
      title="Click to copy email address"
      className={`group inline-flex items-center gap-2.5 text-left transition-colors ${
        dark
          ? "text-white/90 hover:text-white"
          : "text-black hover:text-[#4B3682]"
      } ${className}`}
    >
      <span className="underline-offset-4 group-hover:underline">{email}</span>
      <span
        className={`nd-label text-[9px] px-1.5 py-0.5 border transition-colors ${
          copied
            ? "bg-[#84CC3D] border-[#4A781A] text-[#070707]"
            : dark
              ? "border-white/20 text-white/55 group-hover:border-white/50 group-hover:text-white"
              : "border-black/20 text-black/50 group-hover:border-black/50 group-hover:text-black"
        }`}
      >
        {copied ? "COPIED ✓" : "COPY"}
      </span>
    </button>
  );
}
