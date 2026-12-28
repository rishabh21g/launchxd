// Posts for X and LinkedIn: one project per brand in ~/.launchxd/posts/<brand id>, where the agent designs them with the
// kit's scripts/posts.mjs. First three styles, of which the person picks one, then posts in it. Nothing is ever posted
// from here: the files and the text are handed over. Only pictures a finished post lists are ever read.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { putBrand } from './brands.mjs';
import { place, readFolder, readName } from './export.mjs';
import { skillDir } from './library.mjs';
import { needFfmpeg } from './ffmpeg.mjs';
import { runner } from './proc.mjs';
import { loadTools } from './project.mjs';
import { changePrompt, postPrompt, stylesPrompt } from './post-prompt.mjs';
import { findPython } from './python.mjs';
import { writeJson } from './taste.mjs';

/** What can be made: where it goes, its shape, and how many pictures. */
export const FORMATS = {
  carousel: { place: 'linkedin', shape: 'portrait', slides: [5, 10], label: 'LinkedIn carousel' },
  linkedin: { place: 'linkedin', shape: 'portrait', slides: [1, 1], label: 'LinkedIn image' },
  x: { place: 'x', shape: 'wide', slides: [1, 1], label: 'X image' },
  set: { place: 'x', shape: 'portrait', slides: [2, 4], label: 'X set of pictures' },
};
const COMPOSERS = { x: 'https://x.com/compose/post', linkedin: 'https://www.linkedin.com/feed/?shareActive=true' };
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const PICTURE = /^[a-z0-9-]{1,80}\.(png|jpg)$/;
const OUT = path.join('out', 'posts');
const KIT = ['scripts/posts.mjs', 'scripts/posts.tsx', 'scripts/pdf.mjs', 'scripts/stills.mjs', 'src/kit/post.ts'];
const text = (v, most) => String(v ?? '').trim().slice(0, most);

const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null; // not made yet, or damaged: then there is nothing to show
  }
};

const checkScript = (python, script) => `// Runs the Posts agent's check: node scripts/check-posts.mjs out/posts/<id> --sheet work/<id>.png  (written by the editor)
import { spawnSync } from 'node:child_process';
import { guardArgs } from './safe.mjs';
guardArgs();
process.exit(spawnSync(${JSON.stringify(python)}, [${JSON.stringify(script)}, ...process.argv.slice(2)], { stdio: 'inherit' }).status ?? 1);
`;

/**
 * @param cwd where the agents are looked for, and where a post is saved when no folder is given
 * @param tools replaces installing, FFmpeg, Python and showing a file, in tests
 */
export function createPosts({ home, cwd, brands, agent, emit, signal, tools = {}, platform = process.platform }) {
  let now = null; // { brand, kind, id, activity, ctl } while one runs
  let going = null;

  const rootOf = (id) => path.join(home, 'posts', id);
  const stateFile = (id) => path.join(rootOf(id), '.launchxd', 'posts.json');
  const read = (id) => ({ style: null, last: null, problem: null, ...readJson(stateFile(id)) });
  const save = (id, patch) => {
    fs.mkdirSync(path.dirname(stateFile(id)), { recursive: true });
    writeJson(stateFile(id), { ...read(id), ...patch });
    emit();
  };

  /** A file of a finished post or style, or null: a link in the folder must not lead out of it. */
  const real = (brand, dir, name) => {
    try {
      const base = path.join(rootOf(brand), OUT);
      const at = fs.realpathSync(path.join(base, dir, name));
      return path.dirname(at) === path.join(fs.realpathSync(rootOf(brand)), OUT, dir) && fs.statSync(at).isFile() ? at : null;
    } catch {
      return null;
    }
  };
  const stamp = (file) => Math.round(fs.statSync(file).mtimeMs);
  const stylesOf = (brand) =>
    (readJson(path.join(rootOf(brand), OUT, 'styles', 'styles.json'))?.items ?? []).flatMap((s) => {
      const at = ID.test(s?.id) && PICTURE.test(s.file) && real(brand, 'styles', s.file);
      return at ? [{ id: s.id, name: text(s.name, 60) || s.id, about: text(s.about, 200), file: s.file, at: stamp(at) }] : [];
    });
  const postOf = (brand, id) => {
    const p = ID.test(id ?? '') && id !== 'styles' ? readJson(path.join(rootOf(brand), OUT, id, 'post.json')) : null;
    if (!p || !Object.hasOwn(COMPOSERS, p.place)) return null;
    const slides = (Array.isArray(p.slides) ? p.slides : []).filter((f) => PICTURE.test(f) && real(brand, id, f));
    if (!slides.length) return null;
    const words = real(brand, id, 'caption.txt');
    return {
      id,
      about: text(p.about, 200) || id,
      place: p.place,
      width: Number(p.width) || 1,
      height: Number(p.height) || 1,
      slides,
      pdf: p.pdf === `${id}.pdf` && Boolean(real(brand, id, p.pdf)),
      caption: words ? fs.readFileSync(words, 'utf8').trim() : '',
      gaps: (Array.isArray(p.gaps) ? p.gaps : []).slice(0, 8).map((g) => text(g, 200)).filter(Boolean),
      at: stamp(real(brand, id, slides[0])),
    };
  };
  const postsOf = (brand) => {
    const dir = path.join(rootOf(brand), OUT);
    const names = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
    return names.flatMap((n) => postOf(brand, n) ?? []).sort((a, b) => b.at - a.at);
  };
  const need = (brand, id) => {
    const p = postOf(brand, id);
    if (!p) throw new Error('That post is no longer there.');
    return p;
  };

  const say = (activity) => {
    if (!now || now.activity === activity) return;
    now.activity = activity;
    emit();
  };

  /** The brand's project, made the first time, with the brand as it is now. What was designed there stays. */
  const prepare = async (brand, run) => {
    const root = rootOf(brand.id);
    const skill = skillDir(cwd, 'launchxd');
    const kit = skill && path.join(skill, 'kit');
    const posts = skillDir(cwd, 'launchxd-posts');
    if (!kit || !posts || !KIT.every((f) => fs.existsSync(path.join(kit, f)))) throw new Error('The agent that designs posts is not installed, or is older than this editor. Run npx launchxd install, then try again.');
    const must = async (p) => {
      const r = await p;
      if (!r.ok) throw new Error(r.out || 'It stopped without saying why.');
    };
    await (tools.ffmpeg ?? needFfmpeg)(run);
    if (!fs.existsSync(path.join(root, 'package.json'))) {
      say('Setting up a place for your posts');
      // beside its place and moved there whole, so stopping halfway leaves no half project
      const half = `${root}.making`;
      fs.rmSync(half, { recursive: true, force: true });
      fs.mkdirSync(path.dirname(root), { recursive: true });
      await must(run(process.execPath, [path.join(kit, 'scripts', 'new-film.mjs'), half, '--name', 'posts', '--no-install']));
      if (fs.existsSync(path.join(root, '.launchxd'))) fs.cpSync(path.join(root, '.launchxd'), path.join(half, '.launchxd'), { recursive: true });
      fs.rmSync(root, { recursive: true, force: true });
      fs.renameSync(half, root);
    }
    putBrand(root, brands.snapshot(brand.id));
    const installed = () => {
      try {
        return Boolean((tools.load ?? loadTools)(root));
      } catch {
        return false;
      }
    };
    const inRoot = runner(now.ctl.signal, root);
    if (!installed()) {
      say('Installing packages');
      await must((tools.install ?? ((r) => r(platform === 'win32' ? 'npm.cmd' : 'npm', ['install', '--no-audit', '--no-fund'], { shell: platform === 'win32' })))(inRoot));
    }
    const python = await (tools.python ?? findPython)(home, inRoot, say);
    fs.writeFileSync(path.join(root, 'scripts', 'check-posts.mjs'), checkScript(python, path.join(posts, 'scripts', 'check.py')));
    return { root, skill, posts };
  };

  /** What there is, to tell afterwards whether the agent made anything. */
  const marks = (brand) => new Map([...stylesOf(brand).map((s) => [`style ${s.id}`, s.at]), ...postsOf(brand).map((p) => [p.id, p.at])]);

  const work = async (brand, job, before) => {
    const { signal: stop } = now.ctl;
    const { root, skill, posts } = await prepare(brand, runner(stop, home));
    if (stop.aborted) return;
    say({ styles: 'Looking at your brand', make: 'Planning the post', change: 'Looking at the post' }[job.kind]);
    const host = brand.website ? new URL(brand.website).hostname.replace(/^www\./, '') : null;
    const access = {
      run: ['posts', 'check-posts', 'logos', 'assets'].map((n) => `Bash(node scripts/${n}.mjs *)`).concat('Bash(npx tsc --noEmit)'),
      write: ['src/posts/**', 'public/**', 'STYLE.md'],
      web: host ? [host, `www.${host}`] : [],
    };
    const about = { skill: posts, director: skill, brand, style: stylesOf(brand.id).find((s) => s.id === read(brand.id).style) ?? null, made: postsOf(brand.id).map((p) => `${p.id}: ${p.about}`) };
    const prompt = job.kind === 'styles' ? stylesPrompt({ ...about, again: job.again, wish: job.wish }) : job.kind === 'make' ? postPrompt({ ...about, ...job, format: FORMATS[job.format] }) : changePrompt({ ...about, post: need(brand.id, job.id), request: job.request });
    const go = (words, sessionId) => agent.run({ prompt: words, cwd: root, sessionId, readDirs: [posts, skill], access, signal: stop, onStep: say, onSession: (s) => read(brand.id).last?.session !== s && save(brand.id, { last: { ...job, session: s } }) });
    let r = await go(job.session ? 'You were stopped before this was finished. Look at the files as they are now and carry on to the end.' : prompt, job.session ?? null);
    if (!r.ok && job.session && !stop.aborted && /no conversation|session/i.test(r.error ?? '')) r = await go(prompt, null);
    if (stop.aborted) return;
    if (!r.ok) throw new Error(r.error ?? 'The agent stopped.');
    const fresh = [...marks(brand.id)].filter(([k, at]) => before.get(k) !== at).map(([k]) => k);
    const right = job.kind === 'styles' ? fresh.some((k) => k.startsWith('style ')) : job.kind === 'change' ? fresh.includes(job.id) : fresh.some((k) => !k.startsWith('style '));
    if (!right) throw new Error(r.text?.trim().slice(0, 400) || 'The agent finished without making it.');
    save(brand.id, { last: null, problem: null });
  };

  const start = (id, job) => {
    if (now) throw new Error('A post is being made already. Wait for it, or stop it first.');
    const brand = brands.get(id);
    if (!brand) throw new Error('That brand no longer exists.');
    now = { brand: id, kind: job.kind, id: job.id ?? null, activity: 'Starting', ctl: new AbortController() };
    const quit = () => now?.ctl.abort();
    signal.addEventListener('abort', quit, { once: true });
    save(id, { last: job, problem: null });
    const { ctl } = now;
    going = work(brand, job, marks(id))
      .catch((e) => !ctl.signal.aborted && save(id, { problem: e.message }))
      .finally(() => {
        signal.removeEventListener('abort', quit);
        now = going = null;
        emit();
      });
  };

  return {
    /** What the page shows of the active brand. */
    view() {
      const brand = brands.active();
      if (!brand) return null;
      const { style, last, problem } = read(brand.id);
      const styles = stylesOf(brand.id);
      const mine = now?.brand === brand.id;
      return {
        busy: Boolean(now),
        running: mine ? { kind: now.kind, id: now.id, activity: now.activity } : null,
        problem: mine ? null : problem,
        unfinished: !mine && last ? last.kind : null,
        style: styles.some((s) => s.id === style) ? style : null,
        styles,
        items: postsOf(brand.id),
      };
    },
    running: () => Boolean(now),
    settled: () => going,
    stop: () => now?.ctl.abort(),
    styles(b) {
      start(b.brand, { kind: 'styles', again: stylesOf(b.brand).filter((s) => s.id !== read(b.brand).style).map((s) => s.name), wish: text(b.wish, 1000) });
    },
    pick(b) {
      if (now) throw new Error('A post is being made. Wait for it, or stop it first.');
      if (!stylesOf(b.brand).some((s) => s.id === b.style)) throw new Error('That style is no longer there.');
      save(b.brand, { style: b.style });
    },
    /** `idea` is one of the brand's own ideas, already looked up. */
    make(b, idea = null) {
      const about = text(b.about, 4000);
      if (!about && !idea) throw new Error('Say what the post is about.');
      if (!Object.hasOwn(FORMATS, b.format)) throw new Error('Pick a format.');
      if (!stylesOf(b.brand).some((s) => s.id === read(b.brand).style)) throw new Error('Pick a style for your posts first.');
      start(b.brand, { kind: 'make', about, format: b.format, idea: idea && { title: idea.title, brief: idea.brief, hook: idea.hook, caption: idea.caption } });
    },
    change(b) {
      const request = text(b.request, 2000);
      if (!request) throw new Error('Say what should change.');
      need(b.brand, b.id);
      start(b.brand, { kind: 'change', id: b.id, request });
    },
    /** The last one again, from where it stopped. */
    again(b) {
      const { last } = read(b.brand);
      if (!last) throw new Error('There is nothing to continue.');
      start(b.brand, last);
    },
    /** The person's own words for a post. */
    caption(b) {
      need(b.brand, b.id);
      if (now?.brand === b.brand && now.id === b.id) throw new Error('This post is being changed. Wait for it first.');
      fs.writeFileSync(path.join(rootOf(b.brand), OUT, b.id, 'caption.txt'), `${text(b.caption, 5000)}\n`);
      emit();
    },
    /** Copies what goes on the site into a folder, replacing nothing, and shows it there. The person posts it. */
    async save(b) {
      const p = need(b.brand, b.id);
      const downloads = path.join(os.homedir(), 'Downloads');
      const to = readFolder(b.folder || (fs.existsSync(downloads) ? downloads : cwd));
      const name = readName(`${brands.get(b.brand)?.name.replace(/[<>:"/\\|?*]+/g, ' ').trim() || 'post'} ${p.id}`);
      const files = p.pdf && b.pictures !== true ? [place(real(b.brand, p.id, `${p.id}.pdf`), to, name, '.pdf')] : p.slides.map((f, i) => place(real(b.brand, p.id, f), to, p.slides.length > 1 ? `${name} ${i + 1}` : name, path.extname(f)));
      const [cmd, args] = platform === 'darwin' ? ['open', ['-R', files[0]]] : platform === 'win32' ? ['explorer', [to]] : ['xdg-open', [to]];
      if (b.show !== false) await (tools.show ?? runner(signal, to))(cmd, args); // the files are saved whether or not a window opens
      return { files, composer: COMPOSERS[p.place] };
    },
    /** Out of the list, into a folder of its own: nothing the person had made is deleted. */
    remove(b) {
      need(b.brand, b.id);
      if (now?.brand === b.brand) throw new Error('A post is being made. Wait for it, or stop it first.');
      const kept = path.join(rootOf(b.brand), 'removed');
      fs.mkdirSync(kept, { recursive: true });
      fs.renameSync(path.join(rootOf(b.brand), OUT, b.id), path.join(kept, `${b.id}-${Date.now()}`));
      emit();
    },
    /** A picture of a post, or of a style with the post "styles". */
    file(brand, id, name) {
      if (!brands.get(brand) || !PICTURE.test(name ?? '')) return null;
      const listed = id === 'styles' ? stylesOf(brand).some((s) => s.file === name) : postOf(brand, id)?.slides.includes(name);
      return listed ? real(brand, id, name) : null;
    },
  };
}
