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
    matrics = ["244068", "258425", "251131", "258409"]
    emails = ["amarachiejikemealua@gmail.com", "gamebosssssss0@gmail.com"]

    print("--- SEARCHING DB USERS ---")
    query = {"$or": [
        {"matricNumber": {"$in": matrics}},
        {"email": {"$in": emails}},
        {"lastName": {"$regex": "Olakulehin|Ejikeme|Abdurraheem|Abdulraheem|Abu|Bello", "$options": "i"}}
    ]}
    for u in db.users.find(query):
        print(f"DB User: ID={u.get('_id')} | Matric={u.get('matricNumber')} | Name={u.get('firstName')} {u.get('lastName')} | Email={u.get('email')} | Dept={u.get('department')}")

    csv_path = os.path.join(BACKEND_DIR, "app", "data", "conference_form_responses.csv")
    if os.path.exists(csv_path):
        print("\n--- SEARCHING CSV RESPONSES ---")
        with open(csv_path, "r", encoding="utf-8", errors="replace") as f:
            reader = csv.DictReader(f)
            for i, row in enumerate(reader, 1):
                txt = " ".join(row.values()).lower()
                for m in matrics + ["olakulehin", "ejikeme", "abdurraheem", "ewhela"]:
                    if m.lower() in txt:
                        print(f"CSV Row {i} match for {m}:")
                        for k, v in row.items():
                            if v:
                                print(f"  {k}: {v}")
                        break

if __name__ == "__main__":
    main()
