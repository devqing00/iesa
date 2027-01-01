"""
Centralized Festive & Seasonal Resolver (Africa/Lagos WAT)

Provides timezone-safe calendar detection (Gregorian Easter via Meeus algorithm,
Eid al-Fitr/Adha lookup windows for 2025–2030, UI Founders' Day, Nigeria civic
holidays, and departmental presets) plus admin override support persisted in
platformSettings.festiveConfig.
"""

from __future__ import annotations

import re
from datetime import date, datetime, timedelta, timezone
from threading import Lock
from typing import Any, Optional

WAT = timezone(timedelta(hours=1))  # Africa/Lagos (no DST)

# 3-day windows for Eid al-Fitr and Eid al-Adha (shiftable via Admin preset override on moon sighting)
_EID_FITR_DATES: dict[int, tuple[int, int]] = {
    2025: (3, 30),
    2026: (3, 20),
    2027: (3, 9),
    2028: (2, 26),
    2029: (2, 14),
    2030: (2, 4),
}

_EID_ADHA_DATES: dict[int, tuple[int, int]] = {
    2025: (6, 6),
    2026: (5, 27),
    2027: (5, 16),
    2028: (5, 5),
    2029: (4, 24),
    2030: (4, 13),
}

_HEX_COLOR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")

# Lightweight in-process cache of platformSettings.festiveConfig for sync email rendering
_OVERRIDE_LOCK = Lock()
_CACHED_OVERRIDE: dict[str, Any] = {"mode": "auto", "showInEmails": True}


def get_cached_festive_override() -> dict[str, Any]:
    with _OVERRIDE_LOCK:
        return dict(_CACHED_OVERRIDE)


def set_cached_festive_override(cfg: Optional[dict[str, Any]]) -> None:
    global _CACHED_OVERRIDE
    with _OVERRIDE_LOCK:
        _CACHED_OVERRIDE = dict(cfg) if isinstance(cfg, dict) and cfg else {"mode": "auto", "showInEmails": True}


def compute_easter_sunday(year: int) -> date:
    """Compute Gregorian Easter Sunday using the Anonymous/Meeus algorithm."""
    a = year % 19
    b = year // 100
    c = year % 100
    d = b // 4
    e = b % 4
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i = c // 4
    k = c % 4
    el = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * el) // 451
    month = (h + el - 7 * m + 114) // 31
    day = ((h + el - 7 * m + 114) % 31) + 1
    return date(year, month, day)


def _season_payload(
    *,
    sid: str,
    label: str,
    short_label: str,
    wish: str,
    greeting_prefix: str,
    alumni_greeting_prefix: str,
    email_tag: str,
    footer_signoff: str,
    accent: str,
    icon: str,
    is_major_day: bool = False,
    shimmer: bool = False,
    accent_secondary: Optional[str] = None,
) -> dict[str, Any]:
    return {
        "id": sid,
        "label": label,
        "shortLabel": short_label,
        "wish": wish,
        "greetingPrefix": greeting_prefix,
        "alumniGreetingPrefix": alumni_greeting_prefix,
        "emailTag": email_tag,
        "footerSignoff": footer_signoff,
        "accent": accent,
        "accentSecondary": accent_secondary,
        "icon": icon,
        "shimmer": shimmer,
        "isMajorDay": is_major_day,
    }


def get_festive_preset(preset_id: str, year: int, *, day_override: Optional[int] = None) -> Optional[dict[str, Any]]:
    """Build a standard preset payload by ID."""
    pid = (preset_id or "").strip().lower()
    yr_short = str(year)[-2:]
    ui_age = max(1, year - 1948)

    if pid == "new_year":
        return _season_payload(
            sid="new_year",
            label=str(year),
            short_label=str(year),
            wish=f"Happy New Year {year} from IESA UI",
            greeting_prefix="Happy New Year",
            alumni_greeting_prefix="Happy New Year",
            email_tag=f"HAPPY NEW YEAR {year}",
            footer_signoff=f"HAPPY NEW YEAR {year}",
            accent="#E0B434",
            accent_secondary="#FFFFFF",
            icon="star",
            shimmer=True,
            is_major_day=(day_override == 1) if day_override is not None else True,
        )
    if pid == "valentines":
        return _season_payload(
            sid="valentines",
            label="FEB 14",
            short_label="FEB 14",
            wish="Happy Valentine's Day from IESA UI",
            greeting_prefix="Happy Valentine's Day",
            alumni_greeting_prefix="Happy Valentine's Day",
            email_tag="HAPPY VALENTINE'S DAY",
            footer_signoff="HAPPY VALENTINE'S DAY",
            accent="#F02B42",
            icon="heart",
        )
    if pid == "world_engineering":
        return _season_payload(
            sid="world_engineering",
            label="ENG DAY",
            short_label="ENG",
            wish="World Engineering Day — Built Around Systems",
            greeting_prefix="Happy Engineering Day",
            alumni_greeting_prefix="Happy Engineering Day",
            email_tag="WORLD ENGINEERING DAY",
            footer_signoff="WORLD ENGINEERING DAY",
            accent="#84CC3D",
            icon="gear",
        )
    if pid == "easter":
        return _season_payload(
            sid="easter",
            label="EASTER",
            short_label="EASTER",
            wish="Happy Easter from IESA UI",
            greeting_prefix="Happy Easter",
            alumni_greeting_prefix="Happy Easter",
            email_tag="HAPPY EASTER",
            footer_signoff="HAPPY EASTER",
            accent="#8E74D1",
            accent_secondary="#E0B434",
            icon="cross",
        )
    if pid == "eid_fitr":
        return _season_payload(
            sid="eid_fitr",
            label="EID MUBARAK",
            short_label="EID",
            wish="Eid Mubarak — Wishing you peace and joy",
            greeting_prefix="Eid Mubarak",
            alumni_greeting_prefix="Eid Mubarak",
            email_tag="EID MUBARAK",
            footer_signoff="EID MUBARAK",
            accent="#3EA898",
            accent_secondary="#E0B434",
            icon="crescent",
            is_major_day=True if day_override is None else (day_override == 0),
        )
    if pid == "eid_adha":
        return _season_payload(
            sid="eid_adha",
            label="EID MUBARAK",
            short_label="EID",
            wish="Eid al-Adha Mubarak from IESA UI",
            greeting_prefix="Eid Mubarak",
            alumni_greeting_prefix="Eid Mubarak",
            email_tag="EID MUBARAK",
            footer_signoff="EID MUBARAK",
            accent="#3EA898",
            accent_secondary="#E0B434",
            icon="crescent",
            is_major_day=True if day_override is None else (day_override == 0),
        )
    if pid == "workers_day":
        return _season_payload(
            sid="workers_day",
            label="MAY 1",
            short_label="MAY 1",
            wish="Happy Workers' Day from IESA UI",
            greeting_prefix="Happy Workers' Day",
            alumni_greeting_prefix="Happy Workers' Day",
            email_tag="HAPPY WORKERS' DAY",
            footer_signoff="HAPPY WORKERS' DAY",
            accent="#3EA898",
            icon="gear",
        )
    if pid == "democracy_day":
        return _season_payload(
            sid="democracy_day",
            label="JUN 12",
            short_label="JUN 12",
            wish="Happy Democracy Day, Nigeria",
            greeting_prefix="Happy Democracy Day",
            alumni_greeting_prefix="Happy Democracy Day",
            email_tag="HAPPY DEMOCRACY DAY",
            footer_signoff="HAPPY DEMOCRACY DAY",
            accent="#008751",
            accent_secondary="#FFFFFF",
            icon="flag",
        )
    if pid == "independence":
        return _season_payload(
            sid="independence",
            label="OCT 1",
            short_label="OCT 1",
            wish="Happy Independence Day, Nigeria!",
            greeting_prefix="Happy Independence Day",
            alumni_greeting_prefix="Happy Independence Day",
            email_tag="HAPPY INDEPENDENCE DAY",
            footer_signoff="HAPPY INDEPENDENCE DAY",
            accent="#008751",
            accent_secondary="#FFFFFF",
            icon="flag",
            is_major_day=True,
        )
    if pid == "ui_founders":
        return _season_payload(
            sid="ui_founders",
            label=f"UI @ {ui_age}",
            short_label=f"UI@{ui_age}",
            wish=f"University of Ibadan Founders' Day — {ui_age} Years",
            greeting_prefix="Happy Founders' Day",
            alumni_greeting_prefix="Happy Founders' Day",
            email_tag=f"UI FOUNDERS' DAY · {ui_age} YRS",
            footer_signoff=f"UI FOUNDERS' DAY · {ui_age} YRS",
            accent="#E0B434",
            accent_secondary="#F02B42",
            icon="crest",
        )
    if pid == "christmas":
        is_xmas_eve_or_day = True if day_override is None else (day_override >= 24)
        is_xmas_day = False if day_override is None else (day_override == 25)
        return _season_payload(
            sid="christmas",
            label="XMAS" if is_xmas_eve_or_day else "SEASON'S",
            short_label="XMAS" if is_xmas_eve_or_day else "DEC",
            wish="Merry Christmas & Season's Greetings from IESA UI" if is_xmas_eve_or_day else "Season's Greetings from IESA UI",
            greeting_prefix="Merry Christmas" if is_xmas_eve_or_day else "Season's Greetings",
            alumni_greeting_prefix="Season's Greetings" if not is_xmas_eve_or_day else "Merry Christmas",
            email_tag="MERRY CHRISTMAS" if is_xmas_eve_or_day else "SEASON'S GREETINGS",
            footer_signoff="MERRY CHRISTMAS" if is_xmas_eve_or_day else "SEASON'S GREETINGS",
            accent="#F02B42",
            accent_secondary="#008751",
            icon="pine",
            is_major_day=is_xmas_day,
        )
    # Departmental / Campus presets
    if pid == "iepod_week":
        return _season_payload(
            sid="iepod_week",
            label=f"IEPOD '{yr_short}",
            short_label="IEPOD",
            wish=f"IEPOD Summit '{yr_short} is live!",
            greeting_prefix="Welcome to IEPOD Week",
            alumni_greeting_prefix="IEPOD Week Greetings",
            email_tag=f"IEPOD '{yr_short}",
            footer_signoff=f"IEPOD '{yr_short}",
            accent="#F02B42",
            accent_secondary="#E0B434",
            icon="spark",
        )
    if pid == "ipe_week":
        return _season_payload(
            sid="ipe_week",
            label="IPE WEEK",
            short_label="IPE WK",
            wish="Happy IPE Departmental Week!",
            greeting_prefix="Happy IPE Week",
            alumni_greeting_prefix="IPE Week Greetings",
            email_tag="IPE WEEK",
            footer_signoff="IPE WEEK",
            accent="#84CC3D",
            accent_secondary="#FFFFFF",
            icon="gear",
        )
    if pid == "convocation":
        return _season_payload(
            sid="convocation",
            label="CONVOCATION",
            short_label="GRAD",
            wish="Congratulations to the graduating set!",
            greeting_prefix="Happy Convocation",
            alumni_greeting_prefix="Congratulations, Graduates",
            email_tag="UI CONVOCATION",
            footer_signoff="CONGRATULATIONS, CLASS",
            accent="#E0B434",
            accent_secondary="#8E74D1",
            icon="crest",
            shimmer=True,
        )
    if pid == "matriculation":
        return _season_payload(
            sid="matriculation",
            label="MATRIC",
            short_label="MATRIC",
            wish="Welcome to the freshers joining UI IPE!",
            greeting_prefix="Happy Matriculation",
            alumni_greeting_prefix="Matriculation Day",
            email_tag="UI MATRICULATION",
            footer_signoff="WELCOME, FRESHERS",
            accent="#3EA898",
            accent_secondary="#84CC3D",
            icon="spark",
        )
    return None


def _resolve_calendar_season(today: date) -> Optional[dict[str, Any]]:
    year, month, day = today.year, today.month, today.day

    # 1. New Year (Jan 1–5)
    if month == 1 and 1 <= day <= 5:
        return get_festive_preset("new_year", year, day_override=day)

    # 2. Christmas / Boxing Day (Dec 20–26)
    if month == 12 and 20 <= day <= 26:
        return get_festive_preset("christmas", year, day_override=day)

    # 3. Nigeria Independence Day (Oct 1)
    if month == 10 and day == 1:
        return get_festive_preset("independence", year)

    # 4. Eid al-Fitr (3-day window)
    if year in _EID_FITR_DATES:
        em, ed = _EID_FITR_DATES[year]
        start = date(year, em, ed)
        delta = (today - start).days
        if 0 <= delta <= 2:
            return get_festive_preset("eid_fitr", year, day_override=delta)

    # 5. Eid al-Adha (3-day window)
    if year in _EID_ADHA_DATES:
        em, ed = _EID_ADHA_DATES[year]
        start = date(year, em, ed)
        delta = (today - start).days
        if 0 <= delta <= 2:
            return get_festive_preset("eid_adha", year, day_override=delta)

    # 6. Easter (Good Friday through Easter Monday)
    easter_sun = compute_easter_sunday(year)
    if (easter_sun - timedelta(days=2)) <= today <= (easter_sun + timedelta(days=1)):
        return get_festive_preset("easter", year)

    # 7. UI Founders' Day (Nov 17)
    if month == 11 and day == 17:
        return get_festive_preset("ui_founders", year)

    # 8. World Engineering Day (Mar 4)
    if month == 3 and day == 4:
        return get_festive_preset("world_engineering", year)

    # 9. Valentine's Day (Feb 14)
    if month == 2 and day == 14:
        return get_festive_preset("valentines", year)

    # 10. Workers' Day (May 1)
    if month == 5 and day == 1:
        return get_festive_preset("workers_day", year)

    # 11. Democracy Day (Jun 12)
    if month == 6 and day == 12:
        return get_festive_preset("democracy_day", year)

    return None


def resolve_festive_season(
    override: Optional[dict[str, Any]] = None,
    now: Optional[datetime] = None,
) -> Optional[dict[str, Any]]:
    """Resolve the active festive season in Africa/Lagos time, applying admin override."""
    if now is None:
        current = datetime.now(WAT)
    elif now.tzinfo is None:
        current = now.replace(tzinfo=timezone.utc).astimezone(WAT)
    else:
        current = now.astimezone(WAT)

    today = current.date()
    cfg = override if isinstance(override, dict) else {}
    mode = str(cfg.get("mode") or "auto").strip().lower()

    if mode == "off":
        return None

    if mode == "preset":
        preset_id = str(cfg.get("presetId") or "").strip().lower()
        preset = get_festive_preset(preset_id, today.year)
        if preset:
            if cfg.get("confetti"):
                preset["isMajorDay"] = True
            return preset

    if mode == "custom":
        label = str(cfg.get("customLabel") or "").strip().upper()[:24]
        if label:
            greeting = str(cfg.get("customGreeting") or f"Happy {label.title()}").strip()[:80]
            wish = str(cfg.get("customWish") or f"{greeting} from IESA UI").strip()[:140]
            raw_accent = str(cfg.get("customAccent") or "#E0B434").strip()
            accent = raw_accent if _HEX_COLOR_RE.match(raw_accent) else "#E0B434"
            icon = str(cfg.get("customIcon") or "spark").strip().lower()
            if icon not in {"star", "heart", "gear", "cross", "crescent", "flag", "crest", "pine", "spark"}:
                icon = "spark"
            return _season_payload(
                sid="custom",
                label=label,
                short_label=label[:10],
                wish=wish,
                greeting_prefix=greeting,
                alumni_greeting_prefix=greeting,
                email_tag=label,
                footer_signoff=label,
                accent=accent,
                icon=icon,
                is_major_day=bool(cfg.get("confetti", False)),
            )

    return _resolve_calendar_season(today)
