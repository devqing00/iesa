from datetime import datetime, timezone
from motor.motor_asyncio import AsyncIOMotorDatabase
from typing import Dict, Any, Optional
from app.core.cache import cache_get, cache_set


_EVENT_PRIORITY: Dict[str, int] = {
    "exam_period": 100,
    "holiday": 90,
    "break_period": 90,
    "lecture_start": 70,
    "orientation": 50,
    "registration": 45,
    "add_drop": 40,
    "deadline": 35,
    "convocation": 30,
    "lecture_end": 25,
    "other": 10,
}


def _to_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _effective_end(ev: dict) -> Optional[datetime]:
    """Treat events with no endDate as single-day milestones, never active forever."""
    start = _to_utc(ev.get("startDate"))
    if start is None:
        return None
    end = _to_utc(ev.get("endDate"))
    if end is not None:
        return end
    return start.replace(hour=23, minute=59, second=59, microsecond=999999)


async def get_academic_context(db: AsyncIOMotorDatabase, session: dict) -> Dict[str, Any]:
    """Generate a calendar-accurate academic context from the active session and academicEvents."""
    session_id = str(session["_id"])
    cache_key = f"academic_context:{session_id}"
    cached = await cache_get(cache_key)
    if isinstance(cached, dict):
        return cached

    now = datetime.now(timezone.utc)

    # 1. Determine current semester
    sem1_start = _to_utc(session.get("semester1StartDate"))
    sem1_end = _to_utc(session.get("semester1EndDate"))
    sem2_start = _to_utc(session.get("semester2StartDate"))
    sem2_end = _to_utc(session.get("semester2EndDate"))

    if sem2_start:
        current_semester = 1 if now < sem2_start else 2
    else:
        current_semester = int(session.get("currentSemester") or 1)

    sem_start = sem1_start if current_semester == 1 else sem2_start
    sem_end = sem1_end if current_semester == 1 else sem2_end

    context: Dict[str, Any] = {
        "sessionName": session.get("name", ""),
        "currentSemester": current_semester,
        "isExamPeriod": False,
        "isHoliday": False,
        "isSessionBreak": False,
        "sessionConcluded": False,
        "holidayLabel": None,
        "holidayMessage": None,
        "expectedResumptionDate": None,
        "isResumptionWeek": False,
        "isEndOfSemester": False,
        "isLecturePeriod": False,
        "currentEventTitle": None,
        "currentWeek": 1,
        "nextEventTitle": None,
        "nextEventType": None,
        "daysToNextEvent": None,
    }

    # Current week counter
    if sem_start:
        days_since_start = (now - sem_start).days
        if days_since_start >= 0:
            context["currentWeek"] = max(1, days_since_start // 7 + 1)

    # 2. Fetch academicEvents + explicit global academic/holiday mode in parallel-friendly single queries
    all_events = await db["academicEvents"].find(
        {"sessionId": session_id}
    ).sort("startDate", 1).to_list(length=200)
    mode_doc = await db["platformSettings"].find_one({"_id": "academicMode"})

    active_events: list[dict] = []
    upcoming_events: list[dict] = []
    ranged_lecture_events: list[dict] = []

    for ev in all_events:
        ev_start = _to_utc(ev.get("startDate"))
        if ev_start is None:
            continue
        ev_raw_end = _to_utc(ev.get("endDate"))
        ev_eff_end = _effective_end(ev)
        ev_type = ev.get("eventType")

        if ev_type == "lecture_start" and ev_raw_end is not None and ev_raw_end > ev_start:
            ranged_lecture_events.append(ev)

        if ev_eff_end is not None and ev_start <= now <= ev_eff_end:
            active_events.append(ev)
        elif ev_start > now:
            upcoming_events.append(ev)

    # 3. Classify current period strictly from active calendar events + session break state
    is_exam = any(ev.get("eventType") == "exam_period" for ev in active_events)
    is_calendar_holiday = any(ev.get("eventType") in ("holiday", "break_period") for ev in active_events)

    session_concluded = bool(session.get("concludedAt"))
    past_sem2_end = bool(sem2_end and now > sem2_end)
    manual_holiday = bool((mode_doc or {}).get("holidayMode", False))
    is_session_break = manual_holiday or session_concluded or past_sem2_end
    is_holiday = is_calendar_holiday or is_session_break

    context["isExamPeriod"] = is_exam and not is_session_break
    context["isHoliday"] = is_holiday
    context["isSessionBreak"] = is_session_break
    context["sessionConcluded"] = session_concluded

    if is_session_break:
        default_label = (
            f"Session Break · {session.get('name', '')} Concluded"
            if session_concluded and session.get("name")
            else "Session Break"
        )
        context["holidayLabel"] = (mode_doc or {}).get("holidayLabel") or default_label
        context["holidayMessage"] = (mode_doc or {}).get("holidayMessage") or (
            "Academic session break is active. Regular lectures and timetable alerts are paused."
        )
        context["expectedResumptionDate"] = (mode_doc or {}).get("expectedResumptionDate") or None
        context["isLecturePeriod"] = False
    elif ranged_lecture_events:
        # Session defines explicit teaching/lecture date windows in academicEvents
        in_lecture_window = any(
            ev.get("eventType") == "lecture_start"
            and _to_utc(ev.get("endDate")) is not None
            and (_to_utc(ev.get("startDate")) <= now <= _effective_end(ev))
            for ev in active_events
        )
        context["isLecturePeriod"] = (not is_exam) and (not is_holiday) and in_lecture_window
    else:
        # Fallback only when no explicit teaching ranges exist on the calendar
        if sem_start and (not is_exam) and (not is_holiday):
            days_since_start = (now - sem_start).days
            within_sem_end = sem_end is None or now <= sem_end
            if 0 <= days_since_start <= 77 and within_sem_end:
                context["isLecturePeriod"] = True

    if is_session_break:
        context["currentEventTitle"] = context["holidayLabel"]
    elif active_events:
        best_event = max(
            active_events,
            key=lambda ev: (
                _EVENT_PRIORITY.get(str(ev.get("eventType") or "other"), 0),
                _to_utc(ev.get("startDate")) or datetime.min.replace(tzinfo=timezone.utc),
            ),
        )
        context["currentEventTitle"] = best_event.get("title")

    # 4. Next upcoming event (reuses already-fetched list)
    if upcoming_events:
        next_ev = upcoming_events[0]
        next_start = _to_utc(next_ev.get("startDate"))
        context["nextEventTitle"] = next_ev.get("title")
        context["nextEventType"] = next_ev.get("eventType")
        if next_start is not None:
            context["daysToNextEvent"] = max(0, (next_start - now).days)

    # 5. Check resumption week (first 14 days of either semester)
    if sem1_start and 0 <= (now - sem1_start).days <= 14:
        context["isResumptionWeek"] = True
    if sem2_start and 0 <= (now - sem2_start).days <= 14:
        context["isResumptionWeek"] = True

    # 6. First/last day markers
    context["isFirstDayOfSemester"] = False
    context["isFirstDayOfSession"] = False
    context["isLastDayOfSemester"] = False
    context["isLastDayOfSession"] = False
    context["daysIntoSemester"] = 0

    if sem_start:
        days_since_start = (now - sem_start).days
        context["daysIntoSemester"] = max(0, days_since_start)
        if days_since_start == 0:
            context["isFirstDayOfSemester"] = True
            if current_semester == 1:
                context["isFirstDayOfSession"] = True

    if sem1_end and current_semester == 1 and 0 <= (sem1_end - now).days <= 14:
        context["isEndOfSemester"] = True
        if (sem1_end - now).days == 0:
            context["isLastDayOfSemester"] = True

    if sem2_end and current_semester == 2 and 0 <= (sem2_end - now).days <= 14:
        context["isEndOfSemester"] = True
        if (sem2_end - now).days == 0:
            context["isLastDayOfSemester"] = True
            context["isLastDayOfSession"] = True

    # Work Experience & Industrial Training Info (SWEP, SIWES, IT)
    context["workExperienceDetails"] = {
        "200L": {
            "name": "SWEP (Student Work Experience Program)",
            "timing": "After Second Semester (during holiday break)",
            "duration": "6 to 8 weeks",
            "description": "Practical engineering workshop experience for 200L students after S2.",
        },
        "300L": {
            "name": "SIWES (Students Industrial Work Experience Scheme)",
            "timing": "After Second Semester (during holiday break)",
            "duration": "3 months (9 to 12 weeks)",
            "description": "Industrial placement in manufacturing & engineering firms for 300L students after S2.",
        },
        "400L": {
            "name": "6 Months Industrial Training (IT)",
            "timing": "Second Semester (Full 6 Months)",
            "duration": "6 months (minimum 24 weeks)",
            "description": "Full 6-month industrial placement starting at the beginning of 400L S2. 400L students take no on-campus lectures during S2.",
        },
    }

    await cache_set(cache_key, context, ttl=300)
    return context
