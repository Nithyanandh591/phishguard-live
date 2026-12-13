import json
from pathlib import Path

out = Path(__file__).resolve().parent.parent / "shared" / "lists"
out.mkdir(parents=True, exist_ok=True)
lists = {
    "suspicious_tlds.json": ["top", "xyz", "tk", "ml", "ga", "cf", "gq", "icu", "click", "buzz", "cyou"],
    "keywords.json": ["login", "signin", "verify", "secure", "account", "update", "kyc", "otp", "reward", "refund"],
    "brands.json": {
        "sbi": ["sbi.co.in", "onlinesbi.sbi", "sbi.bank.in"],
        "hdfc": ["hdfcbank.com", "hdfc.bank.in"],
        "icici": ["icicibank.com", "icici.bank.in"],
        "paytm": ["paytm.com"], "phonepe": ["phonepe.com"], "paypal": ["paypal.com"],
        "google": ["google.com", "google.co.in"], "microsoft": ["microsoft.com"],
        "amazon": ["amazon.com", "amazon.in"], "indiapost": ["indiapost.gov.in"],
    },
}
for name, data in lists.items():
    (out / name).write_text(json.dumps(data, indent=2), encoding="utf-8")