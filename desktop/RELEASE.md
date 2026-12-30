# Releasing LaunchXd for Mac

## Without an Apple account

`npx launchxd app` downloads a zip from the GitHub release and checks it against `cli/editor/app.json`, which is in the npm package. So the zips have to be on GitHub before npm has the version.

1. [ ] Set the version, then `npm --prefix cli run build && npm --prefix desktop run zips`. It builds for both kinds of Mac and writes `cli/editor/app.json`.
2. [ ] Commit `app.json`, push, and make the GitHub release with both `desktop/release/LaunchXd-<version>-*.zip`. Building again makes other zips: upload the ones `app.json` was written for.
3. [ ] Publish `launchxd` to npm, then run `npx launchxd@latest app`.

On a slow connection, GitHub can build and upload the zips instead of steps 1 and 2:

1. [ ] Set the version and push it. Run `gh workflow run mac-zips.yml`: it makes a draft release with both zips.
2. [ ] When it is done, `gh run download <run id> -n app.json -D cli/editor`, commit and push it. Then write the notes and publish the draft with that commit as its target. The zips are only right with the `app.json` of the same run.

A version without a new app keeps the old `app.json`: the command goes on installing the app it names.

# With an Apple account

Prepared, and never run: there is no Apple account yet. `npm run pack` makes an app for the Mac that builds it, and needs none of this.

## What the owner decides or gets first

- [ ] **Apple Developer Program**, and in it a *Developer ID Application* certificate and an App Store Connect API key for notarization.
- [ ] **Remotion.** Its [FAQ](https://www.remotion.dev/docs/license/faq) puts "organizations building video editors, prompt-to-video tools" under *Remotion for Automators*. Its [terms](https://www.remotion.dev/docs/terms) allow an Electron app with "an abstraction layer between the end-user and the Remotion Software", and do not allow a rendering service where people bring their own Remotion code. Whether LaunchXd, whose agents write that code in the person's own project, fits is a question for Remotion, also while it is free. Those terms start with Remotion 5.0; the ones for 4.0 were not read.
- [ ] **Claude.** Anthropic's [legal page](https://code.claude.com/docs/en/legal-and-compliance) says running Claude Code in a product needs its Commercial Terms, that others may not offer Claude.ai sign-in in their apps or route requests through people's plans, and that a person may sign in to the unmodified Claude Code themselves. LaunchXd starts the person's own Claude Code and has no sign-in, but the page does not name that case. Ask before charging money. The names and logos of Claude Code and Anthropic cannot be part of the product's own.
- [ ] **Codex.** The CLI is Apache-2.0. OpenAI's [service terms](https://openai.com/policies/service-terms/) do not say whether an app may drive it with a person's ChatGPT sign-in. Ask before charging money.
- [ ] **FFmpeg** is not in the app: people install it. Putting it in would bring the licence of that build with it, GPL for the usual one with x264.
- [ ] **Updates.** The release makes the files an updater reads (`latest-mac.yml` and the zips), but the app does not look for updates yet. That takes `electron-updater`, and can only be tried with a signed app. Until then people download the new DMG or use Homebrew.

These are quotes and open questions, not legal advice. The pages were read on 2026-12-25.

## Secrets, from the environment only

| Variable | What it is |
|---|---|
| `CSC_LINK`, `CSC_KEY_PASSWORD` | the certificate as a .p12 file, and its password. Not needed when it is in the login keychain |
| `APPLE_API_KEY`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER` | the path of the .p8 key, its id and its issuer, for notarization |
| `GH_TOKEN` | may write releases of rishabh21g/launchxd |

## Each release

The order matters: `npx launchxd` and the app both install the kit from GitHub.

1. [ ] Push `main` to GitHub.
2. [ ] The first time after layers: add `src/kit/layers.tsx` and `starter/layers.ts` to `NEEDS` in `cli/editor/start.mjs`, then push again. Before the kit is on GitHub this would install the agents again at every start. The same goes for the thumbnail files, `src/kit/thumb.ts` and `scripts/thumbs.mjs`: add them to `NEEDS`, and remove `optional: true` from Colour and Thumbnail in `cli/editor/library.mjs`, only once they are pushed. `scripts/stills.mjs`, which draws the thumbnails, is in `NEEDS` since the commit that added it, so that commit has to be on GitHub before npm or the Mac app is released.
   The same the first time after 3D models: add `src/kit/model.tsx` and `src/kit/score.ts`, so that older agents are brought up to date.
3. [ ] Publish `launchxd` to npm. The app takes its version from `cli/package.json`.
4. [ ] `npm ci --prefix editor && npm ci --prefix desktop && npm --prefix cli run build`
5. [ ] `npm --prefix desktop test`
6. [ ] `npm --prefix desktop run release`. It builds for both kinds of Mac, signs, notarizes and uploads to a **draft** release. Without a certificate it stops.
7. [ ] Check both apps: `spctl -a -vvv LaunchXd.app` says *Notarized Developer ID*, and `xcrun stapler validate LaunchXd.app` passes.
8. [ ] Download the DMG from the draft on a Mac that has never had LaunchXd, open it from Finder, and go through setup, a new video, an edit by an agent, an export and quitting.
9. [ ] Publish the draft. An updater reads the newest release of the repository, so from the first app on, **every** release there needs the app's files, also one made for npm.
10. [ ] Put the version and both sums in `cask/launchxd.rb`, copy it to the tap, and run `brew audit --cask --new launchxd` and `brew install --cask launchxd`.

New versions of Node need both sums in `scripts/prepare.mjs`. Electron has a new major version about every two months and supports the last three: update it with each release.
