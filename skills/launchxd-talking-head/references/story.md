# Story for a talking-head film

A talking head is a person giving one argument. Each sentence has one job, and each job gets a picture. Write the story before cutting footage or opening a design tool.

## The one sentence

Write the sentence a viewer would use to tell a friend about the film, in their words rather than a tagline. "Context.dev raised $9M to give AI agents the live web through one API" is a good example. Every kept line must serve it. A good line that serves something else gets cut.

## A measured reference

This is the founder announcement the skill was studied from: [Context.dev's seed round](https://x.com/mynameisyahia/status/2112208794847699032), October 2026, 45 s, 1080p30. It has 160 spoken words in 43.3 s, which is 222 words a minute. There are 19 shots, averaging 2.3 s (median 2.1 s, longest 5.5 s). Only one pause between words is longer than 150 ms. The master is −13.3 LUFS.

| Time | Job | What is said (abridged) | What the viewer sees |
|---|---|---|---|
| 0–3 s | Who | "Hi, I'm Yahia, founder of Context.dev." | The speaker's name appears in the open space at head height. Then the frame shrinks into a rounded card on the brand's blue dot ground, with the company name under it. |
| 3–11 s | News, the hook | "…we've raised a $9 million seed round, led by General Catalyst, with Orange Collective and Robinhood Ventures." | Words build beside the head. A counter rolls up to **$9,000,000** in an inset card with "Seed round". Investor marks arrive as glass chips, one per spoken name. A whip leads into the product's site. |
| 11–16 s | Why, the belief | "Building an agent was supposed to be the hard part. But you quickly hit a different problem: context." | A second, closer angle. Words in the open space. A thin outline frames the speaker on "different problem". |
| 16–22 s | The problem, made visible | "Agents can reason, write code and take actions, but they have little idea what's happening on the internet in real time." | A full-screen cutaway: a horizontal timeline on the brand ground. Each capability is a node with a small product card ("Planning", `compare.ts`, "Take action"). Then the speaker's own card joins the timeline for "they have very little idea". |
| 22–29 s | Why it's hard | "The info they need is scattered across websites, docs, research papers and thousands of other sources." | Scrambled text resolves into "The info they need". Website thumbnails stack on "websites", documents fan into an arc on "docs" and a folder opens on "research papers". The sources join a network. A brand-blue freeze of the speaker marks "getting it… is really hard". |
| 29–31 s | Three pains | "Search is slow, scraping is flaky, and websites change." | Three quick pictures, one per clause: a search bar typing, file cards turning to red ERROR, site screenshots swapping. |
| 31–38 s | The turn and the answer | "That's why we built Context. One API to scrape anything, search the web, and give your agents the context they need." | The side angle. The logo lockup lands beside the head on "we built". The mark sits in a hub with outputs around it (HTML, JSON, Bytes, Images, Parse). |
| 38–41 s | Proof | "Thank you to more than 700 customers already building with us." | "700+ Customers" and a wall of customer marks in perspective beside the speaker. |
| 41–45 s | Forward | "This round will help us move a lot faster." | Back to the face, then a fade to the mark on black. |

About half the running time is the face. The face holds the personal lines (who, why, thanks). Every abstract noun gets a cutaway. Every list of three gets three pictures. The money, the investors and the customers each arrive as a card on the exact word.

## Arcs

Pick one. Each row is a beat. A beat is usually one sentence and never more than two.

**Announcement** (funding, milestone, hire): who → the news → why we exist → the problem, shown → the answer → proof → thanks and what's next → the mark.

**Founder launch** (a new product): the pain in one line → who → the reveal (name and what it does) → three short demonstrations → proof or availability → the ask → the mark.

**Explainer** (teach one idea): the question → why it matters → the answer in three steps, each shown → the payoff, a before and after → a one-line recap → the ask.

**Origin story** (why I built this): a specific moment → the tension → the turn ("so I…") → what changed → the lesson → the ask.

**Update** (changelog, feature): what changed, shown first → why → how to use it, in one connected example → where to get it.

## The hook

- The first sentence carries the news or the tension. "Hey guys, so today…" is a waste of the opening.
- A name and title may come first only when the speaker is the credential: a founder announcing, an expert explaining. Even then, the news has to land by about 4 s.
- Something on screen changes within the first second. The name, a word or a punch-in will do.
- Specific beats general. "$9M seed led by General Catalyst" beats "some exciting news".

## Writing for the ear

- One thought per sentence, usually 6–15 words. Read every line aloud. Rewrite anything you'd stumble on.
- Use concrete nouns that can become pictures: "websites, docs, research papers", not "various data sources".
- Lists of three. Two is a comparison and four is a blur.
- Use a turn line that hands from the problem to the answer: "That's why we built…", "So we…", "Until now…".
- Say each number the way it will appear on screen. Round it only if the screen rounds it too.
- End by looking forward ("This round will help us move a lot faster"), with thanks if it's earned. Never "like and subscribe".
- 45 s holds about 140–170 words at a tight edit. 60 s holds about 190–220.

## Paper edit from a recording

1. Run `transcribe.py --text` and read it as text, without watching.
2. Underline the line that states the news or the point. That's the spine.
3. Keep the lines that set it up, prove it or close it. Strike the rest, starting with throat-clearing, repetition and qualifiers.
4. Reorder only when the sentences stand alone. Cutting into the middle of a sentence shows on the face and in the voice.
5. Run `cut.py --only` / `--drop` / `--keep`, then watch the rough cut. If a jump hurts, plan a cutaway or a punch-in over it.

## Script for a shoot

Write `SCRIPT.md` with one sentence per line, in the order of the arc. Put a cue above any line that needs one: `# smile`, `# lean in`, `# look at the side camera`. Paste it into `assets/prompter.html`. Add 10% more lines than you need. A shoot always loses a few.
