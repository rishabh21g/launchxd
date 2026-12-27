#!/usr/bin/env python3
"""Download open-licence assets into a film project and keep a licence record.

Standard library only. Every file lands under <project>/assets/<folder>/ and gets an entry in
<project>/assets/sources.json: where it came from, who made it, its licence, its SHA-256 and the
credit line, if one is owed. `credits` turns that record into CREDITS.md.

  python fetch.py font "Inter"                         Google Fonts (OFL, Apache, UFL)
  python fetch.py icon lucide search arrow-right       Lucide, Tabler, Heroicons, Phosphor
  python fetch.py logo figma slack                     SVG Logos (CC0), Simple Icons (CC0) as fallback
  python fetch.py search "soft whoosh" --kind audio    Openverse images and audio, Poly Haven textures and HDRIs
  python fetch.py get 3                                result 3 of the last search
  python fetch.py get URL --license cc0 --page PAGE    any other file, with its licence stated
  python fetch.py credits                              write CREDITS.md
  python fetch.py check                                do the files still match the record?

Licences. CC0, public domain, OFL, Apache 2.0, MIT, ISC, UFL and the Unsplash, Pexels and Pixabay
licences are taken. CC BY needs --allow-credit and its credit goes into the record. Share-alike,
non-commercial, no-derivatives and unknown licences are always refused.
"""

import argparse
import datetime
import hashlib
import json
import os
import re
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

AGENT = "launchxd-assets/0.1"
TIMEOUT = 60
LOCAL_HOSTS = {"127.0.0.1", "localhost", "::1"}

GITHUB_API = "https://api.github.com"
RAW = "https://raw.githubusercontent.com"
OPENVERSE = "https://api.openverse.org/v1"
POLYHAVEN = "https://api.polyhaven.com"

# set: (url template, licence, licence page, maker, browse page)
ICON_SETS = {
    "lucide": ("{raw}/lucide-icons/lucide/main/icons/{name}.svg", "isc",
               "https://lucide.dev/license", "Lucide", "https://lucide.dev/icons"),
    "tabler": ("{raw}/tabler/tabler-icons/main/icons/outline/{name}.svg", "mit",
               "https://github.com/tabler/tabler-icons/blob/main/LICENSE", "Tabler Icons", "https://tabler.io/icons"),
    "tabler-filled": ("{raw}/tabler/tabler-icons/main/icons/filled/{name}.svg", "mit",
                      "https://github.com/tabler/tabler-icons/blob/main/LICENSE", "Tabler Icons", "https://tabler.io/icons"),
    "heroicons": ("{raw}/tailwindlabs/heroicons/master/optimized/24/outline/{name}.svg", "mit",
                  "https://github.com/tailwindlabs/heroicons/blob/master/LICENSE", "Heroicons", "https://heroicons.com"),
    "heroicons-solid": ("{raw}/tailwindlabs/heroicons/master/optimized/24/solid/{name}.svg", "mit",
                        "https://github.com/tailwindlabs/heroicons/blob/master/LICENSE", "Heroicons", "https://heroicons.com"),
    "phosphor": ("{raw}/phosphor-icons/core/main/assets/regular/{name}.svg", "mit",
                 "https://github.com/phosphor-icons/core/blob/main/LICENSE", "Phosphor Icons", "https://phosphoricons.com"),
    "phosphor-fill": ("{raw}/phosphor-icons/core/main/assets/fill/{name}-fill.svg", "mit",
                      "https://github.com/phosphor-icons/core/blob/main/LICENSE", "Phosphor Icons", "https://phosphoricons.com"),
}

# Full-colour marks first, the one-colour glyph last.
LOGO_SOURCES = (
    ("{raw}/gilbarbara/logos/main/logos/{slug}-icon.svg", "SVG Logos (gilbarbara/logos)", "https://svglogos.dev"),
    ("{raw}/gilbarbara/logos/main/logos/{slug}.svg", "SVG Logos (gilbarbara/logos)", "https://svglogos.dev"),
    ("{raw}/simple-icons/simple-icons/develop/icons/{flat}.svg", "Simple Icons (one colour)", "https://simpleicons.org"),
)

# google/fonts folder: licence
FONT_DIRS = (("ofl", "ofl-1.1"), ("apache", "apache-2.0"), ("ufl", "ufl-1.0"))

# Taken without an on-screen credit. Some still ask you to ship their licence text with the file.
FREE = {
    "cc0": ("CC0 1.0", "https://creativecommons.org/publicdomain/zero/1.0/"),
    "pdm": ("Public Domain Mark 1.0", "https://creativecommons.org/publicdomain/mark/1.0/"),
    "public-domain": ("Public domain", ""),
    "ofl-1.1": ("SIL Open Font License 1.1", "https://openfontlicense.org"),
    "apache-2.0": ("Apache License 2.0", "https://www.apache.org/licenses/LICENSE-2.0"),
    "mit": ("MIT License", "https://opensource.org/license/mit"),
    "isc": ("ISC License", "https://opensource.org/license/isc-license-txt"),
    "ufl-1.0": ("Ubuntu Font Licence 1.0", "https://ubuntu.com/legal/font-licence"),
    "unsplash": ("Unsplash License", "https://unsplash.com/license"),
    "pexels": ("Pexels License", "https://www.pexels.com/license/"),
    "pixabay": ("Pixabay Content License", "https://pixabay.com/service/license-summary/"),
    "brand-guidelines": ("The owner's brand guidelines", ""),
}
ALIASES = {
    "cc0-1.0": "cc0", "cc-zero": "cc0", "zero": "cc0",
    "pd": "public-domain", "publicdomain": "public-domain",
    "pdm-1.0": "pdm", "public-domain-mark": "pdm",
    "ofl": "ofl-1.1", "sil-ofl-1.1": "ofl-1.1", "ofl1.1": "ofl-1.1",
    "apache": "apache-2.0", "apache2": "apache-2.0",
    "ufl": "ufl-1.0", "owner-supplied": "brand-guidelines",
}
SEARCH_KINDS = {"image": "images", "audio": "audio", "texture": "textures", "hdri": "hdris", "model": "models"}
TEXTURE_MAPS = ("Diffuse", "nor_gl", "Rough", "AO", "Displacement")


class Stop(Exception):
    """A reason to stop that the user should read, not a traceback."""


# Licences ---------------------------------------------------------------------------------------

def classify(raw):
    """Return (key, 'free' | 'credit' | 'refused') for a licence name as a source spells it."""
    key = re.sub(r"[\s_]+", "-", str(raw or "").strip().lower())
    key = ALIASES.get(key, key)
    by = re.fullmatch(r"(?:cc-)?by(?:-(\d(?:\.\d)?))?", key)
    if by:
        return ("cc-by-" + by.group(1)) if by.group(1) else "cc-by", "credit"
    if key in FREE:
        return key, "free"
    return key or "unknown", "refused"


def licence_link(key):
    if key in FREE:
        return FREE[key][1]
    ver = key.rsplit("-", 1)[-1] if key.startswith("cc-by-") else "4.0"
    return f"https://creativecommons.org/licenses/by/{ver}/"


def licence_name(key):
    if key in FREE:
        return FREE[key][0]
    return "CC BY " + key[6:] if key.startswith("cc-by-") else "CC BY"


def admit(raw, allow_credit):
    key, status = classify(raw)
    if status == "refused":
        raise Stop(f"refused: licence '{raw}'. Share-alike, non-commercial, no-derivatives and unknown "
                   "licences can bind or block the finished film. Find another file or ask the owner.")
    if status == "credit" and not allow_credit:
        raise Stop(f"'{raw}' needs a credit with the film. Pass --allow-credit to accept it; "
                   "the credit line goes into the record and CREDITS.md.")
    return key, status


# Network ----------------------------------------------------------------------------------------

def check_url(url):
    parts = urllib.parse.urlsplit(url)
    if parts.scheme == "https" or (parts.scheme == "http" and parts.hostname in LOCAL_HOSTS):
        return url
    raise Stop(f"refused: {url} is not https")


class _SafeRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        check_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


OPENER = urllib.request.build_opener(_SafeRedirect)


def open_url(url):
    req = urllib.request.Request(check_url(url), headers={"User-Agent": AGENT})
    return OPENER.open(req, timeout=TIMEOUT)


def get_json(url):
    with open_url(url) as r:
        return json.loads(r.read().decode("utf-8"))


def get_text(url):
    with open_url(url) as r:
        return r.read(1 << 20).decode("utf-8", "replace")


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 16), b""):
            h.update(chunk)
    return h.hexdigest()


def download(url, dest, max_bytes, force=False):
    """Stream to a temporary file beside dest, then move it into place. Returns (sha256, bytes)."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    with open_url(url) as r:
        length = r.headers.get("Content-Length")
        if length and length.isdigit() and int(length) > max_bytes:
            raise Stop(f"{url} is {int(length) / 1e6:.0f} MB, over the {max_bytes / 1e6:.0f} MB limit (--max-mb)")
        fd, tmp = tempfile.mkstemp(dir=dest.parent, prefix=".part-")
        h, size = hashlib.sha256(), 0
        try:
            with os.fdopen(fd, "wb") as out:
                for chunk in iter(lambda: r.read(1 << 16), b""):
                    size += len(chunk)
                    if size > max_bytes:
                        raise Stop(f"{url} passed the {max_bytes / 1e6:.0f} MB limit (--max-mb)")
                    h.update(chunk)
                    out.write(chunk)
            digest = h.hexdigest()
            if dest.exists() and not force and sha256(dest) != digest:
                raise Stop(f"{dest.name} already exists with different content; pass --force to replace it")
            os.replace(tmp, dest)
            return digest, size
        finally:
            if os.path.exists(tmp):
                os.unlink(tmp)


# The record -------------------------------------------------------------------------------------

def safe_name(name, fallback="asset"):
    name = urllib.parse.unquote(str(name)).replace("\\", "/").split("/")[-1]
    name = re.sub(r"[^A-Za-z0-9._\-\[\],]+", "-", name).strip(".-")
    return name[:120] or fallback


class Record:
    def __init__(self, project):
        self.root = Path(project).resolve()
        self.assets = self.root / "assets"
        self.path = self.assets / "sources.json"
        self.entries = []
        if self.path.exists():
            self.entries = json.loads(self.path.read_text("utf-8")).get("assets", [])

    def target(self, folder, name):
        dest = (self.assets / folder / safe_name(name)).resolve()
        if not dest.is_relative_to(self.assets.resolve()):
            raise Stop(f"refused: {folder}/{name} leaves the assets folder")
        return dest

    def add(self, entry):
        self.entries = [e for e in self.entries if e["path"] != entry["path"]] + [entry]
        self.entries.sort(key=lambda e: e["path"])
        self.assets.mkdir(parents=True, exist_ok=True)
        body = {"about": "Written by launchxd-assets fetch.py. Keep it with the film project.",
                "assets": self.entries}
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(body, indent=2, ensure_ascii=False) + "\n", "utf-8")
        os.replace(tmp, self.path)


def fetch(rec, url, *, kind, folder, name, licence, page, title="", author="", credit="",
          note="", allow_credit=False, max_mb=300, force=False):
    key, status = admit(licence, allow_credit)
    dest = rec.target(folder, name)
    digest, size = download(url, dest, int(max_mb * 1e6), force)
    if status == "credit" and not credit:
        who = f" by {author}" if author else ""
        credit = f"\"{title or dest.stem}\"{who}, {licence_name(key)} ({licence_link(key)}). Source: {page or url}"
    entry = {
        "path": dest.relative_to(rec.root).as_posix(),
        "kind": kind,
        "title": title or dest.stem,
        "author": author,
        "licence": key,
        "licence_url": licence_link(key),
        "page": page or url,
        "url": url,
        "sha256": digest,
        "bytes": size,
        "fetched": datetime.date.today().isoformat(),
    }
    if credit:
        entry["credit"] = credit
    if note:
        entry["note"] = note
    rec.add(entry)
    owed = "  credit owed" if credit else ""
    print(f"saved {entry['path']}  {size / 1e3:,.0f} kB  {key}{owed}")
    return entry


# Commands ---------------------------------------------------------------------------------------

def cmd_font(args, rec):
    family = args.family.strip()
    slug = re.sub(r"[^a-z0-9]", "", family.lower())
    for folder, lic in FONT_DIRS:
        try:
            listing = get_json(f"{GITHUB_API}/repos/google/fonts/contents/{folder}/{slug}")
        except urllib.error.HTTPError as err:
            if err.code == 404:
                continue
            raise
        designer = ""
        try:
            meta = get_text(f"{RAW}/google/fonts/main/{folder}/{slug}/METADATA.pb")
            found = re.search(r'^designer:\s*"([^"]*)"', meta, re.M)
            designer = found.group(1) if found else ""
        except urllib.error.URLError:
            pass
        page = "https://fonts.google.com/specimen/" + urllib.parse.quote(family.replace(" ", "+"), safe="+")
        files = [e for e in listing if e.get("type") == "file" and (
            e["name"].lower().endswith((".ttf", ".otf")) or e["name"].upper() in ("OFL.TXT", "LICENSE.TXT", "UFL.TXT"))]
        if args.no_italic:
            files = [e for e in files if "italic" not in e["name"].lower()]
        if not any(e["name"].lower().endswith((".ttf", ".otf")) for e in files):
            raise Stop(f"{family}: no font files in google/fonts/{folder}/{slug}")
        for e in files:
            fetch(rec, e["download_url"], kind="font", folder=f"fonts/{slug}", name=e["name"], licence=lic,
                  page=page, title=f"{family} ({e['name']})", author=designer, max_mb=args.max_mb, force=args.force,
                  note="Ship the licence text with the font file if you share the source.")
        return 0
    raise Stop(f"'{family}' is not in Google Fonts. Try Fontsource (fontsource.org) or the brand's own files, "
               "then `get URL --license ofl`.")


def cmd_icon(args, rec):
    template, lic, terms, maker, browse = ICON_SETS[args.set]
    missing = []
    for name in args.names:
        slug = re.sub(r"[^a-z0-9-]", "-", name.lower()).strip("-")
        url = template.format(raw=RAW, name=slug)
        try:
            fetch(rec, url, kind="icon", folder=f"icons/{args.set}", name=f"{slug}.svg", licence=lic,
                  page=terms, title=f"{maker}: {slug}", author=maker, force=args.force)
        except urllib.error.HTTPError as err:
            if err.code != 404:
                raise
            missing.append(slug)
    if missing:
        print(f"not in {args.set}: {', '.join(missing)}. Browse the names at {browse}", file=sys.stderr)
    return 1 if missing else 0


def cmd_logo(args, rec):
    missing = []
    for name in args.names:
        slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
        flat = slug.replace("-", "")
        for template, maker, page in LOGO_SOURCES:
            url = template.format(raw=RAW, slug=slug, flat=flat)
            try:
                fetch(rec, url, kind="logo", folder="logos", name=f"{slug}.svg", licence="cc0", page=page,
                      title=f"{name} mark", author=maker, force=args.force,
                      note="Trademark of its owner. Show it unaltered, only to name that product.")
                break
            except urllib.error.HTTPError as err:
                if err.code != 404:
                    raise
        else:
            missing.append(name)
    if missing:
        print(f"no open file for: {', '.join(missing)}. Download the mark from the brand's press page and run "
              "`get URL --license brand-guidelines --page PRESS_PAGE --kind logo`. Never redraw a mark.",
              file=sys.stderr)
    return 1 if missing else 0


def search_openverse(query, kind, limit, allow_credit, large):
    lic = "cc0,pdm" + (",by" if allow_credit else "")
    params = {"q": query, "license": lic, "page_size": str(limit)}
    if large and kind == "image":
        params["size"] = "large"
    data = get_json(f"{OPENVERSE}/{SEARCH_KINDS[kind]}/?" + urllib.parse.urlencode(params))
    out = []
    for r in data.get("results", []):
        version = r.get("license_version") or ""
        lic_raw = f"{r.get('license')}-{version}" if r.get("license") == "by" and version else r.get("license")
        if kind == "image":
            detail = f"{r.get('width') or '?'}x{r.get('height') or '?'}"
        else:
            detail = f"{(r.get('duration') or 0) / 1000:.1f} s"
        out.append({"source": "openverse", "kind": kind, "title": r.get("title") or "untitled",
                    "author": r.get("creator") or "", "licence": lic_raw, "page": r.get("foreign_landing_url") or "",
                    "url": r.get("url"), "filetype": r.get("filetype") or "",
                    "detail": f"{detail} {r.get('source') or ''}".strip()})
    return out


def search_polyhaven(query, kind, limit):
    data = get_json(f"{POLYHAVEN}/assets?type={SEARCH_KINDS[kind]}")
    words = [w for w in query.lower().split() if w]
    hits = []
    for asset_id, a in data.items():
        hay = " ".join([asset_id, a.get("name", "")] + a.get("tags", []) + a.get("categories", [])).lower()
        if all(w in hay for w in words):
            hits.append((a.get("download_count", 0), asset_id, a))
    hits.sort(reverse=True)
    return [{"source": "polyhaven", "kind": kind, "id": asset_id, "title": a.get("name", asset_id),
             "author": ", ".join(a.get("authors", {})), "licence": "cc0",
             "page": f"https://polyhaven.com/a/{asset_id}", "detail": ", ".join(a.get("categories", [])[:3])}
            for _, asset_id, a in hits[:limit]]


def cmd_search(args, rec):
    if args.kind in ("image", "audio"):
        results = search_openverse(args.query, args.kind, args.limit, args.allow_credit, args.large)
    else:
        results = search_polyhaven(args.query, args.kind, args.limit)
    rec.assets.mkdir(parents=True, exist_ok=True)
    (rec.assets / ".last-search.json").write_text(json.dumps(results, indent=2, ensure_ascii=False), "utf-8")
    if not results:
        print("nothing found under the accepted licences; try other words")
        return 1
    for n, r in enumerate(results, 1):
        print(f"{n:>3}  {r['title'][:48]:<48}  {r['licence']:<8}  {r['detail'][:28]:<28}  {r['author'][:24]}")
        print(f"     {r['page']}")
    print("\nLook at the page before you choose. Then: fetch.py get <n>[,<n>...]")
    return 0


def get_polyhaven(rec, r, args):
    files = get_json(f"{POLYHAVEN}/files/{r['id']}")
    picks = []
    if r["kind"] == "model":
        return get_polyhaven_model(rec, r, args, files)
    if r["kind"] == "hdri":
        fmt = args.format or "hdr"
        picks.append(files.get("hdri", {}).get(args.res, {}).get(fmt))
        sizes = sorted(files.get("hdri", {}))
    else:
        fmt = args.format or "jpg"
        for m in TEXTURE_MAPS:
            if m in files:
                picks.append(files[m].get(args.res, {}).get(fmt))
        sizes = sorted(files.get("Diffuse", {}))
    picks = [p for p in picks if p]
    if not picks:
        raise Stop(f"{r['id']}: no {args.res} {fmt} files. Sizes: {', '.join(sizes)}")
    folder = "hdris" if r["kind"] == "hdri" else f"textures/{r['id']}"
    for p in picks:
        fetch(rec, p["url"], kind=r["kind"], folder=folder, name=p["url"].rsplit("/", 1)[-1], licence="cc0",
              page=r["page"], title=r["title"], author=r["author"], max_mb=args.max_mb, force=args.force)


def get_polyhaven_model(rec, r, args, files):
    """A glTF file with its .bin and textures, at the places inside its folder that the glTF names."""
    sizes = files.get("gltf", {})
    main = sizes.get(args.res, {}).get("gltf")
    if not main:
        raise Stop(f"{r['id']}: no {args.res} glTF files. Sizes: {', '.join(sorted(sizes))}")
    parts = [(f"{r['id']}.gltf", main["url"])] + [(to, f["url"]) for to, f in main.get("include", {}).items()]
    # every path is checked before the first download, so a bad one leaves nothing behind
    for to, _ in parts:
        if not re.fullmatch(r"[\w-][\w.-]*(/[\w-][\w.-]*)*", to):
            raise Stop(f"refused: {r['id']} names a file outside its folder: {to[:80]}")
    for to, url in parts:
        folder, _, name = f"models/{r['id']}/{to}".rpartition("/")
        fetch(rec, url, kind="model", folder=folder, name=name, licence="cc0", page=r["page"],
              title=r["title"], author=r["author"], max_mb=args.max_mb, force=args.force)


def cmd_get(args, rec):
    refs = [x for ref in args.refs for x in ref.split(",") if x]
    if all(x.isdigit() for x in refs):
        last = rec.assets / ".last-search.json"
        if not last.exists():
            raise Stop("no search yet: run `fetch.py search` first, or pass a URL")
        results = json.loads(last.read_text("utf-8"))
        for x in refs:
            n = int(x)
            if not 1 <= n <= len(results):
                raise Stop(f"result {n} is not in the last search (1-{len(results)})")
            r = results[n - 1]
            if r["source"] == "polyhaven":
                get_polyhaven(rec, r, args)
                continue
            path = urllib.parse.urlsplit(r["url"]).path
            ext = Path(path).suffix.lower() if Path(path).suffix else ("." + r["filetype"] if r["filetype"] else "")
            stem = safe_name(args.name or r["title"], fallback=r["kind"])[:60]
            folder = "images" if r["kind"] == "image" else "audio"
            note = "Freesound preview (MP3). The full-quality file needs a free Freesound account." \
                if "freesound.org" in r["url"] else ""
            fetch(rec, r["url"], kind=r["kind"], folder=folder, name=stem + ext, licence=r["licence"],
                  page=r["page"], title=r["title"], author=r["author"], allow_credit=args.allow_credit,
                  max_mb=args.max_mb, force=args.force, note=note)
        return 0
    if not args.license:
        raise Stop("a URL needs --license (read it on the file's own page) and --page")
    for url in refs:
        name = args.name or Path(urllib.parse.urlsplit(url).path).name
        fetch(rec, url, kind=args.kind, folder=args.folder or args.kind, name=name, licence=args.license,
              page=args.page or url, title=args.title, author=args.author, credit=args.credit,
              allow_credit=args.allow_credit, max_mb=args.max_mb, force=args.force)
    return 0


def cmd_credits(args, rec):
    owed = [e for e in rec.entries if e.get("credit")]
    free = [e for e in rec.entries if not e.get("credit")]
    logos = [e for e in rec.entries if e["kind"] == "logo"]
    lines = ["# Credits", ""]
    if owed:
        lines += ["## Credit owed", "", "Show these with the film, in the end card or the video description.", ""]
        lines += [f"- {e['credit']}" for e in owed] + [""]
    if free:
        lines += ["## No credit required", "", "Kept for the record.", "",
                  "| File | Title | Author | Licence | Source |", "| --- | --- | --- | --- | --- |"]
        for e in free:
            cell = lambda s: str(s).replace("|", "\\|")
            lines.append(f"| `{e['path']}` | {cell(e['title'])} | {cell(e['author'])} | "
                         f"{licence_name(e['licence'])} | {e['page']} |")
        lines.append("")
    if logos:
        lines += ["## Marks", "", "Every logo is its owner's trademark, whatever the licence of the file. "
                  "It is shown unaltered and only to name that product.", ""]
    out = Path(args.out) if args.out else rec.root / "CREDITS.md"
    out.write_text("\n".join(lines), "utf-8")
    print(f"wrote {out}  ({len(owed)} credit owed, {len(free)} without)")
    for e in owed:
        print("  " + e["credit"])
    return 0


def cmd_check(args, rec):
    problems = 0
    for e in rec.entries:
        path = rec.root / e["path"]
        _, status = classify(e["licence"])
        if not path.exists():
            print(f"missing   {e['path']}")
        elif sha256(path) != e["sha256"]:
            print(f"changed   {e['path']}  (the record holds the downloaded file's hash)")
        elif status == "refused" or (status == "credit" and not e.get("credit")):
            print(f"licence   {e['path']}  {e['licence']}")
        else:
            continue
        problems += 1
    print(f"{len(rec.entries)} assets, {problems} problem{'s' if problems != 1 else ''}")
    return 1 if problems else 0


def parser():
    p = argparse.ArgumentParser(description="Download open-licence assets into a film project and keep a licence record.")
    p.add_argument("--project", default=".", help="film project folder (default: current folder)")
    sub = p.add_subparsers(dest="cmd", required=True)

    def common(sp):
        sp.add_argument("--force", action="store_true", help="replace a file that differs")
        sp.add_argument("--max-mb", type=float, default=300)

    f = sub.add_parser("font", help="a Google Fonts family")
    f.add_argument("family")
    f.add_argument("--no-italic", action="store_true")
    common(f)

    i = sub.add_parser("icon", help="SVG icons from an open set")
    i.add_argument("set", choices=sorted(ICON_SETS))
    i.add_argument("names", nargs="+")
    common(i)

    lg = sub.add_parser("logo", help="a brand's mark from open logo collections")
    lg.add_argument("names", nargs="+")
    common(lg)

    s = sub.add_parser("search", help="search open collections")
    s.add_argument("query")
    s.add_argument("--kind", choices=sorted(SEARCH_KINDS), default="image")
    s.add_argument("--limit", type=int, default=12)
    s.add_argument("--large", action="store_true", help="large images only")
    s.add_argument("--allow-credit", action="store_true", help="include CC BY results")

    g = sub.add_parser("get", help="download search results by number, or URLs")
    g.add_argument("refs", nargs="+")
    g.add_argument("--license", help="the licence the file's page states (for a URL)")
    g.add_argument("--page", help="the page that states the licence")
    g.add_argument("--kind", default="misc", help="image, audio, music, video, font, logo, texture ...")
    g.add_argument("--folder", help="folder under assets/ (default: the kind)")
    g.add_argument("--name", help="file name to save as")
    g.add_argument("--title", default="")
    g.add_argument("--author", default="")
    g.add_argument("--credit", default="", help="the exact credit line the source asks for")
    g.add_argument("--allow-credit", action="store_true", help="accept CC BY (adds a credit)")
    g.add_argument("--res", default="2k", help="Poly Haven size: 1k, 2k, 4k ...")
    g.add_argument("--format", help="Poly Haven format: hdr, exr, jpg, png")
    common(g)

    c = sub.add_parser("credits", help="write CREDITS.md from the record")
    c.add_argument("--out")

    sub.add_parser("check", help="verify files, hashes and licences against the record")
    return p


COMMANDS = {"font": cmd_font, "icon": cmd_icon, "logo": cmd_logo, "search": cmd_search,
            "get": cmd_get, "credits": cmd_credits, "check": cmd_check}


def main(argv=None):
    args = parser().parse_args(argv)
    rec = Record(args.project)
    try:
        return COMMANDS[args.cmd](args, rec)
    except Stop as err:
        print(err, file=sys.stderr)
        return 2
    except urllib.error.HTTPError as err:
        print(f"{err.code} {err.reason}: {err.url}", file=sys.stderr)
        return 2
    except urllib.error.URLError as err:
        print(f"network: {err.reason}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
