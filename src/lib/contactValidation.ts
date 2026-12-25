/**
 * Client-side contact form sanitization & anti-gibberish validation.
 * Mirrors backend/app/core/contact_validation.py so users get instant feedback.
 */

const HTML_TAG_RE = /<[^>]+>/g;
const ZERO_WIDTH_RE = /[\u200b-\u200f\u202a-\u202e\ufeff]/g;
const CTRL_CHARS_RE = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g;
const MULTI_SPACE_RE = /[ \t]+/g;
const MULTI_NEWLINE_RE = /\n{3,}/g;
const URL_RE = /https?:\/\/\S+/gi;
const VOWELS_RE = /[aeiouAEIOU]/g;
const CONSONANT_RUN_RE = /[bcdfghjklmnpqrstvwxyzBCDFGHJKLMNPQRSTVWXYZ]{5,}/;
const LOWER_TO_UPPER_RE = /[a-z][A-Z]/g;
const REPEAT_4_RE = /(.)\1{4,}/;
const REPEAT_5_RE = /(.)\1{5,}/;
const KEYBOARD_MASH = ["qwerty", "asdfgh", "zxcvbn", "qazwsx", "poiuyt", "lkjhgf", "mnbvcx"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ALPHA_ONLY_RE = /[^a-zA-Z]/g;
const HAS_LETTER_RE = /[a-zA-Z]/;
const NAME_BAD_CHARS_RE = /[^a-zA-Z\s'.-]/;

export type ContactField = "name" | "email" | "subject" | "message";
export type ContactFieldErrors = Partial<Record<ContactField, string>>;

export function sanitizeContactText(
  text: string,
  maxLength: number,
  preserveNewlines = false,
): string {
  if (!text) return "";
  let cleaned = text
    .replace(HTML_TAG_RE, "")
    .replace(ZERO_WIDTH_RE, "")
    .replace(CTRL_CHARS_RE, "");

  if (preserveNewlines) {
    cleaned = cleaned
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n")
      .split("\n")
      .map((line) => line.replace(MULTI_SPACE_RE, " ").trim())
      .join("\n")
      .replace(MULTI_NEWLINE_RE, "\n\n")
      .trim();
  } else {
    cleaned = cleaned
      .replace(/[\r\n]/g, " ")
      .replace(MULTI_SPACE_RE, " ")
      .trim();
  }

  return cleaned.slice(0, maxLength);
}

function caseTransitions(word: string): number {
  return (word.match(LOWER_TO_UPPER_RE) || []).length;
}

function isGibberishWord(word: string, strict = false): boolean {
  const alpha = word.replace(ALPHA_ONLY_RE, "");
  if (alpha.length < 5) return false;

  const isAllUpper = alpha === alpha.toUpperCase();
  const transitions = caseTransitions(word);

  if (transitions >= 3) return true;
  if (strict && alpha.length >= 8 && transitions >= 2) return true;
  if (!isAllUpper && CONSONANT_RUN_RE.test(alpha)) return true;

  if (!isAllUpper && alpha.length >= 6) {
    const vowels = (alpha.match(VOWELS_RE) || []).length;
    if (vowels / alpha.length < 0.15) return true;
  }
  return false;
}

function hasKeyboardMash(text: string): boolean {
  const lower = text.toLowerCase();
  return KEYBOARD_MASH.some((seq) => lower.includes(seq));
}

export function validateContactField(
  field: ContactField,
  rawValue: string,
): string | undefined {
  if (field === "name") {
    const val = sanitizeContactText(rawValue, 100);
    if (val.length < 2 || val.length > 100) {
      return "Please enter your real full name (2–100 characters).";
    }
    if (!HAS_LETTER_RE.test(val) || NAME_BAD_CHARS_RE.test(val)) {
      return "Please enter a valid name using letters only (no numbers or random symbols).";
    }
    if (REPEAT_4_RE.test(val) || hasKeyboardMash(val)) {
      return "Please enter your real name — random characters are not allowed.";
    }
    for (const w of val.split(/\s+/).filter(Boolean)) {
      if (isGibberishWord(w, true)) {
        return "Please enter your real name — that looks like random characters.";
      }
    }
    return undefined;
  }

  if (field === "email") {
    const val = rawValue.trim().toLowerCase();
    if (!EMAIL_RE.test(val)) {
      return "Please enter a valid email address.";
    }
    const [local, domain] = val.split("@");
    const dots = (local.match(/\./g) || []).length;
    if ((domain === "gmail.com" || domain === "googlemail.com") && dots >= 4) {
      return "Please use a standard email address without excessive dots.";
    }
    return undefined;
  }

  if (field === "subject") {
    const val = sanitizeContactText(rawValue, 200);
    if (val.length < 4 || val.length > 200) {
      return "Please enter a short, clear subject (at least 4 characters).";
    }
    if (!HAS_LETTER_RE.test(val)) {
      return "Subject must contain readable words.";
    }
    if (REPEAT_4_RE.test(val) || hasKeyboardMash(val)) {
      return "Please write a clear subject — random characters cannot be sent.";
    }
    const words = val.split(/\s+/).filter(Boolean);
    if (words.length === 1 && val.length >= 10 && isGibberishWord(words[0], true)) {
      return "Please write a clear subject using real words.";
    }
    const gibberish = words.filter((w) => isGibberishWord(w)).length;
    if (
      gibberish >= Math.max(1, Math.floor((words.length + 1) / 2)) &&
      words.some((w) => w.replace(ALPHA_ONLY_RE, "").length >= 6)
    ) {
      return "Your subject looks like random characters — please describe your inquiry clearly.";
    }
    return undefined;
  }

  // message
  const val = sanitizeContactText(rawValue, 5000, true);
  if (val.length < 15 || val.length > 5000) {
    return "Please write a clear message (at least 15 characters).";
  }
  if (REPEAT_5_RE.test(val) || hasKeyboardMash(val)) {
    return "Please write a real message — repeated or random characters cannot be sent.";
  }
  const withoutUrls = val.replace(URL_RE, " ");
  const words = withoutUrls.split(/\s+/).filter((w) => HAS_LETTER_RE.test(w));
  if (words.length < 3) {
    return "Please write a clear message with at least 3 words — random characters or gibberish cannot be sent.";
  }
  const avgLen = words.reduce((s, w) => s + w.length, 0) / words.length;
  if (avgLen > 18) {
    return "Please write normal, readable words separated by spaces.";
  }
  for (const w of words) {
    if (caseTransitions(w) >= 4) {
      return "Your message contains random-looking text and cannot be sent.";
    }
  }
  const gibberishCount = words.filter((w) => isGibberishWord(w)).length;
  if (gibberishCount >= 1 && gibberishCount / words.length >= 0.4) {
    return "Please write a clear message using real words — random characters or gibberish cannot be sent.";
  }
  return undefined;
}

export function validateContactForm(data: {
  name: string;
  email: string;
  subject: string;
  message: string;
}): ContactFieldErrors {
  const errors: ContactFieldErrors = {};
  (["name", "email", "subject", "message"] as ContactField[]).forEach((f) => {
    const err = validateContactField(f, data[f]);
    if (err) errors[f] = err;
  });
  return errors;
}
