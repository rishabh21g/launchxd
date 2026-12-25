# Music to the cut

## Choose

Say in one sentence what the music should do: carry the film, hold a mood under a voice, or mark one turn. Then choose by these, in order:

1. **Room for the voice.** Under speech, take a track without a lead melody, without singing, and without a busy middle. A tune in the same range as the voice is still in the way at a low level.
2. **The film's world.** Tempo, instruments and age should fit the subject. Do not reuse the track of the last film.
3. **A shape.** It needs a quiet part, a lift and a real ending. A loop that never changes makes a film feel longer.
4. **The licence.** Commercial use, use in a film and edits all allowed, and the credit line written down. A platform's own library often covers that platform only.

Get two candidates. For a kit film: `sfx.mjs shortlist --mood "..."`, then `sfx.mjs analyze <file>`. For any film: `launchxd-assets`, then Studio's `rhythm.py` for the tempo and `listen.py --compare` so that a person can hear both on the picture at the same loudness.

## Fit

- **Start where it is already going.** Many tracks take their time to begin. Set `from` to the bar before it gets good.
- **Work back from the turn.** Take the second of the track's lift, take away the film's second of the turn, and that is `from`. If it comes out below 0, start the music later with `at`.
- **The lift and the turn land together**, on the first beat of a bar. Move the music, or a cut that nobody will miss. Never stretch a voice.
- **Not every cut on the beat.** Two or three cuts that hit are felt. All of them is a slideshow.
- **Enter with a reason.** After the first sentence often beats the first frame.

## Edit it shorter

Cut on the first beat of a bar and join it to the first beat of another bar in the same part of the tune. Overlap by 20 to 60 ms on a drum hit, or by a beat or more on held notes. In the cue sheet that is two `music` rows of the same file: the first with `until` and a short `fade_out`, the second with `at`, `from` and an equal `fade_in`. Move the join until it disappears. That needs an ear: ask for one, or say that it was not heard.

## End it

Choose one and mean it:

- the track's own last note, placed so that it rings under the end card,
- a fade of 1.5 to 3 s that is over before the last frame,
- a stop on a beat, followed by silence.

A film that ends on a cut-off note sounds broken. `check.py` finds that.

## By kind of film

- **Launch:** music from the first idea to the end, one change at the turn, nothing else on the ending.
- **Talking head:** under the voice all the way, or only at the opening, one cutaway and the end. The second is often better.
- **Tutorial:** opening and end. Under the steps, none, or something so plain that it can be forgotten. Long work deserves quiet.
- **Vlog:** by scene. Let it stop when the place has something to say. A new place earns new music or none.
- **Cinematic:** late in, early out. Let a scene play dry first.
