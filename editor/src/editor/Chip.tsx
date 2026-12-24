import { IconX, type Icon } from '@tabler/icons-react';

/** A file that was added, by name. */
export const Chip = ({ icon: At, name, onRemove }: { icon: Icon; name: string; onRemove: () => void }) => (
  <span className="flex max-w-52 items-center gap-1.5 rounded-md bg-muted py-1 pr-1 pl-2 text-xs">
    <At className="size-3.5 shrink-0" aria-hidden />
    <span className="truncate">{name}</span>
    <button type="button" aria-label={`Remove ${name}`} className="rounded p-0.5 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring" onClick={onRemove}>
      <IconX className="size-3" />
    </button>
  </span>
);
