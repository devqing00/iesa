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
    print("🎟️  PROCESSING TICKET FOR OLASUNKANMI JOSEPH (251151)")
    print("===================================================================")

    db = get_db()
    student_id = "69bd08698d82d8f5fda6f485"
    now = datetime.now(timezone.utc)

    # 1. Update user record in db.users
    db.users.update_one(
        {"_id": ObjectId(student_id)},
        {
            "$set": {
                "firstName": "Joseph",
                "lastName": "Olasunkanmi",
                "middleName": "Iyanuoluwa",
                "matricNumber": "251151",
                "personalEmail": "joseph.creativedesigns@gmail.com",
                "department": "Industrial and Production Engineering",
                "level": "200 Level",
                "currentLevel": "200L",
                "institution": "University of Ibadan",
                "isExternalStudent": False,
                "updatedAt": now
            }
        }
    )
    print("✅ Updated user record in db.users (Joseph Olasunkanmi, Matric: 251151, Dept: IPE)")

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

    student_data = {
        "_id": student_id,
        "first_name": "Joseph",
        "raw_name": "Olasunkanmi Joseph Iyanuoluwa",
        "display_name": "Joseph Olasunkanmi",
        "salutation": "Joseph",
        "email": "joseph.creativedesigns@gmail.com",
        "alternateEmail": "jolasunkanmi251151@stu.ui.edu.ng",
        "matric_display": "251151",
        "department": "Industrial and Production Engineering",
        "source": "website_registered_ui",
        "in_db": True,
        "filename_key": "Joseph_Olasunkanmi"
    }

    qr_data = f"IESA_EVENT:{CONFERENCE_PAYMENT_ID}|STUDENT:{student_id}"
    print(f"QR Payload: {qr_data}")

    # 2. Generate visual ticket
    print("Generating visual ticket...")
    ticket_bytes = generate_visual_ticket(
        template_url=config.get("templateUrl"),
        qr_config=config.get("qrCode", {}),
        name_config=config.get("studentName", {}),
        matric_config=config.get("matricNumber", {}),
        font_family=config.get("fontFamily", "Helvetica"),
        student_name=student_data["display_name"],
        matric_number=student_data["matric_display"],
        qr_data=qr_data,
    )
    print(f"✅ Generated ticket ({len(ticket_bytes):,} bytes)")

    # Save visual crop
    img = Image.open(io.BytesIO(ticket_bytes))
    w, h = img.size
    crop_box = (int(w * 0.48), int(h * 0.18), int(w * 0.82), int(h * 0.65))
    crop_img = img.crop(crop_box)
    crop_path = os.path.join(SCRATCH_DIR, "joseph_olasunkanmi_crop.png")
    crop_img.save(crop_path)
    print(f"Saved crop for inspection: {crop_path}")

    # 3. Save full ticket in artifacts and public directories
    art_path = os.path.join(ARTIFACT_DIR, f"IESA_Ticket_{student_data['matric_display']}_{student_data['filename_key']}.png")
    with open(art_path, "wb") as f:
        f.write(ticket_bytes)
    print(f"Saved artifact: {art_path}")

    p1 = os.path.join(public_dir_1, f"IESA_Conference_Ticket_{student_data['filename_key']}.png")
    with open(p1, "wb") as f:
        f.write(ticket_bytes)
    print(f"Saved iesa public: {p1}")

    if os.path.exists(os.path.join(ROOT_DIR, "..", "iepod-conference")):
        p2 = os.path.join(public_dir_2, f"IESA_Conference_Ticket_{student_data['filename_key']}.png")
        with open(p2, "wb") as f:
            f.write(ticket_bytes)
        print(f"Saved iepod-conference public: {p2}")

    # 4. Render email
    subject, html = render_ticket_email(student_data)

    # 5. Send email via Resend
    print(f"Dispatching email to {student_data['email']}...")
    success, detail = send_email_with_ticket(
        to=student_data["email"],
        subject=subject,
        html_content=html,
        ticket_bytes=ticket_bytes,
        student_name=student_data["display_name"],
    )

    now_iso = datetime.now(timezone.utc).isoformat()
    if success:
        print(f"✅ EMAIL SENT SUCCESSFULLY! Message ID: {detail}")
    else:
        print(f"❌ FAILED TO SEND EMAIL: {detail}")
        return

    # 6. Add student ID to MongoDB paidBy in payments collection
    db.payments.update_one(
        {"_id": ObjectId(CONFERENCE_PAYMENT_ID)},
        {
            "$addToSet": {"paidBy": student_id},
            "$set": {"updatedAt": datetime.now(timezone.utc)}
        }
    )
    print(f"✅ Added {student_id} to payments.paidBy")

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
            "notes": "Paid Attendee Confirmed (Industrial and Production Engineering, 200 Level)",
            "createdAt": datetime.now(timezone.utc),
            "updatedAt": datetime.now(timezone.utc),
        })
        print(f"✅ Recorded transaction in transactions collection (Ref: {ref})")
    else:
        print(f"ℹ️ Transaction already recorded: {existing_tx.get('reference')}")

    # 8. Update paid_tickets_dispatch_results.json
    dispatch_results.setdefault("delivered", {})[student_data["email"]] = {
        "name": student_data["display_name"],
        "matric": student_data["matric_display"],
        "student_id": student_id,
        "message_id": detail,
        "sent_at": now_iso,
        "source": student_data["source"],
    }
    dispatch_results["stats"]["total_delivered"] = len(dispatch_results["delivered"])
    dispatch_results["stats"]["last_run"] = now_iso

    with open(results_path, "w", encoding="utf-8") as f:
        json.dump(dispatch_results, f, indent=2, ensure_ascii=False)
    print(f"Updated {results_path} (Total delivered: {len(dispatch_results['delivered'])})")

    # 9. Update final_reconciled_paid_attendees.json
    clean_entry = {
        "source": student_data["source"],
        "_id": student_id,
        "raw_name": student_data["raw_name"],
        "display_name": student_data["display_name"],
        "salutation": student_data["salutation"],
        "email": student_data["email"],
        "alternateEmail": student_data["alternateEmail"],
        "matric_display": student_data["matric_display"],
        "department": student_data["department"],
        "has_receipt": True,
        "receipt_url": "Direct Payment Verified (UI Student)",
        "in_db": student_data["in_db"]
    }
    if not any(a.get("email", "").lower() == student_data["email"].lower() for a in reconciled):
        reconciled.append(clean_entry)

    reconciled.sort(key=lambda x: x["display_name"])
    with open(reconciled_path, "w", encoding="utf-8") as f:
        json.dump(reconciled, f, indent=2, ensure_ascii=False)
    print(f"Updated {reconciled_path} (Total reconciled: {len(reconciled)})")

    print("\n===================================================================")
    print("🎉 COMPLETED: Ticket generated, dispatched & recorded for Joseph!")
    print(f"MsgID: {detail} | ID: {student_id}")
    print("===================================================================")

if __name__ == "__main__":
    main()
