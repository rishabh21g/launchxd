# Getting the post, and where it will play

## Downloading

`grab.py` tries yt-dlp first and then the page's own share tags. It finds yt-dlp on PATH, as a Python module, or through `uvx yt-dlp` or `pipx run yt-dlp`, which fetch it once. Everything lands in `refs/<platform>-<id>/`, and `refs/.gitignore` keeps it out of git.

| Platform | Links it reads | What usually happens |
| --- | --- | --- |
| YouTube | `watch?v=`, `youtu.be/`, `shorts/`, `live/` | Downloads freely. Subtitles come too, as `.vtt` (auto captions when there are no others). Only the one video, never the playlist. |
| X | `x.com/…/status/…`, `twitter.com/…` | Public posts download without a login. A post with several movies gives several files. Run `dna.py --item 2` for the second. |
| LinkedIn | `linkedin.com/posts/…`, `feed/update/urn:li:activity:…` | Public video posts usually download. When the post needs a login, the fallback reads LinkedIn's video sources from the page. Document carousels (PDF) don't download. Screenshot the slides into a folder and grab that folder. |
| Instagram | `/reel/…`, `/p/…`, `/tv/…` | Often wants a signed-in session. Run again with `--cookies chrome` (or `firefox`, `safari`, `edge`, `brave`). yt-dlp reads your own browser's cookies on this machine. Picture carousels come down as pictures when the share tags allow it. |

When everything fails, ask the user to save the movie from the browser, or screen-record it at full size with sound. Then run `python grab.py ~/Downloads/file.mp4 --link <post>`. The link still goes into `source.json`. If Claude in Chrome is available, you can open the post and screenshot the slides of a carousel. Ask before logging in anywhere.

Never get around a paywall, a private account or DRM. A post the user can't see publicly is a post to ask them about.

## Formats and safe zones

Keep the reference's frame shape unless the user names another platform. When you change the platform, keep the grammar and move everything inside the new safe zone.

| Where | Shape | Plays | Keep clear |
| --- | --- | --- | --- |
| YouTube | 16:9, 1920×1080 or 3840×2160 | Sound on, chapters, scrubbing | Lower 12% under the progress bar on hover |
| YouTube Shorts | 9:16, 1080×1920, under 3 min | Sound on, loops | Right 15% (buttons), bottom 20% (title, channel) |
| X | 16:9 or 1:1, also 9:16 | Autoplays muted in the feed | Burn in captions. Bottom 10% (the player bar) |
| LinkedIn | 1:1, 4:5 or 16:9, also 9:16 | Autoplays muted. Most people never turn the sound on | Burn in captions. The first 3 s must work without sound |
| Instagram Reels | 9:16, 1080×1920 | Sound on, loops | Top 14% and bottom 35% (caption, buttons), right 15% |
| Instagram feed | 4:5, 1080×1350, or 1:1 | Muted until tapped | The grid crops to 3:4 in the middle, so keep the cover inside it |
| Carousel (LinkedIn or Instagram) | 4:5 or 1:1 per slide | Swiped | The first slide is the hook. The last is the ask. |

For a muted feed (X, LinkedIn, Instagram feed), the story has to read from the pictures and the burned-in words alone. Test it muted at phone width. For Reels and Shorts, the first 1–2 s decide whether people stay, and a loop that joins cleanly earns repeat views.

## What to save besides the movie

- **The caption.** It's in `source.json`. The post's copy voice (hook line, line breaks, emoji, hashtags) is part of the style.
- **The numbers.** Views and likes, when the platform shares them. They show whether the style is working, but say nothing about why.
- **The date.** Platform styles date quickly. Something from three years ago may feel old now.
