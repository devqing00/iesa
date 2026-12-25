"use client";

import React, { useMemo } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";

interface Segment {
  kind: "text" | "inline" | "block";
  value: string;
}

function splitLatexSegments(input: string): Segment[] {
  const segments: Segment[] = [];
  const regex = /(\$\$[\s\S]+?\$\$|\$(?!\s)[^$\n]+?(?<!\s)\$)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ kind: "text", value: input.slice(lastIndex, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith("$$") && raw.endsWith("$$")) {
      segments.push({ kind: "block", value: raw.slice(2, -2).trim() });
    } else {
      segments.push({ kind: "inline", value: raw.slice(1, -1).trim() });
    }
    lastIndex = match.index + raw.length;
  }

  if (lastIndex < input.length) {
    segments.push({ kind: "text", value: input.slice(lastIndex) });
  }
  return segments;
}

/**
 * Renders plain note text with inline `$...$` and display `$$...$$` KaTeX math.
 * Gracefully falls back to raw text on syntax errors.
 */
export default function LatexNotePreview({ content }: { content: string }) {
  const parts = useMemo(() => splitLatexSegments(content), [content]);

  if (!content.trim()) {
    return (
      <p className="font-mono text-[10px] text-black/40 italic">
        Math preview appears here. Try <code className="bg-black/[0.06] px-1">$\sigma = F/A$</code>
      </p>
    );
  }

  return (
    <div className="text-xs leading-relaxed text-[#070707] space-y-1 break-words">
      {parts.map((seg, i) => {
        if (seg.kind === "text") {
          return (
            <span key={i} className="whitespace-pre-wrap">
              {seg.value}
            </span>
          );
        }
        let html = "";
        try {
          html = katex.renderToString(seg.value, {
            displayMode: seg.kind === "block",
            throwOnError: false,
            strict: false,
          });
        } catch {
          return <span key={i}>{seg.value}</span>;
        }
        return seg.kind === "block" ? (
          <div
            key={i}
            className="my-1.5 overflow-x-auto bg-black/[0.03] px-2 py-1"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        ) : (
          <span key={i} dangerouslySetInnerHTML={{ __html: html }} />
        );
      })}
    </div>
  );
}
