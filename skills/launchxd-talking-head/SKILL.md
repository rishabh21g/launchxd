---
name: launchxd-talking-head
description: Make a talking-head video with clean animation and clear storytelling - a founder announcement, a launch, an explainer, an update or a story told to camera. Start from raw footage, from an existing talking-head video, or from nothing (it writes the script, a teleprompter and a shot list to record). Use for cutting a recording tight, word-timed captions, words that appear beside the speaker, punch-ins and second angles, animated cutaways, name, logo and number cards, the mix and the review.
license: MIT
compatibility: Python 3.10+, FFmpeg 6+. Transcription uses whisper.cpp (whisper-cli) or faster-whisper. Rendering uses NumPy and skia-python. Works offline once a speech model is downloaded.
---

# LaunchXd Talking Head

A talking-head video works when two things happen together. **The person earns trust and the pictures make every claim concrete.** The face carries who, why, belief and thanks. The graphics carry numbers, lists, mechanisms and the product. The picture changes with each new thought, at a pace that suits this speaker and this viewer.

Deliver a playable film with its editable project: `edit.json`, `cut.json`, the scripts' commands and the sources. Below, `<T>` means this skill's `scripts` folder. Run everything from the film folder.

## Choose the way in

- **Raw footage of a person talking.** Find the story in what they said, cut it, then build the animation on it. Follow every step below.
- **A finished talking-head video that needs animation.** Treat it as footage. Transcribe it and use `cut.py --keep-retakes --keep-fillers --pause 9` to keep its edit as it is. Then add the layers. If it already has burned-in captions, turn ours off.
- **No video yet.** Write the script first ([story.md](references/story.md)). Open `assets/prompter.html` to read it to camera, and follow [recording.md](references/recording.md) for framing, light and sound. Without a camera, use a voice recording with a still portrait or cutaways only. When the brief allows, use a synthetic voice from LaunchXd Studio's `voice.py`. Never make a real person's likeness say anything without their consent.

## Set up

Do this once per film, from the film folder, before the first script. Check what is there, using `.venv/bin/python` instead if the film already has one:

```sh
ffmpeg -version && ffprobe -version
python3 -c "import sys, numpy, skia; assert sys.version_info >= (3, 10)"
```

If the Python check fails, install the packages in the film's own `.venv`, never into the system or this skill:

```sh
python3 -m venv .venv          # Python 3.10+; or: uv venv -p 3.12 .venv
.venv/bin/python -m pip install numpy skia-python
# with uv: uv pip install --python .venv/bin/python numpy skia-python
```

Then use `.venv/bin/python` wherever this skill says `python` (`.venv\Scripts\python.exe` on Windows), and keep `.venv/` out of git. If FFmpeg or Python itself is missing, ask before installing it, because that changes the person's system: `brew install ffmpeg` on macOS, `sudo apt-get install ffmpeg` on Debian or Ubuntu, `winget install Gyan.FFmpeg` on Windows.

Transcription also needs a speech engine. If `whisper-cli` is not on PATH, add `faster-whisper` to the same `.venv`. The first transcription downloads a speech model.

## 1. Find the story

Read [story.md](references/story.md) before cutting anything. If LaunchXd's `references/editing.md` is installed, follow it and write `EDIT.md`: what this video is, for whom, its own pace and what to leave alone. The spoken words say what matters and when. The post's caption or the request says who it is for and why. Then write the **one sentence** the viewer should repeat, then pick the arc: an announcement, a launch, an explainer, an origin story or an update. Mark the hook. The news or the tension must land by about 4 s. A name and title may come first only when the speaker is the reason to watch.

For footage, run `transcribe.py` and read the sentences as a paper edit. Keep the lines that serve the one sentence. Drop warm-ups, repeats and asides even when they're good. A 45 s film usually holds 8–12 sentences.

```sh
python <T>/transcribe.py footage/take.mp4 --out work/words.json --prompt "LaunchXd, Remotion" --text
python <T>/transcribe.py work/words.json --fix "launch XD=LaunchXd"     # fix what was misheard
```

## 2. Cut it tight

```sh
python <T>/cut.py work/words.json --out work/cut.json --render work/rough.mp4
python <T>/cut.py work/words.json --out work/cut.json --drop 4 --keep 7 --only 2-12
```

`cut.py` drops fillers, retakes (it keeps the later take), false starts and stutters. Each boundary is set by where the voice actually starts and stops, and aligned to the frame grid. Read the printed paper edit and watch `rough.mp4` once. Set `--pause` from the pace you decided. The reference founder film runs at 222 words a minute with almost no breath between sentences. That suits an announcement; a lesson, a story or a calm speaker needs more air, and `--pause` gives it.

## 3. Plan beats, then pictures

Write `BEATS.md`. Give each sentence one row: its time from `cut.json`, its job (who, news, why, problem, proof, ask) and its picture. Use the grammar in [edit-grammar.md](references/edit-grammar.md):

- **On camera** for introductions, beliefs, the turn ("that's why we built…"), gratitude and the ask.
- **On camera with a card** for a name, a number, logos or a short phrase in the open space beside the head.
- **Cutaway** for anything abstract: a list, a mechanism, the product, a before and after. The voice continues over it.

Something new arrives when the viewer is ready for it. In the reference that is every 2–3 s, with about half the running time on the face. Let `EDIT.md` set both for this film. Make each list of three into three pictures that arrive on their words.

Find assets as [assets.md](references/assets.md) describes. That means the user's own screens and marks, LaunchXd Assets for open fonts, logos, photos and sound, and web search or Pinterest for references only (`python <T>/refs.py get <link>` saves them to a private mood board), unless the rights are clear.

## 4. Build it

Write `edit.json` ([compose.md](references/compose.md) lists every field) and check it before rendering:

```sh
python <T>/compose.py edit.json --plan                     # timeline, longest unchanged stretch, first change
python <T>/compose.py edit.json --stills 0,1.2 --grid      # read the face position off the grid
python <T>/compose.py edit.json --stills 3.4,9.8,21        # look at the hardest frames
python <T>/compose.py edit.json --out work/proof.mp4 --from 8 --to 16 --scale 0.5
python <T>/compose.py edit.json --out out/film.mp4         # add --run-scenes when the edit has custom scenes you wrote or read
```

Set `face` for each angle from a gridded still. Words and cards go in the open space on the other side of the face, never over it. A second camera needs an offset: `python <T>/sync.py footage/front.mp4 footage/side.mp4`. Build cutaways with the built-in `title`, `list` and `media` kinds. For anything richer, use a custom Python scene (`kind: custom`), or a clip rendered with LaunchXd Studio or the Remotion kit and placed as `media`. Keep one brand world: one accent, one sans family, one ground.

## 5. Sound

The voice is the master. `compose.py` keeps it clean with a high-pass and gentle compression. It ducks the music bed under it, adds a few dry effects on visual events and normalises the mix to −14 LUFS with a −1 dBTP true-peak ceiling. Choose music with LaunchXd Studio's listening tools or LaunchXd Assets. Keep it under the voice (`music_db` −16 to −22), let it rise in long cutaways and over the end card, and end on the music alone. No whoosh on every transition.

## 6. Review the export

Run Studio's `review.py` on the export if it's installed. Then:

- **Mute it at phone width.** Can you still follow the story from the face, the words and the cutaways? Are the captions readable and never on the face?
- **Play it at speed.** Note any stretch that drags for this viewer, and any that rushes them. Note any word that appears before it's said. Cards must land on the spoken word, never after it.
- **Listen once.** Check for a clipped word, a breath cut mid-way, a level jump between takes, and music fighting the voice.
- **Check the facts.** Names, numbers, logos and claims must match what was said and what's verified. Label synthetic voices and reconstructed screens.

Fix in `edit.json` and render again. Deliver the film, the project folder and the credits. Keep `refs/` private.
