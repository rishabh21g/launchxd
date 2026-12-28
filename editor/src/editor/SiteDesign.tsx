import { IconCheck, IconEye, IconEyeOff } from '@tabler/icons-react';
import type { CSSProperties, ReactNode } from 'react';
import { Button } from '@/components/wensity/button';
import { post } from './api';
import { ThemePicker } from './ThemePicker';
import type { Brand, Design, Shape } from './types';

const USES: Record<string, string> = { background: 'background', card: 'cards', button: 'buttons', text: 'text', link: 'links', border: 'borders' };
export const fileOf = (brand: string, name: string) => `/api/brand/file?${new URLSearchParams({ brand, name })}`;
const css = (s: Shape): CSSProperties => ({ backgroundColor: s.background ?? undefined, borderRadius: s.radius, border: s.border?.color ? `${s.border.width}px solid ${s.border.color}` : undefined, boxShadow: s.shadow ?? undefined });
const says = (s: Shape) => [s.radius >= 999 ? 'Fully round' : s.radius ? `${s.radius}px corners` : 'Square corners', s.border && `${s.border.width}px border`, s.shadow && 'shadow'].filter(Boolean).join(', ');

const Row = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="grid gap-2">
    <h4 className="text-xs text-muted-foreground">{title}</h4>
    {children}
  </div>
);

/** What was measured on the brand's site: every colour and what it is for, its shapes and type, its logos, pictures and share card. */
export function SiteDesign({ brand, design: d, logo, onLogo }: { brand: Brand; design: Design; logo: string | null; onLogo: (file: string) => void }) {
  const shapes = (['button', 'card', 'input'] as const).flatMap((k) => (d.shapes[k] ? [{ k, s: d.shapes[k] }] : []));
  const ground = d.colors.ground ?? '#ffffff';
  return (
    <>
      <Row title="All its colours">
        <ul className="flex flex-wrap gap-2">
          {d.palette.map((p) => (
            <li key={p.hex} className="flex items-center gap-2 rounded-md border py-1 pr-2.5 pl-1 text-xs">
              <span aria-hidden className="size-7 rounded-sm border" style={{ backgroundColor: p.hex }} />
              <span className="grid leading-4">
                <span className="tabular-nums select-text">{p.hex.toUpperCase()}</span>
                <span className="text-muted-foreground">{p.uses.slice(0, 2).map((u) => USES[u]).join(', ')}</span>
              </span>
            </li>
          ))}
        </ul>
      </Row>
      {(shapes.length > 0 || d.gradients.length > 0) && (
        <Row title="Corners, borders and shadows">
          <ul className="grid gap-3 sm:grid-cols-3">
            {shapes.map(({ k, s }) => (
              <li key={k} className="grid content-start gap-1.5 text-xs">
                <span className="flex h-24 items-center justify-center rounded-md border p-4" style={{ backgroundColor: ground }}>
                  <span aria-hidden className={k === 'card' ? 'h-14 w-24' : 'h-8 w-24'} style={css(s)} />
                </span>
                <span>{k === 'button' ? 'Buttons' : k === 'card' ? 'Cards' : 'Fields'}</span>
                <span className="text-muted-foreground">{says(s)}</span>
              </li>
            ))}
            {d.gradients.map((g) => (
              <li key={g} className="grid content-start gap-1.5 text-xs">
                <span aria-hidden className="h-24 rounded-md border" style={{ backgroundImage: g }} />
                <span>Gradient</span>
              </li>
            ))}
          </ul>
        </Row>
      )}
      {(d.type.heading || d.type.text) && (
        <Row title="Type on the site">
          <ul className="grid gap-1 text-sm">
            {(['heading', 'text'] as const).map((k) => {
              const f = d.type[k];
              return (
                f && (
                  <li key={k} className="select-text">
                    {k === 'heading' ? 'Headings' : 'Text'}: {f.font}, {f.size}px, weight {f.weight}
                  </li>
                )
              );
            })}
          </ul>
        </Row>
      )}
      {d.logos.length > 0 && (
        <Row title="Logos found. Choose the one films should use">
          <ul className="flex flex-wrap gap-2">
            {d.logos.map((l) => (
              <li key={l.file}>
                <button type="button" aria-pressed={logo === l.file} aria-label={`Use this logo, from the ${l.where}`} onClick={() => onLogo(l.file)} className={`relative flex h-16 w-28 items-center justify-center rounded-md border p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring ${logo === l.file ? 'border-primary ring-1 ring-primary' : ''}`} style={{ backgroundColor: l.on ?? ground }}>
                  <img src={fileOf(brand.id, l.file)} alt="" className="max-h-full max-w-full object-contain" />
                  {logo === l.file && <IconCheck className="absolute top-1 right-1 size-3.5 rounded-full bg-primary p-0.5 text-primary-foreground" aria-hidden />}
                </button>
              </li>
            ))}
          </ul>
        </Row>
      )}
      {d.pictures.length > 0 && (
        <Row title="Pictures on the site. Films may use the ones that are on">
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {d.pictures.map((p) => (
              <li key={p.file} className="grid min-w-0 content-start gap-1 text-xs">
                <span className="relative">
                  <img src={fileOf(brand.id, p.file)} alt={p.what} loading="lazy" className={`aspect-video w-full rounded-md border object-cover ${p.keep ? '' : 'opacity-35 grayscale'}`} />
                  <Button size="sm" variant="secondary" className="absolute top-1 right-1 h-7 w-7 px-0" aria-pressed={p.keep} aria-label={`${p.keep ? 'Leave out' : 'Use'} ${p.what || p.file}`} title={p.keep ? 'Leave out of films' : 'Use in films'} onClick={() => post('brand/picture', { id: brand.id, file: p.file, keep: !p.keep })}>
                    {p.keep ? <IconEye /> : <IconEyeOff />}
                  </Button>
                </span>
                <span className="line-clamp-2 text-muted-foreground" title={p.what}>
                  {p.what}
                </span>
              </li>
            ))}
          </ul>
        </Row>
      )}
      {d.share && (d.share.title || d.share.file) && (
        <Row title="How a link to it looks when shared">
          <div className="max-w-sm overflow-hidden rounded-lg border text-sm">
            {d.share.file && <img src={fileOf(brand.id, d.share.file)} alt="" loading="lazy" className="w-full border-b" />}
            <div className="grid gap-1 p-3">
              <p className="font-medium select-text">{d.share.title}</p>
              <p className="line-clamp-3 text-xs leading-5 text-muted-foreground select-text">{d.share.about}</p>
            </div>
          </div>
        </Row>
      )}
      {brand.themes.length > 0 && (
        <Row title="Themes for your own videos. Pick one while you edit">
          <ThemePicker themes={brand.themes} value={null} disabled />
        </Row>
      )}
    </>
  );
}
