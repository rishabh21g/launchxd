import { IconBrandOpenai, IconCheck, IconCopy, IconExternalLink, IconFolder, IconMovie, IconRefresh, IconSparkles, IconTool, IconUser, type Icon } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { Alert } from '@/components/wensity/alert';
import { Badge } from '@/components/wensity/badge';
import { Button } from '@/components/wensity/button';
import { Select } from '@/components/wensity/select';
import { act, type Screen, type Tool } from './screen';

const ICONS: Record<Tool['id'], Icon> = { ffmpeg: IconMovie, claude: IconSparkles, codex: IconBrandOpenai };
const OTHER = 'other';

function Section({ icon: At, title, action, children }: { icon: Icon; title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex h-9 items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-medium">
          <At className="size-4 text-muted-foreground" aria-hidden /> {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Row({ tool: t }: { tool: Tool }) {
  const At = ICONS[t.id];
  const copy = async () => {
    await navigator.clipboard.writeText(t.command ?? '');
    toast.success('Copied. Paste it in Terminal.');
  };
  return (
    <li className="flex flex-col gap-3 p-4">
      <div className="flex items-center gap-3 text-sm">
        <At className="size-4 text-muted-foreground" aria-hidden />
        <span className="font-medium">{t.name}</span>
        {t.version && <span className="truncate text-muted-foreground">{t.version}</span>}
        <span className="ml-auto">
          <Badge variant={t.ok ? 'success' : 'warning'}>{t.ok ? 'Ready' : 'Needs you'}</Badge>
        </span>
      </div>
      {!t.ok && (
        <>
          <p className="text-sm text-muted-foreground">{t.say}</p>
          <div className="flex items-center gap-2">
            {t.command && <code className="min-w-0 flex-1 overflow-x-auto rounded-md bg-muted px-3 py-2 font-mono text-xs whitespace-nowrap select-text">{t.command}</code>}
            {t.command && (
              <Button size="sm" variant="secondary" leftIcon={<IconCopy />} onClick={copy}>
                Copy
              </Button>
            )}
            {t.link && (
              <Button size="sm" variant="secondary" leftIcon={<IconExternalLink />} onClick={() => act('link', t.id)}>
                Get it
              </Button>
            )}
          </div>
        </>
      )}
    </li>
  );
}

/** What LaunchXd needs on this Mac: what was found, and the command for what was not. Nothing is installed from here. */
export function Setup({ screen: s }: { screen: Extract<Screen, { screen: 'setup' }> }) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 p-4 pt-[7vh] pb-12">
      <h1 className="text-center font-heading text-4xl font-medium tracking-[-0.035em]">Set up <em>LaunchXd</em></h1>
      <Section
        icon={IconTool}
        title="Tools"
        action={
          <Button size="sm" variant="secondary" loading={s.checking} leftIcon={<IconRefresh />} onClick={() => act('check')}>
            Check again
          </Button>
        }
      >
        {s.problem && <Alert variant="error" title="The tools could not be checked" description={s.problem} />}
        {s.tools ? (
          <ul className="divide-y rounded-lg border">
            {s.tools.map((t) => (
              <Row key={t.id} tool={t} />
            ))}
          </ul>
        ) : (
          !s.problem && <p className="rounded-lg border p-4 text-sm text-muted-foreground">Looking for FFmpeg, Claude Code and Codex</p>
        )}
      </Section>
      <Section icon={IconUser} title="Claude account">
        <Select aria-label="Claude account" options={[...s.accounts.map((a) => ({ value: a.value, label: a.name })), { value: OTHER, label: 'Choose a folder' }]} value={s.account} onValueChange={(v) => (v === OTHER ? act('chooseAccount') : act('account', v))} />
      </Section>
      <Section icon={IconFolder} title="New films go in">
        <div className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground select-text">{s.folder}</span>
          <Button variant="secondary" onClick={() => act('chooseFolder')}>
            Change
          </Button>
        </div>
      </Section>
      <Button size="lg" leftIcon={<IconCheck />} onClick={() => act('done')}>
        {s.first ? 'Start' : 'Done'}
      </Button>
    </main>
  );
}
