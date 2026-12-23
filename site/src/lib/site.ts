const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;

export const SITE = {
  // set NEXT_PUBLIC_SITE_URL once there is a domain; until then Vercel's own production address is used
  url: process.env.NEXT_PUBLIC_SITE_URL ?? (host ? `https://${host}` : 'http://localhost:4300'),
  title: 'LaunchXd · Launch films made by agents, changed by you',
  description: 'Describe your launch film and watch agents make it in your browser, then click anything to change it. One command also installs the agents for Claude Code, Codex, Cursor and others.',
  short: 'Describe your launch film and watch agents make it. Then click anything in it and say what should change.',
};
