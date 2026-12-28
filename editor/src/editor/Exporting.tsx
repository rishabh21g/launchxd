import { since, STEP, timeLeft } from './export-words';
import { Progress } from './Progress';
import type { Export, ExportFile, FilmShape } from './types';

const STATUS: Record<ExportFile['status'], string> = { waiting: 'Waiting', running: 'Exporting', done: 'Done', failed: 'Failed', stopped: 'Stopped' };

/** How far the export is. Only a new step is announced: the rest changes every second, and can be read when it is wanted. */
export const Exporting = ({ job, all }: { job: NonNullable<Export['job']>; all: FilmShape[] }) => (
  <div className="flex flex-col gap-2">
    <div className="flex items-baseline justify-between gap-2 text-sm">
      <span role="status">{STEP[job.progress?.step ?? 'prepare']}</span>
      {job.progress && <span className="tabular-nums">{Math.floor(job.progress.percent)}%</span>}
    </div>
    <Progress label="Export" value={job.progress?.percent ?? 0} />
    <div className="flex justify-between gap-2 text-xs text-muted-foreground tabular-nums">
      <span>{timeLeft(job.progress)}</span>
      <span>{since(job.at)} so far</span>
    </div>
    {job.files.length > 1 && (
      <ul className="mt-2 flex flex-col divide-y border-t text-sm">
        {job.files.map((f) => (
          <li key={f.id} className="flex items-center justify-between gap-2 py-2">
            <span className="tabular-nums">{all.find((s) => s.id === f.shape)?.label ?? 'As it is'}</span>
            <span className={`text-xs ${f.status === 'failed' ? 'text-destructive' : 'text-muted-foreground'}`} title={f.error?.slice(-300)}>{STATUS[f.status]}</span>
          </li>
        ))}
      </ul>
    )}
  </div>
);
