# Sound cue vocabulary (60 fps)

Sections list `SOUND_CUES = [(frame, name, note), ...]` with an optional 4th dict `{"db": offset, "pan": -1..1}`. `frame` is where the visual event **peaks**. Every take is synthesized deterministically in `src/mix.py` (`synth()`). Tonal cues use F# minor pentatonic / A major (the score's key).

| name | sound | aligned on |
|---|---|---|
| `form` | Dots condense: ~18 glassy pentatonic grains converge in time, pitch and pan onto a soft A5+E6 "lock" (0.3 s lead) | **the lock**: the frame the result resolves |
| `dissolve` | A result breaks to dots: a soft release tick, then grains scatter outward and thin, with a dusty hiss (~0.4 s) | attack |
| `type` | One soft laptop key (6 variants) | attack |
| `click` | Crisp button press with a faint release | attack |
| `whoosh` | Three noise bands peaking in turn, panned across (0.9 s) | peak (fastest frame) |
| `snap` | A card or row lands: tight transient, short knock and a C#6/E6/F#6 ping | attack |
| `tab` | Tab switch: dry low clack with a B5/C#6 blip | attack |
| `pop` | Soft UI pop that settles onto C#5/E5/A4 | attack |
| `bloom` | Soft shimmer: A add6/9 voicing, 25 ms attack, ~2 s decay, air | attack |
| `impact` | THE DROP sub layer: A1 boom, punch, transient, dark tail | attack |
| `riser` | 3.5 s noise sweep plus F# minor saw stack rising an octave, gated 16ths → 32nds | end |
| `inhale` | Reversed breath and F#2/C#3 swell, very quiet | end (stops 4 ms before) |

**Owned by the score:** the mixer always places `riser` (ending f930), `inhale` (ending f960) and `impact` (f960). A section cue with one of these names inside f690–936, f900–962 or f958–962 merges into the score's cue. **Op ticks** come from `common.SCHEDULE`, so sections don't list them. The mixer places one tick per op start: a Shepard-style tick whose pitch class climbs one F# minor-pentatonic step per op, under a spectral window that rises from 950 Hz to 2.6 kHz. The decay shortens with the spacing (45 → 12 ms). At ⅛ beat (62.5 ms) each tick falls 30–40 dB before the next one.

Keep it musical: leave some actions silent and avoid more than 3 section cues in one beat (30 frames). The mixer prints a note where that happens.
