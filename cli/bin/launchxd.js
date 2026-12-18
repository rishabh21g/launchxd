#!/usr/bin/env node
// Installs the LaunchXd skills from GitHub with the open skills CLI.
//   npx launchxd                      all three skills, for the agents it detects
//   npx launchxd -g                   the same, for every project on this machine
//   npx launchxd --skill launchxd-studio
// Any other arguments are passed straight to `skills add`.
"use strict";

const { spawn } = require("node:child_process");

const REPO = "rishabh21g/launchxd";
const args = process.argv.slice(2);

if (args.includes("-h") || args.includes("--help")) {
  console.log(`Usage: npx launchxd [options]

Installs LaunchXd (${REPO}) into your coding agents.

  npx launchxd                          install all three skills
  npx launchxd -g                       install for every project on this machine
  npx launchxd --skill launchxd-studio  install one skill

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
