/** What src/main.mjs shows here, and what may be asked of it. */
export type Tool = { id: 'ffmpeg' | 'claude' | 'codex'; name: string; ok: boolean; version?: string | null; say?: string; command?: string | null; link?: string | null };
export type Account = { value: string; name: string };
export type Screen =
  | { screen: 'starting'; name: string; line: string }
  | { screen: 'problem'; title: string; text: string }
  | { screen: 'setup'; checking: boolean; problem: string | null; tools: Tool[] | null; accounts: Account[]; account: string; folder: string; first: boolean };

export type Act = 'check' | 'done' | 'account' | 'chooseAccount' | 'chooseFolder' | 'retry' | 'open' | 'setup' | 'link';

declare global {
  interface Window {
    launchxd: { screen: () => Promise<Screen>; onScreen: (hear: (s: Screen) => void) => void; act: (name: Act, value?: string) => Promise<void> };
  }
}
export const act = (name: Act, value?: string) => void window.launchxd.act(name, value);
