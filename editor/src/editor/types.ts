export type Box = { x: number; y: number; w: number; h: number };
export type Source = { name: string; file: string; line: number; column: number; host: boolean };
export type Selection = {
  kind: 'element' | 'area';
  /** in the stage's own pixels, for drawing the frame round it */
  box: Box;
  filmBox: Box;
  text: string;
  name: string | null;
  chain: Source[];
  frame: number;
  inside?: { text: string; chain: Source[] }[];
};
export type EditStatus = 'queued' | 'asking' | 'working' | 'checking' | 'ready' | 'failed' | 'stopped' | 'kept' | 'undone';
export type Edit = {
  id: string;
  at: string;
  request: string;
  film: string;
  frame: number;
  fps: number;
  selection: Selection | null;
  status: EditStatus;
  step: string | null;
  files: { path: string; added: number; removed: number; created: boolean }[];
  summary: string;
  error: string | null;
  reverted?: boolean;
  piece?: string | null;
  /** pictures and a reference clip that came with it, as paths in the film */
  images?: string[];
  clip?: string | null;
  /** the site that only opens in their own Chrome, while the edit waits for a yes */
  host?: string;
};
/** One entry of the motion library, with the frames of its reel that show it. */
export type Piece = { name: string; category: string; looks: string; use: string; tags: string[]; film: string | null; from: number | null; to: number | null };
/** One of the bundle's agents. */
export type Skill = { name: string; title: string; about: string; builtIn?: boolean; ask?: string; installed: boolean };
export type Scope = 'all' | 'film';
export type Rule = { id: string; text: string; scope: Scope };
export type Suggestion = { id: string; text: string; because: string[] };
export type Taste = { rules: Rule[]; suggestions: Suggestion[]; suggesting: boolean; decided: number };
export type Build = { id: number; ok: boolean; errors: { text: string; file?: string; line?: number }[] };
export type Film = { film: string; films: string[]; duration: number; fps: number; width: number; height: number };

/** A stretch of the film with its own file. `drawn` is false while only its place is kept. */
export type Scene = { name: string; from: number; to: number; drawn: boolean; at: number };
export type Board = { pictures: { file: string; label: string; at: number }[]; notes: { label: string; text: string }[]; music: { file: string; at: number } | null; scenes: Scene[] };
/** What stops the agent from working at all, and how to put it right. */
export type Problem = { say: string; link: string | null; command: string | null };
export type Make = {
  /** a film from a brief, or the person's own video made ready to edit */
  kind?: 'film' | 'video';
  status: 'running' | 'stopped' | 'failed' | 'done';
  activity: string | null;
  error: string | null;
  summary: string;
  name: string;
  failedAt: string | null;
  /** the site that only opens in their own Chrome, when that is what it waits for */
  chrome?: string | null;
  /** nothing of the person's film is on screen yet */
  blank: boolean;
  log: { at: number; text: string }[];
  board: Board;
  steps: { id: string; label: string; state: 'done' | 'now' | 'next' }[];
};
export type Export = { job: { status: 'running' | 'done' | 'failed' | 'stopped'; film: string; file: string | null; error: string | null; at: number } | null; folder: string; browse: boolean };
/** An agent that can be chosen. `makes` is false when it can edit but not make a film from a brief. */
export type Agent = { id: string; name: string; makes: boolean };
type Agents = { agent: string; agents?: Agent[]; agentId?: string; problem: Problem | null };
export type FilmServer = Agents & { mode: 'film'; online: boolean; make: Make | null; stage: string; project: string; root: string; film: string | null; /** the open film is the person's own video */ footage?: boolean; build: Build; edits: Edit[]; taste: Taste; pieces: Piece[]; skills: Skill[]; export: Export };
export type StartServer = Agents & { mode: 'start'; online: boolean; make: Make | null; cwd: string; name: string; films: { path: string; name: string; at: number }[]; skills: boolean; installing: boolean; /** refused over the findings on skills.sh, until the person decides */ blocked: boolean };
