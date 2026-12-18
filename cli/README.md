# launchxd

Motion design for coding agents. This package installs the [LaunchXd](https://github.com/rishabh21g/launchxd) skills into Claude Code, Codex, Cursor and every other agent it detects.

```sh
npx launchxd
```

| Command | What it does |
| --- | --- |
| `npx launchxd` | Installs all three skills into the current project |
| `npx launchxd -g` | Installs them for every project on this machine |
| `npx launchxd --skill launchxd-studio` | Installs one skill |

It runs `npx skills add rishabh21g/launchxd --all`, which downloads the skills from GitHub. Any other options are passed to `skills add`. Node.js 18 or later is required.

Then ask your agent: *Use $launchxd-studio to make a launch film for this app.*

See the [full README](https://github.com/rishabh21g/launchxd#readme) and the [website](https://rishabh21g.github.io/launchxd/). MIT licensed.
