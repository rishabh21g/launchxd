import { useRef } from 'react';
import { Button, type ButtonProps } from '@/components/wensity/button';

/** A button that opens the file picker. */
export function FileButton({ accept, multiple, onFiles, ...props }: Omit<ButtonProps, 'onClick'> & { accept: string; multiple?: boolean; onFiles: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        hidden
        accept={accept}
        multiple={multiple}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = ''; // the same file can be chosen again
          if (files.length) onFiles(files);
        }}
      />
      <Button {...props} onClick={() => input.current?.click()} />
    </>
  );
}
