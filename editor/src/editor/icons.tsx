import {
  IconAlertTriangle, IconAppWindow, IconArrowBackUp, IconArrowsExchange, IconBackground, IconBoxMultiple, IconBrandChrome, IconBrush, IconCamera, IconChartBar, IconCheck, IconCircleCheckFilled, IconClock,
  IconCube, IconFileMusic, IconLayoutDashboard, IconLink, IconMessage, IconMicrophone, IconMovie, IconPalette, IconPhoto, IconPlayerStop, IconPointer, IconSparkles, IconSquareDashed, IconTilde, IconTypography, IconVolume,
  IconX, IconZoomIn, type Icon,
} from '@tabler/icons-react';
import type { BadgeVariant } from '@/components/wensity/badge';
import type { Compare, EditStatus, Layer, Selection } from './types';

/** The motion library's categories: their name and picture, the same everywhere they show. */
export const KINDS: Record<string, { label: string; icon: Icon }> = {
  type: { label: 'Type', icon: IconTypography },
  turn: { label: 'Turns', icon: IconArrowsExchange },
  fx: { label: 'Effects', icon: IconSparkles },
  camera: { label: 'Camera', icon: IconCamera },
  ui: { label: 'Product UI', icon: IconPointer },
  host: { label: 'Real apps', icon: IconAppWindow },
  object: { label: 'Objects', icon: IconCube },
  ground: { label: 'Backgrounds', icon: IconBackground },
  design: { label: 'Designs', icon: IconBrush },
};
export const SKILL_ICONS: Record<string, Icon> = {
  launchxd: IconBoxMultiple,
  'launchxd-inspire': IconLink,
  'launchxd-assets': IconFileMusic,
  'launchxd-studio': IconMovie,
  'launchxd-talking-head': IconMicrophone,
  'launchxd-sound': IconVolume,
  'launchxd-color': IconPalette,
  'launchxd-thumbnail': IconPhoto,
};
/** The states an edit rests in. A running edit shimmers instead. */
export const STATUS: Record<Exclude<EditStatus, 'working' | 'checking'>, { label: string; icon: Icon; tone: BadgeVariant }> = {
  queued: { label: 'Waiting', icon: IconClock, tone: 'neutral' },
  asking: { label: 'Your OK?', icon: IconBrandChrome, tone: 'brand' },
  ready: { label: 'Ready', icon: IconCircleCheckFilled, tone: 'brand' },
  answered: { label: 'Answer', icon: IconMessage, tone: 'neutral' },
  failed: { label: 'Did not work', icon: IconAlertTriangle, tone: 'danger' },
  stopped: { label: 'Stopped', icon: IconPlayerStop, tone: 'neutral' },
  kept: { label: 'Kept', icon: IconCheck, tone: 'success' },
  undone: { label: 'Undone', icon: IconArrowBackUp, tone: 'neutral' },
};
/** How far a value of the film is from the reference's. */
export const VERDICTS: Record<Compare['rows'][number]['verdict'], { label: string; icon: Icon }> = {
  close: { label: 'Close', icon: IconCheck },
  near: { label: 'Near', icon: IconTilde },
  off: { label: 'Off', icon: IconX },
};
/** The three kinds of layer over the person's own video. */
export const LAYERS: Record<Layer['kind'], { label: string; icon: Icon }> = {
  title: { label: 'Title', icon: IconTypography },
  zoom: { label: 'Zoom', icon: IconZoomIn },
  graphic: { label: 'Graphic', icon: IconChartBar },
};
/** What kind of thing is selected: a layer, an area, a line of words, or a built part. */
export function SelectionIcon({ selection: s, className }: { selection: Selection; className?: string }) {
  const At = s.of ? LAYERS[s.of].icon : s.kind === 'area' ? IconSquareDashed : s.name === 'Whole frame' ? IconBackground : s.text && s.text.length < 60 && s.chain.length && !/Card|Row|Box|Tile/.test(s.name ?? '') ? IconTypography : IconLayoutDashboard;
  return <At className={className} aria-hidden />;
}
