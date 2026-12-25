import { IconClock } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { Badge } from '@/components/wensity/badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/wensity/tooltip';
import { waits } from './report-words';

const WHERE = 'The timeline shows them already. The film will when the edit is done.';
/** A slider moved step by step is told once, when it rests. */
const REST = 1500;

/** How many changes by hand wait for the edit that is running. */
export function Waiting({ count }: { count: number }) {
  const [told, setTold] = useState('');
  useEffect(() => {
    if (!count) return setTold('');
    const t = setTimeout(() => setTold(`${waits(count)}. ${WHERE}`), REST);
    return () => clearTimeout(t);
  }, [count]);
  return (
    <>
      {/* always here: a region that comes with its words is not read out */}
      <p role="status" className="sr-only">{told}</p>
      {count > 0 && (
        <div className="mb-1.5 flex px-1">
          <Tooltip>
            <TooltipTrigger asChild>
              <Badge size="sm" radius="sm" tabIndex={0} className="min-w-0 shrink tabular-nums" leftIcon={<IconClock aria-hidden />}>{waits(count)}</Badge>
            </TooltipTrigger>
            <TooltipContent>{WHERE}</TooltipContent>
          </Tooltip>
        </div>
      )}
    </>
  );
}
