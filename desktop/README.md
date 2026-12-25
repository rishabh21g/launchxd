# LaunchXd for Mac

The same local editor `npx launchxd` opens, in its own window. The app starts `cli/` with a Node of its own and shows its page.

```sh
npm ci --prefix desktop && npm ci --prefix editor
npm --prefix cli run build        # the editor's page
npm --prefix desktop run pack     # desktop/release/mac-*/LaunchXd.app
npm --prefix desktop start        # or run it without packing
npm --prefix desktop test
```

Not signed by Apple and not published yet: it opens on the Mac that built it. Releasing it is prepared in `RELEASE.md`.

| | |
|---|---|
| `src/main.mjs` | the window, what is open, and quitting |
| `src/server.mjs`, `resources/serve.mjs` | the server as a child process, which ends when the app does |
| `src/env.mjs` | the login shell's environment, so that tools are found from the Dock |
| `src/limits.mjs` | where the window may go and what a page may ask for |
| `src/menu.mjs`, `src/store.mjs` | menus, recent films, and what is remembered |
| `ui/` | the setup, opening and problem screens, from the editor's own components |

There is one window on one server. Closing it is quitting, and an edit, an export or a film being made is asked about first: nothing goes on in the background. With `LAUNCHXD_HOME` set, the app keeps its own memory in that folder too.
