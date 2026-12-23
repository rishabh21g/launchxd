import type { CSSProperties, ReactNode } from 'react';
import { DURATION, drawnAt, EDITED, SCENES, SIZE } from './film';

// A small film as a function of its frame, like the films the kit makes. Its colours are the made-up brand's, not ours.
const C = { cream: '#F3F0E6', fern: '#1D4B39', deep: '#12261D', leaf: '#CBE2A9', line: '#D9D4C3', grey: '#7C8178', white: '#FFFEFA' };
const out = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 4;
const go = (f: number, from: number, len: number) => out((f - from) / len);
const rise = (p: number, by = 60): CSSProperties => ({ opacity: p, transform: `translateY(${(1 - p) * by}px)` });

const Fill = ({ bg, children }: { bg: string; children: ReactNode }) => <div style={{ position: 'absolute', inset: 0, background: bg, overflow: 'hidden' }}>{children}</div>;

function Late({ f }: { f: number }) {
  return (
    <Fill bg={C.deep}>
      <div style={{ position: 'absolute', left: 150, top: 330, fontSize: 150, lineHeight: 1.08, fontWeight: 500, letterSpacing: '-0.045em', color: C.white }}>
        <div style={rise(go(f, -12, 22))}>The work is done.</div>
        <div style={{ ...rise(go(f, 30, 22)), color: C.leaf }}>The invoice is not.</div>
      </div>
      <div style={{ position: 'absolute', left: 156, bottom: 130, height: 6, borderRadius: 3, background: C.leaf, width: 1600 * go(f, 0, 105) }} />
    </Fill>
  );
}

const DUE: Record<number, string> = { 2: 'Marlow Studio', 9: 'Hart & Co', 12: 'Oakline', 18: 'Bright Row', 23: 'Pine Street' };
function Calendar({ f }: { f: number }) {
  const p = go(f, 0, 26);
  return (
    <Fill bg={C.cream}>
      <div style={{ position: 'absolute', left: 150, top: 110, fontSize: 84, fontWeight: 500, letterSpacing: '-0.04em', color: C.fern, ...rise(p, 40) }}>June</div>
      <div data-name="CalendarCard" data-file="Calendar.tsx:18" style={{ position: 'absolute', left: 150, right: 150, top: 250, bottom: 110, display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gridTemplateRows: 'repeat(4,1fr)', gap: 14, ...rise(p, 80) }}>
        {Array.from({ length: 28 }, (_, i) => {
          const name = DUE[i];
          const at = Object.keys(DUE).indexOf(String(i));
          const q = name ? go(f, 26 + at * 13, 18) : 0;
          return (
            <div key={i} style={{ position: 'relative', borderRadius: 18, background: C.white, border: `2px solid ${C.line}`, padding: 18, fontSize: 26, color: C.grey }}>
              {i + 1}
              {name && <div style={{ position: 'absolute', inset: 10, borderRadius: 12, background: C.fern, color: C.white, padding: 14, fontSize: 25, fontWeight: 500, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', opacity: q, transform: `translateY(${(1 - q) * -120}px) scale(${1.15 - 0.15 * q})` }}><span style={{ color: C.leaf }}>{i + 1}</span>{name}</div>}
            </div>
          );
        })}
      </div>
    </Fill>
  );
}

function Sent({ f, edited }: { f: number; edited: boolean }) {
  const words = 'Every invoice, sent on time.'.split(' ');
  return (
    <Fill bg={C.leaf}>
      <div data-name="Headline" data-file="Sent.tsx:24" style={{ position: 'absolute', left: 150, top: 200, fontSize: 138, lineHeight: 1.05, fontWeight: 500, letterSpacing: '-0.045em', color: C.deep, whiteSpace: 'nowrap', ...(edited ? {} : { opacity: go(f, 0, 20) }) }}>
        {edited ? words.map((w, i) => <span key={w} style={{ display: 'inline-block', marginRight: '0.24em', ...rise(go(f, 4 + i * 13, 16), 90) }}>{w}</span>) : words.join(' ')}
      </div>
      {['Marlow Studio', 'Hart & Co', 'Oakline'].map((n, i) => {
        const p = go(f, 18 + i * 10, 24);
        const tick = go(f, 52 + i * 12, 12);
        return (
          <div key={n} data-name="InvoiceCard" data-file="Sent.tsx:41" style={{ position: 'absolute', left: 150 + i * 550, top: 480, width: 510, height: 430, borderRadius: 26, background: C.white, padding: 40, color: C.deep, ...rise(p, 160) }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 34, fontWeight: 500 }}>
              {n}
              <span style={{ fontSize: 24, padding: '8px 18px', borderRadius: 99, background: C.fern, color: C.leaf, opacity: tick, transform: `scale(${0.6 + 0.4 * tick})` }}>Sent</span>
            </div>
            {[0.9, 0.7, 0.8].map((w, k) => <div key={k} style={{ marginTop: k ? 20 : 54, height: 14, borderRadius: 7, width: `${w * 100}%`, background: C.line }} />)}
            <div style={{ position: 'absolute', left: 40, bottom: 40, fontSize: 26, color: C.grey }}>Due {[3, 10, 13][i]} June</div>
          </div>
        );
      })}
    </Fill>
  );
}

function Name({ f }: { f: number }) {
  const p = go(f, 0, 26);
  return (
    <Fill bg={C.fern}>
      <div style={{ position: 'absolute', inset: 0, display: 'grid', placeContent: 'center', justifyItems: 'center', gap: 30, color: C.white }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 44, fontSize: 190, fontWeight: 500, letterSpacing: '-0.05em', ...rise(p, 50) }}>
          <svg width="150" height="150" viewBox="0 0 100 100" aria-hidden="true"><path d="M50 96V34M50 78C24 78 12 62 12 42c22 0 38 12 38 36ZM50 56c0-26 14-42 38-46 2 26-12 46-38 46Z" fill={C.leaf} stroke={C.leaf} strokeWidth="6" strokeLinejoin="round" /></svg>
          Fernway
        </div>
        <div style={{ fontSize: 46, color: C.leaf, ...rise(go(f, 24, 22), 30) }}>Every invoice, on the right day.</div>
      </div>
    </Fill>
  );
}

/** A scene nobody has drawn yet: only its place is kept. */
const Waiting = ({ name }: { name: string }) => (
  <Fill bg="#0D1012">
    <div style={{ position: 'absolute', inset: 60, border: '3px dashed #3A4046', display: 'grid', placeItems: 'center', fontSize: 64, color: '#7D8793', letterSpacing: '-0.03em' }}>{name}</div>
  </Fill>
);

export function Fernway({ frame, build }: { frame: number; build: number }) {
  const at = Math.min(DURATION - 1, Math.max(0, frame));
  const n = SCENES.findIndex((s) => at >= s.from && at <= s.to);
  const f = at - SCENES[n].from;
  if (!drawnAt(build).includes(n)) return <Waiting name={SCENES[n].name} />;
  if (n === 0) return <Late f={f} />;
  if (n === 1) return <Calendar f={f} />;
  if (n === 2) return <Sent f={f} edited={build >= EDITED} />;
  return <Name f={f} />;
}
export { SIZE };
