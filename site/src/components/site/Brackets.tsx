import { cn } from '@/lib/utils';

/** The four corners of the mark, round anything that is in the frame. */
export function Brackets({ className }: { className?: string }) {
  const arm = 'absolute size-4 border-current';
  return (
    <span aria-hidden className={cn('pointer-events-none absolute -inset-2 z-20', className)}>
      <i className={`${arm} top-0 left-0 border-t-3 border-l-3`} />
      <i className={`${arm} top-0 right-0 border-t-3 border-r-3`} />
      <i className={`${arm} bottom-0 left-0 border-b-3 border-l-3`} />
      <i className={`${arm} right-0 bottom-0 border-r-3 border-b-3`} />
    </span>
  );
}
