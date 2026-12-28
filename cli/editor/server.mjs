// The editor's local server. It starts an agent that writes files, so it answers this machine and this page only.
import { randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mayShow } from './board.mjs';
import { anyBrowser } from './browser.mjs';
import { createResearch } from './research.mjs';
import { themesOf } from './themes.mjs';
import { createBrands } from './brands.mjs';
import { createPictures, videoOf } from './films.mjs';
import { createMaker, loadMake, readBrief, readVideo } from './make.mjs';
import { allowed } from './pro.mjs';
import { createPosts } from './posts.mjs';
import { runner } from './proc.mjs';
import { inside, loadTools } from './project.mjs';
import { openSession } from './session.mjs';
import { MAX_MODELS } from './edits.mjs';
import { createStyles } from './styles.mjs';
import { createUploads, listFilms, agentsReady } from './start.mjs';
import { createWatch } from './watch.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.mp4': 'video/mp4', '.webm': 'video/webm', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json' };
const typeOf = (f) => TYPES[path.extname(f).toLowerCase()] ?? 'application/octet-stream';
const CLI = path.join(HERE, '..', 'bin', 'launchxd.js');

/** Sends a file, with ranges: browsers need them to seek sound and video. */
function sendFile(req, res, file) {
  const { size } = fs.statSync(file);
  const head = { 'content-type': typeOf(file), 'accept-ranges': 'bytes', 'cache-control': 'no-cache' };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  let start = 0;
  let end = size - 1;
  if (m && (m[1] || m[2])) {
    start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    end = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1;
    if (start > end) return res.writeHead(416, { 'content-range': `bytes */${size}` }).end();
    res.writeHead(206, { ...head, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 });
  } else res.writeHead(200, { ...head, 'content-length': size });
  if (req.method === 'HEAD' || size === 0) return res.end();
  fs.createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
}

const readBody = (req) =>
  new Promise((resolve, reject) => {
    let s = '';
    req.setEncoding('utf8').on('data', (d) => {
      s += d;
      if (s.length > 200_000) reject(new Error('That request is too large.'));
    });
    req.on('error', reject).on('end', () => {
      try {
        resolve(s ? JSON.parse(s) : {});
      } catch {
        reject(new Error('That request could not be read.'));
      }
    });
  });

/**
 * Starts the editor on a film (`root`), or on the start screen of a folder (`cwd`) when there is no film yet.
 * `load`, `check`, `make`, `watching` and `posting` are replaced in tests.
 */
export async function startEditor({ root = null, cwd = root ? path.dirname(root) : process.cwd(), name = '', agent, port = 0, film = null, home = process.env.LAUNCHXD_HOME || path.join(os.homedir(), '.launchxd'), tools, load = (r) => tools ?? loadTools(r), check, make = {}, exporting = {}, watching = {}, posting = {} }) {
  const token = randomBytes(24).toString('base64url');
  const clients = new Set();
  const uploads = createUploads();
  let session = null;
  let maker = null;
  let installing = false;
  let blocked = false; // the skills CLI refused the agents over its security findings
  let problem = null;
  const closing = new AbortController();

  const pictureOf = createPictures({ home, run: runner(closing.signal, cwd) });

  const emit = (type, data) => {
    for (const c of clients) c.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  const brands = createBrands(home);
  const brandState = () => {
    try {
      const { brands: all, active } = brands.state();
      return { brands: all.map((b) => ({ ...b, themes: themesOf(b) })), active, watch: watch.view(), research: research.view(), posts: posts.view(), pro: allowed('watch'), problem: null };
    } catch (e) {
      return { brands: [], active: null, watch: null, research: null, posts: null, pro: allowed('watch'), problem: e.message };
    }
  };
  const tellBrands = () => emit('brands', brandState());
  // it starts by itself on the start screen only, never beside a film being made or edited
  const watch = createWatch({ home, brands, agent, signal: closing.signal, tools: watching, emit: tellBrands, quiet: () => !session && !underWay(), films: () => listFilms(cwd).map((f) => f.title) });
  const research = createResearch({ home, brands, agent, signal: closing.signal, tools: watching, emit: tellBrands, films: () => listFilms(cwd).map((f) => f.title), addIdeas: (id, ideas) => watch.add(id, ideas), browser: () => anyBrowser(listFilms(cwd).map((f) => f.path)) });
  const posts = createPosts({ home, cwd, brands, agent, signal: closing.signal, tools: posting, emit: tellBrands });
  /** The brand a new film is for. */
  const brandOf = (b) => (b.brand ? brands.snapshot(b.brand) : null);
  // what can be typed after a slash and which models there are: asked once for each folder and agent
  const menus = new Map();
  const menuKey = () => `${agent.id} ${agent.account ?? ''} ${session?.root ?? cwd}`;
  const readMenu = async () => {
    const key = menuKey();
    if (!agent.full || !agent.menu || menus.has(key)) return;
    menus.set(key, null);
    const menu = await agent.menu(session?.root ?? cwd).catch(() => null);
    if (!menu?.commands.length) return menus.delete(key);
    menus.set(key, menu);
    if (menuKey() === key) emit('menu', menu);
  };
  const choose = (b, how) => {
    agent.choose?.(b, how);
    emit('options', agent.options);
  };
  const state = () => ({
    agent: agent.name,
    agentId: agent.id ?? null,
    agents: agent.agents?.() ?? [],
    accounts: agent.accounts?.() ?? [],
    account: agent.account ?? '',
    full: Boolean(agent.full),
    options: agent.options ?? null,
    menu: menus.get(menuKey()) ?? null,
    problem,
    make: maker?.view() ?? null,
    ...(session ? { mode: 'film', stage: stageOrigin, ...session.state() } : { mode: 'start', cwd, name, films: listFilms(cwd), styles: styleNames(), brands: brandState(), skills: agentsReady(cwd), installing, blocked }),
  });
  const styleNames = () => {
    try {
      return createStyles(home).state().styles.map(({ id, name }) => ({ id, name }));
    } catch {
      return []; // a broken file is told where styles are kept: a video can be added without one
    }
  };
  /** The page starts over from here: another film, or the start screen. */
  const renew = () => {
    emit('hello', state());
    void readMenu();
  };

  const held = () => Boolean(maker?.running());
  const busy = () => {
    if (held()) throw new Error('A film is being made. Stop it first.');
    if (posts.running()) throw new Error('A post is being made. Wait for it, or stop it first.');
    if (session?.exporter.busy()) throw new Error('A video is being exported. Wait for it, or stop it first.');
    if (session?.edits.busy()) throw new Error('An edit is running. Wait for it, or stop it first.');
  };
  /** What would be cut off if the server ended now, in words; null when nothing would. */
  const underWay = () => {
    try {
      busy();
      return null;
    } catch (e) {
      return e.message;
    }
  };
  const open = async (dir, first = null) => {
    const next = await openSession({ root: dir, tools: load(dir), agent, home, film: first, emit: (type, data) => session?.root === dir && emit(type, data), held, choose, exporting, opening: make.pages, downloading: make.video, python: make.python, take: (id, kind) => uploads.use(id, kind), ...(check ? { check } : {}) });
    await session?.close();
    session = next;
  };
  const hooks = {
    emit,
    session: () => session,
    opened: async (dir) => {
      await open(dir, 'main');
      renew();
    },
    ended: () => session?.edits.release(),
  };
  const makerFor = (saved) => createMaker({ state: saved, agent, home, hooks, tools: make });

  /** Asks again whether the agent can work: before a film is made, and when the page comes back into view. */
  const checkAgent = async () => {
    const { id } = agent;
    const now = (await agent.problem?.()) ?? null;
    if (agent.id !== id) return checkAgent(); // another was picked while this one was asked
    if (JSON.stringify(now) !== JSON.stringify(problem)) {
      problem = now;
      emit('problem', problem);
    }
    return problem;
  };

  /** An agent can be good for edits and still not make a whole film. */
  const canMake = () => {
    if (agent.makes === false) throw new Error(`${agent.name} can edit a film but not make one yet. Pick ${agent.agents().find((a) => a.makes)?.name ?? 'another agent'} to make it.`);
  };
  /** Before a post is made or changed: it is the same kind of work as a film, and there is one at a time. */
  const canPost = async () => {
    busy();
    canMake();
    if (await checkAgent()) throw new Error(problem.say);
    busy(); // a second press may have come in while that was asked
  };

  const startRoutes = {
    'agent/check': async () => ({ problem: await checkAgent() }),
    'agent/use': async (b) => {
      if (!agent.agents?.().some((a) => a.id === b.id)) throw new Error('That agent is not one of the choices.');
      if (held()) throw new Error('A film is being made. Stop it first.');
      if (posts.running()) throw new Error('A post is being made. Wait for it, or stop it first.');
      if (session?.edits.busy()) throw new Error('An edit is running. Wait for it, or stop it first.');
      const other = b.account !== undefined && b.account !== agent.account;
      if (b.id !== agent.id || other) {
        if (other) agent.useAccount(b.account);
        if (b.id !== agent.id) agent.use(b.id);
        problem = null; // it was the other one's
        renew();
      }
      return { problem: await checkAgent() };
    },
    'agent/options': (b) => choose(b),
    'start/create': async (b) => {
      busy();
      canMake();
      if (await checkAgent()) throw new Error(problem.say);
      busy(); // a second press may have come in while that was asked
      if (!agentsReady(cwd)) throw new Error('Install the LaunchXd agents first.');
      const brand = brandOf(b);
      const brief = readBrief(b, cwd);
      brief.product ??= brand?.website ?? null;
      const images = (b.images ?? []).slice(0, 12).map((id) => uploads.use(id, 'image'));
      const models = (b.models ?? []).slice(0, MAX_MODELS).map((id) => uploads.use(id, 'model'));
      const clip = b.clip ? uploads.use(b.clip, 'clip') : null;
      maker = makerFor({ ...brief, root: path.join(cwd, brief.name), images, models, clip, ...(brand ? { brand } : {}) });
      void maker.start();
    },
    // the person's own video: opening it takes no agent, so none has to be signed in
    'start/video': async (b) => {
      busy();
      if (!agentsReady(cwd)) throw new Error('Install the LaunchXd agents first.');
      if (b.whole && (await checkAgent())) throw new Error(problem.say); // the edit is the point of it
      busy();
      readVideo(b, '', cwd); // refused before the video is taken: an upload can be used once
      const style = b.style ? createStyles(home).get(b.style) : null;
      if (b.style && !style) throw new Error('That style no longer exists.');
      const brand = brandOf(b);
      const video = uploads.use(b.video, 'video');
      const brief = readVideo(b, path.basename(video), cwd);
      maker = makerFor({ ...brief, root: path.join(cwd, brief.name), video, clip: b.clip ? uploads.use(b.clip, 'clip') : null, look: style?.look ?? null, ...(brand ? { brand } : {}), ...(brand && b.theme ? { theme: String(b.theme) } : {}) });
      void maker.start();
    },
    'start/open': async (b) => {
      busy();
      const hit = listFilms(cwd).find((f) => f.path === b.path);
      if (!hit) throw new Error('That film is no longer there.');
      const dir = fs.realpathSync(hit.path);
      const saved = loadMake(dir);
      const next = saved ? makerFor({ ...saved, root: dir }) : null;
      if (next && !next.openable()) {
        await session?.close();
        session = null;
      } else await open(dir);
      maker = next;
      renew();
    },
    'start/new': async () => {
      busy();
      await session?.close();
      session = null;
      maker = null;
      renew();
      watch.auto();
    },
    'start/install': async (b) => {
      if (installing) return;
      // the check is skipped only for someone who was shown the warning and chose to go on
      const args = blocked && b.anyway === true ? ['--bypass-audit'] : [];
      installing = true;
      renew();
      const r = await (make.skills ?? ((more) => runner(closing.signal, cwd)(process.execPath, [CLI, 'install', ...more])))(args);
      installing = false;
      const ready = agentsReady(cwd);
      blocked = !ready && /SKILLS_AUDIT_BLOCKED/.test(r.all ?? '');
      renew();
      if (ready || blocked) return { ready };
      throw new Error(`The agents could not be installed. ${r.out ?? ''}`);
    },
    'brand/save': (b) => {
      const brand = brands.save(b, { has: uploads.has, take: uploads.use });
      tellBrands();
      return { brand };
    },
    'brand/use': (b) => {
      brands.use(b.id);
      tellBrands();
      watch.auto();
    },
    'brand/remove': (b) => {
      if (posts.running()) throw new Error('A post is being made. Wait for it, or stop it first.');
      brands.remove(b.id);
      tellBrands();
    },
    'brand/watching': (b) => (brands.watching(b.id, b), tellBrands()),
    'brand/profile': (b) => (brands.profile(b.id, String(b.part), b.value), tellBrands()),
    'brand/picture': (b) => (brands.picture(b.id, b.file, b.keep), tellBrands()),
    'research/start': (b) => research.start({ id: b.id ?? null, website: b.website }),
    'research/stop': () => research.stop(),
    'research/undo': (b) => research.undo(b.id),
    'research/dismiss': (b) => research.dismiss(b.id, b.site),
    'competitor/save': (b) => (brands.competitor(b.brand, b), tellBrands()),
    'competitor/remove': (b) => (brands.dropCompetitor(b.brand, b.id), tellBrands()),
    'watch/check': () => watch.check(),
    'idea/save': (b) => watch.save(b.id),
    'idea/unsave': (b) => watch.unsave(b.id),
    'idea/dismiss': (b) => watch.dismiss(b.id),
    'posts/styles': async (b) => (await canPost(), posts.styles(b)),
    'posts/pick': (b) => posts.pick(b),
    'posts/make': async (b) => {
      await canPost();
      const idea = b.idea ? watch.idea(b.brand, b.idea) : null;
      if (b.idea && !idea) throw new Error('That idea no longer exists.');
      posts.make(b, idea);
    },
    'posts/change': async (b) => (await canPost(), posts.change(b)),
    'posts/again': async (b) => (await canPost(), posts.again(b)),
    'posts/stop': () => posts.stop(),
    'posts/caption': (b) => posts.caption(b),
    'posts/save': (b) => posts.save(b),
    'posts/remove': (b) => posts.remove(b),
    'make/stop': () => maker?.stop(),
    'make/continue': (b) => {
      if (!maker) throw new Error('There is nothing to continue.');
      busy();
      if (maker.view().kind !== 'video') canMake(); // a video project is set up without an agent
      maker.resume({ without: b.without === true, chrome: b.chrome === true, clip: b.clip ? uploads.use(b.clip, 'clip') : null });
    },
  };

  const same = (a) => typeof a === 'string' && a.length === token.length && timingSafeEqual(Buffer.from(a), Buffer.from(token));
  let origin;
  let cookie;
  let stageOrigin;
  const guard = (own, handle) => async (req, res) => {
    const deny = (code, message) => {
      req.resume(); // an unread body would close the connection before the answer arrives
      res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify({ error: message }));
    };
    try {
      // a page on another site can reach 127.0.0.1, or point its own name at it: Host and Origin stop both. The film
      // itself is another origin too, so nothing its code does is taken for the person's own press of a button.
      if (`http://${req.headers.host}` !== own()) return deny(403, 'Unknown host.');
      if (req.headers.origin && req.headers.origin !== own()) return deny(403, 'Unknown origin.');
      const url = new URL(req.url, own());
      let p;
      try {
        p = decodeURIComponent(url.pathname);
      } catch {
        return deny(400, 'Bad path.');
      }
      res.setHeader('x-content-type-options', 'nosniff');
      res.setHeader('referrer-policy', 'no-referrer');
      // page and film each get a process of their own, with its own threads and picture memory: a film that is too heavy, or
      // never stops, takes only its own picture down. Every answer says so, as the browser goes by the first one it gets
      res.setHeader('origin-agent-cluster', '?1');
      // only the page may frame the film, and nothing may frame the page
      res.setHeader('content-security-policy', `frame-ancestors ${own() === origin ? "'none'" : origin}`);

      // the link printed in the terminal carries the token once; a cookie takes over from there
      if (own() === origin && p === '/' && url.searchParams.has('token')) {
        if (!same(url.searchParams.get('token'))) return deny(403, 'This link is from an earlier run. Use the one in the terminal.');
        return res.writeHead(302, { 'set-cookie': `${cookie}=${token}; HttpOnly; SameSite=Strict; Path=/`, location: '/' }).end();
      }
      const jar = Object.fromEntries((req.headers.cookie ?? '').split(/;\s*/).map((c) => c.split(/=(.*)/s).slice(0, 2)));
      if (!same(jar[cookie])) return deny(403, 'Open the editor with the link in the terminal.');
      await handle(req, res, { p, url, deny });
    } catch (e) {
      if (!res.headersSent) deny(500, e.message);
      else res.destroy();
    }
  };

  /** The film: its built code and its public/ files, and nothing else. */
  const stage = http.createServer(
    guard(() => stageOrigin, (req, res, { p, deny }) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return deny(405, 'Not allowed.');
      if (p === '/stage/') return sendFile(req, res, path.join(HERE, 'stage', 'index.html'));
      if (p.startsWith('/stage/')) {
        const body = session?.file(p.slice(7));
        // a film without CSS has no stylesheet
        if (!body && p !== '/stage/stage.css') return deny(404, 'Not found.');
        return res.writeHead(200, { 'content-type': typeOf(p), 'cache-control': 'no-store' }).end(body ?? '');
      }
      const base = p.startsWith('/public/') && session ? path.join(session.root, 'public') : null;
      const file = base && fs.existsSync(base) && inside(base, p.slice(8));
      if (!file || !fs.statSync(file).isFile()) return deny(404, 'Not found.');
      return sendFile(req, res, file);
    }),
  );

  const server = http.createServer(guard(() => origin, async (req, res, { p, url, deny }) => {
      if (req.method === 'POST') {
        const what = p.replace(/^\/api\//, '');
        const type = req.headers['content-type'] ?? '';
        const upload = what === 'start/upload';
        const run = Object.hasOwn(startRoutes, what) ? startRoutes[what] : session && Object.hasOwn(session.routes, what) ? session.routes[what] : null;
        if (!run && !upload) return deny(404, 'Not found.');
        if (!req.headers.origin || !(upload ? type === 'application/octet-stream' : /^application\/json/.test(type))) return deny(403, 'Unknown origin.');
        try {
          const out = upload ? await uploads.take(req, { name: url.searchParams.get('name'), kind: url.searchParams.get('kind') }) : await run(await readBody(req));
          return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(out ?? {}));
        } catch (e) {
          return deny(400, e.message);
        }
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return deny(405, 'Not allowed.');
      if (p === '/api/events') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
        clients.add(res);
        req.on('close', () => clients.delete(res));
        res.write(`event: hello\ndata: ${JSON.stringify(state())}\n\n`);
        return;
      }
      // for the Mac app, which asks before it quits
      if (p === '/api/busy') return res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify({ busy: underWay() }));
      // a film on the start screen: its picture, and the video that plays under the pointer
      if (p === '/api/film/picture' || p === '/api/film/video') {
        const film = listFilms(cwd).find((f) => f.path === url.searchParams.get('path'));
        const file = film && (p.endsWith('video') ? videoOf(film.path) : await pictureOf(film.path));
        if (!file) return deny(404, 'Not found.');
        return sendFile(req, res, file);
      }
      if (p === '/api/brand/file') {
        const file = brands.file(url.searchParams.get('brand'), url.searchParams.get('name'));
        if (!file) return deny(404, 'Not found.');
        res.setHeader('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
        return sendFile(req, res, file);
      }
      if (p === '/api/posts/file') {
        const file = posts.file(url.searchParams.get('brand'), url.searchParams.get('post'), url.searchParams.get('name'));
        if (!file) return deny(404, 'Not found.');
        res.setHeader('content-security-policy', "default-src 'none'; sandbox");
        return sendFile(req, res, file);
      }
      if (p.startsWith('/work/')) {
        const rel = p.slice(6);
        const shown = session && mayShow(rel) ? inside(session.root, rel) : null;
        if (!shown || !mayShow(path.relative(fs.realpathSync(session.root), shown).split(path.sep).join('/')) || !fs.statSync(shown).isFile()) return deny(404, 'Not found.');
        res.setHeader('content-security-policy', "default-src 'none'; sandbox");
        return sendFile(req, res, shown);
      }
      const file = inside(path.join(HERE, 'dist'), p === '/' ? 'index.html' : p.slice(1));
      if (!file || !fs.statSync(file).isFile()) return deny(404, 'Not found.');
      return sendFile(req, res, file);
  }));

  server.requestTimeout = 0; // a video of gigabytes can take longer to arrive than Node waits by default

  if (root) {
    const saved = loadMake(root);
    if (saved) maker = makerFor({ ...saved, root });
    if (!maker || maker.openable()) await open(root, film);
  }
  const listen = (s, n) => new Promise((resolve, reject) => s.once('error', reject).listen(n, '127.0.0.1', () => resolve(s.address().port)));
  const at = await listen(server, port);
  origin = `http://127.0.0.1:${at}`;
  stageOrigin = `http://127.0.0.1:${await listen(stage, 0)}`;
  cookie = `launchxd_${at}`;

  void readMenu();
  void checkAgent().catch(() => {}); // the page opens at once and hears of it
  watch.auto();
  const daily = setInterval(() => watch.auto(), 36e5); // left open for days, it still looks once in each
  const beat = setInterval(() => clients.forEach((c) => c.write(': still here\n\n')), 25_000);

  return {
    url: `${origin}/?token=${token}`,
    origin,
    stage: stageOrigin,
    token,
    cookie: `${cookie}=${token}`,
    build: () => session?.last() ?? null,
    async close() {
      clearInterval(beat);
      clearInterval(daily);
      closing.abort();
      await watch.settled();
      maker?.stop();
      await maker?.settled();
      await posts.settled();
      clients.forEach((c) => c.end());
      clients.clear(); // whatever is still stopping has nobody left to tell
      for (const s of [server, stage]) {
        s.closeAllConnections();
        await new Promise((r) => s.close(r));
      }
      await session?.close();
      uploads.close();
    },
  };
}
