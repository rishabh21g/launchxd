---
name: launchxd-sound
description: Design, place, mix and check the sound of a film - decide what gets a sound and what stays silent, fit music to the cut, clean up a voice, keep music under speech, set loudness and true peak for where the film will be shown, and find clipping, dead silence and clicks at cuts. Works on any video file and on films made with the LaunchXd kit. Use when a film needs sound or a better mix, when the music drowns the voice, when a video is too quiet or too loud, when cuts click, or when the audio needs a check before publishing.
license: MIT
compatibility: Python 3.10+, NumPy and FFmpeg 6+. Works offline.
---

# LaunchXd Sound

Good film sound is mostly decisions about what stays silent. The voice comes first, the music carries the feeling, and a few effects make contact feel real. This skill owns those decisions, the mix and the check.

**You cannot listen. The scripts measure.** A number can prove that a file is clipped. It cannot prove that a sound is right. Say which of the two you did, and hand the person the short list to judge by ear.

## Who does what

| Job | Where |
| --- | --- |
| Rules, levels and placement of effects in a launch film | `launchxd`, `references/sound-design.md`. Its rules stand. This skill does not loosen them. |
| Effects and tracks for a kit film, where a track lifts, which start fits the hit | the kit's `scripts/sfx.mjs` (`list`, `get`, `shortlist`, `analyze`, `fit`, `credits`) |
| Any other sound or music file, and its licence record | `launchxd-assets`, `fetch.py` |
| A score for a Python film, comparing two tracks by ear, a synthetic voice | `launchxd-studio`: `sound.py`, `rhythm.py`, `listen.py`, `voice.py` |
| Cutting speech, and the mix inside a talking-head edit | `launchxd-talking-head`: `cut.py`, `compose.py` |
| **What to sound and why, a mix for any video, and the check for all of them** | here |

If one of these is not installed, go on without it and say what is missing. Never put a sound file in a repository, and never use one without its licence record.

## Set up

`<S>` is this skill's `scripts` folder. Check once: `ffmpeg -version` and `python3 -c "import numpy"`. If NumPy is missing, install it in the film's own `.venv`, never into the system:

```sh
python3 -m venv .venv && .venv/bin/python -m pip install numpy
```

## 1. Name the kind of film

This picks safe levels for the scripts, nothing more: `launch`, `talking-head`, `tutorial`, `vlog` or `cinematic`, whichever has the closest balance of voice, music and place. What the film should feel like, and whether it wants music at all, comes from its `EDIT.md` or brief.

| | Leads | Music under a voice | Effects | Must not happen |
| --- | --- | --- | --- | --- |
| **launch** | music | 8-12 LU under | few, dry, short, quiet; about one a second at most | chimes, risers, whooshes, an effect on the ending |
| **talking-head** | voice | 16-22 LU under | a tick or a tap on a card, or none | dead air at a cut, music that fights a word |
| **tutorial** | voice | 20 LU or more under, or none | the real clicks and keys, only where they teach | music that loops for ten minutes |
| **vlog** | voice and place | 14-20 LU under | the real sound of the place first | natural sound cut away under music |
| **cinematic** | place, then music | 10-18 LU under | what is seen, at its own size and length | one level all the way through |

## 2. Spot the film

Read [spotting.md](references/spotting.md). Watch the film, then list its moments:

```sh
python <S>/spot.py film.mp4 --out spots.json
python <S>/spot.py out/main.mp4 --cut-ts src/films/main/cut.ts --words src/films/main/words.json   # a kit film of someone's video
```

Every row is a candidate with a default, and the default is nearly always silence. Give a row a `sound` only when you can write its `why` in five words. Show the person the short list before fetching anything if they asked to be involved.

## 3. Choose the material

Fetch only what the list asks for. For music read [music.md](references/music.md): choose for the film's world, find the bar that starts well, land its lift on the film's turn, and end it on purpose.

## 4. Mix

**A film made with the LaunchXd kit** keeps its sound in the film: `<Music>`, `<Cues>` and the footage's volume. A mix made outside is lost at the next export. Write the cue sheet, let the script work out the levels, and put its answer in the source:

```sh
python <S>/mix.py sound.json --kit 30
```

**Any other video** is mixed to a new file. The picture is copied, never encoded again:

```json
{
  "kind": "talking-head",
  "video": "film.mp4",
  "out": "out/film-sound.mp4",
  "voice": [{ "file": "film.mp4", "clean": "light" }],
  "music": [{ "file": "audio/bed.mp3", "from": 12.4, "fade_out": 2 }],
  "effects": [{ "file": "audio/tap.wav", "at": 6.1, "over": 6, "why": "the price card lands" }]
}
```

```sh
python <S>/mix.py sound.json --plan           # levels and warnings, writes nothing
python <S>/mix.py sound.json --stems stems    # the film, and voice, music and effects apart
```

The script levels the voice, puts the music the right distance under it, brings the music up in long pauses, lands each effect's attack on its time, and sets loudness and true peak. [mix.md](references/mix.md) has every field, the reasons and the repairs for a bad voice.

## 5. Check the finished file

Always check the file people will get, after its last encode:

```sh
python <S>/check.py out/film.mp4 --kind talking-head --voice stems/voice.wav --music stems/music.wav
python <S>/check.py out/main.mp4 --kind vlog --cut-ts src/films/main/cut.ts --words src/films/main/words.json
```

`CHANGE` lines say what to do. `LISTEN` lines were not measured, or need a person. Fix the cause and check again. A flat, clipped voice is not mended by turning it down, and a quiet film is not mended by a louder click.

## 6. Hand over

Give the film, the cue sheet and the credits. Say in plain words what was measured, what was changed, and what the person should listen for: on a phone speaker, on headphones, and once at low volume. If the file has no licence record for a sound, it does not ship.

Sources and licences: [credits.md](references/credits.md).
