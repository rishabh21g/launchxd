import type { ReactNode } from 'react';
import { Button } from '@/components/wensity/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/wensity/tooltip';

type Props = { label: string; keys?: string[]; pressed?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode };

/** A button that is only an icon: its name, and its key, show when it is pointed at or focused. */
export const IconAction = ({ label, keys, pressed, disabled, onClick, children }: Props) => (
  <Tooltip>
    <TooltipTrigger asChild>
      <Button size="sm" variant="ghost" className="w-8 px-0" aria-label={label} aria-pressed={pressed} disabled={disabled} onClick={onClick}>
        {children}
      </Button>
    </TooltipTrigger>
    <TooltipContent shortcut={keys}>{label}</TooltipContent>
  </Tooltip>
);
