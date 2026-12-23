'use client';

import { IconCheck, IconCopy } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button, type ButtonProps } from '@/components/wensity/button';

type Props = { command: string; label?: string; /** where it is pasted */ what?: 'terminal' | 'agent' } & Pick<ButtonProps, 'variant' | 'size' | 'className'>;

/** A command that copies itself. With `label` it reads as an ordinary button. */
export function CopyCommand({ command, label, what = 'terminal', className = '', ...rest }: Props) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(id);
  }, [copied]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      toast.success(`Copied. Paste it in your ${what}.`);
    } catch {
      toast.error('Your browser did not allow copying. Select the command instead.');
    }
  };
  return (
    <Button size="lg" rightIcon={copied ? <IconCheck /> : <IconCopy />} {...rest} onClick={copy} className={`${label ? '' : 'as-typed'} ${className}`} aria-label={`Copy ${command}`}>
      {label ?? command}
    </Button>
  );
}
