# LaunchXd for Mac

The same local editor `npx launchxd` opens, in its own window. The app starts `cli/` with a Node of its own and shows its page.

```sh
npm install --prefix desktop
npm --prefix editor ci && npm --prefix cli run build   # the editor's page
npm --prefix desktop run pack                          # desktop/release/mac-*/LaunchXd.app
npm --prefix desktop test
```

Not signed by Apple and not published yet: it opens on the Mac that built it.
