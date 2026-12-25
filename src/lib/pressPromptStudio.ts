/**
 * IESA Press Prompt Studio & External LLM HTML Importer
 * Deterministic helpers for vibe-driven drafting, external LLM master-prompt
 * generation, and safe parsing of returned HTML/JSON payloads.
 */

import { sanitizeRichHtml } from "@/lib/sanitizeHtml";
import { extractPlainText } from "@/lib/pressUtils";

export type PressDraftMode = "ai-draft" | "external-prompt";
export type PressDraftLength = "short" | "medium" | "long";

export interface PressVibePreset {
  id: string;
  label: string;
  description: string;
  vibeText: string;
}

export const PRESS_VIBE_PRESETS: readonly PressVibePreset[] = [
  {
    id: "campus-storyteller",
    label: "Campus Storyteller",
    description: "Vivid scenes, everyday UI IPE student texture",
    vibeText:
      "Narrative-first, observant, and deeply human — grounded in lived moments on campus, real conversations, and small sensory details instead of stiff institutional PR.",
  },
  {
    id: "candid-journal",
    label: "Candid Journal",
    description: "Warm, reflective, late-night notebook feel",
    vibeText:
      "Warm, reflective, and candid — like an honest personal essay written late at night by a thoughtful student, not a corporate press release or startup newsletter.",
  },
  {
    id: "sharp-editorial",
    label: "Sharp Editorial",
    description: "Unhurried magazine clarity & depth",
    vibeText:
      "Unhurried, crisp magazine journalism — clear reporting, calm confidence, literary cadence, zero hype and zero generic AI buzzwords.",
  },
  {
    id: "sharp-witty",
    label: "Sharp & Witty",
    description: "Playful, direct, smart dry humor",
    vibeText:
      "Conversational, witty, and refreshingly blunt — smart dry humor and punchy rhythm like talking to a sharp friend, never sounding like a LinkedIn post.",
  },
  {
    id: "engineering-craft",
    label: "Engineering Craft",
    description: "Grounded IPE maker notes without buzzwords",
    vibeText:
      "Plain-spoken Industrial & Production Engineering student sharing real craft, systems thinking, and practical curiosity without hustle clichés.",
  },
];

export const DEFAULT_PRESS_VIBE = PRESS_VIBE_PRESETS[0].vibeText;

export interface ExternalPressPromptInput {
  topic: string;
  workingTitle?: string;
  vibe?: string;
  notes?: string;
  category?: string;
  tags?: string;
  length?: PressDraftLength;
  authorName?: string;
}

const LENGTH_SPEC: Record<
  PressDraftLength,
  { label: string; words: string; sections: string }
> = {
  short: {
    label: "Short & punchy",
    words: "850–1,200 words",
    sections: "3–4 natural sections",
  },
  medium: {
    label: "Standard feature",
    words: "1,400–1,900 words",
    sections: "4–6 natural sections",
  },
  long: {
    label: "Deep long-form",
    words: "2,200–3,000 words",
    sections: "6–8 well-paced sections",
  },
};

/**
 * Generates a copy-ready master prompt for external LLMs (ChatGPT, Claude,
 * Gemini, DeepSeek, etc.) requesting paste-ready semantic HTML with embedded
 * IESA_PRESS_META metadata fields.
 */
export function buildExternalPressPrompt(input: ExternalPressPromptInput): string {
  const cleanTopic = (input.topic || input.workingTitle || "").trim();
  const cleanTitle = (input.workingTitle || "").trim();
  const cleanVibe = (input.vibe || "").trim() || DEFAULT_PRESS_VIBE;
  const cleanNotes = (input.notes || "").trim();
  const cleanCategory = (input.category || "Feature").trim();
  const cleanTags = (input.tags || "").trim();
  const lengthSpec = LENGTH_SPEC[input.length || "medium"];
  const author = (input.authorName || "IESA Press").trim();

  const lines: string[] = [
    `Write a deeply natural, human-sounding editorial piece for IESA Press (Industrial & Production Engineering, University of Ibadan), byline: ${author}.`,
    "",
    "=== BRIEF & CONTEXT ===",
    `Topic / Core Idea: ${cleanTopic || "[Insert your topic or angle here]"}`,
  ];

  if (cleanTitle && cleanTitle.toLowerCase() !== cleanTopic.toLowerCase()) {
    lines.push(`Working Title (feel free to sharpen into something catchier): ${cleanTitle}`);
  }
  lines.push(`Section / Category: ${cleanCategory}`);
  if (cleanTags) {
    lines.push(`Seed Tags / Themes: ${cleanTags}`);
  }
  lines.push(`Target Length: ${lengthSpec.label} (${lengthSpec.words}, ${lengthSpec.sections})`);
  lines.push("");
  lines.push("=== DESIRED VIBE & VOICE (FOLLOW THIS CLOSELY) ===");
  lines.push(cleanVibe);

  if (cleanNotes) {
    lines.push("");
    lines.push("=== PERSONAL NOTES, QUOTES & DETAILS TO WEAVE IN ===");
    lines.push(cleanNotes);
  }

  lines.push(
    "",
    "=== HUMANIZATION & ANTI-AI WRITING RULES ===",
    "1. MATCH THE REQUESTED VIBE — NOT A CORPORATE OR STARTUP PERSONA: Unless my vibe asks for it, DO NOT write like a Silicon Valley founder, corporate PR team, or LinkedIn thought leader. No hustle-bro energy.",
    "2. SOUND LIKE A REAL PERSON TALKING: Use natural contractions (it's, don't, you'll, wasn't), honest observations, and varied rhythm. Mix crisp 5-word beats with longer, flowing thoughts.",
    "3. ZERO AI CLICHÉS OR FILLER: Never use 'delve', 'unlock', 'leverage', 'tapestry', 'landscape', 'game-changer', 'seamless', 'robust', 'vital', 'crucial', 'realm', 'navigate', 'foster', 'testament', 'in today's fast-paced world', 'at its core', 'furthermore', 'moreover', 'in conclusion', 'ultimately', or 'it's not just X — it's Y'.",
    "4. AVOID ROBOTIC STRUCTURE: Don't force rule-of-three lists in every paragraph. Don't wrap up every section with a mini-summary sentence. End on a lingering thought, image, or honest takeaway.",
    "5. SHOW, DON'T LECTURE: Open directly inside a moment, question, or observation that feels alive. Keep headings inviting rather than textbook labels.",
    "",
    "=== CATCHY, HUMANIZED TITLE & SUMMARY ===",
    "- Title: Genuinely catchy, curious, and human (NOT clickbait, NOT 'Mastering X: A Complete Guide').",
    "- Summary (Standfirst): 1–2 crisp, warm sentences (120–185 characters) that make a reader want to dive straight in.",
    "",
    "=== OUTPUT FORMAT (PASTE-READY HTML) ===",
    "Return ONLY the clean HTML block below — no intro text, no markdown explanations before or after, and no <html>, <head>, <body>, <style>, or <script> wrapper tags.",
    "Start with the exact metadata comment block so the studio auto-fills Title, Summary, and Tags, followed immediately by the semantic HTML body (do NOT repeat the title as an <h1> inside the body):",
    "",
    "<!-- IESA_PRESS_META",
    "title: Your catchy, humanized headline here",
    "summary: Your sharp, natural 1-2 sentence standfirst here (120-185 chars)",
    "tags: tag-one, tag-two, tag-three, tag-four, tag-five",
    "-->",
    "<p>Opening paragraph that pulls the reader straight in...</p>",
    "<h2>First Natural Section Heading</h2>",
    "<p>Body paragraphs with real human cadence...</p>",
    "<blockquote><p>Optional memorable line or honest quote.</p></blockquote>",
    "<ul><li>Only use lists when they genuinely improve clarity</li></ul>",
    "",
    "Allowed HTML tags only: <h2>, <h3>, <p>, <blockquote>, <ul>, <ol>, <li>, <strong>, <em>, <u>, <code>, <pre><code>, <a href=\"https://...\">, <hr>.",
  );

  return lines.join("\n");
}

export interface ParsedImportedPress {
  title?: string;
  summary?: string;
  tags: string[];
  contentHtml: string;
  wordCount: number;
  detectedFormat: "meta-html" | "json" | "html-document" | "html-fragment" | "plain-text";
}

function unwrapCodeFence(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/^```(?:html|htm|json|xml|markdown|md)?\s*\n([\s\S]*?)\n?```$/i);
  return fenceMatch ? fenceMatch[1].trim() : trimmed;
}

function decodeBasicEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function parseTagList(raw: unknown): string[] {
  const toSlug = (val: string) =>
    val
      .toLowerCase()
      .replace(/^#+/, "")
      .replace(/[^a-z0-9-\s]/g, "")
      .trim()
      .replace(/\s+/g, "-");

  const items = Array.isArray(raw)
    ? raw.map((item) => toSlug(String(item)))
    : typeof raw === "string"
      ? raw.split(/[,|]/).map((item) => toSlug(item))
      : [];

  const unique: string[] = [];
  for (const tag of items) {
    if (tag && !unique.includes(tag)) unique.push(tag);
  }
  return unique.slice(0, 10);
}

function plainTextToParagraphHtml(text: string): string {
  return text
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => `<p>${block.replace(/\n/g, "<br />")}</p>`)
    .join("");
}

/**
 * Parses HTML (with IESA_PRESS_META or QING_BLOG_META), JSON, full HTML docs,
 * fragments, or plain text pasted from an external LLM.
 */
export function parseImportedPressPayload(rawInput: string): ParsedImportedPress | null {
  const raw = unwrapCodeFence(rawInput || "");
  if (!raw) return null;

  let title: string | undefined;
  let summary: string | undefined;
  let tags: string[] = [];
  let workingBody = raw;
  let detectedFormat: ParsedImportedPress["detectedFormat"] = "html-fragment";

  // 1. JSON payload support
  if (raw.startsWith("{") && raw.endsWith("}")) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const contentRaw =
        typeof parsed.content === "string"
          ? parsed.content
          : typeof parsed.html === "string"
            ? parsed.html
            : typeof parsed.body === "string"
              ? parsed.body
              : "";
      if (contentRaw.trim()) {
        title = typeof parsed.title === "string" ? parsed.title.trim() : undefined;
        const rawSummary =
          typeof parsed.summary === "string"
            ? parsed.summary
            : typeof parsed.excerpt === "string"
              ? parsed.excerpt
              : typeof parsed.subtitle === "string"
                ? parsed.subtitle
                : typeof parsed.description === "string"
                  ? parsed.description
                  : undefined;
        summary = rawSummary?.trim() || undefined;
        tags = parseTagList(parsed.tags);
        workingBody = contentRaw;
        detectedFormat = "json";
      }
    } catch {
      // Continue parsing as HTML
    }
  }

  // 2. IESA_PRESS_META or QING_BLOG_META comment header support
  if (detectedFormat !== "json") {
    const metaCommentMatch = workingBody.match(
      /<!--\s*(?:IESA_PRESS_META|QING_BLOG_META)([\s\S]*?)-->/i,
    );
    if (metaCommentMatch) {
      detectedFormat = "meta-html";
      const metaBlock = metaCommentMatch[1];
      for (const line of metaBlock.split(/\r?\n/)) {
        const kv = line.match(/^\s*([a-zA-Z0-9_-]+)\s*:\s*(.+?)\s*$/);
        if (!kv) continue;
        const key = kv[1].toLowerCase();
        const val = kv[2].replace(/^["']|["']$/g, "").trim();
        if (!val) continue;
        if (key === "title") title = val;
        else if (
          key === "summary" ||
          key === "excerpt" ||
          key === "subtitle" ||
          key === "description"
        ) {
          summary = val;
        } else if (key === "tags" || key === "keywords") {
          tags = parseTagList(val);
        }
      }
      workingBody = workingBody.replace(metaCommentMatch[0], "").trim();
    }
  }

  // 3. Full HTML document support
  if (/<html[\s>]|<body[\s>]|<head[\s>]/i.test(workingBody)) {
    if (detectedFormat === "html-fragment") {
      detectedFormat = "html-document";
    }
    const docTitleMatch = workingBody.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (!title && docTitleMatch) {
      title = decodeBasicEntities(extractPlainText(docTitleMatch[1]));
    }
    const metaDescMatch =
      workingBody.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["'][^>]*>/i) ||
      workingBody.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["'][^>]*>/i);
    if (metaDescMatch && !summary) {
      summary = decodeBasicEntities(metaDescMatch[1]);
    }
    const metaKeywordsMatch =
      workingBody.match(/<meta[^>]+name=["']keywords["'][^>]+content=["']([^"']+)["'][^>]*>/i) ||
      workingBody.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']keywords["'][^>]*>/i);
    if (tags.length === 0 && metaKeywordsMatch) {
      tags = parseTagList(decodeBasicEntities(metaKeywordsMatch[1]));
    }
    const bodyMatch = workingBody.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    if (bodyMatch) {
      workingBody = bodyMatch[1].trim();
    } else {
      workingBody = workingBody
        .replace(/<!DOCTYPE[^>]*>/gi, "")
        .replace(/<head[^>]*>[\s\S]*?<\/head>/gi, "")
        .replace(/<\/?(?:html|body)[^>]*>/gi, "")
        .trim();
    }
  }

  // Unwrap outer <article> / <main> / <section>
  const outerWrapper = workingBody.match(
    /^<(?:article|main|section)[^>]*>([\s\S]*?)<\/(?:article|main|section)>$/i,
  );
  if (outerWrapper) {
    workingBody = outerWrapper[1].trim();
  }

  // Extract leading <h1> as title so body doesn't duplicate title
  const leadingH1 = workingBody.match(/^\s*<h1[^>]*>([\s\S]*?)<\/h1>\s*/i);
  if (leadingH1) {
    const h1Text = decodeBasicEntities(extractPlainText(leadingH1[1]));
    if (!title && h1Text) title = h1Text;
    workingBody = workingBody.slice(leadingH1[0].length).trim();
  }

  // Plain-text fallback
  if (!/<[a-z][\s\S]*>/i.test(workingBody)) {
    detectedFormat = "plain-text";
    workingBody = plainTextToParagraphHtml(workingBody);
  }

  const sanitizedHtml = sanitizeRichHtml(workingBody).trim();
  const plainBody = extractPlainText(sanitizedHtml);
  const wordCount = plainBody ? plainBody.split(/\s+/).filter(Boolean).length : 0;

  if (!summary && plainBody) {
    const firstP = sanitizedHtml.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
    const candidate = decodeBasicEntities(extractPlainText(firstP ? firstP[1] : plainBody));
    if (candidate) {
      summary = candidate.length > 185 ? `${candidate.slice(0, 182).trim()}…` : candidate;
    }
  }

  if (!sanitizedHtml && !title) return null;

  return {
    title,
    summary,
    tags,
    contentHtml: sanitizedHtml || "<p></p>",
    wordCount,
    detectedFormat,
  };
}
