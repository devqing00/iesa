"""
Contact Form Sanitization & Anti-Gibberish Validation

Blocks automated bot spam (random mixed-case tokens, excessive consonant clusters,
Gmail dot-stuffing, keyboard mashing, single-word gibberish, honeypot fills)
before saving or delivering any message.
"""

import re
from typing import Optional, Tuple

_HTML_TAG_RE = re.compile(r"<[^>]+>")
_ZERO_WIDTH_RE = re.compile(r"[\u200b-\u200f\u202a-\u202e\ufeff]")
_CTRL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_MULTI_SPACE_RE = re.compile(r"[ \t]+")
_MULTI_NEWLINE_RE = re.compile(r"\n{3,}")
_URL_RE = re.compile(r"https?://\S+", re.IGNORECASE)
_VOWELS_RE = re.compile(r"[aeiouAEIOU]")
_CONSONANT_RUN_RE = re.compile(r"[bcdfghjklmnpqrstvwxyzBCDFGHJKLMNPQRSTVWXYZ]{5,}")
_LOWER_TO_UPPER_RE = re.compile(r"[a-z][A-Z]")
_REPEAT_4_RE = re.compile(r"(.)\1{4,}")
_REPEAT_5_RE = re.compile(r"(.)\1{5,}")
_KEYBOARD_MASH = ("qwerty", "asdfgh", "zxcvbn", "qazwsx", "poiuyt", "lkjhgf", "mnbvcx")
_EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")
_ALPHA_ONLY_RE = re.compile(r"[^a-zA-Z]")
_HAS_LETTER_RE = re.compile(r"[a-zA-Z]")
_NAME_BAD_CHARS_RE = re.compile(r"[^a-zA-Z\s'.\-]")


def sanitize_contact_text(text: str, max_length: int, preserve_newlines: bool = False) -> str:
    """Strip HTML tags, zero-width & control chars, and normalize whitespace."""
    if not text:
        return ""
    cleaned = _HTML_TAG_RE.sub("", text)
    cleaned = _ZERO_WIDTH_RE.sub("", cleaned)
    cleaned = _CTRL_CHARS_RE.sub("", cleaned)
    if preserve_newlines:
        cleaned = cleaned.replace("\r\n", "\n").replace("\r", "\n")
        cleaned = "\n".join(_MULTI_SPACE_RE.sub(" ", line).strip() for line in cleaned.split("\n"))
        cleaned = _MULTI_NEWLINE_RE.sub("\n\n", cleaned).strip()
    else:
        cleaned = _MULTI_SPACE_RE.sub(" ", cleaned.replace("\r", " ").replace("\n", " ")).strip()
    return cleaned[:max_length]


def _case_transitions(word: str) -> int:
    return len(_LOWER_TO_UPPER_RE.findall(word))


def _is_gibberish_word(word: str, strict: bool = False) -> bool:
    """Detect random-character words via case transitions, consonant runs, and vowel ratio."""
    alpha = _ALPHA_ONLY_RE.sub("", word)
    if len(alpha) < 5:
        return False

    # Ignore normal ALL-CAPS acronyms (e.g. IESAUI, SIWES, SWEP, NYSC)
    is_all_upper = alpha.isupper()
    transitions = _case_transitions(word)

    # Random mixed-case bot tokens like HxibGuwCFrlAuIOcIIJeu or wVhPkOQeauDtHGqSdURC
    if transitions >= 3:
        return True
    if strict and len(alpha) >= 8 and transitions >= 2:
        return True

    # Excessive consecutive consonants (e.g. Vqrfgqah, Wttibwldl, Hxugkskz)
    if not is_all_upper and _CONSONANT_RUN_RE.search(alpha):
        return True

    # Very low vowel ratio on long alphabetic tokens (excluding all-caps acronyms)
    if not is_all_upper and len(alpha) >= 6:
        vowels = len(_VOWELS_RE.findall(alpha))
        if vowels / len(alpha) < 0.15:
            return True

    return False


def _has_keyboard_mash(text: str) -> bool:
    lower = text.lower()
    return any(seq in lower for seq in _KEYBOARD_MASH)


def validate_contact_submission(
    name: str,
    email: str,
    subject: str,
    message: str,
    website: Optional[str] = None,
) -> Tuple[bool, Optional[str], Optional[str]]:
    """
    Validate a sanitized public contact submission.
    Returns (is_valid, field_name, user_friendly_error_message).
    """
    # 1. Honeypot trap
    if website and website.strip():
        return False, "form", "Submission flagged as automated spam."

    # 2. Name validation
    clean_name = name.strip()
    if len(clean_name) < 2 or len(clean_name) > 100:
        return False, "name", "Please enter your real full name (2–100 characters)."
    if not _HAS_LETTER_RE.search(clean_name) or _NAME_BAD_CHARS_RE.search(clean_name):
        return False, "name", "Please enter a valid name using letters only (no numbers or random symbols)."
    if _REPEAT_4_RE.search(clean_name) or _has_keyboard_mash(clean_name):
        return False, "name", "Please enter your real name — random characters are not allowed."

    name_words = [w for w in clean_name.split() if w]
    for word in name_words:
        if _is_gibberish_word(word, strict=True):
            return False, "name", "Please enter your real name — that looks like random characters."

    # 3. Email validation (including Gmail dot-stuffing check)
    clean_email = email.strip().lower()
    if not _EMAIL_RE.match(clean_email):
        return False, "email", "Please enter a valid email address."
    local, _, domain = clean_email.partition("@")
    if domain in ("gmail.com", "googlemail.com") and local.count(".") >= 4:
        return False, "email", "Please use a standard email address without excessive dots."

    # 4. Subject validation
    clean_subject = subject.strip()
    if len(clean_subject) < 4 or len(clean_subject) > 200:
        return False, "subject", "Please enter a short, clear subject (at least 4 characters)."
    if not _HAS_LETTER_RE.search(clean_subject):
        return False, "subject", "Subject must contain readable words."
    if _REPEAT_4_RE.search(clean_subject) or _has_keyboard_mash(clean_subject):
        return False, "subject", "Please write a clear subject — random characters cannot be sent."

    subj_words = [w for w in clean_subject.split() if w]
    if len(subj_words) == 1 and len(clean_subject) >= 10 and _is_gibberish_word(subj_words[0], strict=True):
        return False, "subject", "Please write a clear subject using real words."
    if sum(1 for w in subj_words if _is_gibberish_word(w)) >= max(1, (len(subj_words) + 1) // 2) and any(
        len(_ALPHA_ONLY_RE.sub("", w)) >= 6 for w in subj_words
    ):
        return False, "subject", "Your subject looks like random characters — please describe your inquiry clearly."

    # 5. Message validation
    clean_message = message.strip()
    if len(clean_message) < 15 or len(clean_message) > 5000:
        return False, "message", "Please write a clear message (at least 15 characters)."
    if _REPEAT_5_RE.search(clean_message) or _has_keyboard_mash(clean_message):
        return False, "message", "Please write a real message — repeated or random characters cannot be sent."

    msg_without_urls = _URL_RE.sub(" ", clean_message)
    msg_words = [w for w in msg_without_urls.split() if _HAS_LETTER_RE.search(w)]
    if len(msg_words) < 3:
        return (
            False,
            "message",
            "Please write a clear message with at least 3 words — random characters or gibberish cannot be sent.",
        )

    avg_word_len = sum(len(w) for w in msg_words) / len(msg_words)
    if avg_word_len > 18:
        return False, "message", "Please write normal, readable words separated by spaces."

    # Block any word with 4+ internal lower->upper jumps (bot string signature)
    for w in msg_words:
        if _case_transitions(w) >= 4:
            return False, "message", "Your message contains random-looking text and could not be sent."

    gibberish_count = sum(1 for w in msg_words if _is_gibberish_word(w))
    if gibberish_count >= 1 and gibberish_count / len(msg_words) >= 0.4:
        return (
            False,
            "message",
            "Please write a clear message using real words — random characters or gibberish cannot be sent.",
        )

    return True, None, None
