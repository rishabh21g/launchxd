// Runs before every step Claude takes in the person's Chrome (a PreToolUse hook, see chrome.mjs). It may look at the
// one page they gave and scroll there. Anything else is refused here, whatever the page or the agent says.
import { pathToFileURL } from 'node:url';

const LOOK = new Set(['tabs_context_mcp', 'tabs_create_mcp', 'tabs_close_mcp', 'get_page_text', 'read_page', 'find']);
const SEE = new Set(['screenshot', 'zoom', 'scroll', 'wait']);

/** The page itself, or one under it. A site's front page opens nothing else: under it is everything they are signed in to. */
export function isUnder(given, asked) {
  try {
    const page = new URL(given);
    const to = new URL(/^[a-z][a-z0-9+.-]*:/i.test(asked) ? asked : `https://${asked}`);
    if (to.origin !== page.origin || to.username || to.password) return false;
    const base = page.pathname.replace(/\/+$/, '');
    if (to.pathname.replace(/\/+$/, '') === base) return to.search === page.search;
    return base !== '' && to.pathname.startsWith(`${base}/`) && to.search === '';
  } catch {
    return false;
  }
}

export function mayDo(tool, input, page) {
  const name = /^mcp__claude-in-chrome__(\w+)$/.exec(tool ?? '')?.[1];
  if (tool === 'StructuredOutput' || LOOK.has(name)) return true;
  if (name === 'navigate') return isUnder(page, String(input?.url ?? ''));
  return name === 'computer' && SEE.has(input?.action);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let said = '';
  for await (const d of process.stdin) said += d;
  let ok = false;
  try {
    const { tool_name: tool, tool_input: input } = JSON.parse(said);
    ok = mayDo(tool, input, process.env.LAUNCHXD_PAGE);
  } catch {
    // not understood is not allowed
  }
  if (!ok) {
    console.error('Refused: only looking at the given page is allowed.');
    process.exit(2);
  }
}
