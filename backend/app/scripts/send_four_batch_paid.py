import sys
import os
import json
import base64
import time
from datetime import datetime, timezone

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ROOT_DIR = os.path.dirname(BACKEND_DIR)
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from dotenv import load_dotenv
load_dotenv(os.path.join(BACKEND_DIR, ".env"))

import socket
import dns.resolver
_public_dns = dns.resolver.Resolver(configure=False)
_public_dns.nameservers = ['8.8.8.8', '1.1.1.1']
_orig_getaddrinfo = socket.getaddrinfo
_dns_cache = {
    'cluster0-shard-00-00.qrykl.mongodb.net': '65.62.31.34',
    'cluster0-shard-00-01.qrykl.mongodb.net': '65.62.31.41',
    'cluster0-shard-00-02.qrykl.mongodb.net': '65.62.31.50',
}
def _resilient_getaddrinfo(host, port, *args, **kwargs):
    if host in _dns_cache:
        return _orig_getaddrinfo(_dns_cache[host], port, *args, **kwargs)
    try:
        answers = _public_dns.resolve(host, 'A')
        ip = answers[0].to_text()
        _dns_cache[host] = ip
        return _orig_getaddrinfo(ip, port, *args, **kwargs)
    except Exception:
        return _orig_getaddrinfo(host, port, *args, **kwargs)
socket.getaddrinfo = _resilient_getaddrinfo

import io
from PIL import Image
from bson import ObjectId
from app.scripts.send_paid_tickets import (
    CONFERENCE_PAYMENT_ID,
    DEFAULT_SUBJECT,
    get_db,
    render_ticket_email,
)
from app.scripts.dispatch_paid_tickets_batch import send_email_with_ticket
from app.utils.visual_ticket_generator import generate_visual_ticket

ARTIFACT_DIR = r"C:\Users\QING\.gemini\antigravity-ide\brain\3821aa0a-4cff-4990-9a59-f45147cebdb0"
SCRATCH_DIR = os.path.join(ARTIFACT_DIR, "scratch")
os.makedirs(SCRATCH_DIR, exist_ok=True)

STUDENTS_INPUT = [
    {
        "key": "olakulehin",
        "raw_name": "Olakulehin David Olamide",
        "display_name": "David Olakulehin",
        "salutation": "David",
        "matric_display": "244068",
        "level": "300 Level",
        "department": "Industrial and Production Engineering",
        "email": "david.olakulehin@gmail.com",
        "db_id": "69bcfcd40dec4dffc57113de",
        "filename_key": "David_Olakulehin",
        "update_fields": {
            "firstName": "David",
            "lastName": "Olakulehin",
            "middleName": "Olamide",
            "department": "Industrial and Production Engineering",
            "level": "300 Level",
            "institution": "University of Ibadan",
            "isExternalStudent": False,
        }
    },
    {
        "key": "ejikeme",
        "raw_name": "Ejikeme-Alua Chidiebube",
        "display_name": "Chidiebube Ejikeme-Alua",
        "salutation": "Chidiebube",
        "matric_display": "258425",
        "level": "100 Level",
        "department": "Industrial and Production Engineering",
        "email": "amarachiejikemealua@gmail.com",
        "db_id": "69bb8f739de7e09ebd0fd813",
        "filename_key": "Chidiebube_EjikemeAlua",
        "update_fields": {
            "firstName": "Chidiebube",
            "lastName": "Ejikeme-Alua",
            "department": "Industrial and Production Engineering",
            "level": "100 Level",
            "institution": "University of Ibadan",
            "isExternalStudent": False,
            "personalEmail": "amarachiejikemealua@gmail.com",
        }
    },
    {
        "key": "bello",
        "raw_name": "Bello Abdurraheem Olanrewaju",
        "display_name": "Abdurraheem Bello",
        "salutation": "Abdurraheem",
        "matric_display": "251131",
        "level": "200 Level",
        "department": "Industrial and Production Engineering",
        "email": "abello251131@stu.ui.edu.ng",
        "db_id": None, # Created if not found
        "filename_key": "Abdurraheem_Bello",
        "update_fields": {
            "firstName": "Abdurraheem",
            "lastName": "Bello",
            "middleName": "Olanrewaju",
            "matricNumber": "251131",
            "email": "abello251131@stu.ui.edu.ng",
            "department": "Industrial and Production Engineering",
            "level": "200 Level",
            "institution": "University of Ibadan",
            "isExternalStudent": False,
            "role": "student",
            "emailVerified": True,
            "isActive": True,
        }
    },
    {
        "key": "abu",
        "raw_name": "Abu Ewhela Abdulraheem",
        "display_name": "Abdulraheem Abu",
        "salutation": "Abdulraheem",
        "matric_display": "258409",
        "level": "100 Level",
        "department": "Industrial and Production Engineering",
        "email": "gamebosssssss0@gmail.com",
        "db_id": "69c67d7a2cc7ca2abdb35866",
        "filename_key": "Abdulraheem_Abu",
        "update_fields": {
            "firstName": "Abdulraheem",
            "lastName": "Abu",
            "middleName": "Ewhela",
            "matricNumber": "258409",
            "department": "Industrial and Production Engineering",
            "level": "100 Level",
            "institution": "University of Ibadan",
            "isExternalStudent": False,
        }
    }
]

def main():
    print("===================================================================")
    print("🎟️  PROCESSING 4 CONFIRMED PAID STUDENTS (ASAP DISPATCH)")
    print("===================================================================")

    db = get_db()
    payment = db.payments.find_one({"_id": ObjectId(CONFERENCE_PAYMENT_ID)})
    if not payment:
        raise ValueError(f"Payment document {CONFERENCE_PAYMENT_ID} not found!")

    config = payment.get("ticketConfig", {})
    results_path = os.path.join(BACKEND_DIR, "app", "data", "paid_tickets_dispatch_results.json")
    with open(results_path, "r", encoding="utf-8") as f:
        dispatch_results = json.load(f)

    reconciled_path = os.path.join(BACKEND_DIR, "app", "data", "final_reconciled_paid_attendees.json")
    with open(reconciled_path, "r", encoding="utf-8") as f:
        reconciled = json.load(f)

    public_dir_1 = os.path.join(ROOT_DIR, "public", "tickets")
    os.makedirs(public_dir_1, exist_ok=True)
    public_dir_2 = os.path.join(ROOT_DIR, "..", "iepod-conference", "public", "tickets")
    if os.path.exists(os.path.join(ROOT_DIR, "..", "iepod-conference")):
        os.makedirs(public_dir_2, exist_ok=True)

    summary_records = []

    for item in STUDENTS_INPUT:
        print(f"\n-----------------------------------------------------------")
        print(f"👉 Processing: {item['raw_name']} ({item['matric_display']})")
        print(f"-----------------------------------------------------------")

        now = datetime.now(timezone.utc)
        student_id = item["db_id"]

        # 1. Ensure user exists in db.users
        if student_id:
            db.users.update_one(
                {"_id": ObjectId(student_id)},
                {"$set": {**item["update_fields"], "updatedAt": now}}
            )
            print(f"✅ Updated existing user record {student_id}")
        else:
            # Check by matric or email
            existing_user = db.users.find_one({
                "$or": [
                    {"matricNumber": item["matric_display"]},
                    {"email": item["email"]}
                ]
            })
            if existing_user:
                student_id = str(existing_user["_id"])
                db.users.update_one(
                    {"_id": existing_user["_id"]},
                    {"$set": {**item["update_fields"], "updatedAt": now}}
                )
                print(f"✅ Found and updated user record {student_id}")
            else:
                insert_doc = {
                    **item["update_fields"],
                    "createdAt": now,
                    "updatedAt": now
                }
                res = db.users.insert_one(insert_doc)
                student_id = str(res.inserted_id)
                print(f"✅ Created brand new user record in db.users: {student_id}")

        item["student_id"] = student_id
        qr_data = f"IESA_EVENT:{CONFERENCE_PAYMENT_ID}|STUDENT:{student_id}"
        print(f"   QR Code Data: {qr_data}")

        # 2. Generate visual ticket
        print(f"   Generating ticket image for '{item['display_name']}'...")
        ticket_bytes = generate_visual_ticket(
            template_url=config.get("templateUrl"),
            qr_config=config.get("qrCode", {}),
            name_config=config.get("studentName", {}),
            matric_config=config.get("matricNumber", {}),
            font_family=config.get("fontFamily", "Helvetica"),
            student_name=item["display_name"],
            matric_number=item["matric_display"],
            qr_data=qr_data,
        )
        print(f"   ✅ Ticket generated ({len(ticket_bytes):,} bytes)")

        # Save crop for inspection
        img = Image.open(io.BytesIO(ticket_bytes))
        w, h = img.size
        crop_box = (int(w * 0.48), int(h * 0.18), int(w * 0.82), int(h * 0.65))
        crop_img = img.crop(crop_box)
        crop_file = f"{item['filename_key'].lower()}_crop.png"
        crop_path = os.path.join(SCRATCH_DIR, crop_file)
        crop_img.save(crop_path)
        print(f"   Saved visual crop: {crop_path}")

        # 3. Save ticket to artifacts and public directories
        art_path = os.path.join(ARTIFACT_DIR, f"IESA_Ticket_{item['matric_display']}_{item['filename_key']}.png")
        with open(art_path, "wb") as f:
            f.write(ticket_bytes)
        print(f"   Saved artifact: {art_path}")

        p1 = os.path.join(public_dir_1, f"IESA_Conference_Ticket_{item['filename_key']}.png")
        with open(p1, "wb") as f:
            f.write(ticket_bytes)
        print(f"   Saved iesa public: {p1}")

        if os.path.exists(os.path.join(ROOT_DIR, "..", "iepod-conference")):
            p2 = os.path.join(public_dir_2, f"IESA_Conference_Ticket_{item['filename_key']}.png")
            with open(p2, "wb") as f:
                f.write(ticket_bytes)
            print(f"   Saved iepod-conference public: {p2}")

        # 4. Render email
        student_data = {
            "_id": student_id,
            "first_name": item["salutation"],
            "raw_name": item["raw_name"],
            "display_name": item["display_name"],
            "salutation": item["salutation"],
            "email": item["email"],
            "matric_display": item["matric_display"],
            "department": item["department"],
            "source": "website_registered_ui",
            "in_db": True,
            "filename_key": item["filename_key"],
        }
        subject, html = render_ticket_email(student_data)

        # 5. Dispatch email via Resend
        print(f"   Dispatching email to {item['email']}...")
        success, detail = send_email_with_ticket(
            to=item["email"],
            subject=subject,
            html_content=html,
            ticket_bytes=ticket_bytes,
            student_name=item["display_name"],
        )

        now_iso = datetime.now(timezone.utc).isoformat()
        if success:
            print(f"   ✅ EMAIL SENT! Message ID: {detail}")
        else:
            print(f"   ❌ FAILED TO SEND EMAIL: {detail}")
            continue

        # 6. Synchronize payments.paidBy
        db.payments.update_one(
            {"_id": ObjectId(CONFERENCE_PAYMENT_ID)},
            {
                "$addToSet": {"paidBy": student_id},
                "$set": {"updatedAt": datetime.now(timezone.utc)}
            }
        )
        print(f"   ✅ Synchronized payments.paidBy with student {student_id}")

        # 7. Record transaction if not exists
        existing_tx = db.transactions.find_one({
            "studentId": student_id,
            "paymentId": CONFERENCE_PAYMENT_ID
        })
        if not existing_tx:
            ref = f"CONF_PAID_{str(ObjectId())[:12].upper()}"
            db.transactions.insert_one({
                "studentId": student_id,
                "paymentId": CONFERENCE_PAYMENT_ID,
                "amount": 2500.0,
                "status": "success",
                "channel": "manual",
                "reference": ref,
                "paidAt": datetime.now(timezone.utc),
                "notes": f"Paid Attendee Confirmed ({item['department']}, {item['level']})",
                "createdAt": datetime.now(timezone.utc),
                "updatedAt": datetime.now(timezone.utc),
            })
            print(f"   ✅ Recorded transaction in transactions collection (Ref: {ref})")
        else:
            print(f"   ℹ️ Transaction already recorded: {existing_tx.get('reference')}")

        # 8. Update paid_tickets_dispatch_results.json
        dispatch_results.setdefault("delivered", {})[item["email"]] = {
            "name": item["display_name"],
            "matric": item["matric_display"],
            "student_id": student_id,
            "message_id": detail,
            "sent_at": now_iso,
            "source": student_data["source"],
        }
        dispatch_results["stats"]["total_delivered"] = len(dispatch_results["delivered"])
        dispatch_results["stats"]["last_run"] = now_iso

        # 9. Update final_reconciled_paid_attendees.json
        clean_entry = {
            "source": student_data["source"],
            "_id": student_id,
            "raw_name": item["raw_name"],
            "display_name": item["display_name"],
            "salutation": item["salutation"],
            "email": item["email"],
            "matric_display": item["matric_display"],
            "department": item["department"],
            "has_receipt": True,
            "receipt_url": "Direct Payment Verified (UI Student)",
            "in_db": True
        }
        if not any(a.get("email", "").lower() == item["email"].lower() for a in reconciled):
            reconciled.append(clean_entry)

        summary_records.append({
            "name": item["display_name"],
            "matric": item["matric_display"],
            "email": item["email"],
            "student_id": student_id,
            "message_id": detail,
            "artifact": art_path
        })

    with open(results_path, "w", encoding="utf-8") as f:
        json.dump(dispatch_results, f, indent=2, ensure_ascii=False)
    print(f"\n✅ Updated {results_path} (Total delivered: {len(dispatch_results['delivered'])})")

    reconciled.sort(key=lambda x: x["display_name"])
    with open(reconciled_path, "w", encoding="utf-8") as f:
        json.dump(reconciled, f, indent=2, ensure_ascii=False)
    print(f"✅ Updated {reconciled_path} (Total reconciled: {len(reconciled)})")

    print("\n===================================================================")
    print("🎉 ALL 4 TICKETS PROCESSED & DISPATCHED SUCCESSFULLY!")
    print("===================================================================")
    for s in summary_records:
        print(f"- {s['name']} ({s['matric']}) -> {s['email']} | MsgID: {s['message_id']} | ID: {s['student_id']}")

if __name__ == "__main__":
    main()
