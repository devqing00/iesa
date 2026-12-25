#!/usr/bin/env python3
"""
Create or refresh the idempotent Alumni Demo account in Firebase Auth + MongoDB.

Usage:
    .venv/Scripts/python.exe backend/scripts/seed_demo_alumni.py
"""

import asyncio
import os
import sys
from datetime import datetime, timezone

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))

from dotenv import load_dotenv
from firebase_admin import auth as fb_auth

from app.core.auth import init_firebase
from app.db import close_mongo_connection, connect_to_mongo, get_database

DEMO_EMAIL = os.getenv("ALUMNI_DEMO_EMAIL", "alumni.demo@iesa.dev")
DEMO_PASSWORD = os.getenv("ALUMNI_DEMO_PASSWORD", "AlumniDemo@2026!")


async def seed_demo_alumni() -> None:
    load_dotenv(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env"))
    init_firebase()
    await connect_to_mongo()

    try:
        try:
            fb_user = fb_auth.get_user_by_email(DEMO_EMAIL)
            fb_auth.update_user(
                fb_user.uid,
                password=DEMO_PASSWORD,
                email_verified=True,
                display_name="Tunde Adebayo",
                disabled=False,
            )
        except fb_auth.UserNotFoundError:
            fb_user = fb_auth.create_user(
                email=DEMO_EMAIL,
                password=DEMO_PASSWORD,
                email_verified=True,
                display_name="Tunde Adebayo",
            )

        db = get_database()
        now = datetime.now(timezone.utc)

        doc = {
            "email": DEMO_EMAIL,
            "firebaseUid": fb_user.uid,
            "firstName": "Tunde",
            "lastName": "Adebayo",
            "department": "Industrial Engineering",
            "isExternalStudent": False,
            "role": "student",
            "admissionYear": 2019,
            "graduationYear": 2024,
            "currentLevel": "Alumni",
            "currentRole": "Operations & Systems Analyst",
            "currentCompany": "Nestle Supply Chain Operations",
            "industry": "Manufacturing & Supply Chain",
            "location": "Lagos, Nigeria",
            "linkedinUrl": "https://linkedin.com/in/tunde-adebayo-ui-ipe",
            "bio": "UI Industrial & Production Engineering graduate (Class of 2024). Operations analyst focused on manufacturing efficiency and supply chain systems.",
            "skills": ["Supply Chain", "Lean Six Sigma", "Python", "Operations"],
            "openToMentorship": True,
            "openToReferrals": True,
            "publicSpotlightOptIn": True,
            "mentorshipBio": "Happy to help UI IPE students and fresh 500L graduates with CV reviews, operations interviews, SIWES referrals, and supply chain planning.",
            "emailType": "personal",
            "secondaryEmailVerified": False,
            "notificationEmailPreference": "primary",
            "notificationChannelPreference": "both",
            "authProvider": "password",
            "isActive": True,
            "emailVerified": True,
            "hasCompletedOnboarding": True,
            "updatedAt": now,
        }

        await db["users"].update_one(
            {"email": DEMO_EMAIL},
            {"$set": doc, "$setOnInsert": {"createdAt": now}},
            upsert=True,
        )

        print(f"DEMO_ALUMNI_READY: {DEMO_EMAIL} (uid={fb_user.uid})")
    finally:
        await close_mongo_connection()


if __name__ == "__main__":
    asyncio.run(seed_demo_alumni())
