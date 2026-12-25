"use client";

import React, { useRef, useState } from "react";
import {
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Paperclip,
  Plus,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { getApiUrl } from "@/lib/api";
import { GearSpinner } from "@/components/ui/GearSpinner";
import type { AnnouncementAttachment } from "@/lib/api/types";

interface AnnouncementAttachmentsProps {
  attachments: AnnouncementAttachment[];
  onChange: (attachments: AnnouncementAttachment[]) => void;
  className?: string;
}

export default function AnnouncementAttachments({
  attachments = [],
  onChange,
  className = "",
}: AnnouncementAttachmentsProps) {
  const { getAccessToken } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    e.target.value = "";

    const token = await getAccessToken();
    setUploading(true);

    let successCount = 0;
    const newAttachments = [...attachments];

    for (const file of files) {
      if (file.size > 15 * 1024 * 1024) {
        toast.error(`File "${file.name}" exceeds 15MB size limit.`);
        continue;
      }

      try {
        const formData = new FormData();
        formData.append("file", file);

        const res = await fetch(getApiUrl("/api/v1/announcements/upload-media"), {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: formData,
        });

        if (!res.ok) {
          throw new Error(`Upload failed for ${file.name}`);
        }

        const data = await res.json();
        newAttachments.push({
          id: data.id || Math.random().toString(36).substring(2, 9),
          name: data.name || file.name,
          url: data.url,
          type: data.type || "document",
          size: data.size || file.size,
        });
        successCount++;
      } catch {
        toast.error(`Failed to upload "${file.name}"`);
      }
    }

    setUploading(false);
    if (successCount > 0) {
      onChange(newAttachments);
      toast.success(`${successCount} file(s) attached successfully`);
    }
  };

  const removeAttachment = (indexToRemove: number) => {
    onChange(attachments.filter((_, idx) => idx !== indexToRemove));
  };

  const formatSize = (bytes?: number) => {
    if (!bytes) return "";
    if (bytes > 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${Math.round(bytes / 1024)} KB`;
  };

  const renderIcon = (type?: string) => {
    if (type === "image") {
      return (
        <div className="h-8 w-8 border border-[#3EA898]/40 bg-[#3EA898]/15 text-[#3EA898] flex items-center justify-center shrink-0">
          <ImageIcon className="h-4 w-4" />
        </div>
      );
    }
    if (type === "pdf") {
      return (
        <div className="h-8 w-8 border border-[#F02B42]/40 bg-[#F02B42]/15 text-[#F02B42] flex items-center justify-center shrink-0">
          <FileText className="h-4 w-4" />
        </div>
      );
    }
    return (
      <div className="h-8 w-8 border border-[#8E74D1]/40 bg-[#8E74D1]/15 text-[#8E74D1] flex items-center justify-center shrink-0">
        <FileText className="h-4 w-4" />
      </div>
    );
  };

  return (
    <div className={`space-y-2.5 ${className}`}>
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileUpload}
        multiple
        className="hidden"
      />

      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/55">
            Attachments &amp; Media
          </span>
          {attachments.length > 0 && (
            <span className="px-1.5 py-0.5 bg-white/10 border border-white/15 font-mono text-[9.5px] font-bold text-white tabular-nums">
              {attachments.length}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-white/15 bg-[#0B0B0E] font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-white/85 hover:border-[#84CC3D] hover:text-white transition-colors disabled:opacity-50 cursor-pointer"
        >
          {uploading ? (
            <>
              <GearSpinner size={12} tone="light" label="Uploading" />
              <span>Uploading...</span>
            </>
          ) : (
            <>
              <Plus className="h-3.5 w-3.5 text-[#84CC3D]" />
              <span>Add File(s)</span>
            </>
          )}
        </button>
      </div>

      {attachments.length === 0 ? (
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="w-full border border-dashed border-white/20 hover:border-white/45 bg-[#0B0B0E] px-4 py-5 text-center cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.08em] text-white/50">
            <Paperclip className="h-3.5 w-3.5 text-white/40 shrink-0" />
            <span>Attach PDFs, images, slides, or documents (max 15MB each)</span>
          </div>
        </button>
      ) : (
        <div className="space-y-1.5">
          {attachments.map((att, idx) => (
            <div
              key={att.id || idx}
              className="flex items-center justify-between gap-3 px-3 py-2.5 bg-[#0B0B0E] border border-white/12 hover:border-white/25 transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {renderIcon(att.type)}
                <div className="min-w-0">
                  <a
                    href={att.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-medium text-white hover:text-[#84CC3D] hover:underline truncate block transition-colors"
                    title={att.name}
                  >
                    {att.name}
                  </a>
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-white/45">
                    {formatSize(att.size)}
                    {att.type ? ` · ${att.type}` : ""}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <a
                  href={att.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-7 w-7 border border-white/12 inline-flex items-center justify-center text-white/55 hover:border-white hover:text-white transition-colors"
                  title="Open attachment in new tab"
                  aria-label={`Open ${att.name}`}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => removeAttachment(idx)}
                  className="h-7 w-7 border border-white/12 inline-flex items-center justify-center text-[#F02B42]/80 hover:border-[#F02B42] hover:bg-[#F02B42]/15 hover:text-[#F02B42] transition-colors cursor-pointer"
                  title="Remove attachment"
                  aria-label={`Remove ${att.name}`}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
