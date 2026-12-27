import { since, STEP, timeLeft } from './export-words';
import { Progress } from './Progress';
import type { Export } from './types';

/** How far the export is. Only a new step is announced: the rest changes every second, and can be read when it is wanted. */
export const Exporting = ({ job }: { job: NonNullable<Export['job']> }) => (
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
  </div>
);
