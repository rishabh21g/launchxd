import { useState } from 'react';
import { toast } from 'sonner';
import { upload } from './api';

type Held = { id: string; name: string };
export type Files = { images: string[]; models: string[]; clip: string | null };

export const isModel = (f: File) => /\.(glb|gltf|fbx|obj|usdz|blend|stl)$/i.test(f.name); // the server says which of them it takes
const MODELS = 3;
export const isClip = (f: File) => f.type.startsWith('video/') || /\.(mkv|mov|m4v)$/i.test(f.name);

/** Pictures, 3D models, and one clip to take the feel of, handed to the server ahead of the request they belong to. */
export function useAttachments(most: number) {
  const [images, setImages] = useState<Held[]>([]);
  const [models, setModels] = useState<Held[]>([]);
  const [clip, setClip] = useState<Held | null>(null);
  const [adding, setAdding] = useState(0);
  const add = async (files: File[]) => {
    const pictures = files.filter((f) => !isClip(f) && !isModel(f));
    const solids = files.filter(isModel);
    const free = Math.max(0, MODELS - models.length);
    if (solids.length > free) toast.error(`Add up to ${MODELS} 3D models.`);
    const room = Math.max(0, most - images.length);
    if (pictures.length > room) toast.error(`Add up to ${most} pictures.`);
    const take = [...pictures.slice(0, room), ...solids.slice(0, free), ...files.filter(isClip).slice(0, 1)];
    setAdding((n) => n + take.length);
    for (const f of take) {
      const held = await upload(f, isClip(f) ? 'clip' : isModel(f) ? 'model' : 'image');
      setAdding((n) => n - 1);
      if (!held) continue;
      if (isClip(f)) setClip(held);
      else if (isModel(f)) setModels((all) => [...all, held]);
      else setImages((all) => [...all, held]);
    }
  };
  return {
    images,
    models,
    clip,
    adding: adding > 0,
    add,
    dropImage: (id: string) => setImages((all) => all.filter((x) => x.id !== id)),
    dropModel: (id: string) => setModels((all) => all.filter((x) => x.id !== id)),
    dropClip: () => setClip(null),
    ids: (): Files => ({ images: images.map((i) => i.id), models: models.map((m) => m.id), clip: clip?.id ?? null }),
    clear: () => (setImages([]), setModels([]), setClip(null)),
  };
}
