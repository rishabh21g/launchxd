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
npx launchxd edit
```

The start screen opens in your browser. Describe the film, add your product's link and a post whose style you like, and watch it being made. Then click anything in it and say what should change.

You need [Node.js 22+](https://nodejs.org), [FFmpeg](https://ffmpeg.org) and [Claude Code](https://claude.com/claude-code), signed in. It runs on your machine and uses your Claude account.

Prefer your own agent? Install the bundle into Claude Code, Codex, Cursor and others, then ask:

```sh
npx launchxd
```

In Claude Code you can also add it as a plugin: `/plugin marketplace add rishabh21g/launchxd`, then `/plugin install launchxd@launchxd`.

> Use $launchxd-studio to make a 20-second launch film for our translator. Show how one invitation changes when you write to a friend instead of a client.

## The agents

| | What it does |
| --- | --- |
| **[Director](skills/launchxd/SKILL.md)** | Directs and animates films in React (Remotion) with a library of motion pieces. The editor uses this one. |
| **[Inspire](skills/launchxd-inspire/SKILL.md)** | Studies a post from YouTube, X, LinkedIn or Instagram and carries over its pace and look, never its material. |
| **[Studio](skills/launchxd-studio/SKILL.md)** | Makes effects-heavy launch films, explainers and kinetic type in Python. |
| **[Talking head](skills/launchxd-talking-head/SKILL.md)** | Cuts and animates a video of someone speaking. |
| **[Scout](skills/launchxd-assets/SKILL.md)** | Finds open-licence music, sounds, fonts, icons and photos, with credits. |

Every film comes with its source, so any line, colour or move can be changed later. Setup for each agent, sample briefs and plugin installs are in the [guide](docs/GUIDE.md).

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
