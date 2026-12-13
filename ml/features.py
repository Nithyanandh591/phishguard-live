import ipaddress, json, math, re
from collections import Counter
from pathlib import Path
import tldextract
from ada_url import URL

LISTS = Path(__file__).resolve().parent.parent / "shared" / "lists"
load = lambda n: json.loads((LISTS / n).read_text(encoding="utf-8"))
TLDS, BRANDS, KEYWORDS = load("suspicious_tlds.json"), load("brands.json"), load("keywords.json")
extract = tldextract.TLDExtract(suffix_list_urls=(), include_psl_private_domains=True)

def canonicalize(url):
    url = str(url).strip()
    if not re.match(r"^[a-z][a-z0-9+.-]*://", url, re.I):
        url = "http://" + url
    try:
        u = URL(url)
    except ValueError:
        return None
    if u.protocol not in ("http:", "https:"):
        return None
    u.hash = ""
    return u.href

def features(url):
    href = canonicalize(url)
    if href is None:
        return None
    u = URL(href)
    host = u.hostname.removeprefix("www.")
    path, query = u.pathname, u.search.lstrip("?")
    try:
        ipaddress.ip_address(host.strip("[]"))
        is_ip = True
    except ValueError:
        is_ip = False
    e = extract(host)
    registrable = host if is_ip or not e.suffix else f"{e.domain}.{e.suffix}"
    depth = 0 if is_ip or not e.subdomain else len(e.subdomain.split("."))
    n = max(len(host), 1)
    entropy = -sum(c / n * math.log2(c / n) for c in Counter(host).values())
    brand = any(b in host and registrable not in d for b, d in BRANDS.items())
    text = (host + path).lower()
    return [
        len(href), len(host), len(path), len(query),
        host.count("."), host.count("-"),
        sum(c.isdigit() for c in host) / n,
        depth, int(is_ip),
        int(bool(u.username or u.password)),
        int(u.protocol == "https:"),
        int(any(p.startswith("xn--") for p in host.split("."))),
        entropy,
        int(not is_ip and host.split(".")[-1] in TLDS),
        int(brand),
        sum(k in text for k in KEYWORDS),
        len([s for s in path.split("/") if s]),
        len([p for p in query.split("&") if "=" in p]),
        int(bool(u.port)),
        len(re.findall(r"%[0-9a-fA-F]{2}", href)),
    ]