import { IconDownload, IconMovie, IconRefresh, IconScissors, IconSparkles } from '@tabler/icons-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Alert } from '@/components/wensity/alert';
import { Button } from '@/components/wensity/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/wensity/tabs';
import { AgentPicker } from './AgentPicker';
import { post } from './api';
import { Art } from './Art';
import { EditVideo } from './EditVideo';
import { FilmCards } from './FilmCards';
import { MakeCard } from './MakeCard';
import { MakeFilm } from './MakeFilm';
import type { StartServer } from './types';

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
      <Art />
      <header className="relative flex h-14 items-center gap-2.5 px-5 text-sm">
        <img src="/mark.svg" alt="" className="size-5" />
        <span className="font-heading text-base font-medium tracking-[-0.035em]">Launch<i className="font-accent text-[17px] leading-none font-normal">Xd</i></span>
        <AgentPicker server={server} />
      </header>
      <main className="relative mx-auto flex w-full max-w-[60rem] flex-col px-5 pt-[8vh] pb-20">
        {server.make && <h1 className="text-center font-heading text-5xl leading-[1.08] font-medium tracking-[-0.035em] text-balance">{video ? <>Edit your <em>video</em></> : <>What are you <em>launching?</em></>}</h1>}
        {server.make ? (
          <div className="mx-auto mt-10 w-full max-w-md">
            <MakeCard make={server.make} onRestart={() => post('start/new')} />
          </div>
        ) : (
          <>
            {server.name && (
              <p className="mb-6 text-sm text-muted-foreground">
                There is nothing called <span className="font-medium text-foreground">{server.name}</span> here yet. This makes it.
              </p>
            )}
            {server.problem && (
              <Alert
                role="alert"
                variant="error"
                className="mb-8"
                title={server.problem.say}
                description={server.problem.command ? <><code className="font-mono select-text">{server.problem.command}</code>{server.agentId === 'claude' && (server.accounts?.length ?? 0) > 1 && <span className="mt-1 block">Or pick another account at the top right.</span>}</> : undefined}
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
                className="mb-8"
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
                className="mb-8"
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
            <Tabs variant="segmented" value={tab} onValueChange={setTab}>
              <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-5">
                <h1 className="font-heading text-4xl leading-[1.05] font-medium tracking-[-0.035em] text-balance sm:text-5xl">{video ? <>Edit your <em>video</em></> : <>What are you <em>launching?</em></>}</h1>
                <TabsList aria-label="What to do">
                  <TabsTrigger value="film">
                    <IconMovie /> Make a film
                  </TabsTrigger>
                  <TabsTrigger value="video">
                    <IconScissors /> Edit a video
                  </TabsTrigger>
                </TabsList>
              </div>
              <TabsContent value="film" keepMounted tabIndex={-1} className="mt-0">
                <MakeFilm server={server} active={tab === 'film'} />
              </TabsContent>
              <TabsContent value="video" keepMounted tabIndex={-1} className="mt-0">
                <EditVideo server={server} active={tab === 'video'} />
              </TabsContent>
            </Tabs>
            {server.films.length > 0 && <FilmCards films={server.films} disabled={busy} onOpen={open} />}
          </>
        )}
      </main>
    </div>
  );
}
