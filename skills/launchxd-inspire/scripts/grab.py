#!/usr/bin/env python3
"""Download a post from YouTube, X, LinkedIn or Instagram so its style can be studied.

    python grab.py https://x.com/someone/status/1234567890
    python grab.py https://www.youtube.com/shorts/abc123 --max-height 1080
    python grab.py https://www.instagram.com/reel/Cxyz/ --cookies chrome     # posts behind a login
    python grab.py https://www.linkedin.com/posts/someone_activity-7123-abcd/
    python grab.py ~/Downloads/reel.mp4 --link https://www.instagram.com/reel/Cxyz/   # saved by hand
    python grab.py list

Each post lands in refs/<platform>-<id>/ with the movie (or pictures), the caption, the
platform's subtitles when there are any, a thumbnail and source.json (link, author, date,
caption, size, rate, length). refs/ gets a .gitignore so nothing in it is ever committed.

Movies come through yt-dlp: on PATH, as a Python module, or run once with `uvx yt-dlp`. If none
is there, or yt-dlp fails, the page's own share tags (og:video, og:image, LinkedIn's video
sources) are tried with the standard library.

A downloaded post is a reference to study. It is not cleared for use in the film. Never
put its frames, footage, music, voice, logo or words into what you make.
"""

import argparse
import datetime
import hashlib
import html
import importlib.util
import json
import re
import shutil
import subprocess as sp
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import NoReturn

sys.path.insert(0, str(Path(__file__).resolve().parent))
import insplib as L  # noqa: E402

AGENT = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) "
         "Version/17.0 Safari/605.1.15")
LIMIT = 500 * 1024 * 1024
LOCAL = {"localhost", "127.0.0.1", "::1", "0.0.0.0"}
TYPES = {"video/mp4": ".mp4", "video/quicktime": ".mov", "video/webm": ".webm", "image/jpeg": ".jpg",
         "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif", "image/avif": ".avif"}
HOSTS = [("youtube", ("youtube.com", "youtu.be", "youtube-nocookie.com")),
         ("x", ("x.com", "twitter.com", "fxtwitter.com", "vxtwitter.com")),
         ("linkedin", ("linkedin.com", "lnkd.in")),
         ("instagram", ("instagram.com", "instagr.am"))]
LOGIN = {"instagram": "Instagram", "linkedin": "LinkedIn", "x": "X"}


def die(msg, code=2) -> NoReturn:
    print(msg, file=sys.stderr)
    raise SystemExit(code)


def check_url(url):
    u = urllib.parse.urlsplit(url)
    if u.scheme not in ("http", "https") or not u.hostname or u.hostname in LOCAL \
            or u.hostname.endswith(".local") or re.match(r"^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\.", u.hostname):
        die(f"Only public http(s) links: {url}")
    return url


def platform(url):
    host = (urllib.parse.urlsplit(url).hostname or "").lower()
    for name, hosts in HOSTS:
        if any(host == h or host.endswith("." + h) for h in hosts):
            return name
    return "web"


def post_id(url, plat):
    u = urllib.parse.urlsplit(url)
    path, q = u.path, urllib.parse.parse_qs(u.query)
    found = None
    if plat == "youtube":
        found = (q.get("v") or [None])[0]
        if not found:
            m = re.search(r"/(?:shorts|live|embed|v)/([\w-]{6,})", path)
            if not m and (u.hostname or "").endswith("youtu.be"):
                m = re.match(r"^/([\w-]{6,})", path)
            found = m.group(1) if m else None
    elif plat == "x":
        m = re.search(r"/status(?:es)?/(\d+)", path)
        found = m.group(1) if m else None
    elif plat == "instagram":
        m = re.search(r"/(?:p|reel|reels|tv)/([\w-]+)", path)
        found = m.group(1) if m else None
    elif plat == "linkedin":
        m = re.search(r"(?:activity|ugcPost|share)[-:](\d{6,})", url)
        found = m.group(1) if m else (path.rstrip("/").rsplit("/", 1)[-1] or None)
    if not found:
        found = hashlib.sha1(url.encode()).hexdigest()[:10]
    return re.sub(r"[^\w-]", "", found)[:48] or hashlib.sha1(url.encode()).hexdigest()[:10]


def ytdlp():
    if shutil.which("yt-dlp"):
        return ["yt-dlp"]
    if importlib.util.find_spec("yt_dlp"):
        return [sys.executable, "-m", "yt_dlp"]
    if shutil.which("uvx"):
        return ["uvx", "yt-dlp"]
    if shutil.which("pipx"):
        return ["pipx", "run", "yt-dlp"]
    return None


def run_ytdlp(url, plat, dest, a):
    base = ytdlp()
    if not base:
        print("yt-dlp isn't installed (pip install yt-dlp, brew install yt-dlp, or install uv). "
              "Trying the page's share tags instead.")
        return False, ""
    h = a.max_height
    cmd = base + [url, "-P", str(dest), "--no-progress", "--restrict-filenames",
                  "-o", "%(playlist_index&{}-|)s%(id)s.%(ext)s",
                  "-o", "thumbnail:thumb-%(id)s.%(ext)s",
                  "-o", "infojson:info-%(playlist_index&{}-|)s%(id)s",
                  "-f", f"bv*[height<={h}][ext=mp4]+ba[ext=m4a]/bv*[height<={h}]+ba/b[height<={h}]/bv*+ba/b",
                  "--merge-output-format", "mp4", "--write-info-json", "--write-thumbnail",
                  "--convert-thumbnails", "jpg", "--write-subs", "--write-auto-subs",
                  "--sub-langs", a.sub_langs, "--sub-format", "vtt/best", "--convert-subs", "vtt",
                  "--ignore-errors", "--no-overwrites"]
    if plat == "youtube":
        cmd.append("--no-playlist")
    if a.cookies:
        cmd += ["--cookies-from-browser", a.cookies]
    print("$ " + " ".join(cmd[:len(base) + 1]) + " …")
    run = sp.run(cmd, capture_output=True, text=True)
    tail = (run.stderr or "") + (run.stdout or "")
    if run.returncode and not L.media_in(dest):
        print(tail.strip().splitlines()[-1] if tail.strip() else f"yt-dlp exited {run.returncode}")
    return bool(L.media_in(dest)), tail


# ---- fallback: the page's own share tags --------------------------------------------------

def open_url(url, accept="*/*"):
    req = urllib.request.Request(check_url(url), headers={"User-Agent": AGENT, "Accept": accept,
                                                           "Accept-Language": "en"})
    try:
        return urllib.request.urlopen(req, timeout=60)
    except urllib.error.HTTPError as e:
        die(f"{url} answered {e.code}.", 1)
    except urllib.error.URLError as e:
        die(f"Could not reach {url}: {e.reason}", 1)


def candidates(page_url, text):
    """Media a page shares, movies before pictures."""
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
        elif k in ("og:image", "og:image:url", "og:image:secure_url", "twitter:image", "twitter:image:src"):
            found.append((2, val.group(1)))
    plain = html.unescape(text)
    for m in re.finditer(r"https://dms\.licdn\.com/playlist/vid/[^\"'\s\\]+", plain):  # LinkedIn video sources
        found.append((1, m.group(0)))
    for m in re.finditer(r"https://media\.licdn\.com/dms/image/[^\"'\s\\]+feedshare[^\"'\s\\]*", plain):
        found.append((3, m.group(0)))
    out, seen = [], set()
    for _, u in sorted(found, key=lambda x: x[0]):
        u = urllib.parse.urljoin(page_url, html.unescape(u))
        if u not in seen and u.startswith("http"):
            seen.add(u)
            out.append(u)
    return out


def save(url, dest, stem):
    r = open_url(url)
    ctype = r.headers.get("Content-Type", "").split(";")[0].strip().lower()
    ext = TYPES.get(ctype) or Path(urllib.parse.urlsplit(url).path).suffix.lower()
    if ext not in L.VIDEO | L.IMAGE:
        return None
    path = dest / f"{stem}{ext}"
    size = 0
    with open(path, "wb") as f:
        while chunk := r.read(1 << 20):
            size += len(chunk)
            if size > LIMIT:
                f.close()
                path.unlink()
                die(f"{url} is larger than {LIMIT >> 20} MB.")
            f.write(chunk)
    return path


def scrape(url, dest):
    r = open_url(url, "text/html,application/xhtml+xml")
    text = r.read(4 << 20).decode("utf-8", "replace")
    found = candidates(r.geturl(), text)
    movies = [u for u in found if re.search(r"\.(mp4|mov|webm)(\?|$)|/playlist/vid/|video", u)]
    title = re.search(r"<meta\s+[^>]*property=[\"']og:title[\"'][^>]*content=[\"']([^\"']*)", text, re.I)
    desc = re.search(r"<meta\s+[^>]*property=[\"']og:description[\"'][^>]*content=[\"']([^\"']*)", text, re.I)
    meta = {"title": html.unescape(title.group(1)) if title else None,
            "caption": html.unescape(desc.group(1)) if desc else None}
    for i, u in enumerate(movies[:4]):
        if save(u, dest, f"media-{i + 1:02d}"):
            return True, meta
    pics = [u for u in found if u not in movies][:10]
    got = [save(u, dest, f"media-{i + 1:02d}") for i, u in enumerate(pics)]
    return any(got), meta


# ---- records --------------------------------------------------------------------------------

def from_info(dest):
    infos = sorted(dest.glob("info-*.info.json"))
    if not infos:
        return {}
    d = json.loads(infos[0].read_text("utf-8"))
    date = d.get("upload_date")
    if date and len(date) == 8:
        date = f"{date[:4]}-{date[4:6]}-{date[6:]}"
    return {k: v for k, v in {
        "title": d.get("title") or d.get("fulltitle"),
        "author": d.get("uploader") or d.get("channel") or d.get("creator"),
        "handle": d.get("uploader_id") or d.get("channel_id"),
        "date": date,
        "caption": d.get("description"),
        "views": d.get("view_count"),
        "likes": d.get("like_count"),
        "tags": d.get("tags") or None,
    }.items() if v not in (None, "", [])}


def describe(dest):
    items = []
    for p in L.media_in(dest):
        try:
            info = L.probe(p)
        except SystemExit as e:
            print(f"skipping {p.name}: {e}")
            continue
        info["file"] = p.name
        info["aspect"] = L.aspect(info["width"], info["height"])
        info.pop("path", None)
        items.append(info)
    return items


def ensure_ignore(root):
    root.mkdir(parents=True, exist_ok=True)
    gi = root / ".gitignore"
    if not gi.exists():
        gi.write_text("# downloaded references are for study only; never commit them\n*\n")


def grab(link, a):
    root = Path(a.out)
    ensure_ignore(root)
    local = Path(link).expanduser()
    if local.exists():
        url = a.link or ""
        plat = platform(url) if url else "local"
        dest = root / f"{plat}-{post_id(url, plat) if url else re.sub(r'[^\w-]', '', local.stem)[:40]}"
        dest.mkdir(parents=True, exist_ok=True)
        files = sorted(p for p in local.iterdir() if p.suffix.lower() in L.VIDEO | L.IMAGE) if local.is_dir() \
            else [local]
        for i, p in enumerate(files):
            shutil.copy2(p, dest / (f"media-{i + 1:02d}{p.suffix.lower()}" if len(files) > 1 else p.name))
        meta, tool = {}, "local file"
    else:
        url = check_url(link)
        plat = platform(url)
        dest = root / f"{plat}-{post_id(url, plat)}"
        dest.mkdir(parents=True, exist_ok=True)
        ok, log = (False, "") if a.no_ytdlp else run_ytdlp(url, plat, dest, a)
        meta, tool = (from_info(dest), "yt-dlp") if ok else ({}, "")
        if not ok:
            if plat in LOGIN and re.search(r"login|log in|sign in|cookies|rate-limit|private|not available",
                                           log, re.I) and not a.cookies:
                print(f"{LOGIN[plat]} wants a signed-in session for this post. "
                      f"Run again with --cookies chrome (or firefox, safari, edge) to use your own browser's session.")
            ok, meta = scrape(url, dest)
            tool = "page share tags"
        if not ok:
            die(f"Couldn't download {url}.\nOpen it in your browser and save the movie (or screen-record it), "
                f"then run: python grab.py <file> --link {url}", 1)
    items = describe(dest)
    if not items:
        die(f"Nothing readable landed in {dest}.", 1)
    subs = sorted(p.name for p in dest.glob("*.vtt"))
    record = {"url": url, "platform": plat, **meta, "media": items, "subtitles": subs, "tool": tool,
              "retrieved": datetime.date.today().isoformat(),
              "use": "reference only: study the style, never reuse the material"}
    (dest / "source.json").write_text(json.dumps(record, indent=1, ensure_ascii=False), "utf-8")
    first = items[0]
    shape = f"{first['width']}×{first['height']} {first['aspect']}"
    more = f", {first['fps']} fps, {first['duration']:.1f} s" if not first["still"] else ", picture"
    print(f"{dest}: {len(items)} item(s), {shape}{more}" + (f", subtitles {', '.join(subs)}" if subs else ""))
    if meta.get("author") or meta.get("title"):
        print(f"  {meta.get('author', '')} · {(meta.get('title') or '')[:90]}")
    print(f"Next: python dna.py {dest} --out study/{dest.name}")
    return dest


def listing(a):
    root = Path(a.out)
    if not root.exists():
        print("Nothing grabbed yet.")
        return
    for sj in sorted(root.glob("*/source.json")):
        d = json.loads(sj.read_text("utf-8"))
        m = d.get("media", [{}])[0]
        print(f"{sj.parent.name:32} {m.get('aspect', ''):6} {m.get('duration', 0):6.1f}s  "
              f"{(d.get('author') or '')[:24]:24} {d.get('url', '')}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("links", nargs="+", help="Post links, local files, or the word 'list'")
    ap.add_argument("--out", default="refs", help="Where posts go (default refs/)")
    ap.add_argument("--cookies", metavar="BROWSER", help="Use this browser's signed-in session (chrome, firefox, "
                                                        "safari, edge, brave) for posts behind a login")
    ap.add_argument("--max-height", type=int, default=1920, help="Tallest picture to download (default 1920)")
    ap.add_argument("--sub-langs", default="en.*,en", help="Subtitle languages for yt-dlp (default en)")
    ap.add_argument("--link", help="The post a local file came from")
    ap.add_argument("--no-ytdlp", action="store_true", help="Only try the page's share tags")
    a = ap.parse_args()
    if a.links == ["list"]:
        return listing(a)
    for link in a.links:
        grab(link, a)


if __name__ == "__main__":
    main()
