# Context.dev film: music

Score: **"Let's Move" by Michael Ramir C.** (Mixkit), edited to 20.000 s. `src/mix.py` builds it as `audio/score-20.wav` (48 kHz stereo, float).
Everything below comes from measurement. **Nobody has listened to it yet.** Listen to `work/premix.wav` or to the stems in `work/audio-stems/` before you lock.

## Licence and credit
- Mixkit Stock Music Free License, https://mixkit.co/license/#musicFree (Mixkit's JSON-LD for the track on https://mixkit.co/free-stock-music/tag/edm/). Commercial web, social and ad use is allowed and no credit is required. Never redistribute the file or register it with Content ID. The licence text loads in a JS modal, so read it once by hand before release.
- Voluntary credit: `Music: "Let's Move" by Michael Ramir C. (Mixkit), edited.`
- File: `assets/music/lets-move-836.mp3` from https://assets.mixkit.co/music/836/836.mp3, sha256 c57f2d65…d7da, recorded by hand in `assets/sources.json`. `fetch.py` has no key for the Mixkit licence, so `fetch.py check` lists this entry under "licence". That is a gap in the script's table, not a refusal.

## Why this track
I screened 41 candidates (Mixkit house/techno/EDM tags, the kit shortlist and incompetech) for tempo, intro sparsity, build, drop contrast and ending. "Let's Move" runs at exactly 120 BPM (a kick-grid fit gives 0.499996 s/beat), so it needs no time-stretch. It has an **8-bar intro (0–16 s) that builds bar by bar**: RMS per bar is −35.6, −35.6, −28.5, −27.3, −28.9, −28.6, −25.5, −25.0 dBFS, with highs entering at bar 5 and a noise riser plus roll in bars 7–8. The drop lands at 16.03 s, and the track has a clean final hit at 96.03 s followed by a ~3 s decay. The runner-up was "Electro Dreams" (Arulo, Mixkit, also 120 BPM with a drop at 16.02 s). It lost because its intro is flat and gets *quieter* bar by bar (−27.6 → −31.0 dBFS), so it has no ramp. The other candidates were the wrong tempo (115–132 BPM), static grooves, or had no build.

Key: the intro pads are F#6, C#5 and E4 (F# minor / A major). The drop's bass is a swept A-rooted 808 (54–86 Hz) and the final hit sits on A. All tonal effects use F# minor pentatonic (F# A B C# E), and the impact sub is on A1.

## Edit map (film ← source)
| Film | Source | What |
|---|---|---|
| 0.000 s (f0) | 0.0298 s | Beat k=0 of the source grid, with no stretch. The intro is ridden up +9 dB (bars 1–2), +6.5…7.5 dB (bars 3–7) and +8.5 dB (bar 8), because the source intro sits ~25 dB under its drop. |
| 15.500–15.998 s (f930–960) | (15.53–16.03) | **The gap.** A 12 ms cos² takes the music down to −60 dB, and an 8 ms cos² brings it back before the drop's attack. The synth riser stops at the same instant, and the `inhale` fills the gap quietly. |
| **16.000 s (f960)** | **16.0298 s** | **The drop**, with no cut. Measured in the score: >2 kHz peak at **16.0001 s (+0.1 ms)** and full-band 10 % rise at 15.9992 s (−0.8 ms). |
| 18.000 s (f1080) | 96.0298 s | The one cut, a 28 ms sin² crossfade (`st.music_cut`) ending on the downbeat. It goes from drop bar 2 to the track's own **final hit**. The kick's steepest rise is +2 ms, and the max sample step at the cut is 0.107, the same as natural downbeats, so there is no click. |
| 19.0 → 19.7 s | 97.03 → 97.73 | cos² fade of the natural decay. Digital silence follows from 19.700 s. |

## Levels (`src/mix.py --check`)
- Premix bars 1–8: −19.0, −19.4, −17.2, −15.8, −16.4, −15.9, −15.2, −14.5 LUFS (ungated, normalized). Gap: −27. Drop bar: −10.9. Hit and decay: −14.4.
- The source is a hot master: its true peak reaches +2 dBTP once the bed is normalized. A deterministic look-ahead limiter on the summed mix (2 ms look-ahead, 50 ms release, 4× oversampled detection) takes off at most **6.0 dB**, on the drop kicks (more than 3 dB for 0.25 s in total, more than 1 dB for 1.6 s). Reaching −14.0 linear would take more than 7 dB, so the mixer lowers the target and says so.
- **Master** (`work/audio-mixtest.mp4`, test picture, AAC 320k): **−14.8 LUFS integrated, −1.3 dBTP**, LRA 7.2 LU, 20.000 s. Premix WAV: −14.7 LUFS, −1.9 dBTP.
- The bed dips 1–2 dB under the dense ticks (10.0–15.5 s) and 4 dB under the drop's sub layer.

## Not verified by ear
- The track's character. It is tagged EDM, and its drop is a dark, sidechain-pumped bass with no hi-hats. It may read more "EDM" than "tech house".
- The limiter's 6 dB on the drop kicks, and the fader ride raising the intro's transient plucks (the limiter takes up to 3 dB off them in bars 3–8).
- Whether the cut at f1080 from drop bar 2 to the final hit sounds natural. Both are A-rooted downbeats.
- How the gap feels: a one-beat drop-out against the source's continuous roll.
