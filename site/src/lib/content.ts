// Facts on this page come from docs/index.html and cli/README.md. Change them there first.
export const REPO = 'https://github.com/rishabh21g/launchxd';
const MEDIA = `${REPO}/releases/download/site-media`;
const X = 'https://x.com/rishabh21g/status';

export const LINKS = {
  repo: REPO,
  licence: `${REPO}/blob/main/LICENSE`,
  editor: `${REPO}/blob/main/cli/README.md`,
  sponsor: 'https://github.com/sponsors/rishabh21g',
  chai: 'https://buymeachai.ezee.li/rishabh21g',
};
export const COMMAND = 'npx launchxd';
export const ASK = 'Use $launchxd-studio to make a launch film for this app';
export const TRAILER = { src: `${MEDIA}/launchxd-trailer.mp4?v=1`, poster: '/media/launchxd-trailer.webp' };

export type Film = { slug: string; name: string; note?: string; seconds: number; href: string };
export const clipOf = (f: Film) => ({ src: `${MEDIA}/${f.slug}.mp4`, poster: `/media/${f.slug}.webp` });
export const FILMS: Film[] = [
  { slug: 'onehand', name: 'One Hand', note: 'Podcast edit', seconds: 28, href: `${MEDIA}/OneHand-1080p50.mp4` },
  { slug: 'claude56', name: 'Claude 5.6', note: 'Fan-made', seconds: 30, href: `${X}/2135252750921580709` },
  { slug: 'jellykit', name: 'Jellykit', seconds: 30, href: `${X}/2133903329713627438` },
  { slug: 'contextdev', name: 'Context.dev', seconds: 20, href: `${X}/2133878245045236195` },
  { slug: 'o11', name: 'o11', seconds: 33, href: `${X}/2134905225932927101` },
  { slug: 'skydive', name: 'OpenAI Skydive', note: 'Concept', seconds: 24, href: `${X}/2133844501919936577` },
  { slug: 'monid', name: 'Monid', seconds: 8, href: `${X}/2135055950465863981` },
  { slug: 'valley', name: 'Valley', seconds: 8, href: `${X}/2135059772739359199` },
  { slug: 'godraw', name: 'GoDraw', seconds: 18, href: `${REPO}/releases/download/v0.1.0/GoDraw-OneSentence.mp4` },
  { slug: 'tryzen', name: 'Tryzen', note: 'Made from one link', seconds: 40, href: `${REPO}/releases/download/v0.3.0/Tryzen-FindAndWrite.mp4` },
];

export const AGENTS = [
  { name: 'Director', call: '$launchxd', skill: 'launchxd', text: 'Directs and animates films in React with the Remotion kit. Its films open in the editor.' },
  { name: 'Inspire', call: '$launchxd-inspire', skill: 'launchxd-inspire', text: 'Share a post and get a film with its flow, pace and type, made from your product.' },
  { name: 'Studio', call: '$launchxd-studio', skill: 'launchxd-studio', text: 'Makes new films with any renderer: Python and Skia, WebGL, native editors and others.' },
  { name: 'Talking head', call: '$launchxd-talking-head', skill: 'launchxd-talking-head', text: 'Cuts talking-head videos tight, with word-timed captions, cards and cutaways.' },
  { name: 'Scout', call: '$launchxd-assets', skill: 'launchxd-assets', text: 'Downloads open-licence fonts, icons, photos, sound and music, and writes the credits.' },
];

export const NEEDS = [
  { name: 'Node.js 22 or later', why: 'Runs the command and the editor' },
  { name: 'FFmpeg', why: 'Reads and writes the video and sound' },
  { name: 'Claude Code, signed in', why: 'Does the work, on your own account' },
  { name: 'Python 3.10 or later', why: 'Only when you give it a reference' },
];

export const FAQ = [
  { q: 'Does LaunchXd run on its own?', a: 'Almost. `npx launchxd` installs the five agents if they are missing and opens an editor in your browser. It runs on your machine, with Claude Code doing the work. You can also brief the agents from your own coding agent.' },
  { q: 'What does it cost?', a: 'LaunchXd is free and open source under the MIT licence. The editor uses your own Claude Code account, so its usage counts there. Remotion, which draws the films, has its own licence: free for individuals and companies of up to three people.' },
  { q: 'Which agents does it work with?', a: 'The editor uses Claude Code. `npx launchxd` also installs the five agents for Claude Code, Codex, Cursor and others.' },
  { q: 'Which films open in the editor?', a: 'Films made with the React/Remotion kit, which Director uses. Python Studio films do not open in it yet.' },
  { q: 'What do I get back?', a: 'In the editor, a film you can keep changing. From your own agent, a loudness-checked 1080p60 master, editable source with rebuild commands, a script and shot list, and credits.' },
];
