# The mix

## Order

Voice, then the room, then music, then effects, then the whole. Every step is judged against the voice. When two things fight, take one out before reaching for a filter.

## The cue sheet

Plain JSON. Paths count from the sheet's own folder. Times are film seconds.

| Field | Meaning |
| --- | --- |
| `kind` | `launch`, `talking-head`, `tutorial`, `vlog`, `cinematic`. Sets the defaults below |
| `video`, `out` | the picture and the new file. Without a picture: `seconds`, and an `out` that ends in `.wav` |
| `loudness`, `true_peak` | when the destination asks for its own numbers |
| `words` | word times in film seconds (`cut.json` of the talking-head skill). Without it speech is found by its level |
| `silence` | `[[12.5, 14]]`: silences that are meant, for the check |
| `voice[]` | `file`, `at`, `from`, `to`, `db` (a small lift or cut), `clean`: `none`, `light`, `noisy` |
| `music[]` | `file`, `at`, `until`, `from`, `under` and `open` (LU under the voice while it speaks, and when it does not), `db`, `fade_in`, `fade_out`, `breaths` (seconds the music stops just before), `breath` (how long, 0.33) |
| `effects[]` | `file`, `at` (the moment of contact), `over` (dB above the bed, 6) or `peak` (dBFS), `hit_ms` (the attack inside the file; measured when left out), `length`, `pan`, `why` |
| `room[]` | `file`, `at`, `until`, `from`, `under` (26). Repeats itself by crossfades |

The film's own sound is in the new file only when the sheet names it: give the video itself as a `voice` or `room`.

**For a kit film** the sheet is only a way to work out levels, so run `--kit` and write nothing. Name the footage file as the `voice`, one row for each stretch of `CUT` with its `from`, `to` and `at`, and give `seconds`. Do not use a render that already has music in it: the music would count as voice. A stretch that plays at another speed is left out. The kit's `<Music>` holds one level, so the rise in pauses is lost unless you write it by hand.

## Voice

Repair at the source first. A second take beats every filter.

| Problem | Do | Do not |
| --- | --- | --- |
| rumble, handling, traffic | `clean: light` cuts below 75 Hz and evens the level gently | cut above 100 Hz: the chest goes with it |
| steady hiss or fan | `clean: noisy` takes about 10 dB off | aim for silence: the voice turns to water |
| echo | record closer. A bed of room tone hides a little | gate it: every word ends in a hole |
| hum at 50 or 60 Hz | a narrow cut there and at its multiples (FFmpeg `bandreject`) | a wide cut |
| sharp "s" | FFmpeg `deesser`, lightly, on the voice alone | on the whole mix |
| clipped | another take. FFmpeg `adeclip` softens a few places | turn it down and call it mended |
| takes at different levels | one `voice` row per take: each is brought to the same loudness | ride it with a hard compressor |
| on one side only | make it mono first: `pan=mono\|c0=c0` | leave it |

FFmpeg's noise filter hands sound back late (about 25 ms at 48 kHz here). `mix.py` measures that and takes it out. If you run `afftdn` by hand, do the same, or the lips slip.

## Music under speech

`mix.py` does not use a compressor that reacts to the voice. It knows where the words are, so the music is already down when the first one comes (0.35 s before), stays down through short pauses, and rises over 0.9 s in long ones. Music that pumps between words is how an automatic mix gives itself away.

The distance is measured in LU, on loudness while the voice speaks, not on peaks. The default is the middle of the range for the kind. 8-12 is for a launch film whose music is part of the message; 16-22 is for a person who has to be understood; 20 and more is what the web accessibility guidance asks for speech over a background. If the audience is older, not native, or on phones, go to the far end.

A distance is an average. A track with a loud middle needs `until`, a second row, or another track.

## Effects

`over` compares the effect's loudest 10 ms with the 0.4 s of bed before it. 3 to 9 dB is heard without being noticed. Over 14 is a fault. With no bed there is nothing to compare: set `peak`, and have someone listen. The attack lands on `at`, wherever it sits in the file. For what to choose in a launch film: `sound-design.md` in the `launchxd` skill.

## Loudness

| Kind | Target | Passes |
| --- | --- | --- |
| launch | -16 LUFS | -22 to -13.5: quiet premium mixes are a choice |
| talking-head, tutorial, vlog | -14 LUFS | -17 to -13 |
| cinematic | -18 LUFS | -24 to -14: keep the difference between quiet and loud |

True peak: at or under -1 dBTP, measured after the last encode. The kit's own export aims at -16 LUFS and -1.5 dBTP. That is right for it: leave it.

What the destinations say in public:

- **Spotify:** -14 LUFS, true peak under -1 dBTP, and under -2 when the master is louder than that.
- **Apple Podcasts:** about -16 LKFS, give or take 1, true peak at or under -1 dB.
- **European broadcast (EBU R 128):** -23 LUFS, at most -1 dBTP. For streaming without loudness metadata, -20 to -16 LUFS. A broadcaster's own delivery sheet always wins.
- **YouTube, Instagram, TikTok, X, LinkedIn:** no official number was found. -14 is common practice, not a rule. Say so when asked.

Louder is not better: a service that levels its videos turns a crushed mix down, and the crushing stays. Get to the target with one gain for the whole film. If the limiter has to take more than about 6 dB, something in the mix peaks too high, or the target is wrong.

## What the check can and cannot see

| It measures | It cannot know |
| --- | --- |
| integrated loudness and true peak, by ITU-R BS.1770 | whether the film feels loud or tiring |
| flat tops, at any level | clipping that a lossy encode has rounded off |
| voice against music from the stems | whether a melody distracts |
| the same from the mix, by its pauses: a careful guess | anything when there is no pause |
| dead silence inside the film | whether a quiet moment is beautiful |
| a jump in the wave at the joins it is given | a join that jumps in pitch, room or breath |
| a cut-off ending, a dead side, sides that cancel | whether the ending satisfies |
