# launchxd

Motion design for coding agents. This package installs the [LaunchXd](https://github.com/rishabh21g/launchxd) skills into Claude Code, Codex, Cursor and every other agent it detects.

```sh
npx launchxd
```

| Command | What it does |
| --- | --- |
| `npx launchxd` | Installs all five skills into the current project |
| `npx launchxd -g` | Installs them for every project on this machine |
| `npx launchxd --skill launchxd-studio` | Installs one skill |
| `npx launchxd edit` | Opens the start screen, or the film in this folder |
| `npx launchxd edit <film-folder>` | Opens that film |

It runs `npx skills add rishabh21g/launchxd --all`, which downloads the skills from GitHub. Any other options are passed to `skills add`. Node.js 18 or later is required (22 for the editor).

Then ask your agent: *Use $launchxd-studio to make a launch film for this app.*

## The editor

```sh
npx launchxd edit
```

**No film yet?** The start screen opens. Describe the film, add your product's link and, if you like, a reference: a YouTube, X, LinkedIn or Instagram post, or a clip of your own. Add a logo and screenshots, pick a shape and a length, and press Create film. It appears in the same window while agents make it, several scenes at a time.

**In a film's folder,** or with `npx launchxd edit my-film`, it opens that film. Click anything in it, or drag a box round it, and say what should change. Claude Code edits the source and the picture updates. Keep the change or undo it.

- **Library:** watch the kit's motion pieces move, pick one, and click where it goes.
- **Taste:** the edits you keep and undo turn into suggested rules, such as "slower entrances". Only the ones you approve are used, in every film or just this one. They are saved in `~/.launchxd/taste.json` and in the film's `taste.json`.
- **Any agent:** changes made from another terminal show up too.

It works with films made with the LaunchXd Remotion kit, and needs [Claude Code](https://claude.com/claude-code) installed and signed in; edits use your account. It runs on your machine only, and your film plays on its own local address so that nothing in it can reach the editor's controls. What the agent it starts can do:

- **Changing a film:** read the film's folder and LaunchXd's guides, and write in the film's `src/`. No commands, no web.
- **Making a film:** also write its pictures, notes and theme, run LaunchXd's own scripts, and read the websites named in your brief. Nothing else.

A reference needs Python 3.10+ and FFmpeg. If NumPy and yt-dlp are missing, they are installed in `~/.launchxd/python`, never into your system.

The editor plays films with [Remotion](https://remotion.dev), which is installed in your film and has [its own licence](https://remotion.dev/license): free for individuals and companies of up to three people, paid for larger ones.

See the [full README](https://github.com/rishabh21g/launchxd#readme) and the [website](https://rishabh21g.github.io/launchxd/). MIT licensed.
