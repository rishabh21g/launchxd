#!/usr/bin/env node
// Installs the LaunchXd skills from GitHub with the open skills CLI.
//   npx launchxd                      all five skills, for the agents it detects
//   npx launchxd -g                   the same, for every project on this machine
//   npx launchxd --skill launchxd-studio
//   npx launchxd edit [folder]        open a film in the editor
// Any other arguments are passed straight to `skills add`.
"use strict";

const { spawn } = require("node:child_process");

const REPO = "rishabh21g/launchxd";
const args = process.argv.slice(2);

if (args[0] === "edit") {
  if (Number(process.versions.node.split(".")[0]) < 22) {
    console.error(`launchxd: the editor needs Node.js 22 or newer (this is ${process.versions.node}).`);
    process.exit(1);
  }
  import("../editor/main.mjs").then((m) => m.main(args.slice(1)));
} else {
  install();
}

function install() {
  if (args.includes("-h") || args.includes("--help")) {
    console.log(`Usage: npx launchxd [options]

Installs LaunchXd (${REPO}) into your coding agents.

  npx launchxd                          install all five skills
  npx launchxd -g                       install for every project on this machine
  npx launchxd --skill launchxd-studio  install one skill
  npx launchxd edit [film-folder]       open a film in the editor (edit --help for more)

Other options are passed to \`npx skills add\`. See https://github.com/${REPO}`);
    process.exit(0);
  }

  const picksSkills = args.some((a) => a === "--all" || a === "-s" || a === "--skill" || a.startsWith("--skill="));
  const skillsArgs = ["-y", "--package=skills", "--", "skills", "add", REPO, ...(picksSkills ? [] : ["--all"]), ...args];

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
