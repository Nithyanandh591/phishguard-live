import datetime, pathlib, requests

r = requests.get("https://openphish.com/feed.txt", timeout=30)
r.raise_for_status()
today = datetime.date.today().isoformat()
pathlib.Path(f"data/raw/openphish_{today}.txt").write_text(r.text, encoding="utf-8")
print(len(r.text.splitlines()), "URLs saved")