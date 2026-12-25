/**
 * 100% client-side, zero-API Reader Intelligence engine.
 *
 * No Gemini API or paid services required:
 *   - Extractive sentence-scoring summarization
 *   - Plain-language "200L-ready" key-point explanation
 *   - Definition / equation / cloze flashcard & quiz generation
 *   - Direct export into Growth Hub Flashcards (`localStorage["iesa-flashcards-data"]`)
 */

export interface GeneratedCard {
  front: string;
  back: string;
}

export interface StudyHighlight {
  id: string;
  page: number;
  color: "#E0B434" | "#F02B42" | "#84CC3D" | "#3EA898";
  /** Normalized 0..1 coordinates so highlights scale cleanly across any zoom/width */
  points: Array<{ x: number; y: number }>;
  strokeWidth: number;
  createdAt: string;
}

export interface SharedErrataNote {
  id: string;
  page: number;
  authorName: string;
  text: string;
  kind: "tip" | "errata" | "formula";
  createdAt: string;
  upvotes: number;
}

const STOPWORDS = new Set([
  "the", "and", "for", "that", "this", "with", "from", "are", "was", "were",
  "have", "has", "had", "not", "but", "can", "will", "would", "could", "should",
  "into", "about", "there", "their", "they", "them", "then", "than", "when",
  "where", "which", "while", "what", "who", "how", "why", "all", "any", "each",
  "more", "most", "other", "some", "such", "only", "also", "very", "just", "over",
  "under", "between", "through", "during", "before", "after", "above", "below",
  "being", "been", "does", "did", "doing", "its", "our", "your", "you", "one", "two",
  "use", "used", "using", "may", "must", "shall", "these", "those", "because",
]);

function splitSentences(raw: string): string[] {
  return raw
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+(?=[A-Z0-9(\[])/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 25 && s.length <= 360);
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
}

/**
 * Fast extractive summary using word frequency + position + definition/formula bonuses.
 */
export function summarizeText(raw: string, maxSentences = 4): string[] {
  const sentences = splitSentences(raw);
  if (sentences.length === 0) {
    const clean = raw.replace(/\s+/g, " ").trim();
    return clean ? [clean.slice(0, 280)] : [];
  }
  if (sentences.length <= maxSentences) return sentences;

  const freq = new Map<string, number>();
  for (const s of sentences) {
    for (const w of tokenize(s)) {
      freq.set(w, (freq.get(w) ?? 0) + 1);
    }
  }

  const scored = sentences.map((text, index) => {
    const words = tokenize(text);
    const freqScore = words.reduce((acc, w) => acc + (freq.get(w) ?? 0), 0) / Math.max(1, words.length);
    const posBonus = index === 0 ? 1.25 : index < 3 ? 1.1 : 1.0;
    const defBonus = /\b(is defined as|refers to|means|states that|given by|formula|therefore|hence|law)\b/i.test(text)
      ? 1.35
      : 1.0;
    const mathBonus = /[=∑∫√±×÷]/.test(text) ? 1.2 : 1.0;
    return { index, text, score: freqScore * posBonus * defBonus * mathBonus };
  });

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, maxSentences)
    .sort((a, b) => a.index - b.index)
    .map((s) => s.text);
}

/**
 * Breaks a page into clear plain-language takeaways + detected formulas/terms.
 */
export function explainTextSimply(raw: string): {
  overview: string;
  keyPoints: string[];
  formulas: string[];
} {
  const summary = summarizeText(raw, 4);
  const formulas = Array.from(
    new Set(
      (raw.match(/[A-Za-z][A-Za-z0-9_()\s]{0,18}\s*=\s*[^.;\n]{2,36}/g) || [])
        .map((f) => f.trim())
        .filter((f) => f.length <= 52)
    )
  ).slice(0, 5);

  const overview =
    summary[0] ||
    "No clear text layer found on this page. Run OCR first to analyze scanned pages.";

  const keyPoints = summary.slice(1).map((s) =>
    s
      .replace(/\b(consequently|accordingly|subsequently)\b/gi, "so")
      .replace(/\b(utilize|employ)\b/gi, "use")
      .replace(/\b(therefore|hence|thus)\b/gi, "this means")
  );

  return {
    overview,
    keyPoints: keyPoints.length > 0 ? keyPoints : summary.slice(0, 2),
    formulas,
  };
}

/**
 * Generates up to `maxCards` Q&A / definition / cloze flashcards directly from text.
 */
export function generateFlashcardsFromText(raw: string, maxCards = 5): GeneratedCard[] {
  const cards: GeneratedCard[] = [];
  const seenFronts = new Set<string>();
  const sentences = splitSentences(raw);

  // 1. Definition patterns: "Term is defined as / refers to / is a ..."
  for (const s of sentences) {
    if (cards.length >= maxCards) break;
    const match = s.match(
      /^([A-Z][A-Za-z0-9\s\-()/]{2,42})\s+(?:is defined as|refers to|means|is the|is a|are)\s+(.{18,220})$/
    );
    if (match) {
      const term = match[1].trim();
      const def = match[2].trim().replace(/\.$/, "");
      const front = `What is ${term}?`;
      if (!seenFronts.has(front.toLowerCase())) {
        seenFronts.add(front.toLowerCase());
        cards.push({ front, back: def });
      }
    }
  }

  // 2. Colon label patterns: "Principle: explanation..."
  for (const s of sentences) {
    if (cards.length >= maxCards) break;
    const colonIdx = s.indexOf(":");
    if (colonIdx > 3 && colonIdx < 40) {
      const label = s.slice(0, colonIdx).trim();
      const body = s.slice(colonIdx + 1).trim();
      if (body.length >= 20 && !/^http/i.test(label)) {
        const front = `Explain: ${label}`;
        if (!seenFronts.has(front.toLowerCase())) {
          seenFronts.add(front.toLowerCase());
          cards.push({ front, back: body });
        }
      }
    }
  }

  // 3. Fallback cloze cards from top summary sentences
  if (cards.length < maxCards) {
    for (const s of summarizeText(raw, maxCards)) {
      if (cards.length >= maxCards) break;
      const words = s.split(/\s+/);
      const candidate = words.find((w) => {
        const clean = w.replace(/[^a-zA-Z0-9]/g, "");
        return clean.length >= 6 && !STOPWORDS.has(clean.toLowerCase());
      });
      if (!candidate) continue;
      const answer = candidate.replace(/[.,;:!?()]/g, "");
      const front = `Fill in the blank: ${s.replace(candidate, "______")}`;
      if (!seenFronts.has(front.toLowerCase())) {
        seenFronts.add(front.toLowerCase());
        cards.push({ front, back: answer });
      }
    }
  }

  return cards;
}

const FLASHCARDS_STORAGE_KEY = "iesa-flashcards-data";

/**
 * Exports generated cards straight into Growth Hub Flashcards (`localStorage`).
 */
export function exportCardsToGrowthHub(
  deckName: string,
  cards: GeneratedCard[]
): { deckName: string; addedCount: number } {
  if (typeof window === "undefined" || cards.length === 0) {
    return { deckName, addedCount: 0 };
  }

  const now = new Date().toISOString();
  const formatted = cards.map((c, idx) => ({
    id: `card-${Date.now()}-${idx}`,
    front: c.front,
    back: c.back,
    difficulty: 2.5,
    interval: 0,
    repetitions: 0,
    nextReview: now,
  }));

  try {
    const raw = window.localStorage.getItem(FLASHCARDS_STORAGE_KEY);
    const existing = raw ? JSON.parse(raw) : [];
    const decks = Array.isArray(existing) ? existing : [];

    const matchIdx = decks.findIndex(
      (d: { name?: string }) => String(d.name || "").toLowerCase() === deckName.toLowerCase()
    );

    if (matchIdx >= 0) {
      decks[matchIdx] = {
        ...decks[matchIdx],
        cards: [...(Array.isArray(decks[matchIdx].cards) ? decks[matchIdx].cards : []), ...formatted],
      };
    } else {
      decks.unshift({
        id: `deck-${Date.now()}`,
        name: deckName,
        color: "teal",
        icon: "books",
        cards: formatted,
        createdAt: now,
      });
    }

    window.localStorage.setItem(FLASHCARDS_STORAGE_KEY, JSON.stringify(decks));
    return { deckName, addedCount: formatted.length };
  } catch {
    return { deckName, addedCount: 0 };
  }
}
