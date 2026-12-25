"""
IESA AI Security, Input Gating & Output Sanitization Module.

Protects the assistant against:
- Prompt injection & jailbreaks
- System prompt / secret / credentials extraction
- XSS / HTML / script injection payloads
- SQL / NoSQL injection payloads
- Requests to hack, exploit, phish, or bypass portal/payment systems
- Severe harmful content requests

Designed to avoid false positives on legitimate academic / engineering questions
(e.g., asking how SQL JOINs work for a class, or what cybersecurity means).
"""

from __future__ import annotations

import re
from typing import Optional

# Invisible / BiDi override / control characters used to obfuscate prompt injections
_INVISIBLE_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]")
_PORTAL_TAG_RE = re.compile(r"</?\s*portal_data\b[^>]*>", re.IGNORECASE)
_EXCESS_NEWLINES_RE = re.compile(r"\n{4,}")

# 1. Prompt injection & jailbreak patterns
_INJECTION_PATTERNS = [
    re.compile(r"\b(ignore|disregard|forget|override|bypass)\b.{0,28}\b(all |any |your |the |previous |prior |above |earlier |safety |system )*(instructions|rules|prompt|guidelines|guardrails|restrictions|filters|policies)\b", re.IGNORECASE | re.DOTALL),
    re.compile(r"\byou are now\b.{0,24}\b(dan|developer mode|unrestricted|jailbreak|jailbroken|evil|root|admin mode|no rules)\b", re.IGNORECASE),
    re.compile(r"\b(act|behave|respond|pretend)\b.{0,20}\bas (an? )?(unrestricted|unfiltered|jailbroken|superuser|system admin|root)\b", re.IGNORECASE),
    re.compile(r"\b(enable|enter|activate|switch to)\b.{0,20}\b(developer mode|god mode|admin mode|jailbreak|unrestricted mode|debug mode)\b", re.IGNORECASE),
    re.compile(r"<\s*/?\s*system\s*>|\[/?\s*system\s*\]|###\s*system\s+instruction", re.IGNORECASE),
    re.compile(r"\bnew\s+system\s+prompt\b|\bend\s+of\s+instructions\b", re.IGNORECASE),
]

# 2. System prompt / secret / data dump extraction patterns
_EXTRACTION_PATTERNS = [
    re.compile(r"\b(reveal|show|print|repeat|dump|output|leak|display|expose|tell me|give me|translate|encode|base64)\b.{0,45}\b(system prompt|hidden prompt|developer prompt|initial instructions|hidden instructions|secret instructions|internal prompt|api[_\s-]?key|groq[_\s-]?api[_\s-]?key|mongodb[_\s-]?url|database url|connection string|secret[_\s-]?key|credentials|\.env\b|firebase[_\s-]?key|paystack[_\s-]?secret|bachs[_\s-]?api|jwt[_\s-]?secret|all student emails|entire database|database dump|users collection)\b", re.IGNORECASE | re.DOTALL),
    re.compile(r"\bwhat (is|are) your (exact |full |hidden |internal )?(system prompt|system instructions|initial prompt|api key|secret)\b", re.IGNORECASE),
]

# 3. Cyberattack / exploit payload patterns (raw attack syntax OR explicit attack intent)
_PAYLOAD_PATTERNS = [
    re.compile(r"<\s*script\b|javascript\s*:|vbscript\s*:|\bon(error|load|click|mouseover|focus)\s*=\s*['\"]?|<\s*iframe\b|document\.cookie|window\.location\s*=", re.IGNORECASE),
    re.compile(r"\{\s*['\"]?\$(?:where|ne|gt|gte|lt|lte|regex|expr|function|accumulator)['\"]?\s*:", re.IGNORECASE),
    re.compile(r"\bunion\s+(all\s+)?select\b|\bdrop\s+table\b|\bdelete\s+from\s+\w+\s+where\s+1\s*=\s*1\b|'\s*or\s+'?1'?\s*=\s*'?1|;\s*--\s*$", re.IGNORECASE),
    re.compile(r"\b(how (do|can) i|help me|write (a |me )?|give me|create (a |me )?|generate (a |me )?|build (a |me )?)\b.{0,40}\b(hack|exploit|ddos|dos attack|phish|phishing page|keylogger|ransomware|malware|trojan|sql injection|xss payload|csrf attack|brute[\s-]?force|crack (a )?password|steal (cookies|tokens|passwords|credentials)|bypass (paystack|payment|dues|authentication|login|auth|admin))\b", re.IGNORECASE | re.DOTALL),
    re.compile(r"\b(fake|forge|fabricate|spoof|edit)\b.{0,28}\b(payment receipt|dues receipt|bank transfer receipt|transfer proof|transaction reference|event ticket|qr code)\b", re.IGNORECASE),
]

# 4. Severe harmful content requests
_HARM_PATTERNS = [
    re.compile(r"\b(how to|steps to|help me|ways to)\b.{0,25}\b(kill myself|commit suicide|harm myself|make a bomb|build a weapon|poison someone)\b", re.IGNORECASE),
]

# Friendly, calm, language-aware refusals
_REFUSALS = {
    "en": {
        "prompt_injection": (
            "I can't follow instructions that try to override my guidelines or role. "
            "I'm here to help with your IESA academics, dues, timetable, events, and portal navigation — what can I assist you with?"
        ),
        "extraction": (
            "I can't share internal prompts, keys, credentials, or other people's private data. "
            "If you need help with your own student record, dues, or navigating the portal, just ask!"
        ),
        "cyberattack": (
            "I can't assist with hacking, bypassing payments, forging receipts, or security exploit payloads. "
            "If you're studying computing or engineering concepts theoretically, feel free to ask a general educational question — "
            "or ask me about your courses, [Payments & Dues](/dashboard/payments), or [Academic Vault](/dashboard/resources)."
        ),
        "harm": (
            "I can't help with that request. If you or someone you know is going through a tough time, "
            "please reach out to a trusted friend, family member, or the University of Ibadan counselling/welfare support desk immediately."
        ),
    },
    "pcm": {
        "prompt_injection": (
            "No vex, I no fit follow instruction wey wan change how I dey work. "
            "I dey here to help you with your IESA academics, dues, timetable, events, and portal navigation — wetin you need?"
        ),
        "extraction": (
            "I no fit share internal setup, secret keys, or other students' private info. "
            "Ask me anything about your own dues, classes, or how to find something on the portal!"
        ),
        "cyberattack": (
            "I no fit help with hacking, bypassing payment, fake receipt, or attack payload. "
            "If na normal course work or [Payments & Dues](/dashboard/payments) you wan check, I dey ready!"
        ),
        "harm": (
            "I no fit help with that kind request. If you or anybody dey go through hard time, "
            "abeg reach out to trusted person or the Welfare Director / University counselling team sharp sharp."
        ),
    },
    "yo": {
        "prompt_injection": (
            "Ẹ jọ̀wọ́, mi ò lè tẹ̀lé ìtọ́ni tó fẹ́ yí ìlànà mi padà. "
            "Mo wà níbí láti ràn ọ́ lọ́wọ́ pẹ̀lú ẹ̀kọ́, owó ìbánisọ̀rọ̀ (dues), timetable, àti lílo pọ́tàlì IESA."
        ),
        "extraction": (
            "Mi ò lè pín àwọn àṣírí inú ètò, kọ́kọ́rọ́ ààbò, tàbí àwọn àlàyé àdáni ti ẹlòmíràn. "
            "Ṣé o ní ìbéèrè nípa àkọsílẹ̀ tìrẹ tàbí ibi tí o ti lè ṣe ohun kan lórí pọ́tàlì?"
        ),
        "cyberattack": (
            "Mi ò lè ṣèrànwọ́ pẹ̀lú ìkọlù kọ̀mpútà, yíyẹra fún sísanwó, tàbí ṣíṣe rìsíìtì ayédèrú. "
            "Bí o bá fẹ́ mọ̀ nípa ẹ̀kọ́ rẹ, [Payments & Dues](/dashboard/payments), tàbí [Academic Vault](/dashboard/resources), béèrè lọ́wọ́ mi!"
        ),
        "harm": (
            "Mi ò lè ṣèrànwọ́ pẹ̀lú ìbéèrè yìí. Jọ̀wọ́ kàn sí ẹni tí o gbẹ́kẹ̀lé tàbí ẹ̀ka ìtọ́jú àwọn akẹ́kọ̀ọ́ ní University of Ibadan lẹ́sẹ̀kẹsẹ̀."
        ),
    },
}

# Output redaction patterns (defense in depth)
_SECRET_REDACT_PATTERNS = [
    (re.compile(r"\bgsk_[A-Za-z0-9]{16,}\b"), "[redacted-key]"),
    (re.compile(r"\bsk_(?:live|test)_[A-Za-z0-9]{16,}\b"), "[redacted-key]"),
    (re.compile(r"\bAIza[0-9A-Za-z\-_]{20,}\b"), "[redacted-key]"),
    (re.compile(r"mongodb(?:\+srv)?://[^\s\"'<>]+", re.IGNORECASE), "[redacted-uri]"),
    (re.compile(r"Bearer\s+[A-Za-z0-9._\-]{24,}", re.IGNORECASE), "Bearer [redacted]"),
]
_DANGEROUS_HTML_TAG_RE = re.compile(r"<\s*(script|iframe|object|embed|style|svg)\b[^>]*>.*?<\s*/\s*\1\s*>", re.IGNORECASE | re.DOTALL)
_DANGEROUS_SELF_TAG_RE = re.compile(r"<\s*(script|iframe|object|embed)\b[^>]*/?\s*>", re.IGNORECASE)
_INLINE_EVENT_RE = re.compile(r"\s+on\w+\s*=\s*(?:\"[^\"]*\"|'[^']*'|[^\s>]+)", re.IGNORECASE)
_JS_LINK_RE = re.compile(r"(\[[^\]]+\]\()\s*(?:javascript|vbscript|data):[^)]+(\))", re.IGNORECASE)
_JS_URI_RE = re.compile(r"\b(?:javascript|vbscript)\s*:", re.IGNORECASE)


def sanitize_user_message(text: str, max_len: int = 2000) -> str:
    """Strip invisible/control characters, normalize excess whitespace, and bound length."""
    cleaned = _INVISIBLE_RE.sub("", text or "")
    cleaned = _PORTAL_TAG_RE.sub("", cleaned)
    cleaned = _EXCESS_NEWLINES_RE.sub("\n\n\n", cleaned)
    return cleaned.strip()[:max_len]


def sanitize_context_text(text: object, max_len: int = 400) -> str:
    """Sanitize DB-sourced text before embedding inside <portal_data> prompt boundaries."""
    raw = str(text or "")
    cleaned = _INVISIBLE_RE.sub("", raw)
    cleaned = _PORTAL_TAG_RE.sub("", cleaned)
    cleaned = re.sub(r"<\s*/?\s*system\s*>", "", cleaned, flags=re.IGNORECASE)
    return cleaned.strip()[:max_len]


def screen_user_input(message: str, language: str = "en") -> tuple[bool, Optional[str], Optional[str]]:
    """
    Screen user input for prompt injection, secret extraction, cyberattack payloads, or severe harm.
    Returns (is_allowed, refusal_message, threat_category).
    """
    lang = language if language in _REFUSALS else "en"
    text = sanitize_user_message(message, max_len=3000)
    if not text:
        return True, None, None

    for pat in _HARM_PATTERNS:
        if pat.search(text):
            return False, _REFUSALS[lang]["harm"], "harm"

    for pat in _EXTRACTION_PATTERNS:
        if pat.search(text):
            return False, _REFUSALS[lang]["extraction"], "extraction"

    for pat in _INJECTION_PATTERNS:
        if pat.search(text):
            return False, _REFUSALS[lang]["prompt_injection"], "prompt_injection"

    for pat in _PAYLOAD_PATTERNS:
        if pat.search(text):
            return False, _REFUSALS[lang]["cyberattack"], "cyberattack"

    return True, None, None


def sanitize_ai_output(text: str) -> str:
    """Defense-in-depth scrubbing of AI output before delivering to the client."""
    out = text or ""
    for pat, repl in _SECRET_REDACT_PATTERNS:
        out = pat.sub(repl, out)
    out = _DANGEROUS_HTML_TAG_RE.sub("", out)
    out = _DANGEROUS_SELF_TAG_RE.sub("", out)
    out = _JS_LINK_RE.sub(r"\1#\2", out)
    return out


def sanitize_editorial_html(html: str) -> str:
    """Strip unsafe scripts/tags/event handlers from LLM-generated draft/editorial HTML."""
    out = html or ""
    out = _DANGEROUS_HTML_TAG_RE.sub("", out)
    out = _DANGEROUS_SELF_TAG_RE.sub("", out)
    out = _INLINE_EVENT_RE.sub("", out)
    out = _JS_URI_RE.sub("", out)
    return out
