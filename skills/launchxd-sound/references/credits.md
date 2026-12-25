# Sources and licences

Everything in this skill was written for it. No code and no text was copied. These are the places its facts and numbers come from. Read in December 2026.

| Source | By | Licence | Used for |
| --- | --- | --- | --- |
| [LaunchXd sound design rules](https://github.com/rishabh21g/launchxd/blob/main/skills/launchxd/references/sound-design.md), and the talking-head and Studio skills | rishabh21g | MIT | the house rules, the levels for launch films and talking heads, the voice chain of `clean: light` |
| [FFmpeg](https://ffmpeg.org/ffmpeg-filters.html) 9.0, its filters' own help | the FFmpeg developers | LGPL 2.1+ / GPL 2+ | called as a program: decoding, `highpass`, `acompressor`, `afftdn`, `alimiter`, encoding. The tests compare the meter with its `ebur128` |
| [ITU-R BS.1770](https://www.itu.int/rec/R-REC-BS.1770) | ITU | a published standard, not an open licence | the method and filter constants of the loudness meter, implemented from the method |
| [EBU R 128 s2](https://tech.ebu.ch/docs/r/r128s2.pdf) and [Tech 3343](https://tech.ebu.ch/docs/tech/tech3343.pdf), November 2023 | EBU | published documents, not an open licence | the numbers for broadcast and streaming |
| [Understanding WCAG 1.4.7](https://www.w3.org/WAI/WCAG21/Understanding/low-or-no-background-audio.html) | W3C | W3C Software and Document License | background at least 20 dB under speech |
| [Loudness normalization](https://support.spotify.com/us/artists/article/loudness-normalization/) | Spotify | public help page | its target and peaks |
| [Audio requirements](https://podcasters.apple.com/support/893-audio-requirements) | Apple | public help page | its target and peaks |

Numbers are facts and are cited, not copied. Pages change: open them again before a delivery that depends on one.

**Read and not used:** [goose-skills mix-master](https://github.com/gooseworks-ai/goose-skills) (MIT) and [claude-video](https://github.com/AgriciDaniel/claude-video) (MIT) mix with fixed gains or a compressor keyed by the voice. This skill measures the distance instead. *Moving Pictures* by Russell Sharman is CC BY-NC-SA, so nothing was taken from it.

**Sounds and music** are never part of this skill. Each one a film uses has its own record: `public/sfx/sfx.json` and `public/music/music.json` in a kit film, `assets/sources.json` with `launchxd-assets`.
