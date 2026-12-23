'use client';

import type { ComponentProps } from 'react';
import { type ButtonSize, buttonSurface, type ButtonVariant, buttonVariants } from '@/components/wensity/button';

type Props = ComponentProps<'a'> & { variant?: ButtonVariant; size?: ButtonSize };

/** Looks like the library's button and stays a link. (Its own `asChild` announces a link as a button.) */
export function LinkButton({ variant = 'default', size = 'md', className, ...rest }: Props) {
  return <a data-wensity-primitive="" data-surface={buttonSurface[variant]} className={buttonVariants({ variant, size, className })} {...rest} />;
}
