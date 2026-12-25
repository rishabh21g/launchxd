import { IconAlertTriangle, IconFolderOpen, IconRefresh, IconSettings } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster } from '@/components/ui/sonner';
import { Button } from '@/components/wensity/button';
import { TextShimmer } from '@/components/wensity/text-shimmer';
import { act, type Screen } from './screen';
import { Setup } from './Setup';
import './app.css';

function Problem({ title, text }: { title: string; text: string }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center gap-4 p-4" role="alert">
      <h1 className="flex items-center gap-3 font-heading text-3xl font-medium tracking-[-0.03em]">
        <IconAlertTriangle className="size-6 shrink-0 text-primary" aria-hidden /> {title}
      </h1>
      <pre className="max-h-[40vh] overflow-auto rounded-lg border p-4 font-mono text-xs whitespace-pre-wrap text-muted-foreground select-text">{text}</pre>
      <div className="flex gap-2">
        <Button leftIcon={<IconRefresh />} onClick={() => act('retry')}>
          Try again
        </Button>
        <Button variant="secondary" leftIcon={<IconFolderOpen />} onClick={() => act('open')}>
          Open another
        </Button>
        <Button variant="secondary" leftIcon={<IconSettings />} onClick={() => act('setup')}>
          Setup
        </Button>
      </div>
    </main>
  );
}

function App() {
  const [s, setScreen] = useState<Screen | null>(null);
  useEffect(() => {
    window.launchxd.onScreen(setScreen);
    void window.launchxd.screen().then(setScreen);
  }, []);
  return (
    <div className="h-dvh overflow-y-auto bg-stage select-none">
      {s?.screen === 'setup' && <Setup screen={s} />}
      {s?.screen === 'problem' && <Problem title={s.title} text={s.text} />}
      {s?.screen === 'starting' && (
        <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-4" role="status">
          <img src="/mark.svg" alt="" className="size-10" />
          <TextShimmer className="text-sm" text={`Opening ${s.name}`} />
          <p className="max-w-md truncate text-xs text-muted-foreground">{s.line || '\u00a0'}</p>
        </main>
      )}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <>
    <App />
    <Toaster position="bottom-right" />
  </>,
);
