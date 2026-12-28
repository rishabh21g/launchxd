import { IconExternalLink } from '@tabler/icons-react';
import { Badge } from '@/components/wensity/badge';

const host = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, '');
  } catch {
    return u;
  }
};

/** Where a claim comes from: the pages that show it, or a word that it is a guess. Nothing for the person's own words. */
export function Sources({ sources, own = false }: { sources: string[]; own?: boolean }) {
  if (own) return null;
  if (!sources.length)
    return (
      <Badge size="sm" variant="neutral" title="No page said this. It was worked out from the rest, so check it">
        Our guess
      </Badge>
    );
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      {sources.map((u) => (
        <a key={u} href={u} target="_blank" rel="noreferrer" title={u} className="flex items-center gap-1 underline-offset-4 hover:text-foreground hover:underline">
          <IconExternalLink className="size-3 shrink-0" aria-hidden /> {host(u)}
        </a>
      ))}
    </span>
  );
}
