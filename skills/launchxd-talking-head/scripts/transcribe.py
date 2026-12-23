#!/usr/bin/env python3
"""Word-timed transcript of a recording, for cutting, captions and word-cued animation.

    python transcribe.py footage/take.mp4 --out work/words.json
    python transcribe.py take.mp4 --out work/words.json --prompt "LaunchXd, Remotion, Rishabh"
    python transcribe.py take.mp4 --out work/words.json --fix "Launch XD=LaunchXd" --fix "remotion=Remotion"
    python transcribe.py work/words.json --text            # print the transcript with times

Engines, in order: whisper.cpp (`whisper-cli`, brew install whisper-cpp) with a ggml model, then
faster-whisper (pip install faster-whisper). A model is looked for in --model,
$LAUNCHXD_WHISPER_MODEL, ~/.cache/launchxd/whisper and the usual whisper.cpp folders. If none is
found, ggml-base.en (148 MB) is downloaded once to ~/.cache/launchxd/whisper. Pass --size small for
better names and accents (466 MB). The audio stays on this machine.

--prompt lists names and terms the speaker says, so they are spelled right. --fix rewrites what
was still misheard, `heard=written`, matched on whole words, case-insensitively.
Output: {"source", "duration", "engine", "words": [{"w": "Hi,", "s": 0.22, "e": 0.51, "p": 0.89}]}.
"""

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from thlib import clock, die, load, need, probe, save, sentences  # noqa: E402

CACHE = Path.home() / ".cache" / "launchxd" / "whisper"
# One fixed revision of whisper.cpp's own models, and the SHA-256 of each file in it: what is downloaded is what was
# checked, whatever the repository holds later.
HF = "https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/"
MODELS = {
    "base": "60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe",
    "base.en": "a03779c86df3323075f5e796cb2ce5029f00ec8869eee3fdfb897afe36c6d002",
    "large-v1": "7d99f41a10525d0206bddadd86760181fa920438b6b33237e3118ff6c83bb53d",
    "large-v2": "9a423fe4d40c82774b6af34115b8b935f34152246eb19e80e376071d3f999487",
    "large-v3": "64d182b440b98d5203c4f9bd541544d84c605196c4f7b845dfa11fb23594d1e2",
    "large-v3-turbo": "1fc70f774d38eb169993ac391eea357ef47c88757ef72ee5943879b7e8e2bc69",
    "medium": "6c14d5adee5f86394037b4e4e8b59f1673b6cee10e3cf0b11bbdbee79c156208",
    "medium.en": "cc37e93478338ec7700281a7ac30a10128929eb8f427dda2e865faa8f6da4356",
    "small": "1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b",
    "small.en": "c6138d6d58ecc8322097e0f987c32f1be8bb0a18532a3f88f734d1bbf9c41e5d",
    "tiny": "be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21",
    "tiny.en": "921e4cf8686fdd993dcd081a5da5b6c365bfde1162e72b08d75ac75289920b1f",
}
SEARCH = [
    CACHE,
    Path.home() / ".cache" / "whisper.cpp",
    Path.home() / ".cache" / "whisper",
    Path("/opt/homebrew/share/whisper-cpp/models"),
    Path("/usr/local/share/whisper-cpp/models"),
    Path("/usr/share/whisper-cpp/models"),
]
PREFER = ["large-v3-turbo", "medium.en", "medium", "small.en", "small", "base.en", "base"]


def fetch_model(url, to, sha256):
    """Download to a side file and keep it only when it is the file that was checked."""
    digest = hashlib.sha256()
    with urllib.request.urlopen(url, timeout=120) as r, to.open("wb") as fh:
        while chunk := r.read(1 << 20):
            digest.update(chunk)
            fh.write(chunk)
    if digest.hexdigest() != sha256:
        to.unlink()
        die(f"The model from {url} is not the expected file. Nothing was kept.")


def find_model(explicit, size, lang):
    if explicit:
        p = Path(explicit).expanduser()
        if not p.is_file():
            die(f"No model at {p}.")
        return p
    env = os.environ.get("LAUNCHXD_WHISPER_MODEL")
    if env and Path(env).is_file():
        return Path(env)
    english = lang in (None, "en", "auto")
    found = {}
    for folder in SEARCH:
        if folder.is_dir():
            for f in folder.glob("ggml-*.bin"):
                name = f.stem[5:]
                if "silero" in name or "vad" in name:
                    continue
                found.setdefault(name, f)
    wanted = [f"{size}.en", size] if (size and english) else ([size] if size else [])
    for name in wanted + ([] if size else PREFER):
        if name in found and (english or not name.endswith(".en")):
            return found[name]
    name = f"{size or 'base'}{'.en' if english else ''}"
    if name not in MODELS:
        die(f"No whisper.cpp model called {name}. Choose from: {', '.join(MODELS)}; or pass a file with --model.")
    CACHE.mkdir(parents=True, exist_ok=True)
    dest = CACHE / f"ggml-{name}.bin"
    print(f"Downloading the whisper.cpp model ggml-{name}.bin to {CACHE} (one time).", file=sys.stderr)
    tmp = dest.with_suffix(".part")
    fetch_model(HF + dest.name, tmp, MODELS[name])
    tmp.rename(dest)
    return dest


def extract(src, wav):
    need("ffmpeg")
    subprocess.run(["ffmpeg", "-hide_banner", "-v", "error", "-y", "-i", str(src), "-vn", "-ac", "1",
                    "-ar", "16000", "-c:a", "pcm_s16le", str(wav)], check=True)


def style(prompt):
    """Whisper copies the prompt's style: bare names make it drop punctuation. Give it a sentence."""
    p = prompt.strip()
    return p if p.endswith((".", "?", "!")) else f"Hello, and welcome. Names in this talk: {p}."


def whisper_cpp(wav, model, lang, prompt, tmp):
    cmd = ["whisper-cli", "-m", str(model), "-f", str(wav), "-ml", "1", "-sow", "-ojf",
           "-of", str(Path(tmp) / "w"), "-np"]
    cmd += ["-l", lang or "auto"]
    if prompt:
        cmd += ["--prompt", style(prompt)]
    subprocess.run(cmd, check=True, capture_output=True)
    data = json.loads((Path(tmp) / "w.json").read_text("utf8", errors="replace"))
    words = []
    for seg in data.get("transcription", []):
        text = seg.get("text", "")
        if not text.strip() or text.strip().startswith("[") and text.strip().endswith("]"):
            continue
        s, e = seg["offsets"]["from"] / 1000, seg["offsets"]["to"] / 1000
        probs = [t.get("p", 1.0) for t in seg.get("tokens", []) if not t.get("text", "").startswith("[_")]
        p = min(probs) if probs else 1.0
        alnum = any(c.isalnum() for c in text)
        if words and (not text.startswith(" ") or not alnum):
            # a sub-word piece or punctuation: join it to the word before, keep that word's end
            words[-1]["w"] += text.strip()
            if alnum:
                words[-1]["e"] = e
                words[-1]["p"] = min(words[-1]["p"], p)
            continue
        if not alnum:
            continue
        words.append({"w": text.strip(), "s": s, "e": e, "p": p})
    return words, f"whisper.cpp {model.stem}"


def faster(wav, size, lang, prompt):
    try:
        from faster_whisper import WhisperModel
    except ImportError:
        return None
    model = WhisperModel(size or "base", device="auto", compute_type="int8")
    segs, _ = model.transcribe(str(wav), language=None if lang in (None, "auto") else lang,
                               word_timestamps=True, initial_prompt=style(prompt) if prompt else None)
    words = []
    for seg in segs:
        for w in seg.words or []:
            words.append({"w": w.word.strip(), "s": w.start, "e": w.end, "p": w.probability})
    return words, f"faster-whisper {size or 'base'}"


def apply_fixes(words, fixes):
    """Rewrite misheard words. Same word count: word by word; otherwise one merged word."""
    bare = lambda w: re.sub(r"[^\w']", "", w).lower()
    for fix in fixes:
        if "=" not in fix:
            die(f"--fix takes heard=written, got {fix!r}.")
        heard, written = (x.strip() for x in fix.split("=", 1))
        hw, ww = [h.lower() for h in heard.split()], written.split()
        n, i, out = len(hw), 0, []
        while i < len(words):
            seg = words[i:i + n]
            if n and len(seg) == n and [bare(w["w"]) for w in seg] == hw:
                tail = re.search(r"[^\w']*$", seg[-1]["w"]).group(0)
                if len(ww) == n:
                    out += [dict(w, w=new) for w, new in zip(seg, ww)]
                    out[-1]["w"] += tail
                else:
                    out.append({"w": written + tail, "s": seg[0]["s"], "e": seg[-1]["e"],
                                "p": min(w["p"] for w in seg)})
                i += n
            else:
                out.append(words[i])
                i += 1
        words = out
    return words


def tidy(words):
    """Monotonic, non-overlapping times; whisper sometimes stretches a word across a pause."""
    for i, w in enumerate(words):
        w["s"] = round(max(w["s"], words[i - 1]["s"] if i else 0), 3)
        w["e"] = round(max(w["e"], w["s"] + 0.04), 3)
        if i + 1 < len(words) and w["e"] > words[i + 1]["s"]:
            w["e"] = round(max(w["s"] + 0.04, words[i + 1]["s"]), 3)
        w["p"] = round(float(w["p"]), 2)
    return words


def show(data):
    words = data["words"]
    for idx in sentences(words):
        a, b = words[idx[0]], words[idx[-1]]
        low = [words[i]["w"] for i in idx if words[i]["p"] < 0.4]
        flag = f"   ? {' '.join(low)}" if low else ""
        print(f"{clock(a['s'])}–{clock(b['e'])}  {' '.join(words[i]['w'] for i in idx)}{flag}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("source", help="video or audio file, or an existing words.json with --text")
    ap.add_argument("--out", help="words.json to write")
    ap.add_argument("--model", help="a ggml model file for whisper.cpp")
    ap.add_argument("--size", help="model size to look for or download: base, small, medium")
    ap.add_argument("--lang", default="en", help="spoken language, or auto (default en)")
    ap.add_argument("--prompt", default="", help="names and terms the speaker says")
    ap.add_argument("--fix", action="append", default=[], help="heard=written, repeatable")
    ap.add_argument("--text", action="store_true", help="print the transcript by sentence")
    a = ap.parse_args()

    src = Path(a.source)
    if src.suffix == ".json":
        data = load(src)
        if a.fix:
            data["words"] = tidy(apply_fixes(data["words"], a.fix))
            save(a.out or src, data)
        show(data)
        return
    if not src.is_file():
        die(f"No file at {src}.")
    if not a.out:
        die("Pass --out work/words.json.")
    info = probe(src)
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / "a.wav"
        extract(src, wav)
        result = None
        if shutil.which("whisper-cli"):
            model = find_model(a.model, a.size, a.lang)
            result = whisper_cpp(wav, model, a.lang, a.prompt, tmp)
        else:
            result = faster(wav, a.size, a.lang, a.prompt)
        if result is None:
            die("No speech engine. Install whisper.cpp (brew install whisper-cpp) or pip install faster-whisper.")
    words, engine = result
    if not words:
        die("No speech found in the recording.", 1)
    words = tidy(apply_fixes(words, a.fix))
    data = {"source": str(src.resolve()), "duration": info["duration"], "engine": engine, "words": words}
    save(a.out, data)
    n = len(words)
    span = words[-1]["e"] - words[0]["s"]
    print(f"{n} words in {span:.1f} s ({60 * n / max(span, 0.1):.0f} words a minute) -> {a.out}")
    if a.text:
        show(data)


if __name__ == "__main__":
    main()
