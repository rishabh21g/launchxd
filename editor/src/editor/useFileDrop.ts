import { useEffect, useEffectEvent, useState } from 'react';

const EDITABLE = 'input, textarea, [contenteditable=true]';

/**
 * Files dropped or pasted anywhere on the page, while `active`. Returns whether some are being held over it now. Words
 * pasted while no field has the focus go to `box`, the main one of the page.
 */
export function useFileDrop(active: boolean, onFiles: (files: File[]) => void, box?: () => HTMLTextAreaElement | null) {
  const [over, setOver] = useState(false);
  const drop = useEffectEvent(onFiles);
  const paste = useEffectEvent((e: ClipboardEvent) => {
    if (e.defaultPrevented || !e.clipboardData) return;
    const text = e.clipboardData.getData('text/plain');
    const pasted = [...e.clipboardData.files];
    // some programs put a picture of the words beside them, and Finder the name beside the file
    if (pasted.length && (!text || pasted.some((f) => f.name === text.trim()))) {
      e.preventDefault();
      return drop(pasted);
    }
    const to = box?.();
    if (!text || !to || (e.target as Element).closest?.(EDITABLE) || document.querySelector('[role=dialog]')) return;
    e.preventDefault();
    to.focus();
    document.execCommand('insertText', false, text); // as if typed: it can be undone, and the page hears of it
  });
  useEffect(() => {
    if (!active) return;
    const files = (e: DragEvent) => Boolean(e.dataTransfer?.types.includes('Files'));
    const onOver = (e: DragEvent) => {
      if (!files(e)) return;
      e.preventDefault();
      setOver(true);
    };
    const onLeave = (e: DragEvent) => !e.relatedTarget && setOver(false);
    const onDrop = (e: DragEvent) => {
      if (!files(e)) return;
      e.preventDefault();
      setOver(false);
      drop([...e.dataTransfer!.files]);
    };
    addEventListener('dragover', onOver);
    addEventListener('dragleave', onLeave);
    addEventListener('drop', onDrop);
    const onPaste = (e: ClipboardEvent) => paste(e);
    addEventListener('paste', onPaste);
    return () => {
      setOver(false);
      removeEventListener('dragover', onOver);
      removeEventListener('dragleave', onLeave);
      removeEventListener('drop', onDrop);
      removeEventListener('paste', onPaste);
    };
  }, [active]);
  return over;
}
