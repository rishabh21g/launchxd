<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/lockup-dark.png">
    <img src="assets/brand/lockup-light.png" alt="LaunchXd" height="96">
  </picture>
</p>

<p align="center">
  <strong>Launch films made by <em>agents</em>, changed by <em>you</em>.</strong><br>
  Describe your launch and watch it being made. Then click anything in it and say what should change.<br>
  Or attach your own video, and edit it by typing or on a timeline.
</p>

<p align="center">
  <a href="https://github.com/rishabh21g/launchxd/actions/workflows/ci.yml"><img src="https://github.com/rishabh21g/launchxd/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT license"></a>
  <a href="https://buymeachai.ezee.li/rishabh21g"><img src="https://img.shields.io/badge/Buy%20me%20a%20chai-%E2%98%95-F7DC6F" alt="Buy me a chai"></a>
  <a href="https://github.com/sponsors/rishabh21g"><img src="https://img.shields.io/badge/Sponsor-%E2%9D%A4-EA4AAA?logo=githubsponsors&logoColor=white" alt="GitHub Sponsors"></a>
</p>

<p align="center">
  <a href="https://launchxd-landing.vercel.app/"><strong>Website</strong></a> ·
  <a href="docs/SHOWCASE.md">Showcase</a> ·
  <a href="docs/GUIDE.md">Guide</a> ·
  <a href="#contributing">Contributing</a>
</p>

<p align="center">
  <a href="https://github.com/rishabh21g/launchxd/releases/download/site-media/LaunchXd-Trailer-1080p60.mp4">
    <img src="assets/showcase/launchxd-trailer.webp" alt="LaunchXd trailer: Film out, with the Viewfinder mark between the words on a flare-orange ground" width="100%">
  </a>
</p>

## Start

```sh
npx launchxd
```

That is all. It installs the eight agents, then opens the start screen in your browser. Describe the film, add your product's link and a post whose style you like, and watch it being made. Then click anything in it and say what should change. Add pictures, a reference clip or a link to any change: the editor opens the page, so the film can use its real words and pictures. Ask for the video in a post to be edited, and it is downloaded and becomes the film's footage.

**On a Mac, as an app:** `npx launchxd@latest app` puts the same editor in Applications, in its own window. Run it again to update. The download is about 160 MB and takes about 400 MB on the disk. It needs macOS 13 or newer, and works on Apple silicon and Intel. The app is not checked by Apple, which costs a yearly fee; the command checks that the download is exactly the one that was published. To remove it, drag it to the Trash.

**The chat is Claude Code.** Ask questions, type `/` for your skills and commands, and pick the mode, model and effort. It can run commands and use the web, as in your terminal: [what it can do](cli/README.md#what-the-agent-can-do).

**Have a video already?** Choose *Edit a video*, drop it in, and say what to do: "cut the pauses", "add captions", "zoom in when I say the price". Your file is copied and never changed.

When it is ready, press Export, or type "export the video", and choose where to save it. Films are 60 fps with motion blur, so a long one can take many minutes. Tick more shapes (16:9, 9:16, 1:1, 4:5) to get a file for each in one export.

You need [Node.js 22+](https://nodejs.org), [FFmpeg](https://ffmpeg.org) (`brew install ffmpeg` on a Mac) and [Claude Code](https://claude.com/claude-code), signed in. If you only want to edit, [Codex](https://developers.openai.com/codex/cli) works too: switch at the top of the editor. It runs on your machine and uses your own account. [More than one account?](cli/README.md#more-than-one-claude-account)

If the installer stops over the findings on [skills.sh](https://skills.sh/rishabh21g/launchxd), the editor links to them and lets you decide.

Prefer to work in your own agent? The same command adds all eight to Claude Code, Codex, Cursor and others. Then ask:

> Use $launchxd-studio to make a 20-second launch film for our translator. Show how one invitation changes when you write to a friend instead of a client.

## Cut your own video by hand

An agent cannot always know which parts to keep. Your own video also gets the usual tools, beside the chat:

- **Timeline:** split, trim, delete and move clips. Drag an edge back out to bring something back.
- **Transcript:** drag over words and press Delete to cut them. Cut words stay, struck through, and can come back.
- **Find cuts:** see every pause and filler word, listen to any of them, and cut them all at once.
- **Styles:** save a video's colours, captions, zooms and way of cutting under a name, and use it on the next one. The editor suggests what you keep choosing, and saves nothing until you approve it.

| Key | What it does |
| --- | --- |
| `S` | Split at the playhead |
| `Q` / `W` | Cut off what is before / after the playhead |
| `I` / `O` | Mark a stretch |
| `Delete` | Remove the clip, the stretch or the words |
| `Cmd/Ctrl+Z` | Undo the newest change, yours or the agent's |

Press `?` in the editor for all of them. Films made by agents keep their scenes and are changed by asking.

## Save your brand, and see what to post next

Open the **Brand** tab on the start screen:

- **Research my brand:** give your website, and LaunchXd reads it in a hidden browser and searches the web for the rest. It takes a few minutes and uses your Claude plan. What you change by hand is kept when you run it again.
- **Kit:** your colours and what each is for, borders, corners, shadows, type, logos, pictures and share card. Every new film can start from it.
- **Audience:** the problem you solve, your ideal customers, where you stand and how you speak. Each part shows its sources, or says it is a guess.
- **Competitors:** those the research found, for you to add, and how you all post. Add your own with their website, YouTube, X, LinkedIn or Instagram. LaunchXd looks once a day when it opens, or when you press *Check now*.
- **Ideas:** what you could post next, each with an opening line, the text to post and what is behind it. *Make this* writes the brief for you to change.

**Posts for X and LinkedIn:** in *Posts*, pick one of three styles made from your brand, then say what the post is about. You get the images, the PDF for a LinkedIn carousel and the text. LaunchXd copies the text and opens the site; you press Post.

Editing a video you recorded? Pick one of your brand's **themes** in *Controls* to change its colours, fonts, words and grade in one click.

Competitors and ideas are a preview of LaunchXd Pro, open to everyone for now. [How it works](docs/GUIDE.md#your-brand-and-your-competitors).

## The agents

| | What it does |
| --- | --- |
| **[Director](skills/launchxd/SKILL.md)** | Directs and animates films in React (Remotion) with a library of motion pieces. The editor uses this one. |
| **[Inspire](skills/launchxd-inspire/SKILL.md)** | Studies a post from YouTube, X, LinkedIn or Instagram and carries over its pace and look, never its material. |
| **[Studio](skills/launchxd-studio/SKILL.md)** | Makes effects-heavy launch films, explainers and kinetic type in Python. |
| **[Talking head](skills/launchxd-talking-head/SKILL.md)** | Cuts and animates a video of someone speaking. |
| **[Sound](skills/launchxd-sound/SKILL.md)** | Decides what gets a sound, keeps music under the voice, and checks the levels of any video. |
| **[Colour](skills/launchxd-color/SKILL.md)** | Corrects and grades footage that needs it, and leaves good footage alone. |
| **[Thumbnail](skills/launchxd-thumbnail/SKILL.md)** | Makes three thumbnail ideas in the video's own shape, then the other sizes of the one you pick. |
| **[Posts](skills/launchxd-posts/SKILL.md)** | Designs carousels and images for X and LinkedIn in one style made from your brand. |
| **[Scout](skills/launchxd-assets/SKILL.md)** | Finds open-licence music, sounds, fonts, icons and photos, with credits. |

Every film comes with its source, so any line, colour or move can be changed later. Setup for each agent and sample briefs are in the [guide](docs/GUIDE.md).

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

## Support

LaunchXd is free and built by one person, [rishabh21g](https://github.com/rishabh21g). If it saves you an afternoon, you can [buy me a chai](https://buymeachai.ezee.li/rishabh21g), [sponsor the work](https://github.com/sponsors/rishabh21g) or star the repo.

## License

[MIT](LICENSE) © 2026 [rishabh21g](https://github.com/rishabh21g). The Studio sound catalog links to recordings under their own terms. Check the license for each recording and include any required credits with your film.
