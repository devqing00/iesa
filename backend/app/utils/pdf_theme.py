"""
Shared Swiss-Brutalist Design Tokens, Fonts & Drawing Primitives for ALL IESAUI PDFs.

Registers static bundled TrueType fonts (lazy, once per process):
  - Display: Bricolage Grotesque (600, 700, 800) — native ₦ (U+20A6) glyph support
  - Body:    DM Sans (400, 500, 700)
  - Mono:    JetBrains Mono (400, 700)
  - Naira:   Noto Sans (400, 700) — clean inline ₦ fallback inside body/mono tables

Also provides sharp 0px drawing helpers: 5-segment signal bar, crisp white-boxed
IESA logo badge (never black-on-black!), tracked monospace strings, and iesaui® wordmark.
"""

from __future__ import annotations

import os
from threading import Lock
from typing import Optional

_UTILS_DIR = os.path.dirname(os.path.abspath(__file__))
_FONTS_DIR = os.path.join(_UTILS_DIR, "fonts")
_ASSETS_DIR = os.path.join(_UTILS_DIR, "assets")
_PUBLIC_IMAGES_DIR = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(_UTILS_DIR))),
    "public", "assets", "images",
)
_LOGO_PATH = (
    os.path.join(_ASSETS_DIR, "logo.png")
    if os.path.exists(os.path.join(_ASSETS_DIR, "logo.png"))
    else os.path.join(_PUBLIC_IMAGES_DIR, "logo.png")
)
_WATERMARK_PATH = (
    os.path.join(_ASSETS_DIR, "logo-watermark.png")
    if os.path.exists(os.path.join(_ASSETS_DIR, "logo-watermark.png"))
    else os.path.join(_PUBLIC_IMAGES_DIR, "logo-watermark.png")
)
DEFAULT_AUTHOR = "IESAUI — Dept. of Industrial & Production Engineering, University of Ibadan"
DEFAULT_CREATOR = "iesaui® Portal Document Engine"

# ── Exact Swiss-Brutalist Palette ───────────────────────────────
OBSIDIAN = "#070707"
CHARCOAL = "#141417"
PAPER = "#F2F2F2"
SUBTLE = "#FAFAFA"
WHITE = "#FFFFFF"
CRIMSON = "#F02B42"
LIME = "#84CC3D"
TEAL = "#3EA898"
GOLD = "#E0B434"
VIOLET = "#8E74D1"
MUTED = "#6B7280"
LIGHT_MUTED = "#A1A1AA"
LINE = "#D4D4D8"
SOFT_LINE = "#E4E4E7"

SIGNAL_SEGMENTS = [CRIMSON, GOLD, LIME, TEAL, VIOLET]

# ── Font Names (registered lazily) ──────────────────────────────
_FONT_LOCK = Lock()
_FONTS_REGISTERED = False

DISPLAY_SEMI = "Bricolage-600"
DISPLAY_BOLD = "Bricolage-700"
DISPLAY_EXTRA = "Bricolage-800"
BODY_REG = "DMSans-400"
BODY_MED = "DMSans-500"
BODY_BOLD = "DMSans-700"
MONO_REG = "JetBrainsMono-400"
MONO_BOLD = "JetBrainsMono-700"
NAIRA_REG = "NotoSans-400"
NAIRA_BOLD = "NotoSans-700"

_FONT_SPECS = [
    (DISPLAY_SEMI, "BricolageGrotesque-600.ttf"),
    (DISPLAY_BOLD, "BricolageGrotesque-700.ttf"),
    (DISPLAY_EXTRA, "BricolageGrotesque-800.ttf"),
    (BODY_REG, "DMSans-400.ttf"),
    (BODY_MED, "DMSans-500.ttf"),
    (BODY_BOLD, "DMSans-700.ttf"),
    (MONO_REG, "JetBrainsMono-400.ttf"),
    (MONO_BOLD, "JetBrainsMono-700.ttf"),
    (NAIRA_REG, "NotoSans-400.ttf"),
    (NAIRA_BOLD, "NotoSans-700.ttf"),
]

_FALLBACK_MAP = {
    DISPLAY_SEMI: "Helvetica-Bold",
    DISPLAY_BOLD: "Helvetica-Bold",
    DISPLAY_EXTRA: "Helvetica-Bold",
    BODY_REG: "Helvetica",
    BODY_MED: "Helvetica",
    BODY_BOLD: "Helvetica-Bold",
    MONO_REG: "Courier",
    MONO_BOLD: "Courier-Bold",
    NAIRA_REG: "Helvetica",
    NAIRA_BOLD: "Helvetica-Bold",
}

_ACTIVE_FONTS: dict[str, str] = dict(_FALLBACK_MAP)


def ensure_fonts() -> dict[str, str]:
    """Lazily register all bundled TTF fonts once per process and return active font map."""
    global _FONTS_REGISTERED
    if _FONTS_REGISTERED:
        return _ACTIVE_FONTS

    with _FONT_LOCK:
        if _FONTS_REGISTERED:
            return _ACTIVE_FONTS
        from reportlab.pdfbase import pdfmetrics
        from reportlab.pdfbase.ttfonts import TTFont

        for alias, filename in _FONT_SPECS:
            path = os.path.join(_FONTS_DIR, filename)
            if os.path.exists(path):
                try:
                    pdfmetrics.registerFont(TTFont(alias, path))
                    _ACTIVE_FONTS[alias] = alias
                except Exception:
                    _ACTIVE_FONTS[alias] = _FALLBACK_MAP[alias]
        _FONTS_REGISTERED = True
    return _ACTIVE_FONTS


def font_name(alias: str) -> str:
    return ensure_fonts().get(alias, _FALLBACK_MAP.get(alias, "Helvetica"))


def fmt_currency(amount: float, decimals: int = 2) -> str:
    """Format Naira currency with native ₦ glyph when Bricolage/Noto is loaded."""
    ensure_fonts()
    has_naira = _ACTIVE_FONTS[DISPLAY_BOLD] == DISPLAY_BOLD or _ACTIVE_FONTS[NAIRA_BOLD] == NAIRA_BOLD
    prefix = "₦" if has_naira else "NGN "
    if decimals == 0:
        return f"{prefix}{float(amount):,.0f}"
    return f"{prefix}{float(amount):,.{decimals}f}"


def fmt_currency_body(amount: float, decimals: int = 2) -> str:
    """Format Naira for body/table cells using Noto Sans if needed."""
    ensure_fonts()
    has_naira = _ACTIVE_FONTS[NAIRA_REG] == NAIRA_REG
    prefix = "₦" if has_naira else "NGN "
    if decimals == 0:
        return f"{prefix}{float(amount):,.0f}"
    return f"{prefix}{float(amount):,.{decimals}f}"


def draw_signal_bar(pdf, x: float, y: float, w: float, h: float) -> None:
    """Draw the crisp 5-segment Swiss signal bar."""
    from reportlab.lib import colors

    seg_w = w / len(SIGNAL_SEGMENTS)
    for i, hex_color in enumerate(SIGNAL_SEGMENTS):
        pdf.setFillColor(colors.HexColor(hex_color))
        pdf.rect(x + i * seg_w, y, seg_w + 0.5, h, fill=True, stroke=False)


def draw_tracked_text(
    pdf,
    x: float,
    y: float,
    text: str,
    font: str,
    size: float,
    char_space: float = 0.0,
    align: str = "left",
) -> None:
    """Draw text with exact CSS-like letter spacing via PDF textObject without leaking Tc state."""
    pdf.saveState()
    to = pdf.beginText()
    to.setFont(font, size)
    to.setCharSpace(char_space)

    if align == "left":
        to.setTextOrigin(x, y)
    else:
        raw_w = pdf.stringWidth(text, font, size) + max(len(text) - 1, 0) * char_space
        if align == "right":
            to.setTextOrigin(x - raw_w, y)
        elif align == "center":
            to.setTextOrigin(x - raw_w / 2.0, y)
        else:
            to.setTextOrigin(x, y)

    to.textOut(text)
    pdf.drawText(to)
    # Explicitly reset text charSpace back to 0 so subsequent drawString/drawRightString stay exact
    reset_to = pdf.beginText()
    reset_to.setCharSpace(0.0)
    pdf.drawText(reset_to)
    pdf.restoreState()


def fit_text_width(pdf, text: str, font: str, size: float, max_width: float) -> str:
    """Truncate text cleanly by real rendered stringWidth so it never overflows its box."""
    s = str(text or "")
    if pdf.stringWidth(s, font, size) <= max_width:
        return s
    ell = "…"
    while len(s) > 1 and pdf.stringWidth(s + ell, font, size) > max_width:
        s = s[:-1]
    return s.rstrip() + ell


def draw_logo_badge(
    pdf,
    x: float,
    y: float,
    size: float,
    pad: float = 5.0,
    border_color: str = WHITE,
    border_width: float = 1.5,
) -> float:
    """
    Draw the IESA emblem inside a sharp white square box so it ALWAYS has
    crisp contrast on Obsidian #070707 headers. Returns the total rendered width.
    """
    from reportlab.lib import colors
    from reportlab.lib.utils import ImageReader

    pdf.setFillColor(colors.white)
    pdf.setStrokeColor(colors.HexColor(border_color))
    pdf.setLineWidth(border_width)
    pdf.rect(x, y, size, size, fill=True, stroke=True)

    try:
        if os.path.exists(_LOGO_PATH):
            logo = ImageReader(_LOGO_PATH)
            inner = size - pad * 2
            pdf.drawImage(
                logo,
                x + pad,
                y + pad,
                width=inner,
                height=inner,
                preserveAspectRatio=True,
                mask="auto",
            )
    except Exception:
        pass
    return size


def draw_wordmark(
    pdf,
    x: float,
    y: float,
    size: float = 22,
    text_color: str = WHITE,
    reg_color: str = CRIMSON,
) -> float:
    """Draw the signature 'iesaui®' tight-tracked display wordmark with crimson ®."""
    from reportlab.lib import colors

    disp = font_name(DISPLAY_BOLD)
    char_sp = -0.04 * size
    pdf.setFillColor(colors.HexColor(text_color))
    draw_tracked_text(pdf, x, y, "iesaui", disp, size, char_space=char_sp, align="left")
    word_w = pdf.stringWidth("iesaui", disp, size) + (len("iesaui") - 1) * char_sp

    reg_size = size * 0.56
    pdf.setFillColor(colors.HexColor(reg_color))
    pdf.setFont(disp, reg_size)
    pdf.drawString(x + word_w + 1.5, y + size * 0.34, "®")
    return word_w + reg_size


def draw_dashed_rule(pdf, x1: float, y: float, x2: float, color: str = "#B4B4BA", dash: tuple = (4, 3), width: float = 1.0) -> None:
    from reportlab.lib import colors

    pdf.saveState()
    pdf.setStrokeColor(colors.HexColor(color))
    pdf.setLineWidth(width)
    pdf.setDash(dash[0], dash[1])
    pdf.line(x1, y, x2, y)
    pdf.restoreState()


def get_logo_path() -> Optional[str]:
    return _LOGO_PATH if os.path.exists(_LOGO_PATH) else None


def get_frontend_base_url() -> str:
    """Return canonical frontend origin for scannable QR verification links."""
    base = os.getenv("FRONTEND_URL") or os.getenv("NEXT_PUBLIC_SITE_URL") or "https://iesaui.org"
    return base.strip().rstrip("/")


def receipt_qr_url(reference: str) -> str:
    from urllib.parse import quote

    return f"{get_frontend_base_url()}/dashboard/receipt?ref={quote(str(reference or ''), safe='')}"


def ticket_qr_url(event_id: str, reference: str) -> str:
    from urllib.parse import quote

    params = []
    if event_id:
        params.append(f"event={quote(str(event_id), safe='')}")
    if reference:
        params.append(f"ref={quote(str(reference), safe='')}")
    qs = "&".join(params)
    return f"{get_frontend_base_url()}/dashboard/ticket{f'?{qs}' if qs else ''}"


def get_watermark_path() -> Optional[str]:
    if os.path.exists(_WATERMARK_PATH):
        return _WATERMARK_PATH
    return _LOGO_PATH if os.path.exists(_LOGO_PATH) else None


def set_pdf_metadata(
    pdf,
    *,
    title: str,
    subject: str,
    keywords: str = "",
    author: str = DEFAULT_AUTHOR,
    creator: str = DEFAULT_CREATOR,
) -> None:
    """Embed rich official document metadata into any ReportLab Canvas PDF."""
    pdf.setTitle(str(title or "IESAUI Document"))
    pdf.setAuthor(str(author or DEFAULT_AUTHOR))
    pdf.setSubject(str(subject or "Official IESAUI Document"))
    if keywords:
        pdf.setKeywords(str(keywords))
    pdf.setCreator(str(creator or DEFAULT_CREATOR))
    if hasattr(pdf, "setProducer"):
        pdf.setProducer("iesaui® PDF Engine")


def draw_watermark_logo(
    pdf,
    cx: float,
    cy: float,
    size: float,
    angle: float = 0.0,
) -> None:
    """
    Draw the pre-baked low-opacity IESA watermark seal centered at (cx, cy).
    Uses a true low-alpha PNG so subtlety renders identically across Chrome PDF,
    Acrobat, Preview, Foxit, mobile viewers, and printers.
    """
    from reportlab.lib.utils import ImageReader

    wm_path = get_watermark_path()
    if not wm_path:
        return
    try:
        pdf.saveState()
        pdf.translate(cx, cy)
        if angle:
            pdf.rotate(angle)
        # Only fall back to setFillAlpha if using full-opacity source logo
        if wm_path == _LOGO_PATH:
            try:
                pdf.setFillAlpha(0.05)
            except Exception:
                pass
        img = ImageReader(wm_path)
        half = size / 2.0
        pdf.drawImage(
            img,
            -half,
            -half,
            width=size,
            height=size,
            preserveAspectRatio=True,
            mask="auto",
        )
        pdf.restoreState()
    except Exception:
        try:
            pdf.restoreState()
        except Exception:
            pass
