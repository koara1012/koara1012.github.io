"""接続テスト：GitHub Actions から d-deltanet が開けるかと、ページの作りを調べる。
標準ライブラリだけで動く。結果は juggler/probe-out/ に保存する。"""
import json, os, re, sys, time, urllib.request, urllib.error
from html import unescape
from urllib.parse import urljoin, urlparse

START = "https://www.d-deltanet.com/pc/D0301.do?pmc=22021021&clc=03&pan=1&urt=2000"
OUT = os.path.join(os.path.dirname(__file__), "probe-out")
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0 Safari/537.36")
# たどるリンクの文字（機種→メニュー→データ表→前日などのタブ）
FOLLOW = [r"マイジャグラー", r"累計ゲーム", r"大当り一覧", r"BB回数$", r"RB回数$",
          r"前日", r"2日前", r"3日前", r"&gt;&gt;|>>", r"データ\s*2"]
MAX_PAGES = 20

os.makedirs(OUT, exist_ok=True)
log = []

def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "ja"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, r.geturl(), r.read(), dict(r.headers)
    except urllib.error.HTTPError as e:
        return e.code, url, e.read(), dict(e.headers)
    except Exception as e:
        return None, url, repr(e).encode(), {}

def decode(b):
    m = re.search(rb'charset=["\']?([\w-]+)', b[:3000])
    enc = m.group(1).decode() if m else "utf-8"
    for e in (enc, "cp932", "utf-8"):
        try:
            return b.decode(e)
        except Exception:
            pass
    return b.decode("utf-8", "replace")

queue, seen = [(START, "START", 0)], set()
while queue and len(log) < MAX_PAGES:
    url, label, depth = queue.pop(0)
    if url in seen:
        continue
    seen.add(url)
    status, final, body, headers = fetch(url)
    text = decode(body) if status else body.decode("utf-8", "replace")
    n = len(log)
    with open(os.path.join(OUT, f"{n:02d}.html"), "w", encoding="utf-8") as f:
        f.write(text)
    log.append({"n": n, "label": label, "depth": depth, "url": url, "final": final,
                "status": status, "bytes": len(body),
                "server": headers.get("Server"), "ctype": headers.get("Content-Type")})
    print(n, status, len(body), label, url, flush=True)
    if status != 200 or depth >= 3:
        time.sleep(1.5)
        continue
    for href, inner in re.findall(r'<a[^>]+href=["\']([^"\']+)["\'][^>]*>(.*?)</a>', text, re.S):
        t = unescape(re.sub(r"<[^>]+>|\s+", " ", inner)).strip()
        if any(re.search(p, t) or re.search(p, inner) for p in FOLLOW):
            u = urljoin(final, unescape(href))
            if urlparse(u).netloc.endswith("d-deltanet.com"):
                queue.append((u, t, depth + 1))
    time.sleep(1.5)

with open(os.path.join(OUT, "log.json"), "w", encoding="utf-8") as f:
    json.dump(log, f, ensure_ascii=False, indent=1)
ok = log and log[0]["status"] == 200
print("RESULT:", "OK" if ok else "NG")
