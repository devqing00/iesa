"use client";

import React, { useRef } from "react";
import { Info } from "lucide-react";
import type { PersonalizationTag } from "@/components/ui/RichTextEditor";
import { ADMIN_INPUT } from "@/components/admin/AdminModal";

interface RichTitleEditorProps {
  value: string;
  onChange: (value: string) => void;
  error?: string;
  placeholder?: string;
  availableVariables?: PersonalizationTag[];
  className?: string;
}

export default function RichTitleEditor({
  value,
  onChange,
  error,
  placeholder = "Announcement title...",
  availableVariables = [
    { tag: "{{first_name}}", label: "First Name", desc: "e.g. Alex" },
    { tag: "{{student_name}}", label: "Full Name", desc: "e.g. Alex Adetayo" },
    { tag: "{{level}}", label: "Level", desc: "e.g. 400L" },
    { tag: "{{matric_no}}", label: "Matric No", desc: "e.g. 219800" },
    { tag: "{{department}}", label: "Department", desc: "Industrial Engineering" },
  ],
  className = "",
}: RichTitleEditorProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const insertTag = (tag: string) => {
    const input = inputRef.current;
    if (!input) {
      onChange(value ? `${value} ${tag}` : tag);
      return;
    }

    const start = input.selectionStart ?? value.length;
    const end = input.selectionEnd ?? value.length;
    const nextValue = value.slice(0, start) + tag + value.slice(end);
    onChange(nextValue);

    setTimeout(() => {
      input.focus();
      const newPos = start + tag.length;
      input.setSelectionRange(newPos, newPos);
    }, 0);
  };

  const detectedTags = availableVariables.filter((v) => {
    const tag = v.tag || v.value || "";
    return tag && value.includes(tag);
  });

  return (
    <div className={`space-y-2.5 ${className}`}>
      <div className="relative">
        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={`${ADMIN_INPUT} pr-16 font-medium text-base ${
            error ? "!border-[#F02B42]" : ""
          }`}
          maxLength={300}
        />
        <div className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none">
          <span className="font-mono text-[10px] font-bold tracking-[0.06em] text-white/40 tabular-nums">
            {value.length}/300
          </span>
        </div>
      </div>

      {/* Quick Insert Variable Tags */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.14em] text-white/45 shrink-0 mr-1">
          Insert Tag:
        </span>
        {availableVariables.map((v, idx) => {
          const tagValue = v.tag || v.value || "";
          const desc = v.desc || v.description || tagValue;
          return (
            <button
              key={tagValue || idx}
              type="button"
              onClick={() => insertTag(tagValue)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-white/15 bg-[#0B0B0E] text-white/80 hover:border-[#84CC3D] hover:text-white transition-colors cursor-pointer"
              title={`Insert ${v.label} (${desc})`}
            >
              <span className="font-mono text-[10.5px] font-bold text-[#84CC3D]">
                {tagValue}
              </span>
              <span className="font-mono text-[9.5px] text-white/45">
                {v.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* Detected Tags Hint */}
      {detectedTags.length > 0 && (
        <div className="flex items-center gap-2 px-3 py-2 border border-[#84CC3D]/35 bg-[#84CC3D]/10 text-xs text-white/85">
          <Info className="h-3.5 w-3.5 text-[#84CC3D] shrink-0" />
          <span>
            Personalized title detected:{" "}
            <strong className="text-[#84CC3D] font-semibold">
              {detectedTags.map((t) => t.label).join(", ")}
            </strong>{" "}
            will auto-fill for each student.
          </span>
        </div>
      )}

      {error && (
        <p className="font-mono text-[10.5px] text-[#F02B42] font-bold">
          {error}
        </p>
      )}
    </div>
  );
}
