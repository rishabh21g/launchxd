import { useState } from 'react';
import { Select } from '@/components/wensity/select';
import { post } from './api';
import type { Server } from './api';

export const switchAgent = (id: string) => post('agent/use', { id });

/** Can the chosen agent make a film from a brief? An older server does not say, and its agent can. */
export const canMake = (server: Server) => server.agents?.find((a) => a.id === server.agentId)?.makes !== false;

/** Which agent does the work and whether it can, with a choice when there is more than one. */
export function AgentPicker({ server }: { server: Server }) {
  const [busy, setBusy] = useState(false);
  const { agents = [], agentId, online, problem } = server;
  const choice = agents.length > 1 && agentId;
  const use = async (id: string) => {
    if (id === agentId) return;
    setBusy(true);
    await switchAgent(id);
    setBusy(false);
  };
  const says = !online ? 'Not connected' : problem ? (choice ? 'Not ready' : `${server.agent} is not ready`) : choice ? null : server.agent;
  return (
    <div className="ml-auto flex shrink-0 items-center gap-2">
      <span role="status" className={`flex items-center gap-1.5 text-xs ${online ? 'text-muted-foreground' : 'text-destructive'}`}>
        <i className={`size-1.5 rounded-full ${online && !problem ? 'bg-primitive-success' : 'bg-destructive'}`} />
        {says}
      </span>
      {choice && <Select aria-label="Agent" selectSize="sm" fullWidth={false} disabled={busy || !online} options={agents.map((a) => ({ value: a.id, label: a.name }))} value={agentId} onValueChange={use} />}
    </div>
  );
}
