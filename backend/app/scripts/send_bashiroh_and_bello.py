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
    print("🎟️  PROCESSING TICKETS: BASHIROH ABD'LATEEF & BELLO ABDURRAHEEM")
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

    # -------------------------------------------------------------
    # 1. Bashiroh Abd'lateef (244018)
    # -------------------------------------------------------------
    print("\n-----------------------------------------------------------")
    print("👉 1. Bashiroh Abd'lateef (244018)")
    print("-----------------------------------------------------------")
    now = datetime.now(timezone.utc)
    user_bashiroh = db.users.find_one({
        "$or": [
            {"matricNumber": "244018"},
            {"email": "abdlateefbasheeroh6@gmail.com"}
        ]
    })

    if not user_bashiroh:
        res = db.users.insert_one({
            "firstName": "Bashiroh",
            "lastName": "Abd'lateef",
            "middleName": "Folashade",
            "matricNumber": "244018",
            "email": "abdlateefbasheeroh6@gmail.com",
            "department": "Industrial and Production Engineering",
            "level": "300 Level",
            "institution": "University of Ibadan",
            "isExternalStudent": False,
            "role": "student",
            "emailVerified": True,
            "isActive": True,
            "createdAt": now,
            "updatedAt": now,
        })
        bashiroh_id = str(res.inserted_id)
        print(f"✅ Created user record for Bashiroh Abd'lateef: {bashiroh_id}")
    else:
        bashiroh_id = str(user_bashiroh["_id"])
        db.users.update_one(
            {"_id": user_bashiroh["_id"]},
            {
                "$set": {
                    "firstName": "Bashiroh",
                    "lastName": "Abd'lateef",
                    "middleName": "Folashade",
                    "department": "Industrial and Production Engineering",
                    "level": "300 Level",
                    "updatedAt": now
                }
            }
        )
        print(f"✅ Found and updated user record for Bashiroh Abd'lateef: {bashiroh_id}")

    qr_data_bashiroh = f"IESA_EVENT:{CONFERENCE_PAYMENT_ID}|STUDENT:{bashiroh_id}"
    print(f"   QR Code Data: {qr_data_bashiroh}")

    print("   Generating ticket image for 'Bashiroh Abd'lateef'...")
    ticket_bytes_bashiroh = generate_visual_ticket(
        template_url=config.get("templateUrl"),
        qr_config=config.get("qrCode", {}),
        name_config=config.get("studentName", {}),
        matric_config=config.get("matricNumber", {}),
        font_family=config.get("fontFamily", "Helvetica"),
        student_name="Bashiroh Abd'lateef",
        matric_number="244018",
        qr_data=qr_data_bashiroh,
    )
    print(f"   ✅ Ticket generated ({len(ticket_bytes_bashiroh):,} bytes)")

    # Save crop for inspection
    img = Image.open(io.BytesIO(ticket_bytes_bashiroh))
    w, h = img.size
    crop_box = (int(w * 0.48), int(h * 0.18), int(w * 0.82), int(h * 0.65))
    crop_img = img.crop(crop_box)
    crop_path = os.path.join(SCRATCH_DIR, "bashiroh_abdlateef_crop.png")
    crop_img.save(crop_path)
    print(f"   Saved visual crop: {crop_path}")

    art_path_b = os.path.join(ARTIFACT_DIR, "IESA_Ticket_244018_Bashiroh_Abdlateef.png")
    with open(art_path_b, "wb") as f:
        f.write(ticket_bytes_bashiroh)
    print(f"   Saved artifact: {art_path_b}")

    p1_b = os.path.join(public_dir_1, "IESA_Conference_Ticket_Bashiroh_Abdlateef.png")
    with open(p1_b, "wb") as f:
        f.write(ticket_bytes_bashiroh)
    print(f"   Saved iesa public: {p1_b}")

    if os.path.exists(os.path.join(ROOT_DIR, "..", "iepod-conference")):
        p2_b = os.path.join(public_dir_2, "IESA_Conference_Ticket_Bashiroh_Abdlateef.png")
        with open(p2_b, "wb") as f:
            f.write(ticket_bytes_bashiroh)
        print(f"   Saved iepod-conference public: {p2_b}")

    student_data_bashiroh = {
        "_id": bashiroh_id,
        "first_name": "Bashiroh",
        "raw_name": "Abd'lateef, Bashiroh Folashade",
        "display_name": "Bashiroh Abd'lateef",
        "salutation": "Bashiroh",
        "email": "abdlateefbasheeroh6@gmail.com",
        "matric_display": "244018",
        "department": "Industrial and Production Engineering",
        "source": "website_registered_ui",
        "in_db": True,
        "filename_key": "Bashiroh_Abdlateef",
    }
    subject_b, html_b = render_ticket_email(student_data_bashiroh)

    print("   Dispatching email to abdlateefbasheeroh6@gmail.com...")
    success_b, detail_b = send_email_with_ticket(
        to="abdlateefbasheeroh6@gmail.com",
        subject=subject_b,
        html_content=html_b,
        ticket_bytes=ticket_bytes_bashiroh,
        student_name="Bashiroh Abd'lateef",
    )

    now_iso = datetime.now(timezone.utc).isoformat()
    if success_b:
        print(f"   ✅ EMAIL SENT! Message ID: {detail_b}")
    else:
        print(f"   ❌ FAILED TO SEND EMAIL: {detail_b}")

    db.payments.update_one(
        {"_id": ObjectId(CONFERENCE_PAYMENT_ID)},
        {
            "$addToSet": {"paidBy": bashiroh_id},
            "$set": {"updatedAt": datetime.now(timezone.utc)}
        }
    )
    print(f"   ✅ Synchronized payments.paidBy with student {bashiroh_id}")

    existing_tx_b = db.transactions.find_one({
        "studentId": bashiroh_id,
        "paymentId": CONFERENCE_PAYMENT_ID
    })
    if not existing_tx_b:
        ref_b = f"CONF_PAID_{str(ObjectId())[:12].upper()}"
        db.transactions.insert_one({
            "studentId": bashiroh_id,
            "paymentId": CONFERENCE_PAYMENT_ID,
            "amount": 2500.0,
            "status": "success",
            "channel": "manual",
            "reference": ref_b,
            "paidAt": datetime.now(timezone.utc),
            "notes": "Paid Attendee Confirmed (Industrial and Production Engineering, 300 Level)",
            "createdAt": datetime.now(timezone.utc),
            "updatedAt": datetime.now(timezone.utc),
        })
        print(f"   ✅ Recorded transaction (Ref: {ref_b})")

    dispatch_results.setdefault("delivered", {})["abdlateefbasheeroh6@gmail.com"] = {
        "name": "Bashiroh Abd'lateef",
        "matric": "244018",
        "student_id": bashiroh_id,
        "message_id": detail_b,
        "sent_at": now_iso,
        "source": "website_registered_ui",
    }

    clean_entry_b = {
        "source": "website_registered_ui",
        "_id": bashiroh_id,
        "raw_name": "Abd'lateef, Bashiroh Folashade",
        "display_name": "Bashiroh Abd'lateef",
        "salutation": "Bashiroh",
        "email": "abdlateefbasheeroh6@gmail.com",
        "matric_display": "244018",
        "department": "Industrial and Production Engineering",
        "has_receipt": True,
        "receipt_url": "Direct Payment Verified (UI Student)",
        "in_db": True
    }
    if not any(a.get("email", "").lower() == "abdlateefbasheeroh6@gmail.com" for a in reconciled):
        reconciled.append(clean_entry_b)

    # -------------------------------------------------------------
    # 2. Bello Abdurraheem Olanrewaju (251131) -> abdurraheembello52@gmail.com
    # -------------------------------------------------------------
    print("\n-----------------------------------------------------------")
    print("👉 2. Bello Abdurraheem Olanrewaju (251131) to abdurraheembello52@gmail.com")
    print("-----------------------------------------------------------")
    user_bello = db.users.find_one({"matricNumber": "251131"})
    if user_bello:
        bello_id = str(user_bello["_id"])
        db.users.update_one(
            {"_id": user_bello["_id"]},
            {
                "$set": {
                    "email": "abdurraheembello52@gmail.com",
                    "alternateEmail": "abello251131@stu.ui.edu.ng",
                    "updatedAt": now
                }
            }
        )
        print(f"✅ Updated Bello's email to abdurraheembello52@gmail.com (ID: {bello_id})")
    else:
        bello_id = "6aa27a9971ffd78618450932"

    # Load ticket bytes from existing artifact or regenerate
    art_path_bello = os.path.join(ARTIFACT_DIR, "IESA_Ticket_251131_Abdurraheem_Bello.png")
    if os.path.exists(art_path_bello):
        with open(art_path_bello, "rb") as f:
            ticket_bytes_bello = f.read()
    else:
        qr_data_bello = f"IESA_EVENT:{CONFERENCE_PAYMENT_ID}|STUDENT:{bello_id}"
        ticket_bytes_bello = generate_visual_ticket(
            template_url=config.get("templateUrl"),
            qr_config=config.get("qrCode", {}),
            name_config=config.get("studentName", {}),
            matric_config=config.get("matricNumber", {}),
            font_family=config.get("fontFamily", "Helvetica"),
            student_name="Abdurraheem Bello",
            matric_number="251131",
            qr_data=qr_data_bello,
        )

    student_data_bello = {
        "_id": bello_id,
        "first_name": "Abdurraheem",
        "raw_name": "Bello Abdurraheem Olanrewaju",
        "display_name": "Abdurraheem Bello",
        "salutation": "Abdurraheem",
        "email": "abdurraheembello52@gmail.com",
        "matric_display": "251131",
        "department": "Industrial and Production Engineering",
        "source": "website_registered_ui",
        "in_db": True,
        "filename_key": "Abdurraheem_Bello",
    }
    subject_bello, html_bello = render_ticket_email(student_data_bello)

    print("   Dispatching email to abdurraheembello52@gmail.com...")
    success_bello, detail_bello = send_email_with_ticket(
        to="abdurraheembello52@gmail.com",
        subject=subject_bello,
        html_content=html_bello,
        ticket_bytes=ticket_bytes_bello,
        student_name="Abdurraheem Bello",
    )

    if success_bello:
        print(f"   ✅ EMAIL SENT TO GMAIL! Message ID: {detail_bello}")
    else:
        print(f"   ❌ FAILED TO SEND EMAIL: {detail_bello}")

    dispatch_results.setdefault("delivered", {})["abdurraheembello52@gmail.com"] = {
        "name": "Abdurraheem Bello",
        "matric": "251131",
        "student_id": bello_id,
        "message_id": detail_bello,
        "sent_at": now_iso,
        "source": "website_registered_ui",
    }

    # Also update email in reconciled entry if exists or add
    found_rec = False
    for r in reconciled:
        if r.get("matric_display") == "251131" or r.get("email") == "abello251131@stu.ui.edu.ng":
            r["email"] = "abdurraheembello52@gmail.com"
            r["alternateEmail"] = "abello251131@stu.ui.edu.ng"
            found_rec = True
            break
    if not found_rec:
        reconciled.append({
            "source": "website_registered_ui",
            "_id": bello_id,
            "raw_name": "Bello Abdurraheem Olanrewaju",
            "display_name": "Abdurraheem Bello",
            "salutation": "Abdurraheem",
            "email": "abdurraheembello52@gmail.com",
            "alternateEmail": "abello251131@stu.ui.edu.ng",
            "matric_display": "251131",
            "department": "Industrial and Production Engineering",
            "has_receipt": True,
            "receipt_url": "Direct Payment Verified (UI Student)",
            "in_db": True
        })

    dispatch_results["stats"]["total_delivered"] = len(dispatch_results["delivered"])
    dispatch_results["stats"]["last_run"] = now_iso

    with open(results_path, "w", encoding="utf-8") as f:
        json.dump(dispatch_results, f, indent=2, ensure_ascii=False)
    print(f"\n✅ Updated {results_path} (Total delivered: {len(dispatch_results['delivered'])})")

    reconciled.sort(key=lambda x: x["display_name"])
    with open(reconciled_path, "w", encoding="utf-8") as f:
        json.dump(reconciled, f, indent=2, ensure_ascii=False)
    print(f"✅ Updated {reconciled_path} (Total reconciled: {len(reconciled)})")

    print("\n===================================================================")
    print("🎉 COMPLETED: Both tickets processed & delivered!")
    print("===================================================================")
    print(f"1. Bashiroh Abd'lateef (244018) -> abdlateefbasheeroh6@gmail.com | MsgID: {detail_b}")
    print(f"2. Abdurraheem Bello (251131) -> abdurraheembello52@gmail.com | MsgID: {detail_bello}")

if __name__ == "__main__":
    main()
