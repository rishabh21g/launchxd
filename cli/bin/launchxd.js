#!/usr/bin/env node
// One command: installs LaunchXd's agents where they are missing, then opens the editor.
//   npx launchxd                      in any folder, or in a film's folder
//   npx launchxd my-film              that film
//   npx launchxd app                  the same editor as a Mac app
//   npx launchxd pro                  LaunchXd Pro, for who has a plan
// `install` is what the editor itself calls for the first half; `edit`, `-g` and `--skill` are older spellings.
"use strict";

const { spawn } = require("node:child_process");

const REPO = "rishabh21g/launchxd";
const EDITOR_FLAGS = /^--(agent|film|port|no-open)(=|$)/;
const args = process.argv.slice(2);

if (args[0] === "-h" || args[0] === "--help") {
  console.log(`Usage: npx launchxd [film-folder] [options]
       npx launchxd app [--no-open]
       npx launchxd pro [--no-open]

Installs LaunchXd's eight agents if they are missing, then opens the editor in your browser. In a film's folder it opens
that film. Anywhere else it opens the start screen: say what the film is about and watch it being made.

  --agent <a>   edit with claude or codex, and remember it (making a film needs claude)
  --film <id>   open this film (a key in src/films.ts)
  --port <n>    use this port (default 4117, or a free one)
  --no-open     print the link without opening the browser

On a Mac, "npx launchxd@latest app" puts the editor in Applications as an app of its own, or updates the one there.
"npx launchxd@latest pro" does that for LaunchXd Pro, an app of its own, once you have a plan. It signs you in.
A film's folder that is itself called app or pro opens with ./app or ./pro.

The agents work in Claude Code, Codex, Cursor and others too: after this, ask yours to use $launchxd-studio.

See https://github.com/${REPO}`);
} else if (args[0] === "install") {
  install(args.slice(1));
} else if (args[0] === "app") {
  import("../editor/app.mjs").then((m) => m.main(args.slice(1)));
} else if (args[0] === "pro") {
  import("../editor/pro-install.mjs").then((m) => m.main(args.slice(1)));
} else if (args[0] === "edit") {
  edit(args.slice(1));
} else if (args.length && args[0].startsWith("-") && !EDITOR_FLAGS.test(args[0])) {
  // `npx launchxd -g` and `--skill <name>` worked before there was an editor
  install(args);
} else if (!args.length && !process.stdout.isTTY) {
  // run by another program, such as a coding agent: a server that never ends is not what it wants
  install([]);
} else {
  edit(args);
}

function edit(rest) {
  if (Number(process.versions.node.split(".")[0]) < 22) {
    console.error(`launchxd: the editor needs Node.js 22 or newer (this is ${process.versions.node}).`);
    process.exit(1);
  }
  import("../editor/main.mjs").then((m) => m.main(rest));
}

function install(rest) {
  const picksSkills = rest.some((a) => a === "--all" || a === "-s" || a === "--skill" || a.startsWith("--skill="));
  const skillsArgs = ["-y", "--package=skills", "--", "skills", "add", REPO, ...(picksSkills ? [] : ["--all"]), ...rest];

  const npx = process.platform === "win32" ? "npx.cmd" : "npx";
  // When this runs under `npx launchxd`, npm passes its own package choice down through the
  // environment. Drop it so the inner npx fetches the skills CLI, not this package again.
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^npm_config_(package|call|yes)$/i.test(key)) delete env[key];
  }
  const child = spawn(npx, skillsArgs, { stdio: "inherit", env, shell: process.platform === "win32" });

  child.on("error", (err) => {
    console.error(`launchxd: could not run npx (${err.message}). Run this instead:\n  npx skills add ${REPO} --all`);
    process.exit(1);
  });
  child.on("exit", (code, signal) => process.exit(signal ? 1 : code ?? 0));
}
