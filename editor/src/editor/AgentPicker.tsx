import { useState } from 'react';
import { Select } from '@/components/wensity/select';
import { post } from './api';
import type { Server } from './api';

export const switchAgent = (id: string, account?: string) => post('agent/use', { id, account });

/** Can the chosen agent make a film from a brief? An older server does not say, and its agent can. */
export const canMake = (server: Server) => server.agents?.find((a) => a.id === server.agentId)?.makes !== false;

/** What can be picked: each agent, and Claude once for every account it has here. */
type Choice = { value: string; label: string; id: string; account?: string };
const choices = ({ agents = [], accounts = [] }: Server): Choice[] =>
  agents.flatMap((a): Choice[] => (a.id === 'claude' && accounts.length > 1 ? accounts.map((c) => ({ value: `claude ${c.dir}`, label: c.name, id: a.id, account: c.dir })) : [{ value: a.id, label: a.name, id: a.id }]));

/** Which agent does the work and whether it can, with a choice when there is more than one. */
export function AgentPicker({ server }: { server: Server }) {
  const [busy, setBusy] = useState(false);
  const { agentId, online, problem } = server;
  const all = choices(server);
  const choice = all.length > 1 && agentId;
  const now = all.find((c) => c.id === agentId && (c.account === undefined || c.account === server.account))?.value;
  const use = async (value: string) => {
    const to = all.find((c) => c.value === value);
    if (!to || value === now) return;
    setBusy(true);
    await switchAgent(to.id, to.account);
    setBusy(false);
  };
  const says = !online ? 'Not connected' : problem ? (choice ? 'Not ready' : `${server.agent} is not ready`) : choice ? null : server.agent;
  return (
    <div className="ml-auto flex shrink-0 items-center gap-2">
      <span role="status" className={`flex items-center gap-1.5 text-xs ${online ? 'text-muted-foreground' : 'text-destructive'}`}>
        <i className={`size-1.5 rounded-full ${online && !problem ? 'bg-primitive-success' : 'bg-destructive'}`} />
        {says}
      </span>
      {choice && <Select aria-label="Agent and account" selectSize="sm" fullWidth={false} disabled={busy || !online} options={all.map(({ value, label }) => ({ value, label }))} value={now} onValueChange={use} />}
    </div>
  );
}
