// Runs before every step of the agent that researches a brand on the web (a PreToolUse hook, see agent.mjs). It may search
// and read public pages. An address on this machine or its network is refused here, whatever a page it read told it.
import { pathToFileURL } from 'node:url';
import { SAFE } from './pages.mjs';

export async function mayResearch(tool, input) {
  if (tool === 'WebSearch' || tool === 'StructuredOutput') return true;
  if (tool !== 'WebFetch') return false;
  const { mustBePublic } = await import(SAFE);
  return mustBePublic(String(input?.url ?? '')).then(() => true, () => false);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let said = '';
  for await (const d of process.stdin) said += d;
  let ok = false;
  try {
    const { tool_name: tool, tool_input: input } = JSON.parse(said);
    ok = await mayResearch(tool, input);
  } catch {
    // not understood is not allowed
  }
  if (!ok) {
    console.error('Refused: only searching the web and reading public pages is allowed.');
    process.exit(2);
  }
}
