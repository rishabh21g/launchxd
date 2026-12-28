# launchxd

**Launch films made by *agents*, changed by *you*.**

```sh
npx launchxd
```

That one command installs [LaunchXd](https://github.com/rishabh21g/launchxd)'s eight agents if they are missing, then opens the editor in your browser.

**On a Mac, as an app:** `npx launchxd@latest app` puts the same editor in Applications, in its own window. Run it again to update. The download is about 160 MB and takes about 400 MB on the disk. It needs macOS 13 or newer, and works on Apple silicon and Intel. The app is not checked by Apple, which costs a yearly fee; the command checks that the download is exactly the one that was published. To remove it, drag it to the Trash.

**Edit your own video:** on the start screen, choose *Edit a video*, drop in an MP4, MOV, WebM or MKV, and say what should change: "cut the pauses", "add captions", "zoom in when I say the price". Your file is copied and never changed. Speech is written down on your computer, in English for now, which can need a one-time download.

**Claude Code or Codex:** pick the one that makes the edits at the top of the editor, or with `--agent claude` or `--agent codex`. Codex edits videos and films; making a film from a brief needs Claude Code.

Run it in a film's folder, or name one (`npx launchxd my-film`), to open that film. The agents work outside the editor too: after this, ask Claude Code, Codex, Cursor or another agent to *use $launchxd-studio to make a launch film for this app*.

It needs Node.js 22 or later. The agents come from GitHub through the open `skills` CLI. If that CLI stops over the findings on [skills.sh](https://skills.sh/rishabh21g/launchxd), the editor links to them and lets you decide whether to install anyway.

## The editor

**No film yet?** The start screen opens. Describe the film, add your product's link and, if you like, a reference: a YouTube, X, LinkedIn or Instagram post, or a clip of your own. Add a logo and screenshots, pick a shape and a length, and press Create film. It appears in the same window while agents make it, several scenes at a time.

**In a film's folder,** or with `npx launchxd my-film`, it opens that film. Click anything in it, or drag a box round it, and say what should change. Claude Code edits the source and the picture updates. Keep the change or undo it.

The chat is on the left, the film and its timeline are in the middle, and what you set by hand is on the right. Drag the lines between them to resize them; `[` and `]` hide the sides.

- **Controls:** for your own video, set its colours, captions, titles, zoom, grade and music level yourself. The film changes as you do, and undo takes back these changes too.
- **Library:** watch the kit's motion pieces move, pick one, and click where it goes.
- **Work while an edit runs:** cut, move a layer or set a colour while the agent works. Your changes wait, are written when it is done, and each can be undone. If you both changed the same thing, yours is kept and the chat says so.
- **What was checked:** a finished edit says whether the film builds and has type errors, and what to listen for. If you gave a reference, compare the film with it: pace, colour, layout and sound are measured, with no overall score.
- **Taste:** the edits you keep and undo turn into suggested rules, such as "slower entrances". Only the ones you approve are used, in every film or just this one. They are saved in `~/.launchxd/taste.json` and in the film's `taste.json`.
- **Timeline:** your own video gets a timeline. Drag the line above it to make it taller or shorter. `S` splits at the playhead, `Q` and `W` cut off what is before or after it, `I` and `O` mark a stretch, and `Delete` takes it out. Drag an edge to trim or bring something back, and drag a clip to move it. `Cmd/Ctrl+Z` takes back the newest change, yours or the agent's. You can go on cutting while an edit runs; it waits only for an export.
- **Titles, zooms and graphics:** in your own video, each one is a block under the clips. Click it there, in the list on the right or, for titles and graphics, in the film. Drag it to move it, drag an edge to trim it, and set its words, place, size and colours on the right. *Add* puts in a title or a zoom; ask for a graphic in the chat. `,` and `.` move it a frame, `Enter` renames it, `H` hides it and `Delete` takes it out. A video from an older version works as before; ask in the chat to move its titles and zooms onto the timeline.
- **Transcript:** drag over words and press `Delete` to cut them; what is cut stays, struck through, and can come back. *Find cuts* lists the pauses and filler words so you can hear each one and cut them together, without an agent.
- **Styles:** save how your video looks and is cut under a name: colours, grade, captions, titles, zooms, music level, and the pauses and fillers you cut. Use it on the next one from Taste, or pick it when you add the video. What you keep choosing is offered to you, and nothing is saved until you approve it. Styles are in `~/.launchxd/styles.json`, on your computer only.
- **Export:** press Export, or type "export the video" where you type changes. It asks for a folder and a name, and never replaces a video that is already there. Choose the size (up to 4K, drawn sharp and not stretched), the frame rate (up to 120), the quality, motion blur and the speed; your choices are kept for the next one. Speed is how much of your computer it uses (Automatic, Fastest or Keep it cool), and never changes how the video looks. While it runs you see how far it is and about how long is left. 120 fps takes about twice as long as 60, most sites play 60 at most, and QuickTime may show it in slow motion. Without changing any, it is 60 fps with motion blur, the same file `node scripts/frames.mjs final` makes in the film's folder; a long film can take many minutes. "Export in 4K to ~/Desktop as launch" starts at once.
- **Several shapes in one export:** tick 16:9, 9:16, 1:1 and 4:5 in the Export window and get a file for each, such as `launch-9x16.mp4`. Your own video fills the new shape, with its titles and captions laid out again: a preview shows what stays in, and a slider moves the crop. Graphics drawn for one shape may need a change for another, so look at the preview. *Whole picture* keeps all of it on a blurred backdrop, which is how a film made from a brief is always exported in another shape. Each filled shape is drawn by itself and adds its own time; backdrops add little. In the chat, "export for YouTube and Instagram" or "export in 9:16 and 1:1" does the same.
- **Pictures and references:** add up to six pictures and one clip to a change with the paperclip, by dropping them in the window, or by pasting. Say what they are for: "use this logo", "lay it out like this", "move like this clip". A clip, or a link to a video post, is measured for its pace, colours and layout, and never shown in the film.
- **Links:** put one in your request, or in the brief, and the editor opens the page: its words, how it looks and its pictures go to the agent. Most sites open by themselves. A few, such as X, only open in a real browser; the editor then asks once whether to use your Chrome.
- **Edit the video in a post:** "edit the video in this post" with its link, in the brief or in the chat, downloads it with yt-dlp and makes it the film's footage, with its sound and what is said in it. Use only videos you have the right to use.
- **The whole edit in one go:** add your video on the start screen, with a reference if you like, and press *Edit it for me*. Or type `/full-edit` in the chat, with what you want and a link to a post you like. The agents find the story, cut it, set the captions, titles and zooms, add music and sound, and check the result. One undo takes the film back. Codex does the cut and the look, not the sound.
- **One conversation per film:** the agent remembers what you said, also after you close the editor. A long conversation is summed up early, so it keeps getting through. After you switch agent or account, the new one is told what you asked for before. `/clear` starts from nothing. When the connection drops, the chat says so and tries again.
- **Your Chrome:** with Claude Code, the Chrome button under the chat box lets the agent use your own browser, signed in as you are, as `claude --chrome` does in a terminal. It needs the [Claude extension](https://claude.com/chrome) and is off until you turn it on. Making a film and *Edit it for me* never use it. For pages that need no sign-in, or to test one with Playwright, just ask: the agent has a terminal.
- **Every agent by name:** type `/launchxd-sound`, `/launchxd-color`, `/launchxd-thumbnail`, `/launchxd-posts`, `/launchxd-inspire`, `/launchxd-assets`, `/launchxd-talking-head`, `/launchxd-studio` or `/launchxd`, whichever Claude account you use. Ordinary requests find the right one by themselves.
- **Ask anything:** the chat is your agent, so questions get an answer. With Claude Code it can also run commands, search the web and download files, as in a terminal.
- **Skills and commands:** with Claude Code, type `/` for every skill and command your terminal has in that folder. Pick the mode, model and effort under the box. It asks its questions, and for a yes when it needs one, in the chat. The conversation goes on after you close the editor; `/clear` starts a new one.
- **Shortcuts:** Space plays, the arrow keys step through frames, `/` starts a change, `K` keeps the newest one and `Cmd/Ctrl+Z` undoes it. Press `?` for all of them.
- **Any agent:** changes made from another terminal show up too.

It works with films made with the LaunchXd Remotion kit, and needs [Claude Code](https://claude.com/claude-code) installed and signed in; edits use your account. It runs on your machine only, and your film plays on its own local address so that nothing in it can reach the editor's controls.

### What the agent can do

- **Claude Code:** what it does in your terminal, making a film or changing one: run commands, use the web, and use your own settings, skills and MCP servers. It starts in Auto mode, where a safety check looks at each action instead of asking you; pick Ask first under the chat box to approve the chat's actions yourself. The modes work as in a terminal: pick Plan, or type `/plan` and your change, to see a plan first. *Go ahead* does it in Auto, *Ask at each step* asks as it goes, and a no can say what to change. *Always allow* stops it asking again in this film for the rule it shows. A mode picked while it works counts at once, and `Shift+Tab` in the box goes to the next one. Only a `/full-edit` that began in Auto goes on without asking. Making a whole film always uses Auto. That check can be wrong, and pages and videos you link are read by the agent, so link only what you trust.
- **Codex:** read the film's folder and LaunchXd's guides, and write in the film's `src/`. No network; the editor opens links and downloads videos for it.

Undo takes back changes in the film's `src/`. Files an agent adds or changes elsewhere, and commands it ran, are not undone.

Making a film needs [FFmpeg](https://ffmpeg.org); the editor checks for it first and says how to install it. A reference, or a video from a link, also needs Python 3.10+. If NumPy and yt-dlp are missing, they are installed in `~/.launchxd/python`, never into your system.

### Links that open in your Chrome

This needs Claude Code and the [Claude extension for Chrome](https://claude.com/chrome), signed in to the same account, also when Codex makes the edits. Claude opens the link you gave in a tab of its own, looks, scrolls, and closes it. The editor refuses every click, every key and every address outside that page. It sees the page as you do, signed in if you are, and what it reads goes to the agent you use. To be asked again, delete `~/.launchxd/chrome.json`.

What was read is kept in the film, in `pages/` and `public/pages/`. A page being public does not make its pictures free to use: ask before you publish a film with someone's photo in it.

### More than one Claude account

**More than one Claude account?** Pick it at the top right. Aliases such as `alias claude-work='CLAUDE_CONFIG_DIR="$HOME/.claude-work" claude'` are listed by their names, next to plain `claude` and any other `~/.claude-...` folder you have signed in with. Your pick is remembered. To choose at the start instead: `CLAUDE_CONFIG_DIR="$HOME/.claude-work" npx launchxd`, or in PowerShell `$env:CLAUDE_CONFIG_DIR="$HOME\.claude-work"; npx launchxd`.

The editor plays films with [Remotion](https://remotion.dev), which is installed in your film and has [its own licence](https://remotion.dev/license): free for individuals and companies of up to three people, paid for larger ones.

See the [full README](https://github.com/rishabh21g/launchxd#readme) and the [website](https://launchxd-landing.vercel.app/). MIT licensed.
