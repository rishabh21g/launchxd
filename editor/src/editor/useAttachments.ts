import { useState } from 'react';
import { toast } from 'sonner';
import { upload } from './api';

type Held = { id: string; name: string };
export type Files = { images: string[]; clip: string | null };

const isClip = (f: File) => f.type.startsWith('video/') || /\.(mkv|mov|m4v)$/i.test(f.name);

/** Pictures, and one clip to take the feel of, handed to the server ahead of the request they belong to. */
export function useAttachments(most: number) {
  const [images, setImages] = useState<Held[]>([]);
  const [clip, setClip] = useState<Held | null>(null);
  const [adding, setAdding] = useState(0);
  const add = async (files: File[]) => {
    const pictures = files.filter((f) => !isClip(f));
    const room = Math.max(0, most - images.length);
    if (pictures.length > room) toast.error(`Add up to ${most} pictures.`);
    const take = [...pictures.slice(0, room), ...files.filter(isClip).slice(0, 1)];
    setAdding((n) => n + take.length);
    for (const f of take) {
      const held = await upload(f, isClip(f) ? 'clip' : 'image');
      setAdding((n) => n - 1);
      if (!held) continue;
      if (isClip(f)) setClip(held);
      else setImages((all) => [...all, held]);
    }
  };
  return {
    images,
    clip,
    adding: adding > 0,
    add,
    dropImage: (id: string) => setImages((all) => all.filter((x) => x.id !== id)),
    dropClip: () => setClip(null),
    ids: (): Files => ({ images: images.map((i) => i.id), clip: clip?.id ?? null }),
    clear: () => (setImages([]), setClip(null)),
  };
}
