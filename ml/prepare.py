import glob, pathlib
import pandas as pd, tldextract
from urllib.parse import urlsplit, urlunsplit
from sklearn.model_selection import GroupShuffleSplit

extract = tldextract.TLDExtract(include_psl_private_domains=True)

def clean(url):
    try:
        p = urlsplit(url.strip())
        if p.scheme.lower() not in ("http", "https") or not p.netloc:
            return None
        return urlunsplit((p.scheme.lower(), p.netloc.lower(), p.path or "/", p.query, ""))
    except ValueError:
        return None

def domain_of(url):
    e = extract(url)
    return f"{e.domain}.{e.suffix}" if e.suffix else e.domain

rows = []
for f in glob.glob("data/raw/openphish_*.txt") + glob.glob("data/raw/phishing_db.txt"):
    rows += [(u, 1) for u in pathlib.Path(f).read_text(encoding="utf-8", errors="ignore").splitlines()]
rows += [(u, 0) for u in pd.read_csv("data/raw/legit.csv").url]

df = pd.DataFrame(rows, columns=["url", "label"])
df["url"] = df.url.map(clean)
df = df.dropna()

# drop URLs that appear with both labels, then exact duplicates
df = df[df.groupby("url").label.transform("nunique") == 1].drop_duplicates("url")

# stop one domain from dominating
df["domain"] = df.url.map(domain_of)
df = df.sample(frac=1, random_state=42).groupby(["domain", "label"]).head(5)

# balance the classes
n = df.label.value_counts().min()
df = df.groupby("label").sample(n, random_state=42).reset_index(drop=True)

def split(data, size):
    s = GroupShuffleSplit(n_splits=1, test_size=size, random_state=42)
    a, b = next(s.split(data, groups=data.domain))
    return data.iloc[a], data.iloc[b]

train, rest = split(df, 0.30)
val, test = split(rest, 0.50)

for name, part in [("train", train), ("val", val), ("test", test)]:
    part.to_csv(f"data/processed/{name}.csv", index=False)
    print(name, len(part), part.label.mean().round(2))

assert not set(train.domain) & set(test.domain)
assert not set(train.domain) & set(val.domain)
assert not set(val.domain) & set(test.domain)