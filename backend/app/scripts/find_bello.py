import sys
import os
import json
import csv

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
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

from app.scripts.send_paid_tickets import get_db

def main():
    db = get_db()
    print("--- SEARCHING 251131 IN USERS ---")
    for u in db.users.find({"matricNumber": "251131"}):
        print("Found by matric:", u)

    print("\n--- ALL BELLOS ---")
    for u in db.users.find({"lastName": {"$regex": "Bello", "$options": "i"}}):
        print("Bello:", u.get("_id"), u.get("matricNumber"), u.get("firstName"), u.get("lastName"), u.get("email"))

    print("\n--- ALL ABDURRAHEEMS ---")
    for u in db.users.find({"firstName": {"$regex": "Abdurraheem|Abdulraheem", "$options": "i"}}):
        print("Abdurraheem:", u.get("_id"), u.get("matricNumber"), u.get("firstName"), u.get("lastName"), u.get("email"))

    print("\n--- ALL OLANREWAJUS ---")
    for u in db.users.find({"$or": [
        {"firstName": {"$regex": "Olanrewaju", "$options": "i"}},
        {"lastName": {"$regex": "Olanrewaju", "$options": "i"}},
        {"middleName": {"$regex": "Olanrewaju", "$options": "i"}}
    ]}):
        print("Olanrewaju:", u.get("_id"), u.get("matricNumber"), u.get("firstName"), u.get("lastName"), u.get("email"))

    csv_path = os.path.join(BACKEND_DIR, "app", "data", "conference_form_responses.csv")
    if os.path.exists(csv_path):
        print("\n--- CSV SEARCH FOR 251131 / BELLO / ABDURRAHEEM ---")
        with open(csv_path, "r", encoding="utf-8", errors="replace") as f:
            reader = csv.DictReader(f)
            for i, row in enumerate(reader, 1):
                txt = " ".join(row.values()).lower()
                if "251131" in txt or "abdurraheem" in txt or ("bello" in txt and "olanrewaju" in txt):
                    print(f"Row {i}:", dict(row))

if __name__ == "__main__":
    main()
