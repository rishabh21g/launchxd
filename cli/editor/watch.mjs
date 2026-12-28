// Looks at what a brand's competitors posted, once a day or when asked, and turns what is new into ideas. What was found
// is in ~/.launchxd/brands/<id>/watch.json. A look costs the person some of their agent's plan, so nothing new means no ideas.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CHANNELS } from './brands.mjs';
import { ideasPrompt, readIdeas } from './ideas.mjs';
import { allowed, needPro } from './pro.mjs';
import { readSource, SOCIAL } from './sources.mjs';
import { writeJson } from './taste.mjs';

const DAY = 864e5;
const STALE = 15 * 60_000; // a lock is touched after every source; one this old was left by an editor that ended
const AT_ONCE = 4;
const [MOST_ITEMS, MOST_IDEAS, TO_AGENT] = [300, 60, 60];

const idOf = (competitor, channel, p) => createHash('sha256').update([competitor, channel, p.url, ...(p.page ? [p.title, p.text] : [])].join('\n')).digest('hex').slice(0, 12);
const sources = (brand) => brand.competitors.flatMap((c) => Object.keys(CHANNELS).filter((k) => c.links[k]).map((channel) => ({ competitor: c.id, by: c.name, channel, url: c.links[channel] })));

/** Does `work` on every one of `list`, at most `n` at once. */
async function each(list, n, work) {
  const left = [...list];
  await Promise.all(Array.from({ length: Math.min(n, left.length) }, async () => {
    while (left.length) await work(left.shift());
  }));
}

/**
 * @param quiet says whether a look may start by itself now
 * @param films the titles of the films already made
 * @param tools replaces what goes out to the web, in tests
 */
export function createWatch({ home, brands, agent, emit, quiet, films, signal, tools = {} }) {
  let now = null; // { brand, activity } while one runs
  let going = null;

  const file = (id) => path.join(brands.folder(id), 'watch.json');
  const read = (id) => {
    let d = null;
    try {
      d = JSON.parse(fs.readFileSync(file(id), 'utf8'));
    } catch {
      // never looked, or damaged: the next look fills it again
    }
    const list = (v) => (Array.isArray(v) ? v : []);
    return { triedAt: d?.triedAt ?? null, checkedAt: d?.checkedAt ?? null, pending: d?.pending === true, problem: d?.problem ?? null, sources: list(d?.sources), items: list(d?.items), ideas: list(d?.ideas) };
  };
  /** Read again for every change: the person may have answered an idea while a look was going on. */
  const update = (id, change) => {
    if (!brands.get(id)) return false; // deleted meanwhile
    const d = read(id);
    change(d);
    writeJson(file(id), { version: 1, ...d });
    emit();
    return true;
  };
  const due = (brand) => {
    const { triedAt } = read(brand.id);
    return !triedAt || Date.now() - Date.parse(triedAt) >= DAY;
  };

  /** One look at a time for a brand, also when two editors are open. Null when another has it. */
  const lock = (id) => {
    const at = path.join(brands.folder(id), 'watch.lock');
    const mine = `${process.pid} ${Math.random()}`;
    fs.mkdirSync(path.dirname(at), { recursive: true });
    try {
      if (Date.now() - fs.statSync(at).mtimeMs > STALE) fs.rmSync(at, { force: true });
    } catch {
      // there is none
    }
    try {
      fs.writeFileSync(at, mine, { flag: 'wx' });
    } catch {
      return null;
    }
    const held = () => {
      try {
        return fs.readFileSync(at, 'utf8') === mine;
      } catch {
        return false;
      }
    };
    return { touch: () => held() && fs.utimesSync(at, new Date(), new Date()), free: () => held() && fs.rmSync(at, { force: true }) };
  };

  const say = (activity) => {
    if (!now || now.activity === activity) return;
    now.activity = activity;
    emit();
  };

  const think = async (id) => {
    const brand = brands.get(id);
    if (!brand) return;
    const d = read(id);
    const there = new Set(sources(brand).map((s) => `${s.competitor} ${s.channel}`));
    const items = d.items.filter((i) => there.has(`${i.competitor} ${i.channel}`)).slice(0, TO_AGENT);
    if (!items.length) return;
    say('Thinking of what you could post');
    const problem = await agent.problem?.();
    if (problem) throw new Error(problem.say);
    const r = await agent.run({ prompt: ideasPrompt({ brand, items, films: films(), past: d.ideas.map((i) => i.title) }), cwd: brands.folder(id), tools: false, signal });
    if (signal.aborted) return;
    if (!r.ok) throw new Error(r.error ?? 'The agent gave no answer.');
    const fresh = readIdeas(r.text, items);
    update(id, (x) => {
      const all = [...fresh, ...x.ideas];
      // the oldest go first, and what they saved never goes
      let room = MOST_IDEAS - all.filter((i) => i.status === 'saved').length;
      Object.assign(x, { ideas: all.filter((i) => i.status === 'saved' || room-- > 0), pending: false, items: x.items.map(({ fresh: _, ...i }) => i) });
    });
  };

  const look = async (brand, asked, held) => {
    const { id } = brand;
    update(id, (d) => (d.triedAt = new Date().toISOString())); // before anything can fail: a failed look is not tried again and again
    const all = sources(brand);
    const read1 = async (s) => {
      if (signal.aborted || !brands.get(id)) return;
      say(`Looking at ${s.by}`);
      const base = { competitor: s.competitor, channel: s.channel, at: new Date().toISOString() };
      let posts = [];
      let problem = null;
      try {
        posts = await readSource(s.channel, s.url, { home, signal, say, tools });
      } catch (e) {
        problem = e.message;
      }
      if (signal.aborted) return;
      update(id, (d) => {
        const known = new Set(d.items.map((i) => i.id));
        const found = posts.map((p) => ({ id: idOf(s.competitor, s.channel, p), competitor: s.competitor, by: s.by, channel: s.channel, ...p, seenAt: base.at, fresh: true })).filter((i) => !known.has(i.id) && known.add(i.id));
        d.sources = [...d.sources.filter((x) => x.competitor !== s.competitor || x.channel !== s.channel), { ...base, problem, found: posts.length, fresh: found.length }];
        d.items = [...found, ...d.items].sort((a, b) => (b.at ?? b.seenAt).localeCompare(a.at ?? a.seenAt)).slice(0, MOST_ITEMS);
        if (found.length) d.pending = true;
      });
      held.touch();
    };
    await Promise.all([
      each(all.filter((s) => !SOCIAL.includes(s.channel)), AT_ONCE, read1),
      // their own Chrome: only with their yes for this, and one page at a time
      each(brand.social ? all.filter((s) => SOCIAL.includes(s.channel)) : [], 1, read1),
    ]);
    if (signal.aborted) return;
    update(id, (d) => Object.assign(d, { checkedAt: new Date().toISOString(), problem: null }));
    if (asked || read(id).pending) await think(id).catch((e) => !signal.aborted && update(id, (d) => (d.problem = `No new ideas this time. ${e.message}`)));
  };

  const start = (brand, asked) => {
    const held = lock(brand.id);
    if (!held) {
      if (asked) throw new Error('Another LaunchXd window is looking already.');
      return;
    }
    // the other window may have looked just before
    if (!asked && !due(brand)) return held.free();
    now = { brand: brand.id, activity: 'Starting' };
    emit();
    going = look(brand, asked, held)
      .catch(() => {}) // the folder went away with its brand
      .finally(() => {
        held.free();
        now = going = null;
        emit();
      });
  };

  const change = (id, status) => {
    const b = brands.active();
    if (!b) throw new Error('That brand no longer exists.');
    update(b.id, (d) => {
      const idea = d.ideas.find((i) => i.id === id);
      if (!idea) throw new Error('That idea no longer exists.');
      idea.status = status;
    });
  };

  return {
    /** What the page shows of the active brand. */
    view() {
      const brand = brands.active();
      const running = now && now.brand === brand?.id ? now.activity : null;
      if (!brand) return { running, checkedAt: null, problem: null, sources: [], ideas: [] };
      const d = read(brand.id);
      const items = new Map(d.items.map((i) => [i.id, i]));
      return {
        running,
        checkedAt: d.checkedAt,
        problem: d.problem,
        sources: d.sources.map(({ competitor, channel, at, problem, found, fresh }) => ({ competitor, channel, at, problem, found, fresh })),
        ideas: d.ideas.filter((i) => i.status !== 'dismissed').map((i) => ({ ...i, because: i.because.flatMap((x) => (items.has(x) ? [items.get(x)] : [])).map(({ by, channel, url, title }) => ({ by, channel, url, title })) })),
      };
    },
    /** The person asked for one now. */
    check() {
      needPro('watch');
      const brand = brands.active();
      if (!brand) throw new Error('Save your brand first.');
      if (now) throw new Error('A look is going on already.');
      if (!sources(brand).some((s) => brand.social || !SOCIAL.includes(s.channel))) throw new Error(sources(brand).length ? 'Turn on the sites that need your Chrome, or add a website or a YouTube channel.' : 'Add a competitor first.');
      start(brand, true);
    },
    /** Looks by itself when the last try is over a day old. */
    auto() {
      if (now || !allowed('watch') || !quiet()) return;
      let brand = null;
      try {
        brand = brands.active();
      } catch {
        return; // a broken file is told where brands are shown
      }
      if (brand?.daily && sources(brand).some((s) => brand.social || !SOCIAL.includes(s.channel)) && due(brand)) start(brand, false);
    },
    save: (id) => change(id, 'saved'),
    unsave: (id) => change(id, 'new'),
    dismiss: (id) => change(id, 'dismissed'),
    settled: () => going,
  };
}
