export type Box = { x: number; y: number; w: number; h: number };
export type Source = { name: string; file: string; line: number; column: number; host: boolean };
export type Selection = {
  /** `layer` is one that was picked beside the film: it can be off the screen, and a zoom is never on it */
  kind: 'element' | 'area' | 'layer';
  /** in the stage's own pixels, for drawing the frame round it */
  box: Box;
  filmBox: Box;
  text: string;
  name: string | null;
  chain: Source[];
  frame: number;
  inside?: { text: string; chain: Source[] }[];
  /** the title, zoom or graphic it is or belongs to: its id in layers.ts, and which of them it is */
  layer?: string;
  of?: Layer['kind'];
};
/** Something the agent waits for: an answer to its questions, or a yes to what it wants to do. */
export type Ask = { id: string; tool: string; about: string; detail: string; /** what “do not ask again” would allow: these rules, or every edit */ always?: { edits: boolean; rules: string[] }; questions: { question: string; header?: string; multiSelect?: boolean; options: { label: string; description?: string }[] }[] | null };
/** The person's choices for the chat, and what its agent offers. */
export type Options = { model: string; effort: string; mode: string; /** the agent may use the person's own Chrome */ chrome?: 'on' | 'off' };
export type Menu = { commands: { name: string; about: string; hint: string }[]; models: { id: string; name: string; efforts: string[] }[] };
export type EditStatus = 'queued' | 'asking' | 'working' | 'checking' | 'ready' | 'answered' | 'failed' | 'stopped' | 'kept' | 'undone';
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
  /** 3D models, as GLB files in the film */
  models?: string[];
  clip?: string | null;
  /** the post it was asked to take the feel of, on the start screen */
  link?: string | null;
  /** what it did, one line each */
  log?: string[];
  ask?: Ask | null;
  /** the newest thing it said while it works */
  said?: string;
  /** the message as it was sent, when a command was taken off it */
  typed?: string;
  /** a full edit that asks nothing, whatever mode is picked while it runs */
  unasked?: boolean;
  /** the plan it asked a yes for */
  plan?: string;
  /** the site that only opens in their own Chrome, while the edit waits for a yes */
  host?: string;
  /** what was checked when it finished (cli/editor/report.mjs) */
  report?: Report;
  /** what the person changed by hand while it ran, written after it: how many changes, and in words where the two met */
  yours?: { kept: number; notes: string[] };
};
/** Only what was measured or counted. `hear` is what nobody measured: the person has to listen. */
export type Report = {
  /** the film builds */ built: boolean;
  /** type errors this edit brought, and those the film had before it */ types: { fresh: number; old: number };
  hear: string[];
  /** there is a reference, so the film can be compared with it */ reference: boolean;
  compare?: Compare;
};
export type Compare = {
  status: 'running' | 'done' | 'failed' | 'stopped';
  step: string | null;
  error: string | null;
  rows: { what: string; ref: string; film: string; verdict: 'close' | 'near' | 'off' }[];
  /** frames that look the same as one of the reference: they have to go */ copied: number;
};
/** Changes by hand that wait for the edit that is running. The film's state shows them already; the picture does not. */
export type Held = { count: number };
/** One entry of the motion library, with the frames of its reel that show it. */
export type Piece = { name: string; category: string; looks: string; use: string; tags: string[]; film: string | null; from: number | null; to: number | null };
/** Small pictures and the loudness of the person's video, for the timeline (cli/editor/strip.mjs). */
export type Strip = { rate: number; sound: boolean; every: number; cols: number; rows: number; cell: [number, number]; count: number; files: string[]; clip: string };
/** What plays of the person's own video. `rev` is the version of the file it was read from; `why` says what keeps it from being cut by hand. */
export type Cut = { rev: string; segments: { from: number; to: number; speed?: number }[]; source: { seconds: number; fps: number; width: number; height: number; sound: boolean } | null; /** the film ends where its cut does */ whole: boolean; why: string | null; undo: number; redo: number; strip: Strip | null; /** changes when what is said does */ words: number };
type LayerBase = { id: string; name: string; /** source seconds */ from: number; to: number; hidden?: boolean };
/** What lies over the person's own video (cli/editor/layers.mjs, kit/src/kit/layers.tsx). What is left out follows the look. */
export type Layer = LayerBase &
  (
    | { kind: 'title'; text: string; sub?: string; place?: string; size?: number; color?: string; font?: string; weight?: number; shade?: number }
    | { kind: 'zoom'; x?: number; y?: number; scale?: number; into?: number; out?: number }
    | { kind: 'graphic'; use: string; values?: Record<string, string | number | boolean> }
  );
/** The list, the version of the file it was read from, and what keeps it from being changed by hand. Null for a film without one. */
export type Layers = { rev: string; layers: Layer[]; why: string | null };
/** `layers/change { base: rev, changes }`: all of them or none, as one step. In `set`, null leaves a value to the look again. */
export type LayerChange = { do: 'add'; layer: Layer } | { do: 'set'; id: string; values: Record<string, unknown> } | { do: 'remove'; id: string };
/** How the person's own video looks and is cut (cli/editor/styles.mjs). */
export type Look = {
  colors: { brand: string; accent: string };
  grade: { brightness: number; contrast: number; saturation: number; warmth: number };
  captions: { show: boolean; font: string; size: number; weight: number; color: string; highlight: string | null; y: number | null };
  titles: { font: string; size: number; weight: number; color: string; place: string };
  zoom: { scale: number; into: number; out: number };
  music: { volume: number };
  cutting: { pause: number; breath: number; fillers: string[] };
};
/** A ready look worked out from a brand (cli/editor/themes.mjs): the values it sets, by path. */
export type Theme = { id: string; name: string; values: Record<string, string | number | boolean | null> };
export type ThemedBrand = { id: string; name: string; themes: Theme[] };
export type Style = { id: string; name: string; look: Look; savedAt: string | null };
/**
 * `wired` is whether the film reads its look from look.ts, `habits` how this film is cut. `rev` is the version of look.ts:
 * `look/set { base: rev, values: { 'captions.size': 64 } }` changes values by hand, as one step, and answers `{ rev }`.
 */
export type Styles = { styles: Style[]; /** the saved brands that have themes, this film's own first */ brands: ThemedBrand[]; suggestions: { id: string; say: string }[]; look: Look; rev: string | null; habits: Look['cutting']; wired: boolean; problem: string | null };
/** One of the bundle's agents. */
export type Skill = { name: string; title: string; about: string; builtIn?: boolean; ask?: string; installed: boolean };
/** One size of a thumbnail (cli/editor/thumbs.mjs). The sizes of one idea share an `id`. */
export type Thumb = { id: string; shape: '16x9' | '9x16' | '1x1' | '4x5'; idea: string; file: string; at: number };
export type Scope = 'all' | 'film';
export type Rule = { id: string; text: string; scope: Scope };
export type Suggestion = { id: string; text: string; because: string[] };
export type Taste = { rules: Rule[]; suggestions: Suggestion[]; suggesting: boolean; decided: number };
export type Build = { id: number; ok: boolean; errors: { text: string; file?: string; line?: number }[] };
/** A scene that needs more graphics memory than the browser gives a page: parts of the picture stay empty. */
export type Heavy = { mb: number; limit: number; name?: string; file?: string; line?: number };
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
/** What the exported file is like. `film` keeps the film's own size or frame rate; another rate is the nearest the film can give, from below. */
export type Choices = { size: 'film' | '1440p' | '4k'; fps: '60' | '120' | 'film'; quality: 'high' | 'best' | 'small'; blur: boolean; /** how much of the computer it uses: the video looks the same */ speed: 'auto' | 'fastest' | 'cool' };
/** How far the whole export is. `left` is in seconds, null while nobody can say, and only a guess while it is `rough`. */
export type ExportProgress = { step: 'prepare' | 'draw' | 'blur' | 'shape' | 'sound' | 'join'; percent: number; left: number | null; rough: boolean };
export type ShapeId = '16x9' | '9x16' | '1x1' | '4x5';
export type FilmShape = { id: ShapeId; label: string; ratio: [number, number]; /** where it is usually posted */ sites: string };
/** How a film lies in another shape: it fills it, with the part at `focus` (0 to 1) staying in, or lies whole on a backdrop. */
export type Fits = Partial<Record<ShapeId, { how: 'fill' | 'backdrop'; focus: number }>>;
/** One video of an export. `id` is `film` for the film's own shape; `shape` is null when that is none of the usual ones. */
export type ExportFile = { id: 'film' | ShapeId; shape: ShapeId | null; status: 'waiting' | 'running' | 'done' | 'failed' | 'stopped'; file: string | null; error: string | null };
export type Export = { shapes: { all: FilmShape[]; /** as they were for the last export */ last: string[]; /** for this film */ fits: Fits }; job: { files: ExportFile[];  status: 'running' | 'done' | 'failed' | 'stopped'; film: string; /** the first that is finished */ file: string | null; error: string | null; at: number; /** null until the first news of it */ progress: ExportProgress | null } | null; folder: string; /** as they were for the last export */ choices: Choices; /** how many browsers draw at once for each speed here, when that is known */ speeds: Record<Choices['speed'], number> | null; browse: boolean };
/** An agent that can be chosen. `makes` is false when it can edit but not make a film from a brief. */
export type Agent = { id: string; name: string; makes: boolean };
type Agents = { /** it works as in a terminal: commands, questions, choices */ full?: boolean; options?: Options | null; menu?: Menu | null; agent: string; agents?: Agent[]; agentId?: string; /** the Claude accounts there are, by folder, and the one in use */ accounts?: { dir: string; name: string }[]; account?: string; problem: Problem | null };
export type FilmServer = Agents & { mode: 'film'; online: boolean; make: Make | null; stage: string; project: string; root: string; film: string | null; /** the open film is the person's own video */ footage?: boolean; cut: Cut | null; layers: Layers | null; held?: Held; /** what the agent wrote down: what the film is, for whom, and why it is edited so */ plan?: string | null; /** only for a video cut on the timeline */ styles: Styles | null; build: Build; edits: Edit[]; taste: Taste; pieces: Piece[]; skills: Skill[]; export: Export };
/** `title` is what it is shown as, and `video` whether there is one to show a picture of. */
export type StartFilm = { path: string; name: string; title: string; at: number; video: boolean };
export type StartServer = Agents & { mode: 'start'; online: boolean; make: Make | null; cwd: string; name: string; films: StartFilm[]; styles: { id: string; name: string }[]; brands: Brands; skills: boolean; installing: boolean; /** refused over the findings on skills.sh, until the person decides */ blocked: boolean };

export type KitFont = 'inter' | 'geist' | 'mono' | 'serif' | 'hand';
export type BrandColors = Record<'brand' | 'accent' | 'ground' | 'ink', string | null>;
export type Visual = 'product' | 'type' | 'three' | 'footage' | 'drawn';
export type Channel = 'site' | 'youtube' | 'x' | 'linkedin' | 'instagram';
export type Competitor = { id: string; name: string; links: Record<Channel, string | null> };
/** A saved brand (cli/editor/brands.mjs). Files are names, shown from /api/brand/file. */
export type Brand = {
  id: string;
  name: string;
  website: string | null;
  about: string;
  audience: string;
  colors: BrandColors;
  fonts: Record<'heading' | 'body', { kit: KitFont; file: string | null }>;
  logo: string | null;
  visuals: Visual[];
  pace: 'calm' | 'steady' | 'fast' | null;
  notes: string;
  mood: string[];
  themes: Theme[];
  competitors: Competitor[];
  /** competitors are looked at once a day by themselves */
  daily: boolean;
  /** and on the sites that need their own Chrome */
  social: boolean;
  /** what the research measured on the site, and found out; null until there was one */
  design: Design | null;
  profile: Profile | null;
  /** what the person set by hand, such as 'profile.problem' */
  edited: string[];
};
export type Shape = { background: string | null; radius: number; border: { width: number; color: string | null } | null; shadow: string | null };
type Face = { font: string; size: number; weight: number; spacing: number | null };
/** A brand's design as measured on its site (cli/editor/brand-design.mjs). */
export type Design = {
  colors: BrandColors;
  palette: { hex: string; uses: string[] }[];
  dark: boolean;
  other: { ground: string; ink: string | null } | null;
  shapes: Record<'button' | 'card' | 'input', Shape | null>;
  gradients: string[];
  type: Record<'heading' | 'text', Face | null>;
  logos: { file: string; where: string; on: string | null }[];
  pictures: { file: string; url: string; what: string; w: number; h: number; keep: boolean }[];
  share: { title: string; about: string; site: string; card: string; file: string | null } | null;
};
/** Something the research says. Without sources it is a guess. */
export type Claim = { text: string; sources: string[] };
export type Customer = { role: string; company: string; pains: string[]; triggers: string[]; words: string[]; sources: string[] };
export type Profile = Record<'problem' | 'solution' | 'positioning' | 'voice' | 'posting', Claim | null> & { features: Claim[]; customers: Customer[] };
/** How one account posts, as counted from its latest posts. */
export type PostsOf = { name: string; channel: Channel; url: string; own: boolean; problem: string | null; posts: number; perWeek: number | null; last: string | null; usualViews: number | null; best: { title: string; url: string; views: number | null }[] };
export type Research = {
  running: boolean;
  /** one is going on, of this brand or another */
  busy: boolean;
  at: string | null;
  limited: boolean;
  undo: boolean;
  steps: { id: string; label: string; state: 'done' | 'now' | 'next' | 'failed'; note: string | null }[];
  suggested: { name: string; why: string; links: Record<Channel, string | null>; sources: string[] }[];
  posting: { others: { name: string; how: string; works: string }[]; gaps: string[]; sources: PostsOf[] } | null;
};
export type Idea = { id: string; title: string; why: string; brief: string; place: string | null; shape: 'wide' | 'vertical' | 'square'; status: 'new' | 'saved'; /** the opening line, what kind of post it is, and the text to post with it */ hook?: string; format?: string; caption?: string; because: { by: string; channel: Channel | 'web'; url: string; title: string }[] };
export type Watch = { /** what it is doing, null when it is not looking */ running: string | null; checkedAt: string | null; problem: string | null; sources: { competitor: string; channel: Channel; at: string; problem: string | null; found: number; fresh: number }[]; ideas: Idea[] };
/** A finished post (cli/editor/posts.mjs). Slides are names, shown from /api/posts/file. */
export type Post = { id: string; about: string; place: 'linkedin' | 'x'; width: number; height: number; slides: string[]; /** it goes to LinkedIn as a document */ pdf: boolean; caption: string; /** what only the person can fill in */ gaps: string[]; at: number };
export type Posts = {
  /** one is being made, for this brand or another */
  busy: boolean;
  running: { kind: 'styles' | 'make' | 'change'; id: string | null; activity: string } | null;
  problem: string | null;
  /** what was stopped or went wrong, and can go on */
  unfinished: 'styles' | 'make' | 'change' | null;
  /** the one they picked */
  style: string | null;
  styles: { id: string; name: string; about: string; file: string; at: number }[];
  items: Post[];
};
export type Brands = { brands: Brand[]; active: string | null; watch: Watch | null; research: Research | null; posts: Posts | null; /** they have LaunchXd Pro, which everyone does for now */ pro: boolean; problem: string | null };
/** What an idea fills the form of a new film with. `n` tells one press from the next. */
export type Draft = { n: number; prompt: string; shape: Idea['shape']; brand: string; /** a video behind the idea, offered as the reference */ video: string | null };
