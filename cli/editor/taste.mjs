// Approved taste: ~/.launchxd/taste.json for every film, <film>/taste.json for one. Suggestions wait in the film's
// .launchxd folder until the person approves them; nothing unapproved ever reaches a film.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { suggestPrompt } from './prompt.mjs';

const MAX = 240;
const clean = (t) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX);

export function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  fs.renameSync(tmp, file);
}

export function createTaste(root, home = process.env.LAUNCHXD_HOME || path.join(os.homedir(), '.launchxd')) {
  const files = { all: path.join(home, 'taste.json'), film: path.join(root, 'taste.json') };
  const pendingFile = path.join(root, '.launchxd', 'suggestions.json');
  const read = (file, empty) => {
    if (!fs.existsSync(file)) return empty;
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      // never overwrite a file the person may have edited by hand
      throw new Error(`${file} is not valid JSON. Fix or remove it, then try again.`);
    }
  };
  const rulesIn = (scope) => (read(files[scope], { rules: [] }).rules ?? []).map((r) => ({ ...r, scope }));
  const save = (scope, rules) => writeJson(files[scope], { version: 1, rules: rules.map(({ scope: _, ...r }) => r) });
  const pending = () => ({ suggestions: [], dismissed: [], seen: [], ...read(pendingFile, {}) });
  const need = (scope) => {
    if (!files[scope]) throw new Error('A rule applies to "all" films or to this "film".');
  };

  const api = {
    /** Film rules first: they win. */
    rules: () => [...rulesIn('film'), ...rulesIn('all')],
    state: () => ({ rules: api.rules(), suggestions: pending().suggestions }),
    add(text, scope, because = []) {
      need(scope);
      const t = clean(text);
      if (!t) throw new Error('A rule needs some words.');
      const now = rulesIn(scope);
      if (now.some((r) => r.text.toLowerCase() === t.toLowerCase())) return;
      save(scope, [...now, { id: randomUUID(), text: t, because, approvedAt: new Date().toISOString() }]);
    },
    update(id, { text, scope }) {
      const old = api.rules().find((r) => r.id === id);
      if (!old) throw new Error('That rule no longer exists.');
      const to = scope ?? old.scope;
      need(to);
      const next = { ...old, text: text === undefined ? old.text : clean(text) };
      if (!next.text) throw new Error('A rule needs some words.');
      if (to === old.scope) return save(to, rulesIn(to).map((r) => (r.id === id ? next : r)));
      save(to, [...rulesIn(to), next]);
      save(old.scope, rulesIn(old.scope).filter((r) => r.id !== id));
    },
    remove(id) {
      for (const scope of ['film', 'all']) {
        const now = rulesIn(scope);
        if (now.some((r) => r.id === id)) save(scope, now.filter((r) => r.id !== id));
      }
    },
    approve(id, { text, scope }) {
      const p = pending();
      const s = p.suggestions.find((x) => x.id === id);
      if (!s) throw new Error('That suggestion no longer exists.');
      api.add(text ?? s.text, scope, s.because);
      writeJson(pendingFile, { ...p, suggestions: p.suggestions.filter((x) => x.id !== id) });
    },
    dismiss(id) {
      const p = pending();
      const s = p.suggestions.find((x) => x.id === id);
      if (s) writeJson(pendingFile, { ...p, suggestions: p.suggestions.filter((x) => x.id !== id), dismissed: [...p.dismissed, s.text].slice(-50) });
    },
    /** Decisions no suggestion has looked at yet. */
    unseen(decided) {
      const seen = new Set(pending().seen);
      return decided.filter((e) => !seen.has(`${e.id}:${e.status}`));
    },
    async suggest(agent, decided, signal) {
      const p = pending();
      const known = new Set(decided.map((e) => e.id));
      const prompt = suggestPrompt({ edits: decided.slice(-40), rules: api.rules(), dismissed: p.dismissed });
      const r = await agent.run({ prompt, cwd: root, tools: false, signal });
      if (!r.ok) throw new Error(r.error ?? 'The agent gave no answer.');
      let found;
      try {
        found = JSON.parse(r.text.slice(r.text.indexOf('{'), r.text.lastIndexOf('}') + 1)).rules;
      } catch {
        throw new Error('The agent’s answer could not be read. Try again.');
      }
      const have = new Set([...api.rules().map((x) => x.text), ...p.dismissed, ...p.suggestions.map((x) => x.text)].map((t) => t.toLowerCase()));
      const fresh = (Array.isArray(found) ? found : [])
        .slice(0, 3)
        .map((x) => ({ id: randomUUID(), text: clean(x?.text), because: (Array.isArray(x?.because) ? x.because : []).filter((i) => known.has(i)) }))
        .filter((x) => x.text && !have.has(x.text.toLowerCase()));
      // read again: the person may have approved or dismissed something while the agent was thinking
      const now = pending();
      writeJson(pendingFile, { ...now, suggestions: [...now.suggestions, ...fresh], seen: decided.map((e) => `${e.id}:${e.status}`) });
      return fresh.length;
    },
  };
  return api;
}
