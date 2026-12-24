import { IconPlayerPauseFilled, IconPlayerPlayFilled, IconPlayerTrackNext, IconPlayerTrackPrev, IconVolume, IconVolumeOff } from '@tabler/icons-react';
import { Button } from '@/components/wensity/button';
import { Slider } from '@/components/wensity/slider';
import type { Stage } from './useStage';

export const clock = (frame: number, fps: number) => {
  const s = Math.floor(frame / fps);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}.${String(Math.floor(((frame % fps) / fps) * 100)).padStart(2, '0')}`;
};

/** `total` is the film's length in frames when a timeline above it is the way to move through it. */
export function Transport({ stage, total }: { stage: Stage; total?: number }) {
  const { film, frame, playing, muted } = stage;
  return (
    <footer className="flex h-14 shrink-0 items-center gap-1 border-t px-3">
      <Button variant="ghost" size="icon" aria-label="Back one frame" title="Back one frame (←)" disabled={!film} onClick={() => stage.seek(frame - 1)}>
        <IconPlayerTrackPrev />
      </Button>
      <Button variant="secondary" size="icon" aria-label={playing ? 'Pause' : 'Play'} title={`${playing ? 'Pause' : 'Play'} (Space)`} disabled={!film} onClick={stage.toggle}>
        {playing ? <IconPlayerPauseFilled /> : <IconPlayerPlayFilled />}
      </Button>
      <Button variant="ghost" size="icon" aria-label="Forward one frame" title="Forward one frame (→)" disabled={!film} onClick={() => stage.seek(frame + 1)}>
        <IconPlayerTrackNext />
      </Button>
      <span className="w-20 pl-2 font-mono text-xs tabular-nums">{film ? clock(frame, film.fps) : '0:00.00'}</span>
      {total !== undefined && <span className="flex-1" />}
      {total === undefined && <Slider
        label="Playhead"
        size="sm"
        className="flex-1"
        min={0}
        max={film ? film.duration - 1 : 1}
        value={frame}
        disabled={!film}
        showValue={false}
        onValueChange={(f) => {
          stage.pause();
          stage.seek(f);
        }}
      />}
      <span className="min-w-24 px-3 font-mono text-xs whitespace-nowrap text-muted-foreground tabular-nums">
        {frame} / {(total ?? film?.duration ?? 1) - 1} f
      </span>
      <Button variant="ghost" size="icon" aria-label={muted ? 'Turn sound on' : 'Mute'} title={`${muted ? 'Turn sound on' : 'Mute'} (M)`} onClick={stage.mute}>
        {muted ? <IconVolumeOff /> : <IconVolume />}
      </Button>
    </footer>
  );
}
