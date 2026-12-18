#!/usr/bin/env python3
"""Collect visual references from Pinterest or any web page into a private mood board.

    python refs.py get https://www.pinterest.com/pin/123456789/ --note "caption size and shadow"
    python refs.py get https://example.com/article https://i.pinimg.com/originals/ab/cd/ef.jpg
    python refs.py list
    python refs.py board                 # refs/board.html: every reference with its note and source

Standard library only. A page link is resolved to the picture or clip it shares (og:image,
og:video, twitter:image; Pinterest pins to their original size). Files land in <project>/refs/
with a record in refs/refs.json, and refs/ gets a .gitignore so they are never committed.

References are for looking at: framing, pace, type, colour, how a cutaway is built. They are not
cleared for the film. A pin is almost never the original source. To show a picture in the film,
find who made it and its licence, then download it with LaunchXd Assets
(fetch.py get URL --license ... --page ...), or make the shot yourself.
"""

import argparse
import datetime
import hashlib
import html
import json
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15"
LIMIT = 300 * 1024 * 1024
MEDIA = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif",
         "image/avif": ".avif", "video/mp4": ".mp4", "video/quicktime": ".mov", "video/webm": ".webm"}
LOCAL = {"localhost", "127.0.0.1", "::1", "0.0.0.0"}


def die(msg, code=2):
    print(msg, file=sys.stderr)
    raise SystemExit(code)


def check_url(url):
    u = urllib.parse.urlsplit(url)
    if u.scheme not in ("http", "https") or not u.hostname or u.hostname in LOCAL:
        die(f"Only public http(s) links: {url}")
    return url


def fetch(url, accept="*/*"):
    req = urllib.request.Request(check_url(url), headers={"User-Agent": AGENT, "Accept": accept,
                                                           "Accept-Language": "en"})
    try:
        r = urllib.request.urlopen(req, timeout=60)
    except urllib.error.HTTPError as e:
        die(f"{url} answered {e.code}. If the site blocks scripts, open it in the browser and save the image.", 1)
    except urllib.error.URLError as e:
        die(f"Could not reach {url}: {e.reason}", 1)
    return r


def candidates(page_url, text):
    """Media links a page shares, best first."""
    found = []
    for m in re.finditer(r"<meta\s+[^>]*>", text, re.I):
        tag = m.group(0)
        key = re.search(r"(?:property|name|itemprop)\s*=\s*[\"']([^\"']+)", tag, re.I)
        val = re.search(r"content\s*=\s*[\"']([^\"']+)", tag, re.I)
        if not key or not val:
            continue
        k = key.group(1).lower()
        if k in ("og:video", "og:video:url", "og:video:secure_url", "twitter:player:stream"):
            found.append((0, val.group(1)))
        elif k in ("og:image", "og:image:url", "og:image:secure_url", "twitter:image", "twitter:image:src", "image"):
            found.append((1, val.group(1)))
    for m in re.finditer(r"https://i\.pinimg\.com/originals/[0-9a-f/]+\.(?:jpg|jpeg|png|gif|webp)", text):
        found.append((-1, m.group(0)))
    for m in re.finditer(r"https://v\d*\.pinimg\.com/videos/[^\"'\s]+?\.mp4", text):
        found.append((-2, m.group(0)))
    out, seen = [], set()
    for _, u in sorted(found, key=lambda x: x[0]):
        u = urllib.parse.urljoin(page_url, html.unescape(u))
        if "pinimg.com" in u:
            big = re.sub(r"/(\d+x|\d+x\d+)/", "/originals/", u)
            if big != u and big not in seen:
                out.append(big)
                seen.add(big)
        if u not in seen:
            out.append(u)
            seen.add(u)
    return out


def title_of(text):
    for pat in (r"<meta\s+[^>]*property=[\"']og:title[\"'][^>]*content=[\"']([^\"']+)",
                r"<title[^>]*>([^<]+)</title>"):
        m = re.search(pat, text, re.I)
        if m:
            return html.unescape(m.group(1)).strip()[:160]
    return ""


def download(media_url, dest_stem):
    r = fetch(media_url, "image/avif,image/webp,image/*,video/*;q=0.9,*/*;q=0.5")
    ctype = r.headers.get_content_type()
    ext = MEDIA.get(ctype)
    if not ext:
        return None, ctype
    data = r.read(LIMIT + 1)
    if len(data) > LIMIT:
        die(f"{media_url} is over {LIMIT >> 20} MB.")
    path = dest_stem.with_suffix(ext)
    path.write_bytes(data)
    return path, ctype


def slug(text):
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return s[:40] or "ref"


def records(folder):
    f = folder / "refs.json"
    return json.loads(f.read_text("utf8")) if f.is_file() else []


def get(folder, urls, note):
    folder.mkdir(parents=True, exist_ok=True)
    ign = folder / ".gitignore"
    if not ign.exists():
        ign.write_text("# private references: never committed or published\n*\n", "utf8")
    recs = records(folder)
    for url in urls:
        r = fetch(url, "text/html,image/*,video/*,*/*")
        ctype = r.headers.get_content_type()
        n = len(recs) + 1
        title, page, media = "", url, None
        if ctype in MEDIA:
            data = r.read(LIMIT + 1)
            stem = folder / f"{n:03d}-{slug(Path(urllib.parse.urlsplit(url).path).stem)}"
            path = stem.with_suffix(MEDIA[ctype])
            path.write_bytes(data)
            media = url
        else:
            text = r.read(4 * 1024 * 1024).decode("utf8", "replace")
            title = title_of(text)
            path = None
            for cand in candidates(r.geturl(), text):
                try:
                    path, got = download(cand, folder / f"{n:03d}-{slug(title or urllib.parse.urlsplit(url).netloc)}")
                except SystemExit:
                    path = None
                if path:
                    media = cand
                    break
            if not path:
                print(f"  no picture or clip found on {url}; open it in the browser and save the frame", file=sys.stderr)
                continue
        rec = {"file": path.name, "page": page, "media": media, "title": title, "note": note or "",
               "fetched": datetime.date.today().isoformat(),
               "sha256": hashlib.sha256(path.read_bytes()).hexdigest(), "use": "reference only"}
        recs.append(rec)
        print(f"  {path.relative_to(folder.parent)}  {title[:70]}")
    (folder / "refs.json").write_text(json.dumps(recs, indent=1, ensure_ascii=False) + "\n", "utf8")
    print("References only: to show one in the film, trace its source and licence first.")


def board(folder):
    recs = records(folder)
    cells = []
    for r in recs:
        f = html.escape(r["file"])
        media = (f'<video src="{f}" muted loop autoplay playsinline></video>' if f.endswith((".mp4", ".mov", ".webm"))
                 else f'<img src="{f}" loading="lazy">')
        cells.append(f'<figure>{media}<figcaption><b>{html.escape(r.get("note") or r.get("title") or r["file"])}</b>'
                     f'<a href="{html.escape(r["page"])}">{html.escape(urllib.parse.urlsplit(r["page"]).netloc)}</a>'
                     f'</figcaption></figure>')
    page = f"""<!doctype html><meta charset="utf-8"><title>References</title>
<style>body{{margin:0;background:#111;color:#eee;font:14px/1.4 system-ui,sans-serif}}
main{{columns:4 300px;gap:14px;padding:16px}}figure{{margin:0 0 14px;break-inside:avoid;background:#1b1b1d;border-radius:10px;overflow:hidden}}
img,video{{width:100%;display:block}}figcaption{{padding:8px 10px;display:flex;flex-direction:column;gap:2px}}
a{{color:#8ab4ff;font-size:12px}}h1{{font-weight:500;font-size:18px;padding:16px 16px 0;margin:0}}</style>
<h1>References ({len(recs)}), for looking only</h1><main>{''.join(cells)}</main>"""
    (folder / "board.html").write_text(page, "utf8")
    print(folder / "board.html")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=["get", "list", "board"])
    ap.add_argument("urls", nargs="*")
    ap.add_argument("--note", help="what to take from it: 'caption weight', 'how the card enters'")
    ap.add_argument("--project", default=".", help="the film folder (default: here)")
    a = ap.parse_args()
    folder = Path(a.project) / "refs"
    if a.cmd == "get":
        if not a.urls:
            die("Give one or more links.")
        get(folder, a.urls, a.note)
    elif a.cmd == "list":
        for r in records(folder):
            print(f"  {r['file']:<40} {r.get('note') or r.get('title', '')[:60]}  <- {r['page']}")
    else:
        board(folder)


if __name__ == "__main__":
    main()
