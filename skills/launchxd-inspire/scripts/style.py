#!/usr/bin/env python3
"""Turn a measured reference into a style bible and theme files the renderers can read.

    python style.py init study/x-1234/dna.json            # writes style.json and STYLE.md here
    python style.py export style.json --out theme/        # theme.css, theme.ts, talking-head.json
    python style.py check style.json                      # contrast and the fields still empty

style.json holds what a renderer needs: format, palette roles, type, layout, pace, motion and
sound. dna.py fills what it can measure. The rest (type, motion, transitions, the signature
device, the beat map) you read by eye and write in yourself. STYLE.md is the readable bible.
"""

import argparse
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import insplib as L  # noqa: E402

TEMPLATE = Path(__file__).resolve().parent.parent / "assets" / "style-template.md"
EYE = ["type.family", "type.lookalike", "type.case", "type.size_pct", "type.enter", "motion.ease",
       "motion.transitions", "motion.signature", "flow", "sound.music", "copy.voice"]


def mix(a, b, t):
    """Mix two hex colours in Lab."""
    return L.hex_of(L.lab_to_srgb(L.lab_of_hex(a) + t * (L.lab_of_hex(b) - L.lab_of_hex(a))))


def init(dna, out):
    f, pal = dna["format"], dna["palette"]
    roles = dict(pal["roles"])
    p = dna.get("pace", {})
    s = dna.get("sound", {})
    lay = dna["layout"]
    style = {
        "name": "",
        "source": dna.get("source", {"file": dna.get("file")}),
        "format": {"width": f["width"], "height": f["height"], "aspect": f["aspect"],
                   "fps": f.get("fps") or 30, "duration": f.get("duration") or None},
        "palette": {**roles, "card": mix(roles["ground"], roles["ink"], 0.08)},
        "palette_use": "",
        "type": {"family": "", "lookalike": "", "weights": [], "case": "", "tracking": None,
                 "size_pct": None, "align": "", "lines": None, "enter": "", "exit": ""},
        "layout": {"margins_pct": {k: round(v * 100, 1) for k, v in lay["margins"].items()},
                   "empty_share": lay["empty_share"], "centre": lay["centre"], "grid": ""},
        "pace": {k: p.get(k) for k in ("median_shot", "changes_per_10s", "first_change", "longest_hold",
                                       "shots")} if p else {},
        "motion": {"ease": "", "speed": "", "camera": "", "transitions": [], "signature": ""},
        "texture": "",
        "sound": {"lufs": s.get("lufs"), "bpm": s.get("bpm"), "cuts_on_onset": s.get("cuts_on_onset"),
                  "music": "", "sfx": "", "voice": ""} if s else {"music": "", "sfx": "", "voice": ""},
        "copy": {"voice": "", "words_per_screen": None, "caption": ""},
        "flow": [],
        "keep": [], "change": [], "never": ["their footage and frames", "their music and voice",
                                            "their logo, name and characters", "their exact lines"],
    }
    path = out / "style.json"
    path.write_text(json.dumps(style, indent=1, ensure_ascii=False), "utf-8")
    md = out / "STYLE.md"
    if not md.exists() and TEMPLATE.exists():
        src = style["source"]
        fill = {
            "{{url}}": src.get("url") or src.get("file") or "",
            "{{platform}}": src.get("platform", "") or "",
            "{{author}}": src.get("author", "") or "",
            "{{format}}": f"{f['width']}×{f['height']} ({f['aspect']})"
                          + (f", {f['fps']} fps, {f['duration']:.1f} s" if f.get("duration") else ""),
            "{{palette}}": "\n".join(f"| {k} | `{v}` | |" for k, v in style["palette"].items()),
            "{{pace}}": (f"{p.get('shots')} shots, median {p.get('median_shot')} s, first change "
                         f"{p.get('first_change') if p.get('first_change') is not None else 'none'}"
                         f"{' s' if p.get('first_change') is not None else ''}, {p.get('changes_per_10s')} changes per 10 s, longest still "
                         f"hold {p.get('longest_hold')} s.") if p else "Pictures, not a movie.",
            "{{layout}}": (f"Empty space {round(lay['empty_share'] * 100)}%. Margins "
                           + ", ".join(f"{k} {round(v * 100)}%" for k, v in lay["margins"].items())
                           + f". Detail centres at {lay['centre']}."),
            "{{sound}}": (f"{s.get('lufs')} LUFS, about {s.get('bpm')} BPM, cuts on an onset "
                          f"{s.get('cuts_on_onset')}.") if s else "No sound track.",
        }
        text = TEMPLATE.read_text("utf-8")
        for k, v in fill.items():
            text = text.replace(k, str(v))
        md.write_text(text, "utf-8")
    print(f"Wrote {path}" + (f" and {md}" if md.exists() else ""))
    print("Now read the sheets and fill in by eye: " + ", ".join(EYE))


def get(d, dotted):
    for k in dotted.split("."):
        if not isinstance(d, dict):
            return None
        d = d.get(k)
    return d


def check(style, quiet=False):
    pal = style["palette"]
    notes = []
    g = pal["ground"]
    for role, need in (("ink", 4.5), ("dim", 3.0), ("accent", 3.0), ("accent2", 3.0)):
        if isinstance(pal.get(role), str):
            c = L.contrast(pal[role], g)
            mark = "ok" if c >= need else "LOW"
            notes.append(f"{mark:4} {role:8} {pal[role]} on ground {g}: {c:.2f}:1 (want {need}:1 for text)")
    empty = [k for k in EYE if get(style, k) in ("", None, [], {})]
    if not quiet:
        print("\n".join(notes))
        if empty:
            print("Still to read by eye: " + ", ".join(empty))
        else:
            print("Every field is filled.")
    return notes, empty


def export(style, out):
    out.mkdir(parents=True, exist_ok=True)
    pal, f, t = style["palette"], style["format"], style.get("type", {})
    fam = t.get("lookalike") or t.get("family") or "Inter"
    css = [":root {"]
    for k, v in pal.items():
        name = k.replace("accent2", "accent-2")
        if isinstance(v, list):  # a gradient: its stops, evenly spaced
            css.append(f"  --{name}: linear-gradient(90deg, {', '.join(v)});")
        else:
            css.append(f"  --{name}: {v};")
    css.append(f"  --font-sans: \"{fam}\", system-ui, sans-serif;")
    for k, v in style.get("layout", {}).get("margins_pct", {}).items():
        css.append(f"  --margin-{k}: {v}%;")
    if t.get("size_pct"):
        css.append(f"  --type-size: {t['size_pct']}vh;")
    if t.get("tracking") is not None:
        css.append(f"  --type-tracking: {t['tracking']}em;")
    if style.get("motion", {}).get("ease"):
        css.append(f"  /* ease: {style['motion']['ease']} */")
    css.append("}")
    (out / "theme.css").write_text("\n".join(css) + "\n", "utf-8")

    ts = {"size": [f["width"], f["height"]], "fps": f.get("fps") or 30, "duration": f.get("duration"),
          "palette": pal, "font": {"family": fam, "weights": t.get("weights") or [400, 600],
                                   "case": t.get("case") or "sentence", "tracking": t.get("tracking"),
                                   "sizePct": t.get("size_pct")},
          "margins": style.get("layout", {}).get("margins_pct", {}),
          "pace": style.get("pace", {}), "motion": style.get("motion", {})}
    (out / "theme.ts").write_text(
        "// Generated by launchxd-inspire style.py from style.json. Edit style.json, then export again.\n"
        f"export const style = {json.dumps(ts, indent=2, ensure_ascii=False)} as const;\n"
        "export default style;\n", "utf-8")

    th = {"size": [f["width"], f["height"]], "fps": f.get("fps") or 30,
          "theme": {"ground": pal["ground"], "ink": pal["ink"], "dim": pal.get("dim"),
                    "accent": pal.get("accent", pal["ink"]), "card": pal.get("card"), "pattern": "none"}}
    th["theme"] = {k: v for k, v in th["theme"].items() if isinstance(v, str)}
    (out / "talking-head.json").write_text(json.dumps(th, indent=1), "utf-8")

    # a swatch card to put beside the reference sheet
    keys = list(pal)
    def fill(v, w):  # a hex colour, or a gradient across the swatch
        stops = [L.rgb_of(h) for h in (v if isinstance(v, list) else [v])]
        if len(stops) == 1:
            return np.tile((stops[0] * 255).astype(np.uint8), (sw, w, 1))
        x = np.linspace(0, len(stops) - 1, w)
        i0 = np.minimum(x.astype(int), len(stops) - 2)
        t = (x - i0)[:, None]
        row = np.array(stops)[i0] * (1 - t) + np.array(stops)[i0 + 1] * t
        return np.tile((row * 255).astype(np.uint8)[None], (sw, 1, 1))
    sw = 160
    img = np.zeros((sw + 40, sw * len(keys), 3), np.uint8) + 18
    for i, k in enumerate(keys):
        img[:sw, i * sw:(i + 1) * sw] = fill(pal[k], sw)
        L.stamp(img, k, i * sw + 4, 4, 2)
        L.stamp(img, pal[k] if isinstance(pal[k], str) else "GRADIENT", i * sw + 4, sw + 8, 2)
    L.write_image(img, out / "palette.png")
    print(f"Wrote {out}/theme.css, theme.ts, talking-head.json and palette.png")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    a1 = sub.add_parser("init", help="style.json and STYLE.md from dna.json")
    a1.add_argument("dna", type=Path)
    a1.add_argument("--out", type=Path, default=Path("."))
    a2 = sub.add_parser("export", help="theme files from style.json")
    a2.add_argument("style", type=Path)
    a2.add_argument("--out", type=Path, default=Path("theme"))
    a3 = sub.add_parser("check", help="contrast and empty fields")
    a3.add_argument("style", type=Path)
    a = ap.parse_args()
    if a.cmd == "init":
        a.out.mkdir(parents=True, exist_ok=True)
        if (a.out / "style.json").exists():
            raise SystemExit(f"{a.out / 'style.json'} exists. Edit it, or init into another folder.")
        init(json.loads(a.dna.read_text("utf-8")), a.out)
    elif a.cmd == "export":
        st = json.loads(a.style.read_text("utf-8"))
        check(st)
        export(st, a.out)
    else:
        check(json.loads(a.style.read_text("utf-8")))


if __name__ == "__main__":
    main()
