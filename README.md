<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/lockup-dark.png">
    <img src="assets/brand/lockup-light.png" alt="LaunchXd" height="96">
  </picture>
</p>

<p align="center">
  <strong>Motion design for coding agents.</strong><br>
  Give your agent a brief. Get back a finished launch film <em>and the code to change it</em>.
</p>

<p align="center">
  <a href="https://github.com/rishabh21g/launchxd/actions/workflows/ci.yml"><img src="https://github.com/rishabh21g/launchxd/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT license"></a>
  <a href="https://buymeachai.ezee.li/rishabh21g"><img src="https://img.shields.io/badge/Buy%20me%20a%20chai-%E2%98%95-F7DC6F" alt="Buy me a chai"></a>
  <a href="https://github.com/sponsors/rishabh21g"><img src="https://img.shields.io/badge/Sponsor-%E2%9D%A4-EA4AAA?logo=githubsponsors&logoColor=white" alt="GitHub Sponsors"></a>
</p>

<p align="center">
  <a href="https://rishabh21g.github.io/launchxd/"><strong>Website</strong></a> ·
  <a href="#showcase">Showcase</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#tech-stack">Tech stack</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#set-up-rendering">Set up rendering</a> ·
  <a href="#write-a-brief">Write a brief</a> ·
  <a href="#talking-head-videos">Talking head</a> ·
  <a href="#make-it-like-this-post">Inspire</a> ·
  <a href="#repository-layout">Layout</a> ·
  <a href="#support-the-project">Support</a>
</p>

---

## What is LaunchXd?

LaunchXd is a skill pack that teaches coding agents like Claude Code and Codex to *think like a motion designer*. You use it for launch films, feature demos, product updates, visual explainers and talking-head videos, or to make a film in the style of a post you admire.

It gives the agent three things.

| | What the agent gets |
| --- | --- |
| **Direction** | Rules of the craft. Get to the point in the first two seconds. Keep one line to read. Make the film work on mute. Use one visual rule. Prove the claim with one connected example. |
| **Tools** | A Python compositor for effects, kinetic lettering, sound and music matching, beat grids and a mixer. There is also a Remotion (React) kit with a motion library. |
| **Review** | Pace checks, a timed script rehearsal, side-by-side comparison and export checks, so the agent can review its own cut before you see it. |

The default output is 1920 × 1080 at 60 fps, with music, sound design and editable source.

## Showcase

### LaunchXd: "Brief in. Film out." (made with LaunchXd)

<p align="center">
  <a href="https://github.com/rishabh21g/launchxd/releases/download/site-media/LaunchXd-Trailer-1080p60.mp4">
    <img src="assets/showcase/launchxd-trailer.webp" alt="LaunchXd trailer: Film out, with the Viewfinder mark between the words on a flare-orange ground" width="100%">
  </a>
</p>

<p align="center">
  <a href="https://github.com/rishabh21g/launchxd/releases/download/site-media/LaunchXd-Trailer-1080p60.mp4"><strong>▶ Watch the trailer with sound (MP4, 1080p60)</strong></a>
</p>

LaunchXd's own 12-second trailer, made by LaunchXd. A coding agent ran `launchxd-inspire` on [a post by Kabir Nagral](https://x.com/kabirnagral/status/2134955844903358839), kept its grammar (the mark locked at the centre while the ground cuts on the beat) and built the film with Studio from LaunchXd's own material: frames from the films below, `npx launchxd` typing itself out, and the new Viewfinder mark. `match.py` found no frame that's a near-copy of the post. Music: "Dance Robot ACTIVATE" by Loyalty Freak Music (CC0).

### One Hand: a podcast clip, edited from one prompt (made with Inspire)

<p align="center">
  <a href="https://github.com/rishabh21g/launchxd/releases/download/site-media/OneHand-1080p50.mp4">
    <img src="assets/showcase/one-hand.webp" alt="One Hand podcast edit: a black-and-white cutout of Sam Altman on film-box yellow with vintage cameras behind him and the words starting a photo-sharing company" width="100%">
  </a>
</p>

<p align="center">
  <a href="https://github.com/rishabh21g/launchxd/releases/download/site-media/OneHand-1080p50.mp4"><strong>▶ Watch the full film with sound (MP4, 1080p50)</strong></a>
</p>

A 28-second edit of Sam Altman on [Figuring Out with Raj Shamani](https://www.youtube.com/watch?v=TjPPIf-M6KE). The brief was one prompt with two links: the podcast, and [a post by Phase](https://x.com/Phaseditor/status/2135463858143982029) as the inspiration. The agent picked the passage, cut the pauses, the "um"s and a stray "so, so", and gave the scenes, pictures and sound to six agents working in parallel. `match.py` found no frame that's a near-copy of the post.

The film runs on one colour rule: **red is the one lab, yellow is the crowd.** Five fingers are numbered, then four are struck out. "10,000" floods the screen with a wall of exactly 10,000 tiles, made from 160 archive photographs, around one red tile, and that tile ends the film as the full stop on "More valuable than they seem."

This is an unofficial edit. It isn't affiliated with or endorsed by Sam Altman, OpenAI, Raj Shamani or Instagram, and the interview footage belongs to the show. Music: ["Stormfront"](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1200043) by Kevin MacLeod ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), edited.

### GoDraw: "One sentence"

<p align="center">
  <a href="https://github.com/rishabh21g/launchxd/releases/download/v0.1.0/GoDraw-OneSentence.mp4">
    <img src="assets/showcase/godraw-one-sentence.webp" alt="GoDraw launch film: a typed sentence turns into a hand-drawn diagram, a schema becomes SQL, teammates talk it through on the board, and a yellow marker becomes the godraw underline" width="100%">
  </a>
</p>

<p align="center">
  <a href="https://github.com/rishabh21g/launchxd/releases/download/v0.1.0/GoDraw-OneSentence.mp4"><strong>▶ Watch the full film with sound (MP4, 1080p60)</strong></a>
</p>

An 18-second launch film for **[GoDraw](https://plus.godraw.online)**. A coding agent made it from one brief with LaunchXd Studio, handling the script, motion design, sound design, mix and review.

> *Use $launchxd-studio to make a launch film for plus.godraw.online.*

The film rests on one visual idea: **the sentence becomes the drawing.**

1. **Type a sentence.** The nouns in the prompt lift out and land as hand-drawn boxes, and the arrows bind between them.
2. **Draw a schema.** The Database box opens into a table, and handwritten columns snap to clean type.
3. **Leave with the SQL.** The table folds into `CREATE TABLE`, and the types ripple through PostgreSQL, MySQL and SQLite.
4. **Talk it through on the board.** Teammates' cursors arrive, a voice pill shows who is speaking, and they add a sticky note and a +1.
5. A yellow marker sweeps the board and collapses into the underline beneath the **godraw** wordmark.

The full film uses GoDraw's own fonts and palette. The interface is a measured reconstruction, not a screen capture. The preview above is silent. Music: "Rainbows" by Scott Buckley ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), and the sound effects were synthesized for the film.

### Exa: "Search for the agentic era"

<p align="center">
  <a href="https://github.com/rishabh21g/launchxd/releases/download/v0.1.0/Exa-AgenticEra.mp4">
    <img src="assets/showcase/exa-agentic-era.webp" alt="Exa film: blue links peel off a results page and open into the text behind them, Exa searches one question by meaning, the results become JSON and an API call, and agents' threads converge into the Exa mark" width="100%">
  </a>
</p>

<p align="center">
  <a href="https://github.com/rishabh21g/launchxd/releases/download/v0.1.0/Exa-AgenticEra.mp4"><strong>▶ Watch the full film with sound (MP4, 1080p60)</strong></a>
</p>

A 45-second voiceover film for **[Exa](https://exa.ai)**, made from a client-style script with a fixed length and fixed voiceover lines. Six agents worked in parallel. One gathered the brand and checked the API against Exa's docs. One chose and cut the score. One voiced the script. Three built the acts against fixed hand-off frames. The lead agent directed them, sent back fixes and ran the review.

The film rests on one visual idea: **the blue link opens.**

1. **Built for humans.** A results page scrolls while a pointer opens tab after tab.
2. **Agents need what's behind the links.** The agent stops the scroll. The blue underlines peel off and open like seams onto the page text behind each link.
3. **Meet Exa.** A seam opens into Exa's blue, and agents fire queries at machine speed.
4. **One question, five consequences.** The results match by meaning, the top result opens into its content, sources fan out, the highlights become JSON, and it all lands under a real `exa.search` call.
5. **Agents everywhere.** A coding agent and a deep-research agent connect to the web's sources. Their threads converge into one line, and the line opens into the Exa mark.

This is an independent showcase, not an Exa production. It uses Exa's official logo, unaltered, and its palette. The type is Inter and Exa's Paper Mono. The interfaces are reconstructions with invented example content. The voice is a synthesized scratch read. The preview above is silent. Music: "Tears In Rain" by Scott Buckley ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), and the sound effects were synthesized for the film.

### OpenAI Skydive: "Words into actions" (unofficial concept)

<p align="center">
  <a href="https://github.com/rishabh21g/launchxd/releases/download/v0.2.0/OpenAI-Skydive-Concept.mp4">
    <img src="assets/showcase/openai-skydive.webp" alt="Skydive concept film: a pointer clicks, types and navigates kinetic words, the Skydive icon lifts out of the macOS Dock, a request starts a task in a desktop app before it finishes typing, and a 17x faster response time on the Default tier lands before the Skydive end card" width="100%">
  </a>
</p>

<p align="center">
  <a href="https://github.com/rishabh21g/launchxd/releases/download/v0.2.0/OpenAI-Skydive-Concept.mp4"><strong>▶ Watch the full film with sound (MP4, 1080p30)</strong></a>
</p>

A 24-second, high-energy launch film made from a motion-design brief for [OpenAI Skydive](https://openai.com/index/meet-skydive/). The brief fixed the length, the beat map, the palette and one accuracy rule: 17× describes Default-tier **response time**, not overall task speed. Four agents built in parallel against a shared treatment and beat grid. One built the hook and reveal, one the product demonstration, and one the stat and the end card. The fourth cut the score on its drops and designed the sound. The lead agent wrote the contract, sent back pace fixes and ran the review.

The film rests on one visual idea: **the pointer does the work.**

1. **Click. Type. Navigate.** A pointer acts on each word on the beat. The final line, "Just say it.", collapses into a white flash.
2. **On the drop, the real Dock.** The Skydive icon lifts out of OpenAI's own screenshot and sets beside the name.
3. **It starts while you're still asking.** "Open Skydive" is clicked in the real ChatGPT sidebar. The pointer leaves before the request finishes typing, highlights an itinerary, switches apps and builds a checklist with an on-screen annotation.
4. **17× faster response time, Default tier.** The live screen stream beats the screenshot-by-screenshot loop, and a 17:1 response race makes the number felt.
5. On the final hit, the icon lands on white: "Turn words into actions."

This is an unofficial concept, not an OpenAI production, and it is not affiliated with or endorsed by OpenAI. It uses OpenAI's published Skydive images, unaltered: the Dock screenshot, the ChatGPT sidebar and the app icon. OpenAI hasn't published the Skydive overlay, so the input pill, the annotation, the desktop and all example content are reconstructions. The type is Inter Display, standing in for OpenAI Sans. The preview above is silent. Music: "Future Bass - Stellar Echo" by AurosonMusic ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), and the sound effects were synthesized for the film.

### Tryzen: "Find & write" (made with Inspire)

<p align="center">
  <a href="https://github.com/rishabh21g/launchxd/releases/download/v0.3.0/Tryzen-FindAndWrite.mp4">
    <img src="assets/showcase/tryzen-find-and-write.webp" alt="Tryzen feature film: Find and write lands on Tryzen's gradient, a typed search finds Heads of Growth in a lead database, a red scan line picks the people that fit, AI reads a lead's post and writes her a personal note, a word wheel rolls through Leads, Notes, Follow-ups, Senders and Replies, and an AI copy toggle flips on before Coming soon" width="100%">
  </a>
</p>

<p align="center">
  <a href="https://github.com/rishabh21g/launchxd/releases/download/v0.3.0/Tryzen-FindAndWrite.mp4"><strong>▶ Watch the full film with sound (MP4, 1080p60)</strong></a>
</p>

A 40-second feature film for **[Tryzen](https://tryzen.co)** that announces two upcoming features: a built-in Lead database and AI copywriting. It was made with `launchxd-inspire` from one link, [a launch post by Treg](https://x.com/treg_ai/status/2118660249150427243). The skill measured the post's style: a white ground, an opening flurry of 9 cuts, then a 37-second UI tour, a pastel marker under the key word, and a vertical word wheel beside a live UI card. The film keeps that grammar and fills it with Tryzen's own type, red and gradient. Six agents built it in parallel: five built sections of the film against one shared contract and beat map, and one built the score and the sound. `match.py` then checked it against the post and found no frame that's a near-copy.

1. **Find & write.** The promise lands on Tryzen's gradient, over a field of outreach icons.
2. **One search to find the right people.** Word cards cut on the beat over a wall of profiles, then the search types itself into a prompt and the filters pop in around it.
3. **Tryzen finds the people that *fit*.** A red scan line runs through the Lead database, ticks the leads that fit, and 120 of them fly into a campaign.
4. **Tryzen reads every *profile*.** A line runs from "cut CAC by 31%" in a lead's post to the same phrase in the note the AI writes for her. Then comes the same for every lead: "Every note *personal*."
5. **One campaign →** the wheel rolls through Leads, Notes, Follow-ups, Senders and Replies, and each card does its job on screen.
6. "Turn on **AI copy** for every sequence." The toggle flips on the beat, and the film ends on "*Coming soon*" with a `→ tryzen.co` bar.

The type is Tryzen's own: Plus Jakarta Sans for the headlines and UI, Fraunces italic in Tryzen red for the accent word, and Geist Mono. The interfaces are reconstructions. Every person, company and message in the film is invented, and the portraits are Notionists illustrations by Zoish (CC0), so no real person is shown. The preview above is silent. Music: "Let's Make a Memory" by Nihilore ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), conformed from 128 to 120 BPM, and the sound effects were synthesized for the film.

### More films, as posted on X

Each of these came from a short brief or one reference link. They all play on the [website](https://rishabh21g.github.io/launchxd/#showcase).

| Film | Length | Made with | Post |
| --- | --- | --- | --- |
| **Jellykit** launch trailer, where every file and tool is a piece of jelly | 30 s | Studio, five agents in parallel | [Watch on X](https://x.com/rishabh21g/status/2133903329713627438) |
| **Context.dev** ramp-up film through all 52 of its endpoints | 20 s | Studio | [Watch on X](https://x.com/rishabh21g/status/2133878245045236195) |
| **o11** launch film: one wallet, every tool | 33 s | Studio, six agents in parallel | [Watch on X](https://x.com/rishabh21g/status/2134905225932927101) |
| **Monid** sizzle, cut on every half beat | 8 s | Inspire, one-line prompt | [Watch on X](https://x.com/rishabh21g/status/2135055950465863981) |
| **Valley** sizzle, the same grammar in Valley's look | 8 s | Inspire, one-line prompt | [Watch on X](https://x.com/rishabh21g/status/2135059772739359199) |

## Inside the repository

There are five skills in this repository.

- **[`launchxd-studio`](skills/launchxd-studio/SKILL.md)** is for new films. It works with any renderer: Python and Skia, WebGL, native editors and others.
- **[`launchxd`](skills/launchxd/SKILL.md)** is the Remotion kit. Use it for existing LaunchXd projects and React or Remotion video requests.
- **[`launchxd-talking-head`](skills/launchxd-talking-head/SKILL.md)** makes talking-head videos: a founder announcement, a launch or an explainer told to camera. It starts from raw footage, a finished video or nothing at all (a script, a teleprompter and a shot list). It cuts the recording tight, times captions and cards to the words, and builds animated cutaways, punch-ins and the mix.
- **[`launchxd-inspire`](skills/launchxd-inspire/SKILL.md)** takes a post from YouTube, X, LinkedIn or Instagram as inspiration. It downloads the post and measures its pace, colours, layout and sound. It writes a style bible and theme files, then builds your film with the same flow and look, and checks the result against the reference so nothing is copied.
- **[`launchxd-assets`](skills/launchxd-assets/SKILL.md)** downloads the fonts, icons, brand marks, photos, sound effects, music, textures and HDRIs a film needs from open collections. It keeps a licence record and writes the credits. It uses only the Python standard library.

## How it works

LaunchXd doesn't run on its own. It's a set of instructions and tools that your coding agent reads and then follows.

<iframe src="https://www.godraw.online/p/launchxd-2a8e00f6?embed=1" width="100%" height="600" style="border:0;border-radius:12px" allowfullscreen></iframe>

<p align="center"><a href="https://www.godraw.online/p/launchxd-2a8e00f6"><strong>Open the interactive board on GoDraw →</strong></a></p>

- **`SKILL.md` and `references/`** tell the agent what makes a good film.
- **`scripts/*.py`** (or the Remotion `kit/`) give it the tools to build one.
- **`launchxd-assets`** fetches any real files the film needs, under licences that let you publish it.
- **`tempo.py` and `review.py`** let the agent check its own cut before you see it.
- **`voice.py`** voices the script with female or male voices, tones from calm to energetic and arcs such as a ramp-up, and gives the picture its cue times.
- **Your agent** does the work. LaunchXd teaches it how.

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
| 📦 **Assets** | Python standard library | open-licence downloads with a licence record |
| 🤖 **Agents** | Claude Code · Codex CLI · `npx skills` | plugin and skill installs |
| ✅ **CI** | GitHub Actions | evals, type checks, manifests, no-media-in-git |

## Quick start

One command installs all five skills into Claude Code, Codex, Cursor and every other agent it detects:

```sh
npx launchxd
```

Add `-g` to install them for every project on your machine instead of only the current one. Node.js 18+ is the only requirement. The [`launchxd`](https://www.npmjs.com/package/launchxd) package runs `npx skills add rishabh21g/launchxd --all` for you, so you can also run that directly.

Or pick **one** of the methods below.

### Single skill (any agent that supports skills)

```sh
npx skills add rishabh21g/launchxd --skill launchxd-studio
```

Or copy [`skills/launchxd-studio`](skills/launchxd-studio) into your agent's skills directory. Keep the folder name and its contents intact.

To let the agent download open-licence fonts, icons, logos, photos and sound as well, add the assets skill:

```sh
npx skills add rishabh21g/launchxd --skill launchxd-assets
```

For videos of a person talking to camera, add the talking-head skill:

```sh
npx skills add rishabh21g/launchxd --skill launchxd-talking-head
```

To make films in the style of a post you link to, add the inspire skill:

```sh
npx skills add rishabh21g/launchxd --skill launchxd-inspire
```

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

Both plugins include Studio, the Remotion kit and the assets skill. For new films, ask your agent to use **LaunchXd Studio**.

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
```

**2. Create a Python environment in your film project**, not inside the skill folder.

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
| What should move first? | [Launch direction](skills/launchxd-studio/references/launch.md) and a [timed script rehearsal](skills/launchxd-studio/references/tools.md#play-the-words-before-there-is-a-movie) |
| What stays in place through a cut? | [Lettering and motion](skills/launchxd-studio/references/type-and-vfx.md) with measured baselines, outlines and spacing |
| How does one shot become another? | [Eight compositing effects](skills/launchxd-studio/references/effects.md) with runnable examples, masks and timing |
| Which score fits the picture? | [A local listening room](skills/launchxd-studio/references/tools.md#listen-against-one-picture) for level-matched track switching |
| Where does the edit slow down? | [Pace review](skills/launchxd-studio/references/effects.md#review-the-weak-seconds), [side-by-side playback](skills/launchxd-studio/references/tools.md#compare-two-moments) and [export checks](skills/launchxd-studio/references/tools.md#review-a-delivered-file) |

## Talking-head videos

`launchxd-talking-head` makes films of a person talking to camera: a founder announcement, a launch, an explainer, an update or a story. It was studied from a real founder announcement. The face carries who, why, belief and thanks. The pictures carry the numbers, lists, mechanisms and the product. The voice never stops, and the picture changes with each new thought.

**Start from wherever you are.**

| You have | What the skill does |
| --- | --- |
| **Raw footage** | It transcribes the take, finds the story in what was said and cuts out fillers, retakes, false starts and dead air. Then it builds the animation on the cut. |
| **A finished video** | It keeps the edit as it is and adds the layers: word-timed captions, words beside the speaker, number and logo cards, and cutaways. |
| **Nothing yet** | It writes a founder-style script and loads it into a [teleprompter](skills/launchxd-talking-head/assets/prompter.html) that runs in your browser. It also gives you a shot list for framing, light and sound. Without a camera, it makes a voice-only film with a portrait or cutaways. |

**How a film is built**

1. **Find the story.** `transcribe.py` writes a word-timed transcript on your machine with whisper.cpp. The agent writes the one sentence a viewer should repeat, then picks an arc: announcement, launch, explainer, origin story or update. See [story.md](skills/launchxd-talking-head/references/story.md).
2. **Cut it tight.** `cut.py` turns the paper edit into a cut. Each boundary sits where the voice actually starts and stops, aligned to the frame grid. A fluent edit lands at 190–230 words a minute.
3. **Plan beats, then pictures.** Each sentence gets one job and one picture: on camera, on camera with a card, or a cutaway. Something new arrives every 2–3 seconds. See [edit-grammar.md](skills/launchxd-talking-head/references/edit-grammar.md).
4. **Build it.** `compose.py` renders `edit.json`: shots and punch-ins, captions, names, counters, logo chips, insets, freezes, list and title cutaways, and custom Skia scenes. Every card lands on its spoken word. See [compose.md](skills/launchxd-talking-head/references/compose.md).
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

1. **Get the post.** `grab.py` downloads the movie or carousel, the caption and the subtitles with yt-dlp, and falls back to the page's own share tags. It saves them in `refs/`, which git ignores. Posts behind a login work with `--cookies chrome`. See [platforms.md](skills/launchxd-inspire/references/platforms.md) for each platform's limits, shapes and safe zones.
2. **Measure the style.** `dna.py` finds every cut and measures the pace (median shot, first change, longest hold). It works out the palette with roles (ground, ink, accent), the look, where the detail sits, how much space is left empty, and the loudness, tempo and how often cuts land on a beat. It writes `DNA.md`, a contact sheet, the opening frames, a palette card and a colour script.
3. **Write the style bible.** `style.py init` drafts `STYLE.md` and `style.json` from the measurements. The agent then reads by eye what numbers can't show: the type and an open look-alike, the easing, every transition, the signature device and the beat map. See [reading.md](skills/launchxd-inspire/references/reading.md).
4. **Translate and build.** The reference's beats map onto your story. `style.py export` writes `theme.css`, `theme.ts` and a talking-head theme, and the film is built with Studio, the Remotion kit or Talking Head. See [translate.md](skills/launchxd-inspire/references/translate.md).
5. **Check it against the reference.** `match.py` compares the format, each palette role, the look, the pace and its shape, the layout and the sound, row by row. It also fails the film if any frame is a near-copy of the reference.

```sh
python skills/launchxd-inspire/scripts/grab.py https://x.com/someone/status/1234567890
python skills/launchxd-inspire/scripts/dna.py refs/x-1234567890 --out study/x-1234567890
python skills/launchxd-inspire/scripts/style.py init study/x-1234567890/dna.json
python skills/launchxd-inspire/scripts/match.py study/x-1234567890/dna.json out/film.mp4 --out work/match
```

It needs Python 3.10+, NumPy and FFmpeg. `grab.py` uses yt-dlp, from PATH or through `uvx`. It never gets around a paywall, a private account or DRM.

## Repository layout

```text
launchxd/
├── skills/
│   ├── launchxd-studio/      # the Studio skill: SKILL.md, references/, scripts/
│   ├── launchxd/             # the Remotion kit skill: SKILL.md, references/, kit/
│   ├── launchxd-talking-head/ # talking-head films: SKILL.md, references/, scripts/, assets/prompter.html
│   ├── launchxd-inspire/     # films in the style of a linked post: grab, dna, style and match scripts
│   └── launchxd-assets/      # open-licence downloads: SKILL.md, references/, scripts/fetch.py
├── cli/                      # the `npx launchxd` installer published to npm
├── docs/                     # GitHub Pages site (rishabh21g.github.io/launchxd)
├── evals/                    # tests for Studio, talking head, inspire, the asset downloader and the plugins
├── assets/brand/             # LaunchXd mark, lockups and avatar
├── .claude-plugin/           # Claude Code plugin + marketplace manifests
├── .agents/plugins/          # Codex marketplace manifest
├── plugin.json               # cross-agent plugin manifest
└── .github/                  # CI and funding
```

Your own film projects, renders, music and `.venv` folders stay **out of git**. `.gitignore` covers `films/`, `out/` and media files, and CI fails if any audio or video is committed.

## Contributing

```sh
git clone https://github.com/rishabh21g/launchxd.git
cd launchxd
python3 -m venv .venv && source .venv/bin/activate
python -m pip install numpy scipy skia-python uharfbuzz opencv-python-headless

python evals/studio.py                       # test an isolated copy of Studio
python -m unittest discover -s evals         # test the asset downloader and plugin manifests (offline)
(cd skills/launchxd/kit && npm ci && npx tsc --noEmit)   # Remotion kit
```

Add `--pack launchxd-studio.zip` to `evals/studio.py` to save the tested folder as a package. CI runs all of these checks on every push, plus the manifest, line-ending and "no media in git" checks.

Issues and pull requests are welcome. Keep changes focused, and run the checks above before you open a PR.

## Support the project

LaunchXd is free and open source, and it's built by one person, [rishabh21g](https://github.com/rishabh21g). If it saves you an afternoon in After Effects, consider supporting it:

<p>
  <a href="https://buymeachai.ezee.li/rishabh21g"><img src="https://img.shields.io/badge/Buy%20me%20a%20chai-%E2%98%95-F7DC6F?style=for-the-badge" alt="Buy me a chai"></a>
  <a href="https://github.com/sponsors/rishabh21g"><img src="https://img.shields.io/badge/Sponsor%20on%20GitHub-%E2%9D%A4-EA4AAA?style=for-the-badge&logo=githubsponsors&logoColor=white" alt="Sponsor on GitHub"></a>
</p>

- ☕ **[Buy me a chai](https://buymeachai.ezee.li/rishabh21g)**: a one-off thank-you
- ❤️ **[GitHub Sponsors](https://github.com/sponsors/rishabh21g)**: recurring support
- ⭐ **Star the repo**: it helps other people find it

## License

[MIT](LICENSE) © 2026 [rishabh21g](https://github.com/rishabh21g). The Studio sound catalog links to recordings under their own terms. Check the license for each recording and include any required credits with your film.
