import { IconDownload, IconFolder, IconMovie, IconRefresh, IconScissors, IconSparkles } from '@tabler/icons-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Alert } from '@/components/wensity/alert';
import { Button } from '@/components/wensity/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/wensity/tabs';
import { AgentPicker } from './AgentPicker';
import { post } from './api';
import { EditVideo } from './EditVideo';
import { MakeCard } from './MakeCard';
import { MakeFilm } from './MakeFilm';
import type { StartServer } from './types';

const ago = (t: number) => {
  const d = Math.floor((Date.now() - t) / 864e5);
  return d < 1 ? 'Today' : d === 1 ? 'Yesterday' : new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

/** Where work begins: a film from a brief, a video of the person's own, or a film already here. */
export function Start({ server }: { server: StartServer }) {
  const [tab, setTab] = useState('film');
  const [busy, setBusy] = useState(false);
  const video = server.make ? server.make.kind === 'video' : tab === 'video';
  const open = async (path: string) => {
    setBusy(true);
    await post('start/open', { path });
    setBusy(false);
  };
  const install = async (anyway = false) => {
    const done = await post('start/install', { anyway });
    if (done && done.ready) toast.success('The LaunchXd agents are ready.');
  };

  return (
    <div className="relative h-dvh overflow-x-hidden overflow-y-auto bg-stage select-none">
      <div aria-hidden className="pointer-events-none fixed inset-x-0 bottom-0 h-2/3 bg-[radial-gradient(60%_80%_at_50%_120%,color-mix(in_srgb,var(--flare)_34%,transparent),transparent)]" />
      <header className="relative flex h-14 items-center gap-2.5 px-5 text-sm">
        <img src="/mark.svg" alt="" className="size-5" />
        <span className="font-heading text-base font-semibold tracking-[-0.03em]">LaunchXd</span>
        <AgentPicker server={server} />
      </header>
      <main className="relative mx-auto flex w-full max-w-[54rem] flex-col px-5 pt-[9vh] pb-16">
        <h1 className="text-center font-heading text-5xl leading-[1.08] font-medium tracking-[-0.04em] text-balance sm:text-6xl">{video ? 'Edit your video' : 'What are you launching?'}</h1>
        {server.make ? (
          <div className="mx-auto mt-10 w-full max-w-md">
            <MakeCard make={server.make} onRestart={() => post('start/new')} />
          </div>
        ) : (
          <>
            {server.name && (
              <p className="mt-6 text-center text-sm text-muted-foreground">
                There is nothing called <span className="font-medium text-foreground">{server.name}</span> here yet. This makes it.
              </p>
            )}
            {server.problem && (
              <Alert
                role="alert"
                variant="error"
                className="mt-10"
                title={server.problem.say}
                description={server.problem.command ? <code className="font-mono select-text">{server.problem.command}</code> : undefined}
                action={
                  <span className="flex items-center gap-2">
                    {server.problem.link && (
                      <a className="text-sm font-medium underline-offset-4 hover:underline" href={server.problem.link} target="_blank" rel="noreferrer">
                        Get it
                      </a>
                    )}
                    <Button size="sm" variant="secondary" onClick={() => post('agent/check')}>
                      <IconRefresh /> Check again
                    </Button>
                  </span>
                }
              />
            )}
            {!server.skills && server.blocked && (
              <Alert
                variant="warning"
                className="mt-10"
                title="skills.sh lists security findings for LaunchXd’s agents"
                description="Read them, then decide. The agents’ scripts run on this computer."
                action={
                  <span className="flex items-center gap-3">
                    <a className="text-sm font-medium underline-offset-4 hover:underline" href="https://skills.sh/rishabh21g/launchxd" target="_blank" rel="noreferrer">
                      Read findings
                    </a>
                    <Button size="sm" variant="secondary" loading={server.installing} onClick={() => install(true)}>
                      {!server.installing && <IconDownload />} Install anyway
                    </Button>
                  </span>
                }
              />
            )}
            {!server.skills && !server.blocked && (
              <Alert
                className="mt-10"
                icon={<IconSparkles />}
                title="Add LaunchXd’s agents to this folder"
                description={video ? 'They read and edit your video.' : 'They direct, animate and score your film.'}
                action={
                  <Button size="sm" loading={server.installing} onClick={() => install()}>
                    {!server.installing && <IconDownload />} Install agents
                  </Button>
                }
              />
            )}
            {/* both stay mounted, so looking at the other one loses nothing and stops no upload */}
            <Tabs variant="segmented" value={tab} onValueChange={setTab} className="mt-10">
              <TabsList aria-label="What to do" className="mx-auto">
                <TabsTrigger value="film">
                  <IconMovie /> Make a film
                </TabsTrigger>
                <TabsTrigger value="video">
                  <IconScissors /> Edit a video
                </TabsTrigger>
              </TabsList>
              <TabsContent value="film" keepMounted tabIndex={-1} className="mt-0">
                <MakeFilm server={server} active={tab === 'film'} />
              </TabsContent>
              <TabsContent value="video" keepMounted tabIndex={-1} className="mt-0">
                <EditVideo server={server} active={tab === 'video'} />
              </TabsContent>
            </Tabs>
            {server.films.length > 0 && (
              <section className="mt-14">
                <h2 className="font-heading text-lg font-medium tracking-[-0.02em]">Your films</h2>
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  {server.films.map((f) => (
                    <li key={f.path}>
                      <button type="button" data-surface="control" disabled={busy} onClick={() => open(f.path)} className="flex w-full items-center gap-3 rounded-lg border px-3.5 py-3 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
                        <IconFolder className="size-4 shrink-0 text-primary" aria-hidden />
                        <span className="truncate font-medium">{f.name}</span>
                        <span className="ml-auto shrink-0 text-xs text-muted-foreground">{ago(f.at)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
