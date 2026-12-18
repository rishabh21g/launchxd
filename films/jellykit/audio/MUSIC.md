# Jellykit film: music

Score: **"Be Happy" by Michael Ramir C.** (Mixkit, genre Synthpop), edited to 30.000 s. `src/mix.py` builds it as `audio/score-30.wav` (48 kHz stereo, float).
Everything below comes from measurement. **Nobody has listened to it yet.** Before you lock, listen to `work/premix.wav`, the stems in `work/audio-stems/` and the candidate comparison in `work/music-audition/`.

## Licence and credit
- Mixkit Stock Music Free License, https://mixkit.co/license/#musicFree. The full text is at https://mixkit.co/license/modal/musicFree/ (I read it on 2026-12-18). Mixkit's JSON-LD for the track gives the same licence URL. The licence allows commercial and non-commercial use, and lets you download, copy, modify, distribute and publicly perform the music on any web or social platform, including internet video-on-demand and advertisements. It does **not** allow CDs/DVDs, video games, TV or radio broadcast, remixing into a music-only track, claiming the music as your own, or registering it with a rights-management service (no Content ID). No credit is required. Recheck the terms before any broadcast or game use.
- Voluntary credit: `Music: "Be Happy" by Michael Ramir C. (Mixkit), edited.`
- File: `assets/music/be-happy-942.mp3`, from https://assets.mixkit.co/music/942/942.mp3 (listed on https://mixkit.co/free-stock-music/synthpop/). sha256 `cbeb8b43db0bdbbba332bb362cb0b1454bddc77e75928a010c94f404b4d04b72`, 3,091,270 bytes, 96.54 s, 44.1 kHz, 256 kbps. It is recorded in `assets/sources.json` and `audio/library.json` (`sound.py verify music` passes).

## Why this track
I screened 46 candidates for tempo: 45 Mixkit tracks (funk, disco, pop, house, EDM, synthpop, electronic, chiptune, "playful", "quirky" and "humorous" pages) plus the kit shortlist. `sound.py suggest` returned no 120 BPM candidate with a usable structure: its playful options were CC BY funk at unknown or wrong tempos. 13 tracks measured 120 BPM (±1.7 %). For each of those I measured per-bar loudness in five bands, looking for a sparse start, a breakdown, a drop and a real ending. I then built a comparable 30 s edit of the four best and made level-matched auditions with `st.audition` (`work/music-audition/compare-drop.wav` holds film 16–30 s of each edit, `compare-open.wav` holds film 0–10 s; the order is Be Happy, Dirty Thinkin', Year 2001, Gummies).

- **Be Happy (chosen).** It runs at 120.008 BPM (a kick-onset fit over the whole track gives 0.499968 s/beat, median residual 2.5 ms, drift < 0.4 ms across the edit), so it needs no stretch. It is the only candidate with every piece the film needs. It has a layered intro: bass and drums first, highs entering at source bar 7, mids at bars 9 and 11. A full section at bars 29–32 leads into a **breakdown at bars 33–36 with the kick out** (bass −24 dB vs −15 dB). Bars 35–36 carry the track's own riser (highs climbing 13 dB). **The drop at bar 37 (source 72.0 s)** brings the kick back (+8 dB of sub). The ending is **a final note at source 88.0 s** (A bass under a C/E chord) that decays about 20 dB in 1 s and 30 dB in 2 s. Mixkit tags it EDM / Positive / Futuristic and lists it under Synthpop.
- **Runner-up: "Year 2001" (Michael Ramir C., Mixkit, Funk / Funk Rock / Positive, 120.000 BPM).** It has the most natural build of the set: the opening bars have no bass at all, and layers step up at bars 3, 5, 13 and 17. It also has the best ending, a last hit with a 4 s ring-out. It lost because it has **no breakdown and no drop**. At f1560 the groove would simply carry on, so the gap and the big hit would rest on the effects alone. Its master also peaks at +0.2 dBTP.
- "Gummies" (Michael Ramir C., Synthpop / Humorous) has the right name and mood, but it is flat. Bass and kick play at the same level from bar 1 to the end, and the only change is a melody entering at bar 9, so there is no build and no drop. "Dirty Thinkin'" (Funk) has a breakdown into a drop at 70.0 s, but its sub only returns +10 dB from a weaker floor, and it ends by stopping dead after a loud bar. "Funkee Monkeee", "Sounds Good", "Life is a Dream", "Turn This Up a Little Louder!" and "Happy Times" had no usable breakdown and drop, or no real ending. Everything else was the wrong tempo (85–176 BPM) or a different genre.

**Key:** A minor / C major. The chroma is C E B A G with an A-rooted bass. The breakdown sits on C, and the final note is an A bass under C. Every tonal effect uses A minor pentatonic (A C D E G), and the impact sub is on A1.

## Edit map (film ← source)
`EDITS = [(0, 0.0025), (960, 55.9989), (1320, 67.9981), (1680, 87.9968)]` uses `st.music_cut`: each cut is a 28 ms sin² crossfade that ends on the new downbeat, and every cut lands on a beat of the source grid.

| Film | Source | What |
|---|---|---|
| 0.000 s (f0) | 0.0025 s (beat 0) | Intro, bars 1–8: bass + drums, highs in at film 12.0 s (f720). Gentle ride: −1.5 dB at f0, −0.75 dB at f480, 0 dB at f960, under the busy OPEN section. |
| **16.000 s (f960)** | 55.9989 s (beat 112, bar 29) | **Cut 1** into the fullest section, as LOCAL starts: +3.4 LU over bars 7–8. Max sample step at the cut is 0.273, inside the range of the natural downbeats before it (0.148–0.371). |
| **22.000 s (f1320)** | 67.9981 s (beat 136, bar 35) | **Cut 2** into the second half of the breakdown. The kick drops out and the track's own riser climbs under the "4,000,000+" field and the rush. Max step 0.057 (natural 0.31–0.42). |
| 24.0–25.5 s (f1410–1530) | | Synth `riser` sweetener on top (A minor saw stack + noise, 16ths → 32nds), cut dead into the gap. |
| **25.500–25.990 s (f1530–1559)** | (71.50–71.99) | **The gap.** A 12 ms cos² takes the music down to −60 dB. The `inhale` (a reversed breath with an A2/E3 swell) fills it quietly. A 2 ms cos² brings the music back just as the drop's leading click starts (source 71.989 s → film 25.991 s). An earlier or slower return would let the breakdown synth in first as a false attack. |
| **26.000 s (f1560)** | **71.998 s (beat 144)** | **THE DROP**, with no cut (continuous from cut 2). The edit puts source 71.9981 s on 26.000 s, against a grid value of 71.9978 s (0.3 ms error). The kick-onset fit also has 2.5 ms median residual. Measured in the premix: the >2 kHz leading click's steepest rise is at **−8.6 ms** and the <150 Hz kick's steepest rise at **+2.9 ms**. In the music-only score, the steepest rise is the gap return at −12/−11 ms, 1–2 ms before the click. The `impact` (A1 sub + jelly slap) is attack-aligned to 26.000 s, and the bed dips 4 dB under it for 0.3 s. |
| **28.000 s (f1680)** | 87.9968 s (beat 176) | **Cut 3**, from drop bar 1 to the track's own **final note**. Click −8.6 ms, kick −1.7 ms; max step 0.152 (natural 0.26–0.36). |
| 29.0 → 29.8 s | 89.0 → 89.8 | cos² fade of the note's natural decay. Digital silence follows from 29.797 s. All effects are cut by 29.85 s. |

## Levels (`.venv/bin/python src/mix.py --check`, with the section cues as of this writing)
- Score alone, per section (LUFS, ungated): bars 1–2 −19.4, 3–4 −19.2, 5–6 −18.8, 7–8 −17.3, 9–11 −13.9, 12–13a −15.3, gap −28.8, drop bar −13.2, final note −18.5, fade −27.9. Sample peak −1.4 dBFS.
- Premix (music + 110 cues, normalized): −16.2, −16.3, −15.7, −14.6, −12.0, −12.9, gap −25.5, drop bar −11.3, final note −16.3, fade −25.7.
- The limiter on the summed mix (2 ms look-ahead, 50 ms release, 4× oversampled detection, ceiling = loudness + 12 dB) takes off at most **2.7 dB** (at 18.07 s, on the chorus kicks; the hottest part of the source, with no effect cue there). It is above 1 dB for 0.65 s in total and never above 3 dB. The loudness target stays at −14.0 LUFS (linear loudnorm).
- **Premix WAV** (`work/premix.wav`): **−13.9 LUFS integrated, −2.0 dBTP**, LRA 4.4 LU.
- **Test master** (`work/audio-mixtest.mp4`, black 30 s picture, AAC 48 kHz 315 kbps): **−13.9 LUFS integrated, −1.9 dBTP**, LRA 4.4 LU, 30.000 s.
- Stems at master gain: music −14.4 LUFS, effects −23.0 LUFS.
- The effects bus ducks by up to 4 dB where the section-cue onset rate passes 6/s. The peak is 15/s at the cell-division run, f510–578, and the duck is active for about 4 s in total.

## Not verified by ear
- The track's character. Its tags say EDM / Positive / Futuristic, a four-on-the-floor synthpop, not the plucky funk the brief imagined. Year 2001 or Gummies may suit the jelly better by ear, at the cost of structure.
- Cut 1 (f960) jumps from the intro straight into the source's biggest section, a +3.4 LU lift. It is meant as a lift into LOCAL but may feel abrupt. If so, try source bar 9 (16.0025 s, the natural continuation) at f960.
- The 2 ms gap return coincides with the drop's click and may add a tiny tick of its own.
- Whether 2 s of drop groove before the final note (f1560–1680) feels long enough.
