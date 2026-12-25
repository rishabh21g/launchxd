// What the app asks of the running editor, over the same routes its page uses.

/** Reads server-sent events out of text that comes in pieces, and gives each one's name and data. */
export function eventReader(on) {
  let rest = '';
  return (text) => {
    const parts = (rest + text).split('\n\n');
    rest = parts.pop();
    for (const p of parts) {
      const name = /^event: (.*)$/m.exec(p)?.[1];
      const data = /^data: (.*)$/m.exec(p)?.[1];
      if (name && data) on(name, JSON.parse(data));
    }
  };
}

/** `link` is the one-time link the server printed. `onHello` hears what is open, now and each time it changes. */
export function connect(link, onHello) {
  const url = new URL(link);
  const { origin } = url;
  const headers = { cookie: `launchxd_${url.port}=${url.searchParams.get('token')}`, origin };
  const leave = new AbortController();
  const first = new Promise((resolve, reject) => {
    (async () => {
      const r = await fetch(`${origin}/api/events`, { headers, signal: leave.signal });
      if (!r.ok) throw new Error(`The editor answered ${r.status}.`);
      const read = eventReader((name, data) => {
        if (name !== 'hello') return;
        onHello(data);
        resolve(data);
      });
      const text = new TextDecoder();
      for await (const d of r.body) read(text.decode(d, { stream: true }));
      reject(new Error('The editor closed.'));
    })().catch(reject); // after the first answer this has no effect: the end of the server is heard elsewhere
  });
  return {
    origin,
    first,
    close: () => leave.abort(),
    /** What quitting would cut off, in one sentence, or null. A server that does not answer must not hold the person. */
    async busy(wait = 1500) {
      try {
        const r = await fetch(`${origin}/api/busy`, { headers, signal: AbortSignal.timeout(wait) });
        return /^[^.]+\./.exec((await r.json()).busy ?? '')?.[0] ?? null;
      } catch {
        return null;
      }
    },
    async post(route, body = {}) {
      const r = await fetch(`${origin}/api/${route}`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (!r.ok) throw new Error((await r.json()).error);
    },
  };
}
