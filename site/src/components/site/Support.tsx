import { IconCup, IconHeartFilled } from '@tabler/icons-react';
import type { ComponentProps } from 'react';
import { LINKS } from '@/lib/content';
import { LinkButton } from './LinkButton';

const WAYS = [
  { href: LINKS.sponsor, label: 'Sponsor', icon: <IconHeartFilled className="text-heart" /> },
  { href: LINKS.chai, label: 'Buy me a chai', icon: <IconCup className="text-chai" /> },
];

/** The two ways to support the project: at the top of the page, and near its end. */
export function Support({ size, variant }: Pick<ComponentProps<typeof LinkButton>, 'size' | 'variant'>) {
  return WAYS.map((w) => (
    <LinkButton key={w.href} href={w.href} variant={variant} size={size}>
      {w.icon} {w.label}
    </LinkButton>
  ));
}
