"""Unit tests for Holiday Mode, Post-Graduation RBAC Lockout, Rollover Role Revocation, and Alumni Dues Scoping."""

from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from bson import ObjectId

from app.core.academic_context import get_academic_context
from app.core.permissions import get_user_permissions, invalidate_permissions_cache, is_alumni_level
from app.routers.payments import _get_alumni_applicable_session_ids
from app.routers.sessions import SessionRolloverRequest, execute_session_rollover


class _FakeCursor:
    def __init__(self, docs):
        self._docs = list(docs)

    def sort(self, *args, **kwargs):
        return self

    async def to_list(self, length=None):
        if length is None:
            return list(self._docs)
        return list(self._docs[:length])


class _FakeCollection:
    def __init__(self, docs=None):
        self.docs = list(docs or [])

    def _matches(self, doc, query):
        if not query:
            return True
        for k, v in query.items():
            if k == "$or":
                if not any(self._matches(doc, sub) for sub in v):
                    return False
                continue
            val = doc.get(k)
            if isinstance(v, dict):
                if "$in" in v and val not in v["$in"]:
                    return False
                if "$nin" in v and val in v["$nin"]:
                    return False
                if "$ne" in v and val == v["$ne"]:
                    return False
                if "$regex" in v:
                    import re
                    if not re.search(v["$regex"], str(val or "")):
                        return False
            else:
                if val != v:
                    return False
        return True

    def find(self, query=None, projection=None):
        return _FakeCursor([d for d in self.docs if self._matches(d, query or {})])

    async def find_one(self, query=None, projection=None):
        for d in self.docs:
            if self._matches(d, query or {}):
                return d
        return None

    async def count_documents(self, query=None):
        return sum(1 for d in self.docs if self._matches(d, query or {}))

    async def update_one(self, query, update, upsert=False):
        target = await self.find_one(query)
        if not target and upsert:
            target = dict(query)
            self.docs.append(target)
        modified = 0
        if target:
            if "$set" in update:
                target.update(update["$set"])
            if "$unset" in update:
                for k in update["$unset"]:
                    target.pop(k, None)
            modified = 1
        res = MagicMock()
        res.modified_count = modified
        res.matched_count = 1 if target else 0
        return res

    async def update_many(self, query, update):
        modified = 0
        for d in self.docs:
            if self._matches(d, query):
                if "$set" in update:
                    d.update(update["$set"])
                modified += 1
        res = MagicMock()
        res.modified_count = modified
        return res

    async def insert_many(self, items):
        self.docs.extend(items)


class _FakeDB:
    def __init__(self, **collections):
        self._cols = collections
        for name, col in collections.items():
            setattr(self, name, col)

    def __getitem__(self, name):
        if name not in self._cols:
            self._cols[name] = _FakeCollection()
            setattr(self, name, self._cols[name])
        return self._cols[name]

    def __getattr__(self, name):
        if name.startswith("_"):
            raise AttributeError(name)
        return self[name]


def test_is_alumni_level_variants():
    assert is_alumni_level("Alumni") is True
    assert is_alumni_level("alumni") is True
    assert is_alumni_level("GRADUATED") is True
    assert is_alumni_level("600L") is True
    assert is_alumni_level("500L") is False
    assert is_alumni_level("100L") is False
    assert is_alumni_level(None) is False


@pytest.mark.asyncio
async def test_academic_context_manual_holiday_and_concluded_session():
    now = datetime.now(timezone.utc)
    sess_id = ObjectId()
    session = {
        "_id": sess_id,
        "name": "2025/2026",
        "semester1StartDate": now - timedelta(days=200),
        "semester1EndDate": now - timedelta(days=110),
        "semester2StartDate": now - timedelta(days=90),
        "semester2EndDate": now + timedelta(days=30),
        "concludedAt": now - timedelta(days=1),
    }
    db = _FakeDB(
        academicEvents=_FakeCollection([]),
        platformSettings=_FakeCollection([
            {
                "_id": "academicMode",
                "holidayMode": True,
                "holidayLabel": "Long Vacation · 2025/2026 Concluded",
                "expectedResumptionDate": "2027-03-01",
            }
        ]),
    )
    with patch("app.core.academic_context.cache_get", AsyncMock(return_value=None)), patch(
        "app.core.academic_context.cache_set", AsyncMock()
    ):
        ctx = await get_academic_context(db, session)

    assert ctx["isHoliday"] is True
    assert ctx["isSessionBreak"] is True
    assert ctx["sessionConcluded"] is True
    assert ctx["isLecturePeriod"] is False
    assert ctx["holidayLabel"] == "Long Vacation · 2025/2026 Concluded"
    assert ctx["expectedResumptionDate"] == "2027-03-01"


@pytest.mark.asyncio
async def test_graduated_alumni_loses_permissions_even_with_stale_role():
    invalidate_permissions_cache()
    alum_id = ObjectId()
    sess_id = str(ObjectId())
    db = _FakeDB(
        users=_FakeCollection([{"_id": alum_id, "currentLevel": "Alumni"}]),
        roles=_FakeCollection([
            {"userId": str(alum_id), "sessionId": sess_id, "position": "president", "isActive": True},
            {"userId": str(alum_id), "sessionId": sess_id, "position": "admin", "isActive": True},
        ]),
    )
    with patch("app.core.permissions.get_database", return_value=db):
        perms = await get_user_permissions(str(alum_id), sess_id)

    assert perms == []


@pytest.mark.asyncio
async def test_graduated_super_admin_retains_console_when_active():
    invalidate_permissions_cache()
    sa_id = ObjectId()
    sess_id = str(ObjectId())
    db = _FakeDB(
        users=_FakeCollection([{"_id": sa_id, "currentLevel": "Alumni"}]),
        roles=_FakeCollection([
            {"userId": str(sa_id), "sessionId": sess_id, "position": "super_admin", "isActive": True},
        ]),
    )
    with patch("app.core.permissions.get_database", return_value=db):
        perms = await get_user_permissions(str(sa_id), sess_id)

    assert "admin:dashboard" in perms


@pytest.mark.asyncio
async def test_rollover_revokes_roles_excludes_carryover_and_protects_last_super_admin():
    invalidate_permissions_cache()
    sess_oid = ObjectId()
    sess_id = str(sess_oid)
    pres_oid = ObjectId()
    carry_oid = ObjectId()
    sa_oid = ObjectId()
    u400_oid = ObjectId()

    db = _FakeDB(
        sessions=_FakeCollection([{"_id": sess_oid, "name": "2025/2026", "isActive": True}]),
        users=_FakeCollection([
            {"_id": pres_oid, "currentLevel": "500L", "department": "Industrial Engineering", "role": "exco", "isActive": True},
            {"_id": carry_oid, "currentLevel": "500L", "department": "Industrial Engineering", "role": "student", "isActive": True},
            {"_id": sa_oid, "currentLevel": "500L", "department": "Industrial Engineering", "role": "admin", "isActive": True},
            {"_id": u400_oid, "currentLevel": "400L", "department": "Industrial Engineering", "role": "student", "isActive": True},
        ]),
        roles=_FakeCollection([
            {"userId": str(pres_oid), "sessionId": sess_id, "position": "president", "isActive": True},
            {"userId": str(sa_oid), "sessionId": sess_id, "position": "super_admin", "isActive": True},
        ]),
        enrollments=_FakeCollection([]),
        platformSettings=_FakeCollection([]),
    )

    payload = SessionRolloverRequest(
        graduationYear=2026,
        graduateFinalYear=True,
        promoteUndergraduates=True,
        ipeOnly=True,
        sendAlumniWelcomeNotification=False,
        enterHolidayMode=True,
        excludeUserIds=[str(carry_oid)],
        revokeSuperAdminOnGraduation=True,  # Must be ignored because sa_oid is the ONLY super_admin!
    )

    with patch("app.routers.sessions.AuditLogger.log", AsyncMock()), patch(
        "app.core.cache.cache_delete", AsyncMock()
    ), patch("app.core.cache.cache_delete_pattern", AsyncMock()):
        res = await execute_session_rollover(
            db=db,
            session_id=sess_id,
            session_doc={"_id": sess_oid, "name": "2025/2026"},
            payload=payload,
            actor_id="admin1",
            actor_email="admin@iesaui.org",
        )

    assert res["graduatedCount"] == 2  # pres + sa (carryover excluded)
    assert res["excludedCount"] == 1
    assert res["revokedRolesCount"] == 1  # president revoked
    assert res["superAdminPreservedForSafety"] is True
    assert res["holidayModeActivated"] is True

    # Verify DB state directly
    pres_doc = await db.users.find_one({"_id": pres_oid})
    assert pres_doc["currentLevel"] == "Alumni"
    assert pres_doc["role"] == "student"

    carry_doc = await db.users.find_one({"_id": carry_oid})
    assert carry_doc["currentLevel"] == "500L"

    sa_doc = await db.users.find_one({"_id": sa_oid})
    assert sa_doc["currentLevel"] == "Alumni"
    sa_role = await db.roles.find_one({"userId": str(sa_oid), "position": "super_admin"})
    assert sa_role["isActive"] is True

    pres_role = await db.roles.find_one({"userId": str(pres_oid), "position": "president"})
    assert pres_role["isActive"] is False

    u400_doc = await db.users.find_one({"_id": u400_oid})
    assert u400_doc["currentLevel"] == "500L"

    mode_doc = await db.platformSettings.find_one({"_id": "academicMode"})
    assert mode_doc["holidayMode"] is True
    assert mode_doc["reason"] == "post_session"


@pytest.mark.asyncio
async def test_alumni_applicable_sessions_exclude_post_graduation():
    s_2022 = {"_id": ObjectId(), "name": "2022/2023"}
    s_2025 = {"_id": ObjectId(), "name": "2025/2026"}
    s_2026 = {"_id": ObjectId(), "name": "2026/2027"}  # After graduation!
    user = {
        "_id": "u_alum",
        "currentLevel": "Alumni",
        "admissionYear": 2021,
        "graduationYear": 2026,
        "graduatedFromSessionId": str(s_2025["_id"]),
    }
    db = _FakeDB(
        enrollments=_FakeCollection([{"studentId": "u_alum", "sessionId": str(s_2022["_id"])}]),
        transactions=_FakeCollection([]),
        payments=_FakeCollection([]),
        bankTransfers=_FakeCollection([]),
    )

    applicable = await _get_alumni_applicable_session_ids(db, user, [s_2022, s_2025, s_2026])
    assert str(s_2022["_id"]) in applicable
    assert str(s_2025["_id"]) in applicable
    assert str(s_2026["_id"]) not in applicable


@pytest.mark.asyncio
async def test_rollover_closes_timp_pairs_old_class_reps_and_grad_team_apps():
    invalidate_permissions_cache()
    sess_oid = ObjectId()
    sess_id = str(sess_oid)
    grad_oid = ObjectId()
    rep_oid = ObjectId()

    db = _FakeDB(
        sessions=_FakeCollection([{"_id": sess_oid, "name": "2025/2026", "isActive": True}]),
        users=_FakeCollection([
            {"_id": grad_oid, "currentLevel": "500L", "department": "Industrial Engineering", "role": "student", "isActive": True},
            {"_id": rep_oid, "currentLevel": "300L", "department": "Industrial Engineering", "role": "student", "isActive": True},
        ]),
        roles=_FakeCollection([
            {"userId": str(rep_oid), "sessionId": sess_id, "position": "class_rep_300L", "isActive": True},
            {"userId": str(grad_oid), "sessionId": sess_id, "position": "press_member", "isActive": True},
        ]),
        timpPairs=_FakeCollection([
            {"sessionId": sess_id, "status": "active", "mentorId": str(grad_oid), "menteeId": str(rep_oid)},
        ]),
        unit_applications=_FakeCollection([
            {"userId": str(grad_oid), "status": "pending", "unit": "press"},
        ]),
        timpApplications=_FakeCollection([
            {"userId": str(grad_oid), "status": "pending"},
        ]),
        enrollments=_FakeCollection([]),
        platformSettings=_FakeCollection([]),
    )

    payload = SessionRolloverRequest(
        graduationYear=2026,
        graduateFinalYear=True,
        promoteUndergraduates=True,
        ipeOnly=True,
        sendAlumniWelcomeNotification=False,
        enterHolidayMode=True,
        closeConcludedTimpPairs=True,
        revokeOldClassRepsOnPromote=True,
        closeGraduatedTeamApplications=True,
    )

    # Note: _FakeCollection doesn't implement $regex, so patch regex matching cleanly for this unit test
    orig_matches = db.roles._matches

    def _matches_with_regex(doc, query):
        import re
        for k, v in list(query.items()):
            if isinstance(v, dict) and "$regex" in v:
                if not re.search(v["$regex"], str(doc.get(k) or "")):
                    return False
                sub = {kk: vv for kk, vv in query.items() if kk != k}
                return orig_matches(doc, sub)
        return orig_matches(doc, query)

    db.roles._matches = _matches_with_regex

    with patch("app.routers.sessions.AuditLogger.log", AsyncMock()), patch(
        "app.core.cache.cache_delete", AsyncMock()
    ), patch("app.core.cache.cache_delete_pattern", AsyncMock()):
        res = await execute_session_rollover(
            db=db,
            session_id=sess_id,
            session_doc={"_id": sess_oid, "name": "2025/2026"},
            payload=payload,
        )

    assert res["completedTimpPairsCount"] == 1
    assert res["revokedClassRepRolesCount"] == 1
    assert res["closedTeamAppsCount"] == 1

    pair = await db.timpPairs.find_one({"sessionId": sess_id})
    assert pair["status"] == "completed"
    assert pair["completedReason"] == "session_concluded"

    rep_role = await db.roles.find_one({"userId": str(rep_oid), "position": "class_rep_300L"})
    assert rep_role["isActive"] is False
    assert rep_role["revokedReason"] == "session_promoted"

    unit_app = await db.unit_applications.find_one({"userId": str(grad_oid)})
    assert unit_app["status"] == "closed"

    timp_app = await db.timpApplications.find_one({"userId": str(grad_oid)})
    assert timp_app["status"] == "closed"


@pytest.mark.asyncio
async def test_holiday_signup_skips_concluded_session():
    from app.routers.auth import _auto_enroll

    concluded_sess = {"_id": ObjectId(), "name": "2025/2026", "isActive": True, "concludedAt": datetime.now(timezone.utc)}
    enrollments = _FakeCollection([])
    db = _FakeDB(sessions=_FakeCollection([concluded_sess]), enrollments=enrollments)

    await _auto_enroll(db, str(ObjectId()), "100L")
    assert len(enrollments.docs) == 0


@pytest.mark.asyncio
async def test_scheduler_skips_payment_and_planner_reminders_on_break():
    from app.core.scheduler import payment_deadline_reminders, planner_deadline_alerts

    concluded_sess = {"_id": ObjectId(), "name": "2025/2026", "isActive": True, "concludedAt": datetime.now(timezone.utc)}
    db = _FakeDB(
        sessions=_FakeCollection([concluded_sess]),
        payments=_FakeCollection([]),
        growth_data=_FakeCollection([]),
        platformSettings=_FakeCollection([{"_id": "academicMode", "holidayMode": True}]),
    )
    with patch("app.db.get_database", return_value=db), patch(
        "app.core.academic_context.cache_get", AsyncMock(return_value=None)
    ), patch("app.core.academic_context.cache_set", AsyncMock()), patch(
        "app.routers.notifications.create_bulk_notifications", AsyncMock()
    ) as mock_bulk, patch("app.routers.notifications.create_notification", AsyncMock()) as mock_single:
        await payment_deadline_reminders()
        await planner_deadline_alerts()

    mock_bulk.assert_not_awaited()
    mock_single.assert_not_awaited()

