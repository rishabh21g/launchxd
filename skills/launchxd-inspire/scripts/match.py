#!/usr/bin/env python3
"""Compare your film with the reference it was inspired by.

    python match.py study/x-1234/dna.json out/film.mp4 --out work/match
    python match.py study/x-1234/dna.json out/film.mp4 --ref refs/x-1234/1234.mp4 --strict

Reads the reference's dna.json, measures the film the same way and reports, row by row,
whether the format, palette roles, look, pace, layout and sound landed close to the reference.
It also looks for frames of the film that are near-copies of reference frames: those must go.

Writes match.json and side-by-side.jpg (the reference above, the film below, at the same
points of each). --strict exits 1 when anything is off or copied.
"""

import argparse
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import dna as D  # noqa: E402
import insplib as L  # noqa: E402


def verdict(value, close, near):
    return "close" if value <= close else "near" if value <= near else "off"


def ratio_gap(a, b):
    if not a or not b:
        return None
    return abs(np.log(b / a))


def palette_rows(ref, new):
    rows = []
    cand = [s["hex"] for s in new["swatches"]] + [a["hex"] for a in new["accents"]] + list(new["roles"].values())
    cand_lab = np.array([L.lab_of_hex(h) for h in cand])
    for role, hx in ref["roles"].items():
        if role in ref.get("derived", []):
            continue
        de = L.delta_e(L.lab_of_hex(hx)[None], cand_lab)
        i = int(np.argmin(de))
        rows.append({"what": f"colour {role}", "ref": hx, "new": cand[i], "gap": f"ΔE {de[i]:.1f}",
                     "verdict": verdict(de[i], 6, 12)})
    ref_lab = np.array([L.lab_of_hex(s["hex"]) for s in ref["swatches"]] +
                       [L.lab_of_hex(a["hex"]) for a in ref["accents"]])
    for s in new["swatches"]:
        if s["share"] >= 0.05:
            de = float(L.delta_e(L.lab_of_hex(s["hex"])[None], ref_lab).min())
            if de > 15:
                rows.append({"what": "colour not in the reference", "ref": "", "new": s["hex"],
                             "gap": f"{round(s['share'] * 100)}% of the film, ΔE {de:.0f}", "verdict": "off"})
    lr, ln = ref["look"], new["look"]
    rows.append({"what": "mode", "ref": lr["mode"], "new": ln["mode"], "gap": "",
                 "verdict": "close" if lr["mode"] == ln["mode"] else "off"})
    for k, c, n in (("brightness", 6, 12), ("contrast", 8, 16), ("colourfulness", 5, 10)):
        g = abs(lr[k] - ln[k])
        rows.append({"what": k, "ref": lr[k], "new": ln[k], "gap": f"{g:.1f}", "verdict": verdict(g, c, n)})
    return rows


def pace_rows(ref, new):
    rows = []
    rp, np_ = ref.get("pace"), new.get("pace")
    if not rp or not np_:
        return rows
    for k in ("median_shot", "changes_per_10s"):
        g = ratio_gap(rp[k], np_[k])
        if g is not None:
            rows.append({"what": k.replace("_", " "), "ref": rp[k], "new": np_[k], "gap": f"×{np.exp(g):.2f}",
                         "verdict": verdict(g, np.log(1.25), np.log(1.6))})
    if rp["first_change"] is not None and np_["first_change"] is not None:
        g = abs(rp["first_change"] - np_["first_change"])
        rows.append({"what": "first change", "ref": rp["first_change"], "new": np_["first_change"],
                     "gap": f"{g:.2f} s", "verdict": verdict(g, 0.5, 1.2)})
    g = np_["longest_hold"] - rp["longest_hold"]
    rows.append({"what": "longest still hold", "ref": rp["longest_hold"], "new": np_["longest_hold"],
                 "gap": f"{g:+.2f} s", "verdict": verdict(max(0, g), 0.75, 1.5)})
    a, b = np.array(rp["curve_2s"], float), np.array(np_["curve_2s"], float)
    if len(a) >= 3 and len(b) >= 3:
        x = np.linspace(0, 1, 12)
        ra = np.interp(x, np.linspace(0, 1, len(a)), a)
        rb = np.interp(x, np.linspace(0, 1, len(b)), b)
        if ra.std() > 0 and rb.std() > 0:
            r = float(np.corrcoef(ra, rb)[0, 1])
            rows.append({"what": "shape of the pace", "ref": "", "new": "", "gap": f"r {r:.2f}",
                         "verdict": "close" if r >= 0.5 else "near" if r >= 0.2 else "off"})
    return rows


def layout_rows(ref, new):
    rl, nl = ref["layout"], new["layout"]
    g = abs(rl["empty_share"] - nl["empty_share"])
    rows = [{"what": "empty space", "ref": rl["empty_share"], "new": nl["empty_share"], "gap": f"{g:.2f}",
             "verdict": verdict(g, 0.08, 0.16)}]
    d = float(np.hypot(*(np.array(rl["centre"]) - np.array(nl["centre"]))))
    rows.append({"what": "where the detail sits", "ref": rl["centre"], "new": nl["centre"], "gap": f"{d:.2f}",
                 "verdict": verdict(d, 0.08, 0.16)})
    return rows


def sound_rows(ref, new):
    rs, ns = ref.get("sound"), new.get("sound")
    if not rs:
        return []
    if not ns:
        return [{"what": "sound", "ref": "yes", "new": "none", "gap": "", "verdict": "off"}]
    rows = []
    if rs.get("lufs") is not None and ns.get("lufs") is not None:
        g = abs(rs["lufs"] - ns["lufs"])
        rows.append({"what": "loudness", "ref": rs["lufs"], "new": ns["lufs"], "gap": f"{g:.1f} LU",
                     "verdict": verdict(g, 2, 4)})
    if rs.get("bpm") and ns.get("bpm"):
        g = min(abs(np.log2(ns["bpm"] / rs["bpm"]) - k) for k in (-1, 0, 1))
        rows.append({"what": "tempo", "ref": rs["bpm"], "new": ns["bpm"], "gap": f"×{2 ** g:.2f}",
                     "verdict": verdict(g, np.log2(1.06), np.log2(1.15))})
    if rs.get("bpm") and rs.get("cuts_on_onset") is not None and ns.get("cuts_on_onset") is not None:
        g = abs(rs["cuts_on_onset"] - ns["cuts_on_onset"])
        rows.append({"what": "cuts on an onset", "ref": rs["cuts_on_onset"], "new": ns["cuts_on_onset"],
                     "gap": f"{g:.2f}", "verdict": verdict(g, 0.2, 0.4)})
    return rows


def prints(arr):
    """Zero-mean, unit-length 32×32 luma thumbnails, and which frames have enough detail to compare."""
    Y = arr.astype(np.float32) @ np.array([0.299, 0.587, 0.114], np.float32)
    out = np.zeros((len(arr), 1024), np.float32)
    busy = np.zeros(len(arr), bool)
    for i, y in enumerate(Y):
        small = L.resize(np.repeat(y[..., None], 3, -1).clip(0, 255).astype(np.uint8), 32, 32)[..., 0]
        v = small.astype(np.float32).ravel()
        v -= v.mean()
        n = float(np.linalg.norm(v))
        busy[i] = y.std() > 12 and n > 0
        out[i] = v / n if n else v
    return out, busy


def copies(ref_arr, ref_t, new_arr, new_t, limit=0.96):
    """Film frames whose picture correlates with a reference frame above `limit`."""
    rp, rb = prints(ref_arr)
    npr, nb = prints(new_arr)
    if not rb.any() or not nb.any():
        return []
    sim = npr[nb] @ rp[rb].T
    best = sim.max(1)
    which = sim.argmax(1)
    nt, rt = np.asarray(new_t)[nb], np.asarray(ref_t)[rb]
    return [{"film": round(float(nt[i]), 2), "reference": round(float(rt[which[i]]), 2),
             "correlation": round(float(best[i]), 3)} for i in np.where(best >= limit)[0]]


def side_by_side(ref_path, ref_info, new_path, new_info, dest, n=8, h=180):
    def tiles(path, info, label):
        w = max(2, int(round(h * info["width"] / info["height"] / 2)) * 2)
        out = []
        for p in np.linspace(0.06, 0.94, n):
            t = 0.0 if info["still"] else p * info["duration"]
            img = L.frame_at(path, t, (w, h)).copy()
            L.stamp(img, f"{label} {t:.1f}S", 3, 3)
            out.append(img)
        return out, w
    a, wa = tiles(ref_path, ref_info, "REF")
    b, wb = tiles(new_path, new_info, "NEW")
    width = max(wa, wb)

    def pad(img):
        if img.shape[1] == width:
            return img
        canvas = np.zeros((h, width, 3), np.uint8) + 18
        x = (width - img.shape[1]) // 2
        canvas[:, x:x + img.shape[1]] = img
        return canvas
    L.write_image(L.grid([pad(t) for t in a + b], n), dest)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("reference", type=Path, help="The reference's dna.json")
    ap.add_argument("film", type=Path, help="Your exported film")
    ap.add_argument("--ref", type=Path, help="The reference movie, if dna.json's path has moved")
    ap.add_argument("--out", type=Path, default=Path("work/match"))
    ap.add_argument("--strict", action="store_true", help="Exit 1 if anything is off or copied")
    a = ap.parse_args()

    ref = json.loads(a.reference.read_text("utf-8"))
    ref_path = a.ref or Path(ref["file"])
    if not ref_path.exists():
        alt = (a.reference.parent / ref["file"])
        ref_path = alt if alt.exists() else ref_path
    if not ref_path.exists():
        raise SystemExit(f"Can't find the reference movie {ref_path}. Pass --ref.")
    new, d = D.study(a.film)
    if new["format"]["kind"] == "movie" and new["format"]["audio"]:
        D.add_sound(new, a.film, [s["start"] for s in new["shots"][1:]], d["rate"])

    rf, nf = ref["format"], new["format"]
    rows = [{"what": "frame", "ref": rf["aspect"], "new": nf["aspect"], "gap": "",
             "verdict": "close" if rf["aspect"] == nf["aspect"] else "off"}]
    if rf.get("duration") and nf.get("duration"):
        g = ratio_gap(rf["duration"], nf["duration"])
        rows.append({"what": "length", "ref": rf["duration"], "new": nf["duration"], "gap": f"×{np.exp(g):.2f}",
                     "verdict": verdict(g, np.log(1.15), np.log(1.4))})
    if rf.get("fps") and nf.get("fps"):
        rows.append({"what": "rate", "ref": rf["fps"], "new": nf["fps"], "gap": "",
                     "verdict": "close" if abs(rf["fps"] - nf["fps"]) < 0.5 else "near"})
    rows += palette_rows(ref["palette"], new["palette"])
    rows += pace_rows(ref, new)
    rows += layout_rows(ref, new)
    rows += sound_rows(ref, new)

    ref_arr, ref_t, ref_info, _ = D.load(ref_path, 12.0)
    copied = copies(ref_arr, ref_t, d["arr"], d["times"])

    a.out.mkdir(parents=True, exist_ok=True)
    side_by_side(ref_path, ref_info, a.film, d["info"], a.out / "side-by-side.jpg")
    report = {"reference": str(ref_path), "film": str(a.film), "rows": rows, "copied_frames": copied,
              "film_dna": {k: v for k, v in new.items() if k != "shots"}}
    (a.out / "match.json").write_text(json.dumps(report, indent=1, default=str), "utf-8")

    mark = {"close": "✓", "near": "~", "off": "✗"}
    w = max(len(r["what"]) for r in rows)
    for r in rows:
        print(f"{mark[r['verdict']]} {r['what']:<{w}}  ref {str(r['ref']):<12} film {str(r['new']):<12} {r['gap']}")
    off = [r for r in rows if r["verdict"] == "off"]
    if copied:
        span = ", ".join(f"{c['film']}s≈ref {c['reference']}s" for c in copied[:8])
        print(f"✗ {len(copied)} frame(s) are near-identical to reference frames: {span}. "
              "Look at them; anything taken from the reference must be replaced with your own material.")
    else:
        print("✓ no frame of the film is a near-copy of the reference")
    print(f"{sum(r['verdict'] == 'close' for r in rows)} close, {sum(r['verdict'] == 'near' for r in rows)} near, "
          f"{len(off)} off. See {a.out}/side-by-side.jpg")
    if a.strict and (off or copied):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
