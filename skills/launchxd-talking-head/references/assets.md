# Assets and references for a talking head

Every file a film shows or plays is one of four things: the user's own material, something drawn in code, an open-licence download recorded with its licence, or a reference that never reaches the film.

## In order of preference

1. **The user's own material.** Their footage, product screens, site, logo files, press photos and brand fonts. Ask for the brand kit first.
2. **Drawn in code.** Cards, grounds, diagrams, counters, product reconstructions measured from the real interface. Most cutaways should be this.
3. **Open downloads with LaunchXd Assets** (`launchxd-assets` skill, `fetch.py`):
   - fonts: `fetch.py font "Inter"`
   - investor, customer and integration logos: `fetch.py logo stripe figma`, or the company's press kit with `--license brand-guidelines`
   - icons: `fetch.py icon lucide search rocket`
   - photos and footage for b-roll: `fetch.py search "server room" --kind image --large`. Pexels and Pixabay videos are free to use. Record them with `get URL --license pexels --page …`.
   - music and sound effects: `fetch.py search "soft click" --kind audio`
   Each download goes into `assets/` with an entry in `assets/sources.json`. Run `fetch.py credits` for the credits.
4. **References from Pinterest and the web** (`refs.py`), for looking at only.

## Pinterest and web search

Use them to decide the look, not to supply the pictures: framing, caption size, how a card enters, colour, a cutaway idea.

```sh
python <T>/refs.py get https://www.pinterest.com/pin/1234567890/ --note "caption weight, no box"
python <T>/refs.py get https://some.site/article --note "how they show three sources"
python <T>/refs.py board        # refs/board.html, side by side with notes
```

- To find them, use the agent's web search, or Pinterest's search in the browser (`pinterest.com/search/pins/?q=talking+head+motion+graphics`). Then pass the pin or page links to `refs.py`.
- `refs.py` saves into `refs/`, which gets its own `.gitignore`. It records the source page and the date. If a site refuses scripts, open it in the browser and save the frame by hand into `refs/`.
- **A reference is not cleared for the film.** A pin is nearly always someone else's work, reposted. To show a picture you found this way, trace it to its original source, check the licence there, and download it from that source with `fetch.py get URL --license … --page …`. If that isn't possible, rebuild the idea in code or use an open alternative.
- Never trace or copy a reference frame for frame, and never put a reference clip into the film.

## Logos and people

- Logos are trademarks. Show them unaltered, to name the company that was mentioned. Investor and customer marks appear only when the speaker names them and the user confirms they may be shown.
- Avoid recognisable people in b-roll unless they are part of the story. A stock licence never implies that they endorse the product.
- Screenshots of other companies' products appear only as what they are: real captures or faithful reconstructions with invented, safe data.

## Credits

Write `CREDITS.md` from `fetch.py credits`, then add the music line, the fonts and any reconstruction or synthetic-voice note. Put owed credit lines in the post's description if there's no room on the end card.
