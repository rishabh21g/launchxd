import { Progress as Base } from '@base-ui/react/progress';

/** How far along something is, from 0 to 100. */
export const Progress = ({ label, value, className }: { label: string; value: number; className?: string }) => (
  <Base.Root aria-label={label} value={value} className={className}>
    <Base.Track className="h-1.5 overflow-hidden rounded-full bg-foreground/15">
      <Base.Indicator className="rounded-full bg-primary transition-[width] motion-reduce:transition-none" />
    </Base.Track>
  </Base.Root>
);
