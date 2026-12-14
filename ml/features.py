import ipaddress, json, math, re
from collections import Counter
from pathlib import Path
import tldextract
from ada_url import URL

ROOT = Path(__file__).resolve().parent.parent
load = lambda n: json.loads((ROOT / "shared/lists" / n).read_text(encoding="utf-8"))
TLDS, BRANDS, KEYWORDS = load("suspicious_tlds.json"), load("brands.json"), load("keywords.json")
extract = tldextract.TLDExtract(suffix_list_urls=(), include_psl_private_domains=False)

def parse(url):
    s = str(url).strip()
    if not re.match(r"^[a-z][a-z0-9+.-]*://", s, re.I):
        s = "http://" + s
    m = re.match(r"^(https?)://([^/?\\]*)([^?]*)(\?.*)?$", s.split("#")[0], re.I)
    if not m:
        return None
    scheme, auth, path, query = m.groups()
    try:
        u = URL(f"{scheme.lower()}://{auth}/")  # host and port only
    except ValueError:
        return None
    return u, auth, path or "/", query or ""

def canonicalize(url):
    p = parse(url)
    return None if p is None else p[0].href[:-1] + p[2] + p[3]

def host_of(url):
    p = parse(url)
    return None if p is None else p[0].hostname.removeprefix("www.")

def features(url):
    p = parse(url)
    if p is None:
        return None
    u, auth, path, query = p
    original, query = str(url).strip(), query.lstrip("?")
    host = host_of(url)
    try:
        ipaddress.ip_address(host.strip("[]"))
        is_ip = True
    except ValueError:
        is_ip = False
    e = extract(host)
    reg = f"{e.domain}.{e.suffix}" if e.suffix else host
    n = max(len(host), 1)
    text = (host + path).lower()
    return [
        len(canonicalize(url)), len(host), len(path), len(query),
        host.count("."), host.count("-"),
        sum(c.isdigit() for c in host) / n,
        0 if is_ip or not e.subdomain else len(e.subdomain.split(".")),
        int(is_ip), int("@" in auth), int(u.protocol == "https:"),
        int(any(x.startswith("xn--") for x in host.split("."))),
        -sum(c / n * math.log2(c / n) for c in Counter(host).values()),
        int(not is_ip and host.split(".")[-1] in TLDS),
        int(any(b in host and reg not in d for b, d in BRANDS.items())),
        sum(k in text for k in set(KEYWORDS)),
        len([x for x in path.split("/") if x]),
        len([x for x in query.split("&") if "=" in x]),
        int(bool(u.port)),
        len(re.findall(r"%[0-9a-fA-F]{2}", original)),
    ]