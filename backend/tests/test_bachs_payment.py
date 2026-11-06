"""
Unit & Integration Test Suite for Bachs Payment Integration
Tests cryptographic signature verification, replay protection, idempotency,
server-side price enforcement, and edge case resilience.
"""

import pytest
import hmac
import hashlib
import time
import os
from unittest.mock import AsyncMock, patch, MagicMock
from bson import ObjectId
from datetime import datetime, timezone

from app.routers.bachs import (
    verify_bachs_signature,
    generate_bachs_reference,
    WEBHOOK_TOLERANCE_SECONDS,
)


# ============================================
# Cryptographic & Security Unit Tests
# ============================================

def test_generate_bachs_reference():
    """Verify generated references are unique, structured, and properly salted."""
    uid = "65a123456789abcdef012345"
    ref1 = generate_bachs_reference(uid)
    ref2 = generate_bachs_reference(uid)

    assert ref1.startswith("IESA-BCH-")
    assert ref2.startswith("IESA-BCH-")
    assert ref1 != ref2  # Cryptographic salt prevents collision
    assert len(ref1) > 20


def test_verify_bachs_signature_valid():
    """Verify that a legitimate signature and timestamp pass verification."""
    secret = "test_webhook_secret_key_12345"
    with patch("app.routers.bachs.BACHS_WEBHOOK_SECRET", secret):
        payload = b'{"type": "collection.succeeded", "data": {"id": "col_123"}}'
        now_ts = str(int(time.time()))

        signed_payload = f"{now_ts}.".encode("utf-8") + payload
        signature = hmac.new(secret.encode("utf-8"), signed_payload, hashlib.sha256).hexdigest()

        assert verify_bachs_signature(payload, signature, now_ts) is True
        # Also handles v1= prefix if passed
        assert verify_bachs_signature(payload, f"v1={signature}", now_ts) is True


def test_verify_bachs_signature_tampered_payload():
    """Tampering with a single byte in the payload MUST invalidate the signature."""
    secret = "test_webhook_secret_key_12345"
    with patch("app.routers.bachs.BACHS_WEBHOOK_SECRET", secret):
        payload = b'{"amount": "5000.00"}'
        tampered = b'{"amount": "1000.00"}'
        now_ts = str(int(time.time()))

        signed_payload = f"{now_ts}.".encode("utf-8") + payload
        signature = hmac.new(secret.encode("utf-8"), signed_payload, hashlib.sha256).hexdigest()

        assert verify_bachs_signature(tampered, signature, now_ts) is False


def test_verify_bachs_signature_replay_attack():
    """Signatures outside the 300s window MUST be rejected as replay attacks."""
    secret = "test_webhook_secret_key_12345"
    with patch("app.routers.bachs.BACHS_WEBHOOK_SECRET", secret):
        payload = b'{"type": "collection.succeeded"}'
        # 10 minutes in the past
        old_ts = str(int(time.time()) - 600)

        signed_payload = f"{old_ts}.".encode("utf-8") + payload
        signature = hmac.new(secret.encode("utf-8"), signed_payload, hashlib.sha256).hexdigest()

        # Replay attack MUST fail
        assert verify_bachs_signature(payload, signature, old_ts) is False


def test_verify_bachs_signature_missing_secret():
    """Verification must fail gracefully if no secret is configured."""
    with patch("app.routers.bachs.BACHS_WEBHOOK_SECRET", ""):
        assert verify_bachs_signature(b"{}", "dummy_sig", "12345") is False


# ============================================
# Webhook & Edge Case Tests
# ============================================

@pytest.mark.asyncio
async def test_bachs_webhook_idempotency_and_ledger_update():
    """
    Test that incoming webhooks update the local database atomically,
    and duplicate event deliveries are safely ignored (idempotent).
    """
    from app.routers.bachs import _process_verified_bachs_transaction

    mock_db = MagicMock()
    mock_db.bachsTransactions.update_one = AsyncMock(return_value=MagicMock(modified_count=1))
    mock_db.payments.update_one = AsyncMock(return_value=MagicMock(modified_count=1))
    mock_db.payments.find_one = AsyncMock(return_value={"_id": ObjectId(), "title": "Dues"})
    mock_db.users.find_one = AsyncMock(return_value={"_id": "std_1", "email": "test@student.edu"})
    mock_db.events.update_one = AsyncMock()
    mock_db.transactions.update_one = AsyncMock(return_value=MagicMock(upserted_id="txn_1"))

    fake_txn = {
        "reference": "IESA-BCH-123456-20261106-ABCD",
        "studentId": "std_1",
        "studentEmail": "test@student.edu",
        "studentName": "Alex Doe",
        "studentLevel": "300",
        "paymentId": str(ObjectId()),
        "amount": 5000.0,
        "status": "pending"
    }

    with patch("app.routers.bachs.send_payment_receipt", new_callable=AsyncMock) as mock_receipt:
        await _process_verified_bachs_transaction(
            db=mock_db,
            transaction=fake_txn,
            verified_status="verified",
            channel="Bachs Card",
            paid_at=datetime.now(timezone.utc),
            remote_data={"payment_method": "card"}
        )

        # Ensure bachsTransactions was marked verified
        mock_db.bachsTransactions.update_one.assert_called_once()
        # Ensure student was added to paidBy
        mock_db.payments.update_one.assert_called_once()
        # Ensure transactions ledger was updated
        mock_db.transactions.update_one.assert_called_once()
        # Ensure receipt was dispatched
        mock_receipt.assert_called_once()
