# Sound cue vocabulary (60 fps)

Sections list `SOUND_CUES = [(frame, name, note), ...]` with an optional 4th dict `{"db": offset, "pan": -1..1}`. `frame` may be fractional. Put it where the visual event **peaks** (the contact, the snap, the fastest frame). The few cues aligned on something else are marked below. Every take is synthesized deterministically in `src/mix.py` (`synth()`) and written to `audio/fx/`. Tonal cues are in A minor pentatonic (A C D E G), the score's key, so they sit inside the music. Repeats cycle through several takes (round robin) with a small deterministic level and pan spread.

"Attack" means the take's first sample above −20 dB of its peak lands on the cue frame: each take has a 5 ms silent pre-roll that ends at the hit. Times below are relative to the cue frame and were measured on the rendered takes.

| name | character | takes | aligned on | where the energy sits |
|---|---|---|---|---|
| `land` | A jelly tile lands: a soft wet thump. A low sine falls onto its note (G2–E3) with a short dark splat and a little wet bloop that bends up just after contact | 6 | attack | peak +1…19 ms, gone (−40 dB) by +0.35–0.42 s |
| `wobble` | The rubbery boing tail: a formant-coloured tone on A3/C4/D4/E4 with a ~6 Hz pitch and formant wobble (two lobes per 3 Hz squash) that damps out | 4 | attack (put it at the start of the wobble, usually 1–3 f after the `land`) | body +8 ms, wobble audible to ~+0.5 s, −40 dB at +0.7 s |
| `squish` | Compress, a long squeeze: a wet noise band sinks 1.7 kHz → 550 Hz with a ~21 Hz squelch, a tone sags a minor third, little bubbles squeeze out | 3 | **onset** (the frame the press starts) | rises over ~15 ms, **body peaks +135 ms**, ends ~+0.62 s |
| `merge` | A gloopy join: two tones a fourth/fifth apart glide into one note over a bubbling rising band, then a fat bloop and a soft thump, then a short wobble | 3 | **the join** (the frame the neck closes) | lead-in starts −150 ms, body +5…11 ms, tail to +0.55 s |
| `pop` | A bubble pop (A5/C6/D6/E6): a sine sweeping up onto its note in ~4 ms, plus its click | 4 | attack | peak +0.4…2 ms, gone by +0.13 s |
| `divide` | A cell splitting: a soft pentatonic pluck with a tiny downward "thwip". The takes climb A3 → D5, so a run of divisions walks up the scale | 8 | attack (each split) | body +6…8 ms, −40 dB by +0.5 s |
| `tick` | A counter tick: a tiny tuned glass dot (A6 → A7, climbing), 11 ms decay | 6 | attack | peak +1 ms, gone by +70 ms |
| `chip` | A chip lights: a tiny tonal click that settles up onto E5/G5/A5/C6/D6 | 5 | attack | peak +1…2 ms, gone by +0.13 s |
| `whoosh` | Three noise bands peaking in turn, panned across (0.9 s) | 3 | **peak** (the fastest frame) | starts −0.23…−0.26 s, peak 0, gone +0.2…0.25 s |
| `swipe` | A small fast move: two short bands (0.36 s) | 3 | **peak** | starts −0.1…−0.12 s, gone +0.1…0.12 s |
| `snap` | A lock, card or check lands: tight transient, short knock, a small rubbery thump and an E6/G6/A6 ping | 3 | attack | peak +0.2…0.8 ms, −40 dB by +0.17 s |
| `scribble` | A pen stroke, ~0.55 s: bright friction bumps at an irregular ~10 Hz stroke rate, the band moving as the pen turns, fibre crackle | 3 | **start of the stroke** | strokes run 0 → +0.55 s |
| `bounce` | The membrane bounce, a stretched rubber twang: a faint 120 ms creak of tension, then a fat formant "boinng" dropping onto A2/G2/C3 that wobbles out, over a soft thwump | 3 | **the fling** (full stretch / release) | creak from −120 ms (quiet), body +7…13 ms, wobble to ~+0.6 s, −40 dB at +0.9 s |
| `riser` | Section use: a 0.8 s A minor noise and saw swell, gated | 2 | **its end** (the frame it leads into) | starts −0.8 s, ends dead at 0 |
| `inhale` | Owned by the score (see below): a reversed breath with an A2/E3 swell | 1 | **its end** | −0.5 s → −4 ms |
| `impact` | Owned by the score: THE DROP. An A1 sub boom with a fast pitch drop, a big wet jelly slap, a transient and a dark tail | 2 | attack | transient +1 ms, sub body +45…53 ms, tail ~1.9 s |
| `bloom` | Soft shimmer: an A minor pentatonic voicing (A4 C5 E5 G5 D6 E6), 25 ms attack, beating partials, air, long room | 2 | attack | swells to +40…70 ms, ~2.3 s tail (cut by 29.85 s) |
| `type` | One soft, fast key | 6 | attack | peak +1 ms, gone by +50 ms |

**Owned by the score.** The mixer always places three cues of its own. The `riser` ends at f1530 and runs f1410–1530 on top of the track's own breakdown riser. The `inhale` covers the gap f1530–1560 and stops 4 ms before f1560. The `impact` sits on f1560. A section cue with one of those names inside f1290–1536, f1500–1562 or f1556–1564 merges into the score's cue. A `riser` anywhere else plays the short section riser, ending on its frame.

**Density.** Many cues fire in quick runs: cell divisions, counter ticks, verb flashes every 15 f. The mixer caps them in three ways.
1. Two cues of the same name closer than that name's minimum gap merge into the earlier one: 3 f for land, pop, divide, tick, chip and snap; 1.5 f for type; 5 f for swipe; 6 f for wobble; 10 f for squish, merge and bounce; 12 f for whoosh and scribble; 20 f for bloom.
2. No more than **two** section cues may start inside any 3-frame window. When a third would, the least important one is dropped, in this order: impact, bounce, land/snap/merge, pop/squish/whoosh/bloom/scribble, divide, chip/wobble/swipe, type, tick.
3. The whole effects bus ducks gently: 3 dB per doubling of the onset rate above 6 per second, at most 4 dB.

The mixer prints every merged, thinned and owned cue, so check `src/mix.py --check`. A counter can list a tick on every value change: the mixer keeps at most one every 3 frames. Leave some actions silent all the same.
