import pandas as pd, requests
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit
import tldextract

class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.hrefs = []
    def handle_starttag(self, tag, attrs):
        href = dict(attrs).get("href")
        if tag == "a" and href:
            self.hrefs.append(href)

def crawl(domain):
    try:
        r = requests.get(f"https://{domain}", timeout=8)
        r.raise_for_status()
        p = Links()
        p.feed(r.text[:500_000])
        home = tldextract.extract(r.url).domain
        urls = {urljoin(r.url, h) for h in p.hrefs}
        same = [u for u in urls
                if urlsplit(u).scheme in ("http", "https")
                and tldextract.extract(u).domain == home]
        # prefer login-style pages, which cause false alarms
        same.sort(key=lambda u: not any(w in u.lower() for w in ("login", "signin", "account")))
        return [r.url] + same[:4]
    except Exception:
        return []

top = pd.read_csv("data/raw/tranco.csv", names=["rank", "domain"]).head(100_000)
domains = top.sample(5000, random_state=42).domain
with ThreadPoolExecutor(20) as pool:
    urls = [u for found in pool.map(crawl, domains) for u in found]
pd.Series(urls, name="url").to_csv("data/raw/legit.csv", index=False)
print(len(urls), "URLs saved")