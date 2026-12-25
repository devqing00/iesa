"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { getApiUrl } from "@/lib/api";
import { toast } from "sonner";
import { GearSpinner } from "@/components/ui/GearSpinner";

/* ═══════════════════════════════════════════
   Constants & Types
═══════════════════════════════════════════ */
interface MessageBranch {
  text: string;
  time: string;
  tail: Message[];
}

interface Message {
  id: number;
  text: string;
  sender: "user" | "ai";
  time: string;
  suggestions?: string[];
  feedback?: "up" | "down";
  isError?: boolean;
  branches?: MessageBranch[];
  activeBranch?: number;
}

interface ChatConversation {
  id: string;
  title: string;
  messages: Message[];
  createdAt: string;
  updatedAt: string;
}

interface AIUsage {
  hourly_used?: number;
  hourly_limit: number;
  daily_used?: number;
  daily_limit: number;
  hourly_remaining?: number | null;
  daily_remaining?: number | null;
  reset_at?: string;
}

const STORAGE_KEY_PREFIX = "iesa-ai-conversations";
const MAX_INPUT_CHARS = 2000;

function getUserStorageKey(userId?: string | null): string {
  return `${STORAGE_KEY_PREFIX}:${userId || "guest"}`;
}

const QUICK_PROMPTS = [
  { label: "Check my dues", query: "What dues do I owe for this session and past sessions?" },
  { label: "Academic calendar", query: "What is happening on the academic calendar right now?" },
  { label: "Today's classes", query: "What classes do I have today?" },
  { label: "Past questions", query: "Where can I find past questions and lecture notes?" },
  { label: "Alumni mentorship", query: "How do I connect with alumni mentors or find SIWES openings?" },
  { label: "IT & SIWES places", query: "Where did past 300L and 400L students do their SIWES and IT?" },
  { label: "Navigate the portal", query: "Give me a quick guide to the main pages on the portal." },
] as const;

const LANGUAGE_OPTIONS = [
  { code: "en", label: "English", short: "EN" },
  { code: "pcm", label: "Pidgin", short: "PCM" },
  { code: "yo", label: "Yorùbá", short: "YO" },
] as const;

type LanguageCode = (typeof LANGUAGE_OPTIONS)[number]["code"];

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function isSafeUrl(url: string): boolean {
  const trimmed = url.trim();
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function nowTime() {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function timeGreeting(firstName?: string | null): string {
  const h = new Date().getHours();
  const base = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  return firstName ? `${base}, ${firstName}` : `${base}. What can I help with?`;
}

function readStoredConversations(storageKey: string): ChatConversation[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function splitTableRow(row: string): string[] {
  return row
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}

function isTableSeparator(line: string): boolean {
  return /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?$/.test(line.trim());
}

/* ═══════════════════════════════════════════
   Minimal Editorial Markdown Renderer (Tables, Code, Lists, Links)
═══════════════════════════════════════════ */
function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Could not copy code");
    }
  };

  return (
    <div className="my-4 bg-[#f0f0ec] border border-black/10 overflow-hidden">
      <div className="flex items-center justify-between px-3.5 py-2 border-b border-black/[0.07]">
        <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-black/45">
          {language || "code"}
        </span>
        <button
          type="button"
          onClick={() => void handleCopyCode()}
          title={copied ? "Copied" : "Copy code"}
          aria-label={copied ? "Copied code" : "Copy code"}
          className="flex items-center gap-1 text-[11px] text-black/50 hover:text-black transition-colors"
        >
          {copied ? (
            <svg className="w-3.5 h-3.5 text-[#1e665b]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M20 6 9 17l-5-5" />
            </svg>
          ) : (
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="9" y="9" width="13" height="13" rx="1" />
              <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
            </svg>
          )}
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto text-[13px] leading-relaxed font-mono text-black/85">
        <code>{code}</code>
      </pre>
    </div>
  );
}

const PORTAL_ROUTE_PATTERNS: Array<{ re: RegExp; href: string }> = [
  { re: /dashboard\s*(?:→|->|>|\/)\s*growth(?:\s+hub)?\s*(?:→|->|>|\/)\s*cgpa(?:\s+calculator)?/i, href: "/dashboard/growth/cgpa" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*growth(?:\s+hub)?\s*(?:→|->|>|\/)\s*habits?(?:\s+tracker)?/i, href: "/dashboard/growth/habits" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*growth(?:\s+hub)?\s*(?:→|->|>|\/)\s*(?:weekly\s+)?journal/i, href: "/dashboard/growth/journal" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*growth(?:\s+hub)?\s*(?:→|->|>|\/)\s*flashcards?/i, href: "/dashboard/growth/flashcards" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*growth(?:\s+hub)?\s*(?:→|->|>|\/)\s*study[\s-]+groups?/i, href: "/dashboard/growth/study-groups" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*growth(?:\s+hub)?\s*(?:→|->|>|\/)\s*(?:focus\s+timer|study\s+timer|pomodoro|timer)/i, href: "/dashboard/growth/timer" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*growth(?:\s+hub)?\s*(?:→|->|>|\/)\s*(?:weekly\s+)?planner/i, href: "/dashboard/growth/planner" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*growth(?:\s+hub)?\s*(?:→|->|>|\/)\s*courses?/i, href: "/dashboard/growth/courses" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*growth(?:\s+hub)?\s*(?:→|->|>|\/)\s*goals?(?:\s+setter)?/i, href: "/dashboard/growth/goals" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*iepod(?:\s+hub)?\s*(?:→|->|>|\/)\s*niche[\s-]+audit/i, href: "/dashboard/iepod/niche-audit" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*iepod(?:\s+hub)?\s*(?:→|->|>|\/)\s*quizzes?/i, href: "/dashboard/iepod/quizzes" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*iepod(?:\s+hub)?\s*(?:→|->|>|\/)\s*team/i, href: "/dashboard/iepod/team" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*iepod(?:\s+hub)?\s*(?:→|->|>|\/)\s*manage/i, href: "/dashboard/iepod/manage" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*timp(?:\s+hub)?\s*(?:→|->|>|\/)\s*manage/i, href: "/dashboard/timp/manage" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*press\s*(?:→|->|>|\/)\s*write/i, href: "/dashboard/press/write" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*press\s*(?:→|->|>|\/)\s*review/i, href: "/dashboard/press/review" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*teams?(?:\s*(?:→|->|>|\/)\s*(?:central\s+exco|class\s+reps?|committees?))?/i, href: "/dashboard/teams" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*growth(?:\s+hub)?/i, href: "/dashboard/growth" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*(?:payments?|dues(?:\s*&\s*receipts)?|receipts?)/i, href: "/dashboard/payments" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*(?:academic\s+)?calendar/i, href: "/dashboard/timetable?tab=calendar" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*timetable/i, href: "/dashboard/timetable" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*(?:academic\s+vault|resource\s+library|library|resources?)/i, href: "/dashboard/resources" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*events?/i, href: "/dashboard/events" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*(?:ticket|event\s+pass)/i, href: "/dashboard/ticket" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*announcements?/i, href: "/dashboard/announcements" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*(?:unit\s+)?applications?/i, href: "/dashboard/applications" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*(?:it\s*(?:&|and)?\s*siwes\s*directory|it\s+directory|siwes\s+directory|placements?)/i, href: "/dashboard/placements" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*alumni(?:\s+bridge)?/i, href: "/dashboard/alumni" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*freshers(?:\s+hub)?/i, href: "/dashboard/freshers" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*cohort(?:\s+portal)?/i, href: "/dashboard/cohort" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*class[\s-]+rep(?:\s+portal)?/i, href: "/dashboard/class-rep" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*team[\s-]+head(?:\s+portal)?/i, href: "/dashboard/team-head" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*settings?/i, href: "/dashboard/settings" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*profile/i, href: "/dashboard/profile" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*messages?/i, href: "/dashboard/messages" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*iepod(?:\s+hub)?/i, href: "/dashboard/iepod" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*timp(?:\s+hub|\s+mentoring)?/i, href: "/dashboard/timp" },
  { re: /dashboard\s*(?:→|->|>|\/)\s*press/i, href: "/dashboard/press" },
];

const LINK_CLS =
  "text-[#0b6b5e] font-medium underline decoration-[#0b6b5e]/45 underline-offset-[3px] hover:text-[#064e44] hover:decoration-[#064e44] transition-colors cursor-pointer";

function ExternalArrow() {
  return (
    <svg className="inline-block w-3 h-3 ml-0.5 -mt-0.5 opacity-70" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="square" aria-hidden="true">
      <path d="M7 13L13 7M13 7H8.5M13 7V11.5" />
    </svg>
  );
}

function renderPlainWithLinks(text: string, keyPrefix: string): React.ReactNode[] {
  const combinedRe =
    /(https?:\/\/[^\s<>)\]]+|dashboard\s*(?:→|->|>|\/)\s*[a-z&-]+(?:\s+[a-z&-]+){0,2}(?:\s*(?:→|->|>|\/)\s*[a-z&-]+(?:\s+[a-z&-]+){0,2})?|[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi;
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = combinedRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const raw = match[0];

    if (/^https?:\/\//i.test(raw)) {
      const cleanUrl = raw.replace(/[.,;:!?]+$/, "");
      const trailing = raw.slice(cleanUrl.length);
      if (isSafeUrl(cleanUrl)) {
        nodes.push(
          <a
            key={`${keyPrefix}-url-${match.index}`}
            href={cleanUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={LINK_CLS}
          >
            {cleanUrl.replace(/^https?:\/\//i, "")}
            <ExternalArrow />
          </a>,
        );
      } else {
        nodes.push(cleanUrl);
      }
      if (trailing) nodes.push(trailing);
    } else if (/^dashboard/i.test(raw)) {
      const portalMatch = PORTAL_ROUTE_PATTERNS.find((p) => p.re.test(raw));
      if (portalMatch) {
        nodes.push(
          <Link
            key={`${keyPrefix}-nav-${match.index}`}
            href={portalMatch.href}
            className={LINK_CLS}
          >
            {raw}
            <ExternalArrow />
          </Link>,
        );
      } else {
        nodes.push(raw);
      }
    } else {
      nodes.push(
        <a
          key={`${keyPrefix}-mail-${match.index}`}
          href={`mailto:${raw}`}
          className={LINK_CLS}
        >
          {raw}
        </a>,
      );
    }

    lastIndex = match.index + raw.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function formatInline(text: string): React.ReactNode[] {
  const regex = /(\[[^\]]+\]\([^)]+\)|~~[^~]+~~|\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*]+\*|_[^_]+_)/g;
  const parts = text.split(regex);
  return parts.map((part, i) => {
    if (part.startsWith("[") && part.includes("](") && part.endsWith(")")) {
      const mid = part.indexOf("](");
      const label = part.slice(1, mid);
      const href = part.slice(mid + 2, -1).trim();
      if (isSafeUrl(href)) {
        if (href.startsWith("/")) {
          return (
            <Link key={i} href={href} className={LINK_CLS}>
              {label}
              <ExternalArrow />
            </Link>
          );
        }
        return (
          <a
            key={i}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className={LINK_CLS}
          >
            {label}
            <ExternalArrow />
          </a>
        );
      }
      return label;
    }
    if (part.startsWith("~~") && part.endsWith("~~")) {
      return (
        <del key={i} className="line-through text-black/45">
          {part.slice(2, -2)}
        </del>
      );
    }
    if (
      (part.startsWith("**") && part.endsWith("**")) ||
      (part.startsWith("__") && part.endsWith("__"))
    ) {
      const inner = part.slice(2, -2);
      return (
        <strong key={i} className="font-semibold text-[#111110]">
          {inner.includes("](") ? formatInline(inner) : renderPlainWithLinks(inner, `b-${i}`)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={i}
          className="px-1.5 py-0.5 bg-black/[0.05] border border-black/[0.07] font-mono text-[0.87em] text-[#111110]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (
      (part.startsWith("*") && part.endsWith("*")) ||
      (part.startsWith("_") && part.endsWith("_"))
    ) {
      return <em key={i}>{renderPlainWithLinks(part.slice(1, -1), `i-${i}`)}</em>;
    }
    return <React.Fragment key={i}>{renderPlainWithLinks(part, `t-${i}`)}</React.Fragment>;
  });
}

function FormattedMarkdown({ text }: { text: string }) {
  const blocks = useMemo(() => {
    const out: React.ReactNode[] = [];
    const segments = text.split(/(```[\s\S]*?```)/g);

    segments.forEach((segment, segIdx) => {
      if (segment.startsWith("```") && segment.endsWith("```")) {
        const inner = segment.slice(3, -3);
        const nl = inner.indexOf("\n");
        const lang = nl > 0 ? inner.slice(0, nl).trim() : "";
        const code = nl > 0 ? inner.slice(nl + 1).replace(/\n$/, "") : inner;
        out.push(<CodeBlock key={`code-${segIdx}`} language={lang} code={code} />);
        return;
      }

      const lines = segment.split("\n");
      let i = 0;
      while (i < lines.length) {
        const line = lines[i];

        // Markdown table
        if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
          const headers = splitTableRow(line);
          i += 2;
          const rows: string[][] = [];
          while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
            rows.push(splitTableRow(lines[i]));
            i++;
          }
          out.push(
            <div key={`tbl-${segIdx}-${i}`} className="my-4 overflow-x-auto border border-black/10 bg-white">
              <table className="min-w-full text-[13px] border-collapse">
                <thead>
                  <tr className="border-b border-black/10 bg-[#f3f3ef]">
                    {headers.map((h, hi) => (
                      <th key={hi} className="text-left px-3.5 py-2 font-semibold text-[#111110] whitespace-nowrap">
                        {formatInline(h)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06]">
                  {rows.map((r, ri) => (
                    <tr key={ri}>
                      {headers.map((_, ci) => (
                        <td key={ci} className="px-3.5 py-2 text-[#1c1c1a] align-top">
                          {formatInline(r[ci] ?? "")}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>,
          );
          continue;
        }

        // Horizontal rule
        if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
          out.push(<hr key={`hr-${segIdx}-${i}`} className="my-4 border-t border-black/10" />);
          i++;
          continue;
        }

        if (/^[-*]\s+/.test(line)) {
          const items: string[] = [];
          while (i < lines.length && /^[-*]\s+/.test(lines[i])) {
            items.push(lines[i].replace(/^[-*]\s+/, ""));
            i++;
          }
          out.push(
            <ul key={`ul-${segIdx}-${i}`} className="my-2.5 ml-5 list-disc space-y-1.5 marker:text-black/30">
              {items.map((item, idx) => (
                <li key={idx} className="pl-0.5">
                  {formatInline(item)}
                </li>
              ))}
            </ul>,
          );
          continue;
        }

        if (/^\d+\.\s+/.test(line)) {
          const items: string[] = [];
          while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
            items.push(lines[i].replace(/^\d+\.\s+/, ""));
            i++;
          }
          out.push(
            <ol key={`ol-${segIdx}-${i}`} className="my-2.5 ml-5 list-decimal space-y-1.5 marker:text-black/40">
              {items.map((item, idx) => (
                <li key={idx} className="pl-0.5">
                  {formatInline(item)}
                </li>
              ))}
            </ol>,
          );
          continue;
        }

        if (line.startsWith("> ")) {
          const quoteLines: string[] = [];
          while (i < lines.length && lines[i].startsWith("> ")) {
            quoteLines.push(lines[i].slice(2));
            i++;
          }
          out.push(
            <blockquote
              key={`bq-${segIdx}-${i}`}
              className="my-3 border-l-2 border-black/20 pl-4 text-black/65 italic"
            >
              {quoteLines.map((ql, idx) => (
                <p key={idx}>{formatInline(ql)}</p>
              ))}
            </blockquote>,
          );
          continue;
        }

        if (line.startsWith("### ")) {
          out.push(
            <h4 key={`h4-${segIdx}-${i}`} className="font-display font-semibold text-[15px] text-[#111110] mt-4 mb-1">
              {formatInline(line.slice(4))}
            </h4>,
          );
          i++;
          continue;
        }
        if (line.startsWith("## ")) {
          out.push(
            <h3 key={`h3-${segIdx}-${i}`} className="font-display font-semibold text-[17px] text-[#111110] mt-5 mb-1.5">
              {formatInline(line.slice(3))}
            </h3>,
          );
          i++;
          continue;
        }
        if (line.startsWith("# ")) {
          out.push(
            <h2 key={`h2-${segIdx}-${i}`} className="font-display font-semibold text-xl text-[#111110] mt-5 mb-2">
              {formatInline(line.slice(2))}
            </h2>,
          );
          i++;
          continue;
        }
        if (line.trim() === "") {
          if (out.length > 0) out.push(<div key={`sp-${segIdx}-${i}`} className="h-2.5" />);
          i++;
          continue;
        }
        out.push(
          <p key={`p-${segIdx}-${i}`} className="leading-[1.72]">
            {formatInline(line)}
          </p>,
        );
        i++;
      }
    });

    return out;
  }, [text]);

  return <div className="text-[15px] text-[#1c1c1a] leading-[1.72]">{blocks}</div>;
}

/* ═══════════════════════════════════════════
   Page Component
═══════════════════════════════════════════ */
export default function IESAAIPage() {
  const { user, getAccessToken } = useAuth();

  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [quickSuggestions, setQuickSuggestions] = useState<string[]>([]);
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [currentConversationId, setCurrentConversationId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [historySearch, setHistorySearch] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<number | null>(null);
  const [editingText, setEditingText] = useState("");
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [responseLanguage, setResponseLanguage] = useState<LanguageCode>("en");
  const [showLangMenu, setShowLangMenu] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<number | null>(null);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [requestCount, setRequestCount] = useState(0);
  const [usage, setUsage] = useState<AIUsage | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(52);
  const [showJumpBottom, setShowJumpBottom] = useState(false);

  const chatRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const syncTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastInputWasVoiceRef = useRef(false);
  const autoScrollRef = useRef(true);
  const mountedRef = useRef(true);

  const languageLocked = messages.some((m) => m.sender === "user");
  const hourlyLimit = usage?.hourly_limit || 20;
  const remaining = Math.max(0, hourlyLimit - requestCount);
  const visibleMessages = messages.filter((m) => m.text || m.sender === "user");
  const isEmpty = visibleMessages.length === 0;
  const isBusy = loading || streaming;
  const activeLang =
    LANGUAGE_OPTIONS.find((l) => l.code === responseLanguage) || LANGUAGE_OPTIONS[0];
  const lastAiIndex = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].sender === "ai") return i;
    }
    return -1;
  }, [messages]);

  /* Dynamic viewport fit below navbar */
  useEffect(() => {
    const update = () => {
      const header = document.querySelector("header");
      if (header) setHeaderHeight(Math.round(header.getBoundingClientRect().height));
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  /* Smart scroll lock tracking */
  const handleStreamScroll = useCallback(() => {
    const el = chatRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 120;
    autoScrollRef.current = nearBottom;
    setShowJumpBottom(!nearBottom);
  }, []);

  const scrollToBottom = useCallback((force = false) => {
    if (!force && !autoScrollRef.current) return;
    requestAnimationFrame(() => {
      const el = chatRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
        autoScrollRef.current = true;
        setShowJumpBottom(false);
      }
    });
  }, []);

  /* History drawer scroll lock + Escape */
  useEffect(() => {
    if (!showHistory) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowHistory(false);
        setRenamingId(null);
        setConfirmDeleteId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [showHistory]);

  /* Global shortcuts (Escape menus, Ctrl/Cmd+Shift+N new chat) */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowLangMenu(false);
        setShowExportMenu(false);
      }
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        abortControllerRef.current?.abort();
        setCurrentConversationId(null);
        setMessages([]);
        setInput("");
        textareaRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /* Speech recognition */
  useEffect(() => {
    if (typeof window === "undefined") return;
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) return;

    setSpeechSupported(true);
    const rec = new SpeechRec();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang =
      responseLanguage === "pcm" ? "en-NG" : responseLanguage === "yo" ? "yo-NG" : "en-US";
    rec.onstart = () => {
      if (mountedRef.current) setIsListening(true);
    };
    rec.onresult = (e: SpeechRecognitionEventLike) => {
      const text = Array.from(e.results)
        .map((r) => r[0].transcript)
        .join("");
      lastInputWasVoiceRef.current = true;
      if (mountedRef.current) setInput(text.slice(0, MAX_INPUT_CHARS));
    };
    rec.onerror = () => {
      if (mountedRef.current) setIsListening(false);
    };
    rec.onend = () => {
      if (mountedRef.current) setIsListening(false);
    };
    recognitionRef.current = rec;

    return () => {
      try {
        rec.stop();
      } catch {
        // Ignore.
      }
    };
  }, [responseLanguage]);

  /* Load TTS voices */
  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const loadVoices = () => {
      const voices = window.speechSynthesis.getVoices();
      if (voices.length > 0 && mountedRef.current) setAvailableVoices(voices);
    };
    loadVoices();
    window.speechSynthesis.addEventListener("voiceschanged", loadVoices);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", loadVoices);
  }, []);

  /* Unmount cleanup */
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortControllerRef.current?.abort();
      if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const persistConversations = useCallback(
    (next: ChatConversation[]) => {
      try {
        window.localStorage.setItem(getUserStorageKey(user?.id), JSON.stringify(next));
      } catch {
        // Ignore quota errors.
      }
      if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
      syncTimeoutRef.current = setTimeout(async () => {
        try {
          const token = await getAccessToken();
          if (!token) return;
          await fetch(getApiUrl("/api/v1/iesa-ai/conversations/sync"), {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ conversations: next }),
          });
        } catch {
          // Non-blocking.
        }
      }, 650);
    },
    [getAccessToken],
  );

  const upsertConversationMessages = useCallback(
    (convId: string, nextMessages: Message[], titleHint?: string) => {
      setConversations((prev) => {
        const exists = prev.some((c) => c.id === convId);
        const nowIso = new Date().toISOString();
        const derivedTitle =
          titleHint?.slice(0, 60) ||
          nextMessages.find((m) => m.sender === "user")?.text.slice(0, 60) ||
          "New conversation";
        const updated = exists
          ? prev.map((c) =>
              c.id === convId
                ? {
                    ...c,
                    title: c.title === "New conversation" ? derivedTitle : c.title,
                    messages: nextMessages,
                    updatedAt: nowIso,
                  }
                : c,
            )
          : [
              {
                id: convId,
                title: derivedTitle,
                messages: nextMessages,
                createdAt: nowIso,
                updatedAt: nowIso,
              },
              ...prev,
            ];
        persistConversations(updated);
        return updated;
      });
    },
    [persistConversations],
  );

  const fetchUsage = useCallback(async () => {
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(getApiUrl("/api/v1/iesa-ai/usage"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data: AIUsage = await res.json();
      if (!mountedRef.current) return;
      const used =
        typeof data.hourly_used === "number"
          ? data.hourly_used
          : typeof data.hourly_remaining === "number"
            ? Math.max(0, data.hourly_limit - data.hourly_remaining)
            : 0;
      setUsage(data);
      setRequestCount(used);
    } catch {
      // Non-blocking.
    }
  }, [getAccessToken]);

  useEffect(() => {
    let active = true;
    fetch(getApiUrl("/api/v1/iesa-ai/suggestions"))
      .then((res) => res.json())
      .then((data) => {
        if (active && Array.isArray(data?.suggestions)) {
          setQuickSuggestions(data.suggestions);
        }
      })
      .catch(() => {
        if (active) setQuickSuggestions([]);
      });

    const loadConversations = async () => {
      try {
        const token = await getAccessToken();
        if (token) {
          const res = await fetch(getApiUrl("/api/v1/iesa-ai/conversations"), {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (res.ok && active) {
            const data = await res.json();
            const list: ChatConversation[] = Array.isArray(data?.conversations)
              ? data.conversations
              : [];
            setConversations(list);
            window.localStorage.setItem(getUserStorageKey(user?.id), JSON.stringify(list));
            return;
          }
        }
      } catch {
        // Fallback to local cache.
      }
      if (!active) return;
      setConversations(readStoredConversations(getUserStorageKey(user?.id)));
    };

    void loadConversations();
    void fetchUsage();

    const poll = setInterval(() => void fetchUsage(), 25000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void fetchUsage();
    };
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      active = false;
      clearInterval(poll);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [fetchUsage, getAccessToken]);

  const speakMessage = useCallback(
    (text: string, messageId: number) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        toast.warning("Read aloud is not supported in this browser");
        return;
      }
      window.speechSynthesis.cancel();
      if (isSpeaking && speakingMessageId === messageId) {
        setIsSpeaking(false);
        setSpeakingMessageId(null);
        return;
      }
      const clean = text
        .replace(/```[\s\S]*?```/g, "code block")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/[*_`#>|]/g, "")
        .replace(/\s+/g, " ")
        .trim();

      const utterance = new SpeechSynthesisUtterance(clean);
      const voices =
        availableVoices.length > 0 ? availableVoices : window.speechSynthesis.getVoices();
      const prefs: Record<LanguageCode, string[]> = {
        en: ["en-GB", "en-NG", "en-US", "en-AU", "en"],
        pcm: ["en-NG", "en-GB", "en-US", "en"],
        yo: ["yo-NG", "yo", "en-NG", "en-GB", "en"],
      };
      const picked =
        prefs[responseLanguage]
          .map((p) =>
            voices.find(
              (v) =>
                v.lang.startsWith(p) &&
                (v.name.includes("Natural") || v.name.includes("Neural") || v.name.includes("Google")),
            ),
          )
          .find(Boolean) ||
        prefs[responseLanguage]
          .map((p) => voices.find((v) => v.lang.startsWith(p)))
          .find(Boolean) ||
        voices[0] ||
        null;

      if (picked) {
        utterance.voice = picked;
        utterance.lang = picked.lang;
      } else {
        utterance.lang = { en: "en-GB", pcm: "en-NG", yo: "yo-NG" }[responseLanguage];
      }
      utterance.rate = 0.96;
      utterance.onstart = () => {
        setIsSpeaking(true);
        setSpeakingMessageId(messageId);
      };
      utterance.onend = () => {
        setIsSpeaking(false);
        setSpeakingMessageId(null);
      };
      utterance.onerror = () => {
        setIsSpeaking(false);
        setSpeakingMessageId(null);
      };
      window.speechSynthesis.speak(utterance);
    },
    [availableVoices, isSpeaking, responseLanguage, speakingMessageId],
  );

  const toggleListening = () => {
    if (!recognitionRef.current) {
      toast.error("Voice input is not supported in this browser");
      return;
    }
    if (isListening) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore.
      }
      setIsListening(false);
    } else {
      try {
        recognitionRef.current.start();
      } catch {
        setIsListening(false);
      }
    }
  };

  const stopGeneration = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setLoading(false);
    setStreaming(false);
  }, []);

  const exportChat = async (format: "md" | "txt" | "copy") => {
    setShowExportMenu(false);
    if (visibleMessages.length === 0) return;

    const body = visibleMessages
      .map((m) =>
        format === "md"
          ? `### ${m.sender === "user" ? "You" : "IESA AI"} _(${m.time})_\n\n${m.text}\n`
          : `[${m.time}] ${m.sender === "user" ? "You" : "IESA AI"}:\n${m.text}\n`,
      )
      .join(format === "md" ? "\n---\n\n" : "\n--------------------------------\n\n");

    if (format === "copy") {
      try {
        await navigator.clipboard.writeText(body);
        toast.success("Conversation copied");
      } catch {
        toast.error("Could not copy conversation");
      }
      return;
    }

    const blob = new Blob([body], {
      type: format === "md" ? "text/markdown;charset=utf-8" : "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `iesa-ai-${new Date().toISOString().split("T")[0]}.${format}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  /* Real SSE token streaming with automatic fallback to /chat */
  const sendMessage = async (
    overrideText?: string,
    baseHistoryOverride?: Message[],
    branchMeta?: { id: number; time: string; branches: MessageBranch[]; activeBranch: number },
  ) => {
    const textToSend = (overrideText ?? input).trim();
    if (!textToSend || isBusy) return;
    if (remaining <= 0) {
      toast.error("Hourly limit reached. Try again after the next reset.");
      return;
    }

    const token = await getAccessToken();
    if (!token) {
      toast.error("Please sign in again to continue");
      return;
    }

    const speakReply = !overrideText && lastInputWasVoiceRef.current;
    lastInputWasVoiceRef.current = false;

    const convId = currentConversationId || Date.now().toString();
    if (!currentConversationId) setCurrentConversationId(convId);

    const sourceMessages = baseHistoryOverride ?? messages;
    const cleanedPrev = sourceMessages.map((m, idx) =>
      idx === sourceMessages.length - 1 && m.sender === "ai" && m.suggestions
        ? { ...m, suggestions: undefined }
        : m,
    );

    const userMsg: Message = {
      id: branchMeta?.id ?? Date.now(),
      text: textToSend,
      sender: "user",
      time: branchMeta?.time ?? nowTime(),
      ...(branchMeta ? { branches: branchMeta.branches, activeBranch: branchMeta.activeBranch } : {}),
    };
    const aiMsgId = Date.now() + 1;
    const aiPlaceholder: Message = {
      id: aiMsgId,
      text: "",
      sender: "ai",
      time: nowTime(),
    };

    const baseWithUser = [...cleanedPrev, userMsg];
    const optimistic = [...baseWithUser, aiPlaceholder];
    setMessages(optimistic);
    upsertConversationMessages(convId, baseWithUser, textToSend);
    setInput("");
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    setLoading(true);
    setRequestCount((prev) => prev + 1);
    autoScrollRef.current = true;
    scrollToBottom(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const historyPayload = cleanedPrev
      .filter((m) => !m.isError && m.text.trim())
      .slice(-12)
      .map((m) => ({
        role: m.sender === "user" ? "user" : "assistant",
        content: m.text,
      }));

    let accumulated = "";
    let finalSuggestions: string[] | undefined;
    let streamError: string | null = null;

    try {
      const res = await fetch(getApiUrl("/api/v1/iesa-ai/chat/stream"), {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          message: textToSend,
          conversationHistory: historyPayload,
          language: responseLanguage,
        }),
      });

      if (!res.ok || !res.body) {
        throw new Error("Stream unavailable");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split("\n\n");
        buffer = frames.pop() || "";

        for (const frame of frames) {
          const line = frame.trim();
          if (!line.startsWith("data:")) continue;
          const payloadStr = line.slice(5).trim();
          if (!payloadStr) continue;
          try {
            const payload = JSON.parse(payloadStr) as {
              token?: string;
              done?: boolean;
              suggestions?: string[];
              error?: string;
            };
            if (payload.error) {
              streamError = payload.error;
              continue;
            }
            if (payload.token) {
              if (!accumulated) {
                setLoading(false);
                setStreaming(true);
              }
              accumulated += payload.token;
              const snapshot = accumulated;
              setMessages((prev) =>
                prev.map((m) => (m.id === aiMsgId ? { ...m, text: snapshot } : m)),
              );
              scrollToBottom(false);
            }
            if (payload.done && Array.isArray(payload.suggestions)) {
              finalSuggestions = payload.suggestions;
            }
          } catch {
            // Ignore malformed chunk.
          }
        }
      }

      // If stream yielded an error with zero tokens, throw to fallback/error handler
      if (!accumulated && streamError) {
        throw new Error(streamError);
      }
      if (!accumulated) {
        throw new Error("Empty stream");
      }

      const finalMessages = baseWithUser.concat({
        id: aiMsgId,
        text: accumulated,
        sender: "ai",
        time: nowTime(),
        suggestions: finalSuggestions,
      });
      setMessages(finalMessages);
      upsertConversationMessages(convId, finalMessages);
      if (speakReply) speakMessage(accumulated, aiMsgId);
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") {
        // Keep whatever text already streamed in; drop empty placeholder.
        setMessages((prev) => {
          const kept = prev.filter((m) => m.id !== aiMsgId || m.text.length > 0);
          upsertConversationMessages(convId, kept);
          return kept;
        });
        return;
      }

      // If stream failed before producing tokens, fall back once to /chat
      if (!accumulated) {
        try {
          const fbRes = await fetch(getApiUrl("/api/v1/iesa-ai/chat"), {
            method: "POST",
            signal: controller.signal,
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              message: textToSend,
              conversationHistory: historyPayload,
              language: responseLanguage,
            }),
          });
          if (fbRes.ok) {
            const data = await fbRes.json();
            const replyText =
              typeof data?.reply === "string" && data.reply.trim()
                ? data.reply
                : "I couldn't generate a response. Please try rephrasing.";
            const suggestions = Array.isArray(data?.suggestions) ? data.suggestions : undefined;
            const completed = baseWithUser.concat({
              id: aiMsgId,
              text: replyText,
              sender: "ai",
              time: nowTime(),
              suggestions,
            });
            setMessages(completed);
            upsertConversationMessages(convId, completed);
            if (speakReply) speakMessage(replyText, aiMsgId);
            return;
          }
        } catch {
          // Fall through to clean retryable error bubble.
        }
      }

      const fallbackMsg =
        err instanceof Error && err.message && err.message !== "Stream unavailable" && err.message !== "Empty stream"
          ? err.message
          : "Could not get a reply right now. Check your connection and try again.";

      const failed = baseWithUser.concat({
        id: aiMsgId,
        text: accumulated || fallbackMsg,
        sender: "ai",
        time: nowTime(),
        isError: !accumulated,
      });
      setMessages(failed);
      upsertConversationMessages(convId, failed);
    } finally {
      abortControllerRef.current = null;
      setLoading(false);
      setStreaming(false);
      void fetchUsage();
    }
  };

  const regenerateLast = () => {
    if (isBusy || messages.length < 2) return;
    let lastUserIdx = -1;
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].sender === "user") {
        lastUserIdx = i;
        break;
      }
    }
    if (lastUserIdx < 0) return;
    const prompt = messages[lastUserIdx].text;
    const prior = messages.slice(0, lastUserIdx);
    void sendMessage(prompt, prior);
  };

  const startEditUserMessage = (msgId: number) => {
    if (isBusy) return;
    const msg = messages.find((m) => m.id === msgId);
    if (!msg) return;
    setEditingMsgId(msgId);
    setEditingText(msg.text);
  };

  const cancelEditUserMessage = () => {
    setEditingMsgId(null);
    setEditingText("");
  };

  const submitEditedBranch = (msgId: number) => {
    if (isBusy) return;
    const nextText = editingText.trim();
    if (!nextText) return;
    const idx = messages.findIndex((m) => m.id === msgId);
    if (idx < 0) return;

    const target = messages[idx];
    const currentTail = messages.slice(idx + 1);

    // Snapshot existing version into branches before creating the new edited branch
    const existingBranches: MessageBranch[] = target.branches && target.branches.length > 0
      ? target.branches.map((b, bi) =>
          bi === (target.activeBranch ?? target.branches!.length - 1)
            ? { text: target.text, time: target.time, tail: currentTail }
            : b,
        )
      : [{ text: target.text, time: target.time, tail: currentTail }];

    const newTime = nowTime();
    const updatedBranches: MessageBranch[] = [
      ...existingBranches,
      { text: nextText, time: newTime, tail: [] },
    ];
    const newActive = updatedBranches.length - 1;

    setEditingMsgId(null);
    setEditingText("");

    // Carry the branch metadata directly onto the new user message passed to sendMessage
    const prior = messages.slice(0, idx);
    void sendMessage(nextText, prior, {
      id: target.id,
      time: newTime,
      branches: updatedBranches,
      activeBranch: newActive,
    });
  };

  const switchMessageBranch = (msgId: number, direction: -1 | 1) => {
    if (isBusy) return;
    const idx = messages.findIndex((m) => m.id === msgId);
    if (idx < 0) return;
    const target = messages[idx];
    if (!target.branches || target.branches.length < 2) return;

    const curIdx = target.activeBranch ?? target.branches.length - 1;
    const nextIdx = curIdx + direction;
    if (nextIdx < 0 || nextIdx >= target.branches.length) return;

    // Save current tail back into outgoing branch before switching
    const savedBranches = target.branches.map((b, bi) =>
      bi === curIdx ? { text: target.text, time: target.time, tail: messages.slice(idx + 1) } : b,
    );
    const dest = savedBranches[nextIdx];
    const updatedUserMsg: Message = {
      ...target,
      text: dest.text,
      time: dest.time,
      branches: savedBranches,
      activeBranch: nextIdx,
    };
    const nextMessages = [...messages.slice(0, idx), updatedUserMsg, ...(dest.tail || [])];
    setMessages(nextMessages);
    if (currentConversationId) upsertConversationMessages(currentConversationId, nextMessages);
  };

  const handleCopy = async (text: string, id: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      toast.error("Could not copy reply");
    }
  };

  const handleFeedback = async (messageId: number, rating: "up" | "down") => {
    const idx = messages.findIndex((m) => m.id === messageId);
    if (idx < 0) return;
    const aiMsg = messages[idx];
    if (aiMsg.feedback === rating) return;

    const updated = messages.map((m) =>
      m.id === messageId ? { ...m, feedback: rating } : m,
    );
    setMessages(updated);
    if (currentConversationId) upsertConversationMessages(currentConversationId, updated);

    try {
      const token = await getAccessToken();
      if (!token) return;
      await fetch(getApiUrl("/api/v1/iesa-ai/feedback"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          message: idx > 0 ? messages[idx - 1]?.text : undefined,
          response: aiMsg.text,
          rating: rating === "up" ? 1 : -1,
        }),
      });
    } catch {
      // Non-blocking.
    }
  };

  const startNewChat = () => {
    stopGeneration();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      setSpeakingMessageId(null);
    }
    setCurrentConversationId(null);
    setMessages([]);
    setInput("");
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    setShowHistory(false);
    textareaRef.current?.focus();
  };

  const loadConversation = (conv: ChatConversation) => {
    stopGeneration();
    setCurrentConversationId(conv.id);
    setMessages(conv.messages || []);
    setShowHistory(false);
    autoScrollRef.current = true;
    scrollToBottom(true);
  };

  const commitRename = (id: string) => {
    const trimmed = renameValue.trim().slice(0, 60);
    setRenamingId(null);
    if (!trimmed) return;
    const next = conversations.map((c) => (c.id === id ? { ...c, title: trimmed } : c));
    setConversations(next);
    persistConversations(next);
  };

  const deleteConversation = (id: string) => {
    const next = conversations.filter((c) => c.id !== id);
    setConversations(next);
    setConfirmDeleteId(null);
    persistConversations(next);
    if (currentConversationId === id) {
      stopGeneration();
      if (next.length > 0) {
        setCurrentConversationId(next[0].id);
        setMessages(next[0].messages || []);
      } else {
        setCurrentConversationId(null);
        setMessages([]);
      }
    }
  };

  const filteredConversations = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.text.toLowerCase().includes(q)),
    );
  }, [conversations, historySearch]);

  const composerEl = (centered: boolean) => (
    <div className="w-full">
      {isListening && (
        <div className="mb-2 flex items-center justify-between text-xs text-[#c81e33] px-1">
          <span className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 bg-[#F02B42] animate-ping" />
            Listening...
          </span>
          <button
            type="button"
            onClick={toggleListening}
            className="hover:underline text-black/60"
          >
            Cancel
          </button>
        </div>
      )}

      <div className="flex items-end gap-2 bg-white border border-black/15 focus-within:border-black/45 px-3.5 py-2.5 transition-colors shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
        <textarea
          ref={textareaRef}
          rows={centered ? 2 : 1}
          value={input}
          maxLength={MAX_INPUT_CHARS}
          onChange={(e) => {
            lastInputWasVoiceRef.current = false;
            setInput(e.target.value);
            const el = textareaRef.current;
            if (el) {
              el.style.height = "auto";
              el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void sendMessage();
              return;
            }
            // ArrowUp in empty composer recalls last prompt
            if (e.key === "ArrowUp" && !input) {
              for (let i = messages.length - 1; i >= 0; i--) {
                if (messages[i].sender === "user") {
                  e.preventDefault();
                  setInput(messages[i].text);
                  break;
                }
              }
            }
          }}
          placeholder="Ask about your timetable, dues, events, or courses..."
          disabled={loading}
          data-lenis-prevent
          className="flex-1 min-w-0 bg-transparent text-[15px] leading-relaxed text-[#111110] placeholder:text-black/35 focus:outline-none resize-none py-1 max-h-[160px] minimal-scroll"
        />

        <div className="flex items-center gap-1.5 shrink-0 pb-0.5">
          {input.length > 1400 && (
            <span
              className={`font-mono text-[10px] pr-1 ${
                input.length >= MAX_INPUT_CHARS ? "text-[#F02B42]" : "text-black/35"
              }`}
            >
              {input.length}/{MAX_INPUT_CHARS}
            </span>
          )}

          {speechSupported && (
            <button
              type="button"
              onClick={toggleListening}
              aria-label={isListening ? "Stop listening" : "Voice input"}
              className={`w-8 h-8 flex items-center justify-center transition-colors ${
                isListening
                  ? "bg-[#F02B42] text-white"
                  : "text-black/40 hover:text-black hover:bg-black/[0.04]"
              }`}
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3z" />
                <path d="M19 11a1 1 0 0 0-2 0 5 5 0 0 1-10 0 1 1 0 0 0-2 0 7 7 0 0 0 6 6.92V20H9a1 1 0 0 0 0 2h6a1 1 0 0 0 0-2h-2v-2.08A7 7 0 0 0 19 11z" />
              </svg>
            </button>
          )}

          {isBusy ? (
            <button
              type="button"
              onClick={stopGeneration}
              aria-label="Stop response"
              className="w-8 h-8 flex items-center justify-center bg-[#070707] text-white hover:bg-[#F02B42] transition-colors"
            >
              <span className="w-2.5 h-2.5 bg-current block" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void sendMessage()}
              disabled={!input.trim()}
              aria-label="Send message"
              className="w-8 h-8 flex items-center justify-center bg-[#070707] text-white hover:bg-black/80 transition-colors disabled:opacity-20 disabled:cursor-not-allowed"
            >
              <svg className="w-4 h-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                <path d="M10 15V5M10 5L5.5 9.5M10 5L14.5 9.5" strokeLinecap="square" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {!centered && (
        <p className="mt-2 text-center text-[11px] text-black/35">
          Confirm deadlines and dues on the portal.
        </p>
      )}
    </div>
  );

  return (
    <div
      className="flex flex-col bg-[#f9f9f7] text-[#111110] overflow-hidden relative"
      style={{ height: `calc(100dvh - ${headerHeight}px)` }}
    >
      {/* ── Quiet Minimal Top Bar ── */}
      <div className="shrink-0 h-12 border-b border-black/[0.08] px-4 sm:px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-2 h-2 bg-[#F02B42] shrink-0" />
          <span className="font-display font-medium text-sm tracking-tight text-[#111110] truncate">
            IESA AI
          </span>
          {remaining <= 5 && (
            <span className="font-mono text-[10px] text-[#c81e33] shrink-0">
              {remaining} left
            </span>
          )}
        </div>

        <div className="flex items-center gap-4 sm:gap-5 text-xs text-black/55 shrink-0">
          {/* Language */}
          <div className="relative">
            <button
              type="button"
              onClick={() => !languageLocked && setShowLangMenu((p) => !p)}
              disabled={languageLocked}
              title={languageLocked ? "Start a new chat to change language" : "Response language"}
              className="font-mono text-[11px] hover:text-black transition-colors disabled:opacity-45"
            >
              {activeLang.short}
            </button>
            {showLangMenu && !languageLocked && (
              <>
                <button
                  type="button"
                  aria-label="Close language menu"
                  className="fixed inset-0 z-[70] cursor-default"
                  onClick={() => setShowLangMenu(false)}
                />
                <div className="absolute right-0 top-full mt-2 bg-white border border-black/15 shadow-[0_8px_24px_rgba(0,0,0,0.08)] z-[80] min-w-36 py-1">
                  {LANGUAGE_OPTIONS.map((lang) => (
                    <button
                      type="button"
                      key={lang.code}
                      onClick={() => {
                        setResponseLanguage(lang.code);
                        setShowLangMenu(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 text-xs hover:bg-black/[0.04] transition-colors ${
                        responseLanguage === lang.code ? "text-black font-semibold" : "text-black/60"
                      }`}
                    >
                      <span>{lang.label}</span>
                      <span className="font-mono text-[10px] text-black/35">{lang.short}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Export dropdown */}
          {!isEmpty && (
            <div className="relative hidden sm:block">
              <button
                type="button"
                onClick={() => setShowExportMenu((p) => !p)}
                className="hover:text-black transition-colors"
              >
                Export
              </button>
              {showExportMenu && (
                <>
                  <button
                    type="button"
                    aria-label="Close export menu"
                    className="fixed inset-0 z-[70] cursor-default"
                    onClick={() => setShowExportMenu(false)}
                  />
                  <div className="absolute right-0 top-full mt-2 bg-white border border-black/15 shadow-[0_8px_24px_rgba(0,0,0,0.08)] z-[80] min-w-40 py-1">
                    <button
                      type="button"
                      onClick={() => void exportChat("copy")}
                      className="w-full text-left px-3 py-2 text-xs text-black/70 hover:bg-black/[0.04] hover:text-black"
                    >
                      Copy conversation
                    </button>
                    <button
                      type="button"
                      onClick={() => void exportChat("md")}
                      className="w-full text-left px-3 py-2 text-xs text-black/70 hover:bg-black/[0.04] hover:text-black"
                    >
                      Download .md
                    </button>
                    <button
                      type="button"
                      onClick={() => void exportChat("txt")}
                      className="w-full text-left px-3 py-2 text-xs text-black/70 hover:bg-black/[0.04] hover:text-black"
                    >
                      Download .txt
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowHistory(true)}
            className="hover:text-black transition-colors"
          >
            History{conversations.length > 0 ? ` (${conversations.length})` : ""}
          </button>

          {!isEmpty && (
            <button
              type="button"
              onClick={startNewChat}
              className="text-black font-medium hover:opacity-70 transition-opacity"
            >
              New
            </button>
          )}
        </div>
      </div>

      {/* ── Main Reading Area ── */}
      {isEmpty ? (
        <div className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 pb-12">
          <div className="w-full max-w-[660px] space-y-6">
            <div className="text-center space-y-2">
              <h1 className="font-display font-normal text-3xl sm:text-[40px] tracking-[-0.03em] text-[#111110] leading-tight">
                {timeGreeting(user?.firstName)}
              </h1>
              <p className="text-sm text-black/45">
                Timetable, dues, events, IEPOD, and department updates.
              </p>
            </div>

            {composerEl(true)}

            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {(quickSuggestions.length > 0
                ? quickSuggestions.slice(0, 4).map((s) => ({ label: s, query: s }))
                : QUICK_PROMPTS
              ).map((prompt) => (
                <button
                  key={prompt.label}
                  type="button"
                  onClick={() => void sendMessage(prompt.query)}
                  className="px-3.5 py-1.5 text-xs text-black/60 hover:text-black border border-black/12 hover:border-black/35 bg-transparent hover:bg-white transition-colors"
                >
                  {prompt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div
            ref={chatRef}
            data-lenis-prevent
            onScroll={handleStreamScroll}
            className="flex-1 min-h-0 overflow-y-auto scroll-smooth relative minimal-scroll"
          >
            <div className="max-w-[720px] mx-auto px-4 sm:px-6 pt-8 pb-10 space-y-8">
              {messages.map((msg, idx) => {
                const isUser = msg.sender === "user";
                if (!isUser && !msg.text) return null;

                if (isUser) {
                  const isEditingThis = editingMsgId === msg.id;
                  const branchCount = msg.branches?.length ?? 0;
                  const branchIndex = msg.activeBranch ?? Math.max(0, branchCount - 1);

                  return (
                    <div key={msg.id} className="group flex flex-col items-end gap-1.5">
                      {isEditingThis ? (
                        <div className="w-full max-w-[88%] bg-white border border-black/25 p-3 space-y-2.5 shadow-[0_2px_10px_rgba(0,0,0,0.04)]">
                          <textarea
                            autoFocus
                            value={editingText}
                            maxLength={MAX_INPUT_CHARS}
                            rows={Math.min(6, Math.max(2, editingText.split("\n").length))}
                            onChange={(e) => setEditingText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && !e.shiftKey) {
                                e.preventDefault();
                                submitEditedBranch(msg.id);
                              } else if (e.key === "Escape") {
                                cancelEditUserMessage();
                              }
                            }}
                            className="w-full bg-transparent text-[15px] leading-relaxed text-[#111110] focus:outline-none resize-none"
                          />
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={cancelEditUserMessage}
                              className="px-3 py-1 text-xs text-black/55 hover:text-black transition-colors"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => submitEditedBranch(msg.id)}
                              disabled={!editingText.trim()}
                              className="px-3 py-1 text-xs bg-[#070707] text-white hover:bg-black/80 transition-colors disabled:opacity-30"
                            >
                              Save &amp; Send
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="max-w-[82%] bg-[#ecece7] text-[#111110] px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap">
                          {msg.text}
                        </div>
                      )}

                      {!isEditingThis && (
                        <div className="flex items-center gap-2 text-[11px] text-black/35">
                          {branchCount > 1 && (
                            <div className="flex items-center gap-1 font-mono text-[10px]">
                              <button
                                type="button"
                                disabled={isBusy || branchIndex <= 0}
                                onClick={() => switchMessageBranch(msg.id, -1)}
                                aria-label="Previous version"
                                className="p-0.5 hover:text-black disabled:opacity-25 transition-colors"
                              >
                                ‹
                              </button>
                              <span>
                                {branchIndex + 1}/{branchCount}
                              </span>
                              <button
                                type="button"
                                disabled={isBusy || branchIndex >= branchCount - 1}
                                onClick={() => switchMessageBranch(msg.id, 1)}
                                aria-label="Next version"
                                className="p-0.5 hover:text-black disabled:opacity-25 transition-colors"
                              >
                                ›
                              </button>
                            </div>
                          )}
                          {!isBusy && (
                            <button
                              type="button"
                              onClick={() => startEditUserMessage(msg.id)}
                              title="Edit prompt"
                              aria-label="Edit prompt"
                              className="p-1 text-black/30 hover:text-black transition-all sm:opacity-0 sm:group-hover:opacity-100"
                            >
                              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M12 20h9" />
                                <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" />
                              </svg>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                }

                const isLastAi = idx === lastAiIndex;
                return (
                  <article key={msg.id} className="space-y-3">
                    {msg.isError ? (
                      <div className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm text-[#c81e33] border-l-2 border-[#F02B42] pl-3.5">
                        <span>{msg.text}</span>
                        <button
                          type="button"
                          onClick={regenerateLast}
                          disabled={isBusy}
                          className="text-xs font-medium text-black underline underline-offset-4 hover:opacity-70"
                        >
                          Retry
                        </button>
                      </div>
                    ) : (
                      <FormattedMarkdown text={msg.text} />
                    )}

                    {msg.suggestions && msg.suggestions.length > 0 && !isBusy && (
                      <div className="flex flex-wrap gap-1.5 pt-2">
                        {msg.suggestions.map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => void sendMessage(s)}
                            className="px-3 py-1 text-xs text-black/60 hover:text-black border border-black/12 hover:border-black/35 bg-white transition-colors"
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    )}

                    {!msg.isError && !(streaming && isLastAi) && (
                      <div className="flex items-center gap-1 pt-0.5 text-black/40">
                        <button
                          type="button"
                          onClick={() => void handleCopy(msg.text, msg.id)}
                          title={copiedId === msg.id ? "Copied" : "Copy reply"}
                          aria-label={copiedId === msg.id ? "Copied" : "Copy reply"}
                          className="p-1.5 hover:text-black hover:bg-black/[0.04] transition-colors"
                        >
                          {copiedId === msg.id ? (
                            <svg className="w-[15px] h-[15px] text-[#1e665b]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="M20 6 9 17l-5-5" />
                            </svg>
                          ) : (
                            <svg className="w-[15px] h-[15px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <rect x="9" y="9" width="13" height="13" rx="1" />
                              <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
                            </svg>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => speakMessage(msg.text, msg.id)}
                          title={isSpeaking && speakingMessageId === msg.id ? "Stop reading" : "Read aloud"}
                          aria-label={isSpeaking && speakingMessageId === msg.id ? "Stop reading" : "Read aloud"}
                          className={`p-1.5 hover:bg-black/[0.04] transition-colors ${
                            isSpeaking && speakingMessageId === msg.id
                              ? "text-[#F02B42]"
                              : "hover:text-black"
                          }`}
                        >
                          {isSpeaking && speakingMessageId === msg.id ? (
                            <svg className="w-[15px] h-[15px]" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                              <rect x="6" y="6" width="12" height="12" />
                            </svg>
                          ) : (
                            <svg className="w-[15px] h-[15px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                              <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                              <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                            </svg>
                          )}
                        </button>

                        {isLastAi && !isBusy && (
                          <button
                            type="button"
                            onClick={regenerateLast}
                            title="Regenerate response"
                            aria-label="Regenerate response"
                            className="p-1.5 hover:text-black hover:bg-black/[0.04] transition-colors"
                          >
                            <svg className="w-[15px] h-[15px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                              <path d="M3 3v5h5" />
                            </svg>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => void handleFeedback(msg.id, "up")}
                          title="Helpful"
                          aria-label="Helpful"
                          className={`p-1.5 hover:bg-black/[0.04] transition-colors ${
                            msg.feedback === "up" ? "text-[#1e665b]" : "hover:text-black"
                          }`}
                        >
                          <svg
                            className="w-[15px] h-[15px]"
                            viewBox="0 0 24 24"
                            fill={msg.feedback === "up" ? "currentColor" : "none"}
                            stroke="currentColor"
                            strokeWidth={1.75}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <path d="M7 10v12" />
                            <path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
                          </svg>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleFeedback(msg.id, "down")}
                          title="Needs improvement"
                          aria-label="Needs improvement"
                          className={`p-1.5 hover:bg-black/[0.04] transition-colors ${
                            msg.feedback === "down" ? "text-[#c81e33]" : "hover:text-black"
                          }`}
                        >
                          <svg
                            className="w-[15px] h-[15px]"
                            viewBox="0 0 24 24"
                            fill={msg.feedback === "down" ? "currentColor" : "none"}
                            stroke="currentColor"
                            strokeWidth={1.75}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <path d="M17 14V2" />
                            <path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z" />
                          </svg>
                        </button>

                        <span className="ml-auto font-mono text-[10px] text-black/30">
                          {msg.time}
                        </span>
                      </div>
                    )}
                  </article>
                );
              })}

              {loading && (
                <div className="flex items-center gap-2.5 text-sm text-black/45">
                  <GearSpinner size={16} accentColor="#070707" />
                  <span>Thinking...</span>
                </div>
              )}
            </div>
          </div>

          {/* Floating jump-to-bottom button when scrolled up */}
          {showJumpBottom && (
            <div className="absolute bottom-[106px] left-1/2 -translate-x-1/2 z-20">
              <button
                type="button"
                onClick={() => scrollToBottom(true)}
                className="px-3 py-1 bg-white border border-black/15 shadow-[0_4px_14px_rgba(0,0,0,0.08)] text-[11px] font-medium text-black/70 hover:text-black transition-colors"
              >
                ↓ Latest
              </button>
            </div>
          )}

          {/* Bottom Composer */}
          <div className="shrink-0 px-4 sm:px-6 pt-2 pb-4 bg-gradient-to-t from-[#f9f9f7] via-[#f9f9f7] to-transparent">
            <div className="max-w-[720px] mx-auto">{composerEl(false)}</div>
          </div>
        </>
      )}

      {/* ── Minimal History Drawer (Scroll-locked, Rename, 2-click Delete) ── */}
      {showHistory && (
        <div className="fixed inset-0 z-[150] flex justify-end">
          <button
            type="button"
            aria-label="Close history"
            className="absolute inset-0 bg-black/25 backdrop-blur-[1px]"
            onClick={() => {
              setShowHistory(false);
              setRenamingId(null);
              setConfirmDeleteId(null);
            }}
          />
          <aside className="relative z-10 h-full w-full sm:w-[320px] bg-white border-l border-black/10 flex flex-col">
            <div className="h-12 px-4 border-b border-black/[0.08] flex items-center justify-between">
              <span className="text-sm font-medium text-[#111110]">History</span>
              <div className="flex items-center gap-4 text-xs">
                <button
                  type="button"
                  onClick={startNewChat}
                  className="text-black font-medium hover:opacity-65 transition-opacity"
                >
                  New
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowHistory(false);
                    setRenamingId(null);
                    setConfirmDeleteId(null);
                  }}
                  className="text-black/45 hover:text-black transition-colors"
                >
                  Close
                </button>
              </div>
            </div>

            <div className="p-3 border-b border-black/[0.06]">
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search..."
                className="w-full px-3 py-1.5 bg-[#f7f7f5] border border-black/10 text-xs text-[#111110] placeholder:text-black/35 focus:outline-none focus:border-black/30"
              />
            </div>

            <div data-lenis-prevent className="flex-1 min-h-0 overflow-y-auto p-2 space-y-0.5 minimal-scroll">
              {filteredConversations.length === 0 ? (
                <p className="py-10 text-center text-xs text-black/40">
                  {historySearch ? "No matching chats" : "No conversations yet"}
                </p>
              ) : (
                filteredConversations.map((conv) => {
                  const isActive = currentConversationId === conv.id;
                  const isRenaming = renamingId === conv.id;
                  const confirming = confirmDeleteId === conv.id;

                  return (
                    <div
                      key={conv.id}
                      onClick={() => {
                        if (!isRenaming) loadConversation(conv);
                      }}
                      className={`group flex items-center gap-2 px-3 py-2.5 cursor-pointer transition-colors ${
                        isActive ? "bg-[#f0f0ec] text-black" : "text-black/65 hover:bg-[#f7f7f5] hover:text-black"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        {isRenaming ? (
                          <input
                            autoFocus
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onClick={(e) => e.stopPropagation()}
                            onBlur={() => commitRename(conv.id)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") commitRename(conv.id);
                              if (e.key === "Escape") setRenamingId(null);
                            }}
                            className="w-full bg-white border border-black/25 px-2 py-0.5 text-[13px] text-black focus:outline-none"
                          />
                        ) : (
                          <>
                            <p className="text-[13px] truncate font-medium">{conv.title}</p>
                            <p className="text-[10px] text-black/35 mt-0.5">
                              {new Date(conv.updatedAt).toLocaleDateString("en-NG", {
                                day: "numeric",
                                month: "short",
                              })}
                            </p>
                          </>
                        )}
                      </div>

                      {!isRenaming && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          {confirming ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                deleteConversation(conv.id);
                              }}
                              className="text-[10px] font-medium text-[#F02B42] px-1.5 py-0.5 border border-[#F02B42]/40 hover:bg-[#F02B42] hover:text-white transition-colors"
                            >
                              Delete
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setRenamingId(conv.id);
                                  setRenameValue(conv.title);
                                  setConfirmDeleteId(null);
                                }}
                                aria-label={`Rename ${conv.title}`}
                                className="text-[10px] text-black/35 hover:text-black transition-colors sm:opacity-0 sm:group-hover:opacity-100"
                              >
                                Rename
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setConfirmDeleteId(conv.id);
                                }}
                                aria-label={`Delete ${conv.title}`}
                                className="px-1 text-sm leading-none text-black/30 hover:text-[#F02B42] transition-colors sm:opacity-0 sm:group-hover:opacity-100"
                              >
                                ×
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
