# Guide

The details behind the [README](../README.md): installing, rendering, briefs and each agent.

## Install

```sh
npx launchxd
```

This installs all eight agents and opens the editor. If you would rather use your agent's own plugin system:

### Claude Code plugin

Run these inside Claude Code, one at a time:

```text
/plugin marketplace add rishabh21g/launchxd
/plugin install launchxd@launchxd
```

### Codex CLI plugin

```sh
codex plugin marketplace add rishabh21g/launchxd
codex plugin add launchxd@launchxd
```

Both plugins include Studio, the Remotion kit, and the sound and assets skills. For new films, ask your agent to use **LaunchXd Studio**.

## Set up rendering

The direction guides work with any renderer. The bundled tools need these:

| Tool | Version | Used for |
| --- | --- | --- |
| Python | 3.10+ (3.12 recommended) | Studio compositor, lettering, mixer, review |
| FFmpeg + ffprobe | with `libx264` | encoding and review |
| Node.js | 22+ | the Remotion kit only |

**1. Install FFmpeg.**

```sh
brew install ffmpeg              # macOS
sudo apt-get install ffmpeg      # Debian / Ubuntu
winget install Gyan.FFmpeg       # Windows (untested)
```

**2. Create a Python environment in your film project**, not inside the skill folder. Studio and Talking head ask your agent to do this when packages are missing. The editor does not need it.

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install numpy scipy skia-python uharfbuzz opencv-python-headless
```

> With [uv](https://docs.astral.sh/uv/): `uv venv -p 3.12 .venv && uv pip install numpy scipy skia-python uharfbuzz opencv-python-headless`

**3. Optional: install the Remotion kit.**

```sh
cd skills/launchxd/kit
npm ci
npx tsc --noEmit
```

**4. Check that everything works.** From a checkout of this repository, render the effects reel and run the pace review:

```sh
python skills/launchxd-studio/scripts/fx_preview.py --sheet out/FX.png --movie out/FX.mp4
python skills/launchxd-studio/scripts/tempo.py out/FX.mp4 --out out/pace.json --tail 1
```

Both commands write to `out/` in the current directory. Git ignores that folder.

## Write a brief

Talk to your agent the way you would talk to a motion designer.

> Use $launchxd-studio to make a 20-second feature film for our translator. Show how the same invitation changes when you write to a friend instead of a new client. Deliver the movie with music, sound effects, credits and editable source.

> Use $launchxd-studio to explain why we don't see a solar eclipse every month. Show me what the Moon's shadow does. Make the answer clear without sound.

> Use $launchxd-studio to make a launch film for our page editor. Use the river in our brochure to show how the new text wrap works.

> Use $launchxd-talking-head to turn footage/take.mp4 into a 45-second announcement of our seed round. Stay on my face for the personal lines and cut away for the numbers and the product.

> Use $launchxd-inspire to make a launch film for our CLI in the style of https://x.com/… Keep its pacing, its colours and the way the words land on the beat.

> Use $launchxd-sound on out/film.mp4: the music drowns my voice. Mix it again, check the levels and tell me what to listen for.

> Use $launchxd-color on public/footage/clip.mp4: it looks flat and a little blue. Grade it only if it needs it.

> Use $launchxd-thumbnail to make three thumbnails for out/film.mp4.
>
> Use $launchxd-posts to make a LinkedIn carousel about our new export.

**Tips**

- **Duration and format:** state them if you need something other than 1920 × 1080, 60 fps and a running time the agent picks.
- **References:** point the agent at a specific moment to study. It compares timing and movement in your local files but builds original artwork.
- **Real products:** the agent checks real docs, assets and the current UI. Keep secrets and personal data out of frame.

### What you get back

1. A playable master, for example `out/MyProduct.mp4`: H.264 Rec.709 with AAC 48 kHz, loudness-checked.
2. Editable source and rebuild commands. To change a line of copy, edit it and re-render.
3. A script and shot list, a credits sheet for any licensed music, and review notes.

## What Studio covers

| Creative decision | Where Studio helps |
| --- | --- |
| What should move first? | [Launch direction](../skills/launchxd-studio/references/launch.md) and a [timed script rehearsal](../skills/launchxd-studio/references/tools.md#play-the-words-before-there-is-a-movie) |
| What stays in place through a cut? | [Lettering and motion](../skills/launchxd-studio/references/type-and-vfx.md) with measured baselines, outlines and spacing |
| How does one shot become another? | [Eight compositing effects](../skills/launchxd-studio/references/effects.md) with runnable examples, masks and timing |
| Which score fits the picture? | [A local listening room](../skills/launchxd-studio/references/tools.md#listen-against-one-picture) for level-matched track switching |
| Where does the edit slow down? | [Pace review](../skills/launchxd-studio/references/effects.md#review-the-weak-seconds), [side-by-side playback](../skills/launchxd-studio/references/tools.md#compare-two-moments) and [export checks](../skills/launchxd-studio/references/tools.md#review-a-delivered-file) |

## Talking-head videos

`launchxd-talking-head` makes films of a person talking to camera: a founder announcement, a launch, an explainer, an update or a story. It was studied from a real founder announcement. The face carries who, why, belief and thanks. The pictures carry the numbers, lists, mechanisms and the product. The voice never stops, and the picture changes with each new thought.

**Start from wherever you are.**

| You have | What the skill does |
| --- | --- |
| **Raw footage** | It transcribes the take, finds the story in what was said and cuts out fillers, retakes, false starts and dead air. Then it builds the animation on the cut. |
| **A finished video** | It keeps the edit as it is and adds the layers: word-timed captions, words beside the speaker, number and logo cards, and cutaways. |
| **Nothing yet** | It writes a founder-style script and loads it into a [teleprompter](../skills/launchxd-talking-head/assets/prompter.html) that runs in your browser. It also gives you a shot list for framing, light and sound. Without a camera, it makes a voice-only film with a portrait or cutaways. |

**How a film is built**

1. **Find the story.** `transcribe.py` writes a word-timed transcript on your machine with whisper.cpp. The agent writes the one sentence a viewer should repeat, then picks an arc: announcement, launch, explainer, origin story or update. See [story.md](../skills/launchxd-talking-head/references/story.md).
2. **Cut it tight.** `cut.py` turns the paper edit into a cut. Each boundary sits where the voice actually starts and stops, aligned to the frame grid. A fluent edit lands at 190–230 words a minute.
3. **Plan beats, then pictures.** Each sentence gets one job and one picture: on camera, on camera with a card, or a cutaway. Something new arrives every 2–3 seconds. See [edit-grammar.md](../skills/launchxd-talking-head/references/edit-grammar.md).
4. **Build it.** `compose.py` renders `edit.json`: shots and punch-ins, captions, names, counters, logo chips, insets, freezes, list and title cutaways, and custom Skia scenes. Every card lands on its spoken word. See [compose.md](../skills/launchxd-talking-head/references/compose.md).
5. **Mix and review.** The voice stays clean and the music bed ducks under it. The mix is normalised to −14 LUFS with a −1 dBTP peak ceiling. Then the agent reviews the export muted at phone width, at speed and against the facts.

**Extra setup.** Besides FFmpeg, NumPy and skia-python, transcription needs whisper.cpp (`brew install whisper-cpp`) or `pip install faster-whisper`. The first run downloads a 148 MB speech model, and everything after that runs offline.

```sh
python skills/launchxd-talking-head/scripts/transcribe.py footage/take.mp4 --out work/words.json --text
python skills/launchxd-talking-head/scripts/cut.py work/words.json --out work/cut.json --render work/rough.mp4
python skills/launchxd-talking-head/scripts/compose.py edit.json --plan
python skills/launchxd-talking-head/scripts/compose.py edit.json --out out/film.mp4
```

Never make a real person's likeness say anything without their consent. Label synthetic voices and reconstructed screens.

## Make it like this post

`launchxd-inspire` starts from a link. Share a post from YouTube, X, LinkedIn or Instagram and say "make ours like this". The agent carries over the **grammar** of the post (its format, flow, pace, palette, type, layout, motion and the shape of its sound) and fills it with **your** product, words, footage, music and mark. The new film looks like part of the same series, and it never repeats a frame, a sound or a line.

1. **Get the post.** `grab.py` downloads the movie or carousel, the caption and the subtitles with yt-dlp, and falls back to the page's own share tags. It saves them in `refs/`, which git ignores. Posts behind a login work with `--cookies chrome`. See [platforms.md](../skills/launchxd-inspire/references/platforms.md) for each platform's limits, shapes and safe zones.
2. **Measure the style.** `dna.py` finds every cut and measures the pace (median shot, first change, longest hold). It works out the palette with roles (ground, ink, accent), the look, where the detail sits, how much space is left empty, and the loudness, tempo and how often cuts land on a beat. It writes `DNA.md`, a contact sheet, the opening frames, a palette card and a colour script.
3. **Write the style bible.** `style.py init` drafts `STYLE.md` and `style.json` from the measurements. The agent then reads by eye what numbers can't show: the type and an open look-alike, the easing, every transition, the signature device and the beat map. See [reading.md](../skills/launchxd-inspire/references/reading.md).
4. **Translate and build.** The reference's beats map onto your story. `style.py export` writes `theme.css`, `theme.ts` and a talking-head theme, and the film is built with Studio, the Remotion kit or Talking Head. See [translate.md](../skills/launchxd-inspire/references/translate.md).
5. **Check it against the reference.** `match.py` compares the format, each palette role, the look, the pace and its shape, the layout and the sound, row by row. It also fails the film if any frame is a near-copy of the reference.

```sh
python skills/launchxd-inspire/scripts/grab.py https://x.com/someone/status/1234567890
python skills/launchxd-inspire/scripts/dna.py refs/x-1234567890 --out study/x-1234567890
python skills/launchxd-inspire/scripts/style.py init study/x-1234567890/dna.json
python skills/launchxd-inspire/scripts/match.py study/x-1234567890/dna.json out/film.mp4 --out work/match
```

It needs Python 3.10+, NumPy and FFmpeg. `grab.py` uses yt-dlp, from PATH or through `uvx`. It never gets around a paywall, a private account or DRM.

## Your brand and your competitors

Brands are saved in `~/.launchxd/brands.json`, with their files in `~/.launchxd/brands/`, on your computer only.

**The research.** *Research my brand* goes through six steps, and can be stopped and continued:

| Step | What it does | With |
| --- | --- | --- |
| Your site | Opens up to 8 pages and measures colours, borders, corners, shadows, type, logos, pictures and the share card | A hidden, signed-out browser on your computer |
| Design | Looks at pictures of the pages and describes the style | Your agent |
| Customers | Problem, solution, ideal customers, position and voice | Your agent, searching the web |
| Competitors | Finds up to 6, for you to add or turn down | Your agent, searching the web |
| Posts | Counts how often each of you posts and what does well | Websites and YouTube. X, LinkedIn and Instagram only when you turned them on |
| Ideas | Writes what to post next | Your agent, searching the web |

It needs Chrome, Brave or Edge, or a film made before, which brings its own browser. The browser starts with an empty profile, never yours. For the web the agent has two tools only, to search and to read public pages. A source it did not really see is taken out, and what it said is marked **Our guess**. With Codex the research goes by your site alone and finds no competitors. *Undo* puts back the kit from before the research.

**Themes.** Every brand gets up to four, made from its colours and fonts, with words that stay readable on a picture. In a video of your own, a theme sets the colours, the font, size and weight of captions and titles, and a gentle grade. Cuts, zooms, music and whether captions show stay as they are. It is one step to undo, and you can change any value after it.

**Posts.** The *Posts* tab makes carousels and images for LinkedIn, and images for X.

- The first time, the agent designs three styles from your brand: its site, colours, type, pictures and voice. Pick one, and every later post follows it. *Change style* makes others, and keeps the one in use beside them.
- Say what the post is about, or choose *Make this*, *Post* on an idea. One post is made at a time, on your agent's plan, and you can stop it and continue.
- Open a post to rewrite its text or ask for a change. What only you know, such as a number, is asked for and never made up.
- *Open LinkedIn* or *Open X* saves the files in Downloads, copies the text and opens the site. You add the files and post: LaunchXd never posts and never asks for an account. A LinkedIn carousel is a PDF: press **+**, then **Document** there.
- Each brand's posts are a project of their own in `~/.launchxd/posts/`, on your computer only. A post you remove moves to `removed/` in it.

**In a film.** A film gets a copy of the brand when it is made, so changing the brand later leaves it as it was. `src/films/main/brand.ts` has its colours, fonts and logo, and `brand/BRAND.md` says the rest. A font you upload (WOFF2, WOFF, TTF or OTF) works in films made from a brief. Captions and titles on your own video use the font chosen in the list. Mood pictures are looked at and never shown. Pictures from your site can be shown, except the ones you leave out.

**What is read of a competitor.**

| | How | Sign-in |
| --- | --- | --- |
| Website, blog | Its feed, or the posts it links to | No |
| YouTube | The newest videos and Shorts, with yt-dlp | No |
| X, LinkedIn, Instagram | The newest posts, in your own Chrome | Yours |

The last three are off until you turn them on for a brand. They need Claude Code with its Chrome extension, open tabs in your Chrome and only read. These sites restrict automated reading and could limit your account, so decide for yourself. A site that turns LaunchXd away is shown as such, and never worked around.

**What it costs.** Reading websites and YouTube costs nothing. Research, reading in Chrome, and writing ideas use your agent's plan. By itself it writes ideas only when there is something new. *Look once a day* can be turned off.

## Tech stack

<p>
  <img src="https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white" alt="Python">
  <img src="https://img.shields.io/badge/Skia-skia--python-F46F2D?logo=skia&logoColor=white" alt="Skia">
  <img src="https://img.shields.io/badge/NumPy-013243?logo=numpy&logoColor=white" alt="NumPy">
  <img src="https://img.shields.io/badge/SciPy-8CAAE6?logo=scipy&logoColor=white" alt="SciPy">
  <img src="https://img.shields.io/badge/OpenCV-5C3EE8?logo=opencv&logoColor=white" alt="OpenCV">
  <img src="https://img.shields.io/badge/HarfBuzz-uharfbuzz-555555" alt="HarfBuzz">
  <img src="https://img.shields.io/badge/FFmpeg-007808?logo=ffmpeg&logoColor=white" alt="FFmpeg">
</p>
<p>
  <img src="https://img.shields.io/badge/Remotion-4-0B84F3?logo=remotion&logoColor=white" alt="Remotion">
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React">
  <img src="https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/Three.js-000000?logo=threedotjs&logoColor=white" alt="Three.js">
  <img src="https://img.shields.io/badge/Node.js-22-5FA04E?logo=nodedotjs&logoColor=white" alt="Node.js">
</p>
<p>
  <img src="https://img.shields.io/badge/Claude%20Code-plugin-D97757?logo=claude&logoColor=white" alt="Claude Code">
  <img src="https://img.shields.io/badge/Codex%20CLI-plugin-412991?logo=openai&logoColor=white" alt="Codex CLI">
  <img src="https://img.shields.io/badge/GitHub%20Actions-CI-2088FF?logo=githubactions&logoColor=white" alt="GitHub Actions">
</p>

| Layer | Built with | Used for |
| --- | --- | --- |
| 🎬 **Studio compositor** | Python · skia-python · NumPy · SciPy | frames, effects, kinetic type, mixer, beat grids |
| 🔤 **Lettering** | uharfbuzz | measured shaping, baselines and spacing |
| 🔍 **Review** | OpenCV · FFmpeg / ffprobe | pace checks, export checks, side-by-side study |
| ⚛️ **Remotion kit** | Remotion 4 · React 19 · TypeScript · Three.js | React-based films and motion library |
| 🗣️ **Talking head** | whisper.cpp · FFmpeg · skia-python | word-timed transcripts, tight cuts, captions, cards and cutaways |
| 🔗 **Inspire** | yt-dlp · FFmpeg · NumPy | downloads a linked post, measures its pace, palette, layout and sound, and checks a film against it |
| 🔊 **Sound** | FFmpeg · NumPy | lists moments that could need a sound, mixes from a cue sheet, checks loudness, peaks, clicks and silence |
| 📦 **Assets** | Python standard library | open-licence downloads with a licence record |
| 🤖 **Agents** | Claude Code · Codex CLI · `npx skills` | plugin and skill installs |
| ✅ **CI** | GitHub Actions | evals, type checks, manifests, no-media-in-git |

## Repository layout

```text
launchxd/
├── skills/
│   ├── launchxd-studio/      # the Studio skill: SKILL.md, references/, scripts/
│   ├── launchxd/             # the Remotion kit skill: SKILL.md, references/, kit/
│   ├── launchxd-talking-head/ # talking-head films: SKILL.md, references/, scripts/, assets/prompter.html
│   ├── launchxd-inspire/     # films in the style of a linked post: grab, dna, style and match scripts
│   ├── launchxd-sound/       # sound for any film: SKILL.md, references/, spot, mix and check scripts
│   ├── launchxd-color/       # correct and grade: SKILL.md, references/, measure and grade scripts
│   ├── launchxd-posts/       # posts for X and LinkedIn: SKILL.md, references/, check script
│   ├── launchxd-thumbnail/   # thumbnails: SKILL.md, references/, pick and check scripts
│   └── launchxd-assets/      # open-licence downloads: SKILL.md, references/, scripts/fetch.py
├── cli/                      # the `npx launchxd` command published to npm: installer and editor server
├── editor/                   # the editor's page (React), built into cli/editor/dist
├── docs/                     # guides, and the page that sends the old site (rishabh21g.github.io/launchxd) to the new one
├── evals/                    # tests for Studio, talking head, inspire, sound, the asset downloader and the plugins
├── assets/brand/             # LaunchXd mark, lockups and avatar
├── .claude-plugin/           # Claude Code plugin + marketplace manifests
├── .agents/plugins/          # Codex marketplace manifest
├── plugin.json               # cross-agent plugin manifest
└── .github/                  # CI and funding
```

Your own film projects, renders, music and `.venv` folders stay **out of git**. `.gitignore` covers `films/`, `out/` and media files, and CI fails if any audio or video is committed.
