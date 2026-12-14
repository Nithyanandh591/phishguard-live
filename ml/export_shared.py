import glob, json, math, struct
from pathlib import Path
import mmh3, pandas as pd
from features import ROOT, features, host_of

def save(name, data):
    (ROOT / "shared" / name).write_text(json.dumps(data, indent=2), encoding="utf-8")

urls = list(pd.read_csv(ROOT / "shared/test_urls.csv").url)
names = json.loads((ROOT / "shared/feature_list.json").read_text())
names = names["features"] if isinstance(names, dict) else names
save("expected_features.json",
     {"contract_version": 1, "features": names, "urls": {u: features(u) for u in urls}})

hosts = set()
for f in glob.glob("data/raw/openphish_*.txt") + glob.glob("data/raw/phishing_db.txt"):
    for line in Path(f).read_text(encoding="utf-8", errors="ignore").splitlines():
        if line.strip() and (h := host_of(line)):
            hosts.add(h)
top = pd.read_csv("data/raw/tranco.csv", names=["rank", "domain"]).head(10_000)
hosts -= set(top.domain) | {"sites.google.com", "docs.google.com"}

n = len(hosts)
m = math.ceil(-n * math.log(0.001) / math.log(2) ** 2)
k = round(m / n * math.log(2))
bits = bytearray((m + 7) // 8)

def positions(h):
    a, b = mmh3.hash(h, 0, signed=False), mmh3.hash(h, 1, signed=False)
    return [(a + i * b) % m for i in range(k)]

for h in hosts:
    for pos in positions(h):
        bits[pos >> 3] |= 1 << (pos & 7)

Path("blocklist.bin").write_bytes(struct.pack("<4sBBHII", b"PGBF", 1, k, 0, m, n) + bits)
save("expected_bloom.json", {u: {
    "host": host_of(u),
    "contains": all(bits[p >> 3] & (1 << (p & 7)) for p in positions(host_of(u)))} for u in urls})
print(n, "hosts,", len(bits) // 1024, "KB")