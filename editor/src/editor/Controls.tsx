import { IconAspectRatio, IconClock, IconMovie, IconPlugConnected, IconPointer } from '@tabler/icons-react';
import { useRef, useState } from 'react';
import { Alert } from '@/components/wensity/alert';
import { Button } from '@/components/wensity/button';
import { callAgent } from './agents';
import { SelectionIcon } from './icons';
import { LayerControls, LayerList } from './LayerControls';
import { LookControls } from './LookControls';
import type { Film, Selection, Skill, Styles } from './types';
import type { Cutting } from './useCut';
import type { Layering } from './useLayers';
import { DEFAULTS } from './useLook';
import type { Stage } from './useStage';

export type ControlsProps = {
  film: Film | null;
  stage: Stage;
  cutting: Cutting;
  /** titles, zooms and graphics over the person's own video */
  layering: Layering;
  /** how the person's own video looks; null for a film made by agents */
  styles: Styles | null;
  /** why nothing can be changed by hand now */
  locked: string | null;
  /** an edit is running: what would ask the agent for more waits for it */
  editing: boolean;
  skills: Skill[];
  /** asks the agent for something, as if it was typed in the chat */
  onAsk: (request: string) => Promise<boolean>;
  /** to the chat's box, with a sentence begun */
  onSay: (start: string) => void;
};

const CONNECT =
  'Make Film.tsx take its colours, grade, captions, titles, zooms and music level from LOOK in src/films/main/look.ts, so they can be set in the Controls panel. First put the values the film has now into LOOK: the film must look and sound exactly as it does now.';
const AUTO_GRADE = 'Look at the picture of this video from start to end and grade it, only as far as it needs. If it is good as it is, change nothing and say so.';
const LAYERS_REQUEST = "Move this film's titles, zooms and graphics into src/films/main/layers.ts, so they show on the timeline. The film must look and play exactly as it does now.";

const length = (seconds: number) => {
  const tenths = Math.round(seconds * 10);
  return tenths < 600 ? `${(tenths / 10).toFixed(1)} s` : `${Math.floor(tenths / 600)}:${String(Math.floor((tenths % 600) / 10)).padStart(2, '0')}`;
};

/** The thing that is picked in the film: what it is, what it says and where it is written. */
function Selected({ selection: s }: { selection: Selection }) {
  const at = s.chain.find((c) => c.file.startsWith('src/films/')) ?? s.chain[0];
  return (
    <section aria-label="Selection" className="border-b px-4 py-3 text-sm">
      <h2 className="flex items-center gap-2 font-medium">
        <SelectionIcon selection={s} className="size-4 shrink-0 text-primary" />
        <span className="truncate">{s.name ?? (s.kind === 'area' ? 'Area' : 'Element')}</span>
      </h2>
      {s.text && <p className="mt-1.5 line-clamp-3 wrap-anywhere select-text">{s.text}</p>}
      {at ? (
        <p translate="no" title={`${at.file}:${at.line}`} className="mt-1.5 truncate font-mono text-xs text-muted-foreground select-text">{at.file.split('/').slice(-2).join('/')}:{at.line}</p>
      ) : (
        <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">{Math.round(s.filmBox.w)} × {Math.round(s.filmBox.h)} px</p>
      )}
    </section>
  );
}

/** Something the film keeps in its own code, and a button that has the agent bring it here. */
function Connect({ about, action, request, locked, onAsk }: { about: string; action: string; request: string; locked: boolean; onAsk: ControlsProps['onAsk'] }) {
  const [asking, setAsking] = useState(false);
  const ask = async () => {
    setAsking(true);
    await onAsk(request);
    setAsking(false);
  };
  return (
    <div className="flex items-center gap-3 border-b px-4 py-3">
      <p className="min-w-0 flex-1 text-xs text-muted-foreground">{about}</p>
      <Button size="sm" variant="secondary" loading={asking} disabled={locked} onClick={ask}>
        {!asking && <IconPlugConnected />} {action}
      </Button>
    </div>
  );
}

/** What can be seen and set by hand: the thing that is selected, or the whole film. */
export function Controls({ film, stage, cutting, layering, styles, locked, editing, skills, onAsk, onSay }: ControlsProps) {
  const fresh = useRef<string | null>(null);
  if (!film) return null;
  const { selection } = stage;
  const { picked, ready, why } = layering;
  const shared = { layering, cutting, stage, fresh };
  return (
    <>
      {styles && locked && <p role="status" className="border-b px-4 py-2 text-xs text-muted-foreground">{locked}</p>}
      {picked ? <LayerControls key={picked.id} layer={picked} look={styles?.look ?? DEFAULTS} {...shared} /> : selection && <Selected selection={selection} />}
      <ul aria-label="Film" className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b px-4 py-3 text-xs text-muted-foreground tabular-nums [&_svg]:size-4 [&>li]:flex [&>li]:items-center [&>li]:gap-1.5">
        <li><IconAspectRatio aria-hidden /> {film.width} × {film.height}</li>
        <li><IconMovie aria-hidden /> {film.fps} fps</li>
        <li><IconClock aria-hidden /> {length(film.duration / film.fps)}</li>
      </ul>
      {why && <div className="border-b px-4 py-3"><Alert variant="warning" density="compact" description={why} /></div>}
      {ready && !picked && cutting.ready && <LayerList {...shared} onSay={onSay} />}
      {styles?.wired && !ready && !why && cutting.ready && <Connect about="Titles and zooms are in the film's own code." action="Put on timeline" request={LAYERS_REQUEST} locked={editing || Boolean(locked)} onAsk={onAsk} />}
      {styles?.problem && <div className="border-b px-4 py-3"><Alert variant="warning" density="compact" description={styles.problem} /></div>}
      {styles?.wired && <LookControls styles={styles} film={film} locked={locked} onAutoGrade={editing || locked ? null : () => void callAgent(skills, 'launchxd-color', AUTO_GRADE, onAsk)} />}
      {styles && !styles.wired && <Connect about="This film keeps its look in its own code." action="Connect controls" request={CONNECT} locked={editing || Boolean(locked)} onAsk={onAsk} />}
      {!styles && !selection && <p className="flex items-center gap-2 px-4 py-3 text-xs text-muted-foreground"><IconPointer className="size-4 shrink-0" aria-hidden /> Click anything in the film to change it.</p>}
    </>
  );
}
