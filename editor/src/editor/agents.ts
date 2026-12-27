import { toast } from 'sonner';
import type { Skill } from './types';

/** Asks one of the agents by its name, as if it was typed in the chat. One that is not on this computer says how to get it. */
export async function callAgent(skills: Skill[], name: string, request: string, ask: (request: string) => Promise<boolean>) {
  const skill = skills.find((s) => s.name === name);
  if (skill?.installed) return ask(`/${name} ${request}`);
  toast.error(`The ${skill?.title ?? name} agent is not installed.`, { description: 'Run “npx launchxd install” in a terminal, then try again.', duration: 12_000 });
  return false;
}
