# Context.dev brand notes (measured from https://www.context.dev, 2026-12-18)

Sources: the landing page HTML and its two CSS bundles, plus a 1440-wide headless screenshot (`ref/landing-full.png`, private reference: do not put it in the film).

- **Ground:** `#0C0C0D` (dark theme `--background: 240 4% 4.9%`). Announcement bar `#1C1C1C`. Tab strip `#151516`.
- **Brand blue:** `--color-brand: #2563EB` (logo, primary arrow button). Scale: blue-90 `#3B73ED`, blue-80 `#5182EF`, blue-70 `#6692F1`, blue-60 `#7CA1F3`, blue-30 `#233A6D`, blue-20 `#1C2D55` (hero panel), accent `#60A5FA`.
- **Dots:** diagonal bands of hollow rings and filled dots at ~12 css px pitch (16 px in a 1920 frame). Filled dots ~`#3B5487`, some full `#2563EB`.
- **Type:** Rethink Sans (`--font-display`, `--font-body`), Doto (`--font-data`, dot matrix), ui-monospace for code (JetBrains Mono stands in). Headline weight is Regular/Medium, never heavy.
- **Code blocks:** GitHub-dark syntax colours `#E6EDF3`, `#79C0FF`, `#A5D6FF`, `#FFA657`, `#7EE787`, `#D2A8FF` on `#0D1117`, with mac traffic-light dots.
- **Buttons:** white pill with black text ("Start for free"); outline pill with blue text ("Connect Context.dev").
- **Mark:** a rounded square with a circular notch at the bottom-left, plus a circle that sits outside the notch. On hover the circle slides 260.5 units right into the notch with a springy lift (cubic-bezier(0.34,1.8,0.64,1), 560 ms). The path data is copied exactly into `src/common.py` (`_SQUARE`, `CIRCLE_C`, `CIRCLE_R`). The wordmark "Context.dev" is set as text in Rethink Sans. `context-logo-app.svg` is the site's app icon (white mark on a blue tile).
- **Voice:** "Search & scrape infrastructure for AI products and agents" (hero H1). "The unified web context API for software and AI agents." "Start for free."
