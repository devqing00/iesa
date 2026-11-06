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

def main():
    print("===================================================================")
    print("🎟️  GENERATING & DISPATCHING TICKET: MATILUKO OLUWASEGUN (244056)")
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

    now = datetime.now(timezone.utc)
    email = "omatiluko244056@stu.ui.edu.ng"
    matric = "244056"
    raw_name = "Matiluko Oluwasegun Oluwatobiloba"
    display_name = "Oluwasegun Matiluko"
    salutation = "Oluwasegun"
    department = "Industrial and Production Engineering"
    level = "300 Level"

    # 1. Check or create in db.users
    user = db.users.find_one({
        "$or": [
            {"matricNumber": matric},
            {"email": email}
        ]
    })

    if not user:
        insert_doc = {
            "firstName": "Oluwasegun",
            "lastName": "Matiluko",
            "middleName": "Oluwatobiloba",
            "matricNumber": matric,
            "email": email,
            "department": department,
            "level": level,
            "institution": "University of Ibadan",
            "isExternalStudent": False,
            "role": "student",
            "emailVerified": True,
            "isActive": True,
            "createdAt": now,
            "updatedAt": now,
        }
        res = db.users.insert_one(insert_doc)
        student_id = str(res.inserted_id)
        print(f"✅ Created user in db.users: ID={student_id}")
    else:
        student_id = str(user["_id"])
        db.users.update_one(
            {"_id": user["_id"]},
            {
                "$set": {
                    "firstName": "Oluwasegun",
                    "lastName": "Matiluko",
                    "middleName": "Oluwatobiloba",
                    "department": department,
                    "level": level,
                    "updatedAt": now
                }
            }
        )
        print(f"✅ Updated existing user in db.users: ID={student_id}")

    # 2. Generate visual ticket
    qr_data = f"IESA_EVENT:{CONFERENCE_PAYMENT_ID}|STUDENT:{student_id}"
    print(f"QR Code Data: {qr_data}")

    print(f"Generating visual ticket for '{display_name}'...")
    ticket_bytes = generate_visual_ticket(
        template_url=config.get("templateUrl"),
        qr_config=config.get("qrCode", {}),
        name_config=config.get("studentName", {}),
        matric_config=config.get("matricNumber", {}),
        font_family=config.get("fontFamily", "Helvetica"),
        student_name=display_name,
        matric_number=matric,
        qr_data=qr_data,
    )
    print(f"✅ Ticket generated ({len(ticket_bytes):,} bytes)")

    # Save visual crop
    img = Image.open(io.BytesIO(ticket_bytes))
    w, h = img.size
    crop_box = (int(w * 0.48), int(h * 0.18), int(w * 0.82), int(h * 0.65))
    crop_img = img.crop(crop_box)
    crop_path = os.path.join(SCRATCH_DIR, "oluwasegun_matiluko_crop.png")
    crop_img.save(crop_path)
    print(f"Saved visual crop: {crop_path}")

    # 3. Save ticket to artifacts & public
    art_path = os.path.join(ARTIFACT_DIR, f"IESA_Ticket_{matric}_Oluwasegun_Matiluko.png")
    with open(art_path, "wb") as f:
        f.write(ticket_bytes)
    print(f"Saved artifact: {art_path}")

    p1 = os.path.join(public_dir_1, "IESA_Conference_Ticket_Oluwasegun_Matiluko.png")
    with open(p1, "wb") as f:
        f.write(ticket_bytes)
    print(f"Saved iesa public: {p1}")

    if os.path.exists(os.path.join(ROOT_DIR, "..", "iepod-conference")):
        p2 = os.path.join(public_dir_2, "IESA_Conference_Ticket_Oluwasegun_Matiluko.png")
        with open(p2, "wb") as f:
            f.write(ticket_bytes)
        print(f"Saved iepod-conference public: {p2}")

    # 4. Render email
    student_data = {
        "_id": student_id,
        "first_name": salutation,
        "raw_name": raw_name,
        "display_name": display_name,
        "salutation": salutation,
        "email": email,
        "matric_display": matric,
        "department": department,
        "source": "website_registered_ui",
        "in_db": True,
        "filename_key": "Oluwasegun_Matiluko",
    }
    subject, html = render_ticket_email(student_data)

    # 5. Dispatch email via Resend
    print(f"Dispatching email to {email}...")
    success, detail = send_email_with_ticket(
        to=email,
        subject=subject,
        html_content=html,
        ticket_bytes=ticket_bytes,
        student_name=display_name,
    )

    now_iso = datetime.now(timezone.utc).isoformat()
    if success:
        print(f"✅ EMAIL SENT SUCCESSFULLY! Message ID: {detail}")
    else:
        print(f"❌ FAILED TO SEND EMAIL: {detail}")
        return

    # 6. Synchronize payments.paidBy
    db.payments.update_one(
        {"_id": ObjectId(CONFERENCE_PAYMENT_ID)},
        {
            "$addToSet": {"paidBy": student_id},
            "$set": {"updatedAt": datetime.now(timezone.utc)}
        }
    )
    print(f"✅ Synchronized payments.paidBy with student {student_id}")

    # 7. Record transaction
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
            "notes": f"Paid Attendee Confirmed ({department}, {level})",
            "createdAt": datetime.now(timezone.utc),
            "updatedAt": datetime.now(timezone.utc),
        })
        print(f"✅ Recorded transaction (Ref: {ref})")
    else:
        print(f"ℹ️ Transaction already recorded: {existing_tx.get('reference')}")

    # 8. Update paid_tickets_dispatch_results.json
    dispatch_results.setdefault("delivered", {})[email] = {
        "name": display_name,
        "matric": matric,
        "student_id": student_id,
        "message_id": detail,
        "sent_at": now_iso,
        "source": "website_registered_ui",
    }
    dispatch_results["stats"]["total_delivered"] = len(dispatch_results["delivered"])
    dispatch_results["stats"]["last_run"] = now_iso

    with open(results_path, "w", encoding="utf-8") as f:
        json.dump(dispatch_results, f, indent=2, ensure_ascii=False)
    print(f"Updated {results_path} (Total delivered: {len(dispatch_results['delivered'])})")

    # 9. Update final_reconciled_paid_attendees.json
    clean_entry = {
        "source": "website_registered_ui",
        "_id": student_id,
        "raw_name": raw_name,
        "display_name": display_name,
        "salutation": salutation,
        "email": email,
        "matric_display": matric,
        "department": department,
        "has_receipt": True,
        "receipt_url": "Direct Payment Verified (UI Student)",
        "in_db": True
    }
    if not any(a.get("email", "").lower() == email.lower() for a in reconciled):
        reconciled.append(clean_entry)

    reconciled.sort(key=lambda x: x["display_name"])
    with open(reconciled_path, "w", encoding="utf-8") as f:
        json.dump(reconciled, f, indent=2, ensure_ascii=False)
    print(f"Updated {reconciled_path} (Total reconciled: {len(reconciled)})")

    print("\n===================================================================")
    print("🎉 SUCCESS: Matiluko Oluwasegun ticket generated and dispatched!")
    print(f"Message ID: {detail} | Student ID: {student_id}")
    print("===================================================================")

if __name__ == "__main__":
    main()
