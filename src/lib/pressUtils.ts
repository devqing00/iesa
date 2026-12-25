/* ═══════════════════════════════════════════════════════════
   IESA PRESS — Shared Types, Signal Palette, & Utilities
   ═══════════════════════════════════════════════════════════ */

export type PressArticleStatus =
  | "draft"
  | "submitted"
  | "in_review"
  | "revision_requested"
  | "approved"
  | "published"
  | "rejected"
  | "archived";

export type PressArticleCategory =
  | "news"
  | "feature"
  | "opinion"
  | "interview"
  | "event_coverage"
  | "academic"
  | "campus_life"
  | "tech"
  | "sports"
  | "other";

export interface PressFeedbackItem {
  id: string;
  reviewerId: string;
  reviewerName: string;
  message: string;
  createdAt: string;
}

export interface PressArticle {
  _id: string;
  title: string;
  slug: string;
  content: string;
  excerpt?: string;
  category: PressArticleCategory;
  tags: string[];
  coverImageUrl?: string | null;
  authorId: string;
  authorName: string;
  authorProfilePicture?: string | null;
  status: PressArticleStatus;
  feedback: PressFeedbackItem[];
  viewCount: number;
  likeCount: number;
  publishedAt?: string | null;
  submittedAt?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PressStats {
  statusCounts: Record<string, number>;
  totalPublished: number;
  totalDrafts: number;
  pendingReview: number;
  totalViews: number;
  totalLikes: number;
}

export interface PressAccess {
  isMember: boolean;
  isHead: boolean;
  canReview: boolean;
  canPublish: boolean;
  canManage: boolean;
  isSuperAdmin?: boolean;
}

export const PRESS_CATEGORIES: Array<{
  value: PressArticleCategory;
  label: string;
  accent: string;
}> = [
  { value: "news", label: "News", accent: "#F02B42" },
  { value: "feature", label: "Feature", accent: "#8E74D1" },
  { value: "opinion", label: "Opinion", accent: "#E0B434" },
  { value: "interview", label: "Interview", accent: "#3EA898" },
  { value: "event_coverage", label: "Event Coverage", accent: "#F02B42" },
  { value: "academic", label: "Academic", accent: "#3EA898" },
  { value: "campus_life", label: "Campus Life", accent: "#84CC3D" },
  { value: "tech", label: "Tech & Engineering", accent: "#8E74D1" },
  { value: "sports", label: "Sports", accent: "#84CC3D" },
  { value: "other", label: "Other", accent: "#070707" },
];

export const PRESS_SUGGESTED_TAGS = [
  "ipe",
  "engineering",
  "campus",
  "events",
  "academics",
  "innovation",
  "student-life",
  "spotlight",
  "career",
  "iepod",
];

export interface PressStatusStyle {
  label: string;
  shortLabel: string;
  bg: string;
  text: string;
  border: string;
  dot: string;
}

export const PRESS_STATUS_META: Record<PressArticleStatus, PressStatusStyle> = {
  draft: {
    label: "Draft",
    shortLabel: "DRAFT",
    bg: "#F3F3F1",
    text: "#070707",
    border: "#070707",
    dot: "#737373",
  },
  submitted: {
    label: "Submitted",
    shortLabel: "SUBMITTED",
    bg: "#FEF6DB",
    text: "#7A5900",
    border: "#E0B434",
    dot: "#E0B434",
  },
  in_review: {
    label: "In Review",
    shortLabel: "IN REVIEW",
    bg: "#EFEBF9",
    text: "#4B3587",
    border: "#8E74D1",
    dot: "#8E74D1",
  },
  revision_requested: {
    label: "Needs Revision",
    shortLabel: "REVISION",
    bg: "#FEE9EC",
    text: "#A81124",
    border: "#F02B42",
    dot: "#F02B42",
  },
  approved: {
    label: "Approved",
    shortLabel: "APPROVED",
    bg: "#E9F6F3",
    text: "#185E53",
    border: "#3EA898",
    dot: "#3EA898",
  },
  published: {
    label: "Published",
    shortLabel: "LIVE",
    bg: "#EDF7E1",
    text: "#35610B",
    border: "#84CC3D",
    dot: "#84CC3D",
  },
  rejected: {
    label: "Rejected",
    shortLabel: "REJECTED",
    bg: "#F8E5E7",
    text: "#8F1422",
    border: "#B91C1C",
    dot: "#B91C1C",
  },
  archived: {
    label: "Archived",
    shortLabel: "ARCHIVED",
    bg: "#EAEAE6",
    text: "#4B4B48",
    border: "#9CA3AF",
    dot: "#6B7280",
  },
};

export function getCategoryLabel(category?: string): string {
  const found = PRESS_CATEGORIES.find((c) => c.value === category);
  return found ? found.label : (category || "Other").replace(/_/g, " ");
}

export function getCategoryAccent(category?: string): string {
  const found = PRESS_CATEGORIES.find((c) => c.value === category);
  return found ? found.accent : "#070707";
}

/** Strip HTML tags safely to plain text for counting and excerpts. */
export function extractPlainText(html: string): string {
  if (!html) return "";
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function countWords(html: string): number {
  const plain = extractPlainText(html);
  if (!plain) return 0;
  return plain.split(/\s+/).filter(Boolean).length;
}

export function estimateReadTime(html: string): number {
  const words = countWords(html);
  return Math.max(1, Math.ceil(words / 200));
}

export function generateAutoExcerpt(html: string, maxChars = 220): string {
  const plain = extractPlainText(html);
  if (!plain) return "";
  if (plain.length <= maxChars) return plain;
  const sliced = plain.slice(0, maxChars);
  const lastSpace = sliced.lastIndexOf(" ");
  return `${(lastSpace > 80 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

export function formatShortDate(dateStr?: string | null): string {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-NG", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatRelativeTime(dateStr?: string | null): string {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "";
  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return formatShortDate(dateStr);
}

/**
 * Convert AI Markdown output into clean TipTap-compatible HTML.
 * If the input already contains block HTML tags, returns it untouched.
 */
export function markdownToEditorHtml(raw: string): string {
  const text = (raw || "").trim();
  if (!text) return "";
  if (/<(p|h[1-6]|ul|ol|blockquote)\b/i.test(text)) {
    return text;
  }

  const escapeHtml = (s: string) =>
    s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

  const formatInline = (line: string) => {
    let out = escapeHtml(line);
    // Bold + italic
    out = out.replace(/\*\*\*(.+?)\*\*\*/g, "<strong><em>$1</em></strong>");
    // Bold
    out = out.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    out = out.replace(/__(.+?)__/g, "<strong>$1</strong>");
    // Italic
    out = out.replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, "<em>$1</em>");
    // Inline code
    out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
    // Links [label](https://...)
    out = out.replace(
      /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>',
    );
    return out;
  };

  const lines = text.split(/\r?\n/);
  const blocks: string[] = [];
  let inUl = false;
  let inOl = false;
  let paraBuf: string[] = [];

  const flushPara = () => {
    if (paraBuf.length > 0) {
      blocks.push(`<p>${formatInline(paraBuf.join(" "))}</p>`);
      paraBuf = [];
    }
  };
  const closeLists = () => {
    if (inUl) {
      blocks.push("</ul>");
      inUl = false;
    }
    if (inOl) {
      blocks.push("</ol>");
      inOl = false;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushPara();
      closeLists();
      continue;
    }

    if (/^---+$|^\*\*\*+$/.test(line)) {
      flushPara();
      closeLists();
      blocks.push("<hr />");
      continue;
    }

    const hMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (hMatch) {
      flushPara();
      closeLists();
      const level = hMatch[1].length <= 2 ? 2 : 3;
      blocks.push(`<h${level}>${formatInline(hMatch[2])}</h${level}>`);
      continue;
    }

    const bqMatch = line.match(/^>\s?(.*)$/);
    if (bqMatch) {
      flushPara();
      closeLists();
      blocks.push(`<blockquote><p>${formatInline(bqMatch[1])}</p></blockquote>`);
      continue;
    }

    const ulMatch = line.match(/^[-*•]\s+(.+)$/);
    if (ulMatch) {
      flushPara();
      if (inOl) {
        blocks.push("</ol>");
        inOl = false;
      }
      if (!inUl) {
        blocks.push("<ul>");
        inUl = true;
      }
      blocks.push(`<li>${formatInline(ulMatch[1])}</li>`);
      continue;
    }

    const olMatch = line.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      flushPara();
      if (inUl) {
        blocks.push("</ul>");
        inUl = false;
      }
      if (!inOl) {
        blocks.push("<ol>");
        inOl = true;
      }
      blocks.push(`<li>${formatInline(olMatch[1])}</li>`);
      continue;
    }

    closeLists();
    paraBuf.push(line);
  }

  flushPara();
  closeLists();
  return blocks.join("");
}
