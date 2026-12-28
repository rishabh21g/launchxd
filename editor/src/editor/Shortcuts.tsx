import { Dialog, DialogScrollBody, DialogContent, DialogHeader, DialogTitle } from '@/components/wensity/dialog';
import { Kbd } from '@/components/wensity/kbd';

/** The side tabs by number, in the order they show. Only the person's own video has a transcript, and only a film with notes a plan. */
export const TABS: Record<string, string> = { '1': 'controls', '2': 'library', '3': 'taste', '4': 'transcript', '5': 'plan' };

const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';
const LIST: { title: string; keys: [string, string[]][] }[] = [
  {
    title: 'Playback',
    keys: [
      ['Play or pause', ['Space']],
      ['Back or forward one frame', ['←', '→']],
      ['Back or forward ten frames', ['Shift ←', 'Shift →']],
      ['Start or end', ['Home', 'End']],
      ['Sound on or off', ['M']],
    ],
  },
  {
    title: 'Changes',
    keys: [
      ['Type a change', ['/']],
      ['Next mode, while typing', ['Shift Tab']],
      ['Bring back what you sent, in an empty box', ['↑']],
      ['Keep the newest change', ['K']],
      ['Undo the newest change', [`${MOD} Z`]],
      ['Clear the selection', ['Esc']],
    ],
  },
  {
    title: 'Cutting your own video',
    keys: [
      ['Split at the playhead', ['S']],
      ['Cut off what is before, or after', ['Q', 'W']],
      ['Mark a stretch', ['I', 'O']],
      ['Delete the clip, stretch or words', ['Delete']],
      ['Cut before, cut after', ['↑', '↓']],
      ['Zoom in, out, show all', ['+', '-', 'Shift Z']],
      ['Redo', [`Shift ${MOD} Z`]],
    ],
  },
  {
    title: 'Titles, zooms and graphics',
    keys: [
      ['Move the layer one frame', [',', '.']],
      ['Move the layer ten frames', ['Shift ,', 'Shift .']],
      ['Rename the layer', ['Enter']],
      ['Hide or show the layer', ['H']],
      ['Delete the layer', ['Delete']],
    ],
  },
  {
    title: 'Editor',
    keys: [
      ['Controls, Library, Taste, Transcript, Plan', ['1', '2', '3', '4', '5']],
      ['Show or hide the chat, or the controls', ['[', ']']],
      ['Export the video', ['E']],
      ['Show these shortcuts', ['?']],
    ],
  },
];

/** Is a window open over the editor? Then no key is for the film, also when nothing in the window has the focus. */
export const covered = () => document.querySelector('[data-surface=modal][data-open]') !== null;

/** Does what is focused use this key itself? Typing always does; a button only needs the keys that press it. */
export function control(at: HTMLElement, key: string) {
  if (at.closest('[role=dialog],[role=alertdialog],[role=listbox],[role=menu],textarea,input:not([type=range],[type=checkbox]),[contenteditable=true]')) return true;
  // a closed list picks its option by the letters typed on it
  if (at.closest('[role=combobox]') && key.length === 1) return true;
  if (at.closest('[role=combobox],[role=slider],[role=separator],input[type=range]') && ['ArrowUp', 'ArrowDown'].includes(key)) return true;
  if (at.closest('[role=tab],[role=combobox],[role=slider],[role=separator],input[type=range]')) return [' ', 'Enter', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key);
  return Boolean(at.closest('button,a,[role=switch],input[type=checkbox]')) && [' ', 'Enter'].includes(key);
}

export function Shortcuts({ open, onOpen }: { open: boolean; onOpen: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpen}>
      <DialogContent variant="scrollable">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
        </DialogHeader>
        <DialogScrollBody className="flex flex-col gap-5">
          {LIST.map((g) => (
            <section key={g.title}>
              <h3 className="mb-2 text-xs font-medium text-muted-foreground">{g.title}</h3>
              <dl className="flex flex-col gap-2 text-sm">
                {g.keys.map(([what, keys]) => (
                  <div key={what} className="flex items-center justify-between gap-4">
                    <dt>{what}</dt>
                    <dd className="flex gap-1">
                      {keys.map((k) => (
                        <Kbd key={k}>{k}</Kbd>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </DialogScrollBody>
      </DialogContent>
    </Dialog>
  );
}
