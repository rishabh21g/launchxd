// Reads the value of a plain expression without running it as code: numbers, strings, arrays, objects, arithmetic,
// Math and a few array methods. A film's source is written by an agent, so it is data here, never something to execute.
// The editor keeps the same file (cli/editor/plain.mjs); a test holds the two equal.

const TOKEN = /\s*(?:\/\/[^\n]*|\/\*[\s\S]*?\*\/|(\d[\d_]*(?:\.\d*)?(?:e[+-]?\d+)?|\.\d+)|([A-Za-z_$][\w$]*)|('(?:[^'\\\n]|\\[\s\S])*'|"(?:[^"\\\n]|\\[\s\S])*"|`(?:[^`\\]|\\[\s\S])*`)|(\.\.\.|=>|\*\*|===|!==|==|!=|<=|>=|&&|\|\||\?\?|\?\.|[-+*/%<>!?:.,()[\]{}]))/iy;
const POWER = { '??': 1, '||': 2, '&&': 3, '===': 4, '!==': 4, '==': 4, '!=': 4, '<': 5, '>': 5, '<=': 5, '>=': 5, '+': 6, '-': 6, '*': 7, '/': 7, '%': 7, '**': 8 };
const DO = {
  '===': (a, b) => a === b, '!==': (a, b) => a !== b, '==': (a, b) => a === b, '!=': (a, b) => a !== b,
  '<': (a, b) => a < b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '>=': (a, b) => a >= b,
  '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b, '%': (a, b) => a % b, '**': (a, b) => a ** b,
};
const MATH = new Set(['abs', 'ceil', 'floor', 'round', 'trunc', 'min', 'max', 'sqrt', 'pow', 'sign', 'hypot', 'sin', 'cos', 'PI']);
const ARRAY = new Set(['at', 'slice', 'concat', 'map', 'filter', 'flatMap', 'reduce', 'flat', 'indexOf', 'includes']);
const ESCAPES = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', 0: '\0' };
const MOST = 200_000; // steps: a film's constants are small, and a loop of maps must end

const text = (raw) =>
  raw.slice(1, -1).replace(/\\(?:u\{([\da-f]+)\}|u([\da-f]{4})|x([\da-f]{2})|(\r\n|[\s\S]))/gi, (_, a, b, c, d) => (d === undefined ? String.fromCodePoint(parseInt(a ?? b ?? c, 16)) : d === '\n' || d === '\r\n' ? '' : (ESCAPES[d] ?? d)));

function tokens(src) {
  const out = [];
  TOKEN.lastIndex = 0;
  let end = 0;
  for (let m; (m = TOKEN.exec(src)); end = TOKEN.lastIndex) {
    if (m[1] !== undefined) out.push({ t: 'num', v: Number(m[1].replaceAll('_', '')) });
    else if (m[2] !== undefined) out.push({ t: 'id', v: m[2] });
    else if (m[3] !== undefined) {
      if (m[3][0] === '`' && /(?<!\\)\$\{/.test(m[3])) throw new Error('a template with a value in it is not plain data');
      out.push({ t: 'str', v: text(m[3]) });
    } else if (m[4] !== undefined) out.push({ t: 'op', v: m[4] });
  }
  if (src.slice(end).trim()) throw new Error(`not plain data: ${src.slice(end).trim().slice(0, 40)}`);
  return out;
}

/** Each piece of syntax becomes a function of its names, so `a ? b : c` and arrow bodies only run when they should. */
function parse(src) {
  const ts = tokens(src);
  let i = 0;
  const is = (v, k = 0) => ts[i + k]?.t === 'op' && ts[i + k].v === v;
  const eat = (v) => is(v) && Boolean(++i);
  const want = (v) => {
    if (!eat(v)) throw new Error(`expected ${v}, found ${ts[i]?.v ?? 'the end'}`);
  };
  const list = (close, one) => {
    const out = [];
    while (!eat(close)) {
      out.push(one());
      if (!is(close)) want(',');
    }
    return out;
  };
  const spreadable = () => (eat('...') ? { spread: expr() } : { value: expr() });
  const values = (parts, names) => parts.flatMap((p) => (p.spread ? [...p.spread(names)] : [p.value(names)]));

  function arrow() {
    const from = i;
    let params = null;
    if (ts[i]?.t === 'id' && is('=>', 1)) params = [ts[i++].v];
    else if (is('(')) {
      let k = i + 1;
      const found = [];
      while (ts[k]?.t === 'id') {
        found.push(ts[k++].v);
        if (ts[k]?.v === ',') k++;
      }
      if (ts[k]?.v === ')' && ts[k].t === 'op' && ts[k + 1]?.v === '=>') [params, i] = [found, k + 1];
    }
    if (!params) return void (i = from);
    want('=>');
    const body = expr();
    return (names) => (...args) => body((n) => (params.includes(n) ? args[params.indexOf(n)] : names(n)));
  }
  function atom() {
    const k = ts[i];
    if (!k) throw new Error('it ends too soon');
    if (eat('(')) {
      const e = expr();
      want(')');
      return e;
    }
    if (eat('[')) {
      const parts = list(']', spreadable);
      return (names) => values(parts, names);
    }
    if (eat('{')) {
      const parts = list('}', () => {
        if (eat('...')) return { spread: expr() };
        let key;
        if (eat('[')) {
          key = expr();
          want(']');
        } else {
          const name = ts[i++];
          if (!name || name.t === 'op') throw new Error('an object key was expected');
          if (name.t === 'id' && !is(':')) return { key: () => name.v, value: (names) => names(name.v) };
          key = () => name.v;
        }
        want(':');
        return { key, value: expr() };
      });
      return (names) => {
        const o = {};
        for (const p of parts) {
          for (const [n, v] of p.spread ? Object.entries(p.spread(names) ?? {}) : [[String(p.key(names)), p.value(names)]]) Object.defineProperty(o, n, { value: v, enumerable: true, writable: true, configurable: true });
        }
        return o;
      };
    }
    i++;
    if (k.t === 'num' || k.t === 'str') return () => k.v;
    if (k.t === 'id') {
      if (k.v === 'true' || k.v === 'false') return () => k.v === 'true';
      if (k.v === 'null') return () => null;
      if (k.v === 'undefined') return () => undefined;
      if (k.v === 'Infinity') return () => Infinity;
      if (k.v === 'Math' && eat('.')) {
        const fn = ts[i++]?.v;
        if (!MATH.has(fn)) throw new Error(`Math.${fn} is not read here`);
        if (fn === 'PI') return () => Math.PI;
        want('(');
        const args = list(')', spreadable);
        return (names) => Math[fn](...values(args, names));
      }
      return (names) => names(k.v);
    }
    throw new Error(`unexpected ${k.v}`);
  }
  function postfix() {
    let e = atom();
    for (;;) {
      const of = e;
      if (eat('.') || eat('?.')) {
        const name = ts[i++]?.v;
        if (is('(')) {
          i++;
          const args = list(')', spreadable);
          if (!ARRAY.has(name)) throw new Error(`.${name}() is not read here`);
          e = (names) => {
            const o = of(names);
            if (!Array.isArray(o)) throw new Error(`.${name}() needs an array`);
            return Array.prototype[name].apply(o, values(args, names));
          };
        } else e = (names) => own(of(names), name);
      } else if (eat('[')) {
        const key = expr();
        want(']');
        e = (names) => own(of(names), key(names));
      } else return e;
    }
  }
  function unary() {
    if (eat('-')) return ((e) => (n) => -e(n))(unary());
    if (eat('+')) return ((e) => (n) => +e(n))(unary());
    if (eat('!')) return ((e) => (n) => !e(n))(unary());
    return postfix();
  }
  function binary(least) {
    let a = unary();
    while (ts[i]?.t === 'op' && POWER[ts[i].v] >= least) {
      const op = ts[i++].v;
      const left = a;
      const right = binary(op === '**' ? POWER[op] : POWER[op] + 1);
      a = op === '&&' ? (n) => left(n) && right(n) : op === '||' ? (n) => left(n) || right(n) : op === '??' ? (n) => left(n) ?? right(n) : (n) => DO[op](left(n), right(n));
    }
    return a;
  }
  let deep = 0;
  function expr() {
    if (++deep > 200) throw new Error('it is nested too deeply');
    let e = arrow();
    if (!e) {
      e = binary(1);
      if (eat('?')) {
        const [test, yes] = [e, expr()];
        want(':');
        const no = expr();
        e = (n) => (test(n) ? yes(n) : no(n));
      }
    }
    deep--;
    return e;
  }
  const out = expr();
  if (i < ts.length) throw new Error(`unexpected ${ts[i].v}`);
  return out;
}

/** A property the data itself has: never one it inherits, so no value leads to `constructor` or `__proto__`. */
function own(o, key) {
  if ((typeof o === 'string' || Array.isArray(o)) && key === 'length') return o.length;
  if (o === null || o === undefined) throw new Error(`${String(key)} of nothing`);
  return Object.prototype.hasOwnProperty.call(o, key) ? o[key] : undefined;
}

/** The value of `src`. `lookup(name)` gives the value of a name used in it. */
export function plain(src, lookup = (name) => { throw new Error(`${name} is not defined`); }) {
  let steps = 0;
  return parse(src)((name) => {
    if (++steps > MOST) throw new Error('it takes too long to read');
    return lookup(name);
  });
}
