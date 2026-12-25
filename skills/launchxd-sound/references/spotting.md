# Spotting: deciding what gets a sound

Spotting is watching a film with one question: what should be heard here, and why? Do it before looking for any sound. A folder of nice effects always finds places to go.

## The three passes

1. **Watch it silent, at speed.** Write down only what you missed hearing. Those few moments are the real list.
2. **Run `spot.py` and go through its rows.** It finds what the first pass skipped: cuts, movements that start, still stretches, gaps in speech, joins. Look at the frame before deciding. The script knows that the picture changed. It does not know that a door closed.
3. **Cut the list in half.** Read the `why` of each row. Drop those that repeat another, decorate a movement, or only say "something moved".

## One row

| Field | Good | Bad |
| --- | --- | --- |
| `at` | the frame of contact: the press, the landing, the last letter | the start of the move |
| `sound` | what the object would make: paper, cloth, a key, a dry tap | a feeling: "impact", "magic" |
| `why` | "the price card lands" | "adds energy" |

If two rows fall within a quarter of a second, keep the one the viewer looks at.

## What usually stays silent

- Most cuts. A sound on every cut turns the edit into a list.
- A glide, a drift, a zoom, a fade, a colour change, a hover.
- Every member of a series after the first few.
- Anything under a word that matters. Move the effect into the gap before or after it, or drop it.
- The moment after the biggest moment. The ear needs the space.

## Silence is a choice, so mark it

A stop before the main hit is one of the strongest sounds there is. Use it once. Put it in the cue sheet (`breaths`, or `silence` for the check) so that nobody repairs it later. Silence that nobody chose sounds like a fault: the room vanishes between two sentences and the viewer checks their phone. Keep **room tone**, the sound of the place with nobody speaking, running under every pause of a recorded film. Half a minute of it from the same place, or a clean second between two words, is enough for `room` in the cue sheet.

## By kind of film

- **Launch.** `sound-design.md` of the `launchxd` skill has the palette, the placement table and the hard rules. Follow them.
- **Talking head.** The voice is the event. Sound a card or a number at most every few seconds. Let the sound of the next picture start a few frames early, or the last word run on over the cutaway. A cut in the picture and a cut in the sound need not fall together, and are smoother when they do not.
- **Tutorial.** Real clicks and keys help the viewer follow, so keep them where the press is the lesson. Drop them in fast-forward. No effect for a caption.
- **Vlog.** List what the place gives first: steps, wind, a kettle, a train. Footsteps, doors and bells are right here when they are on screen. The launch rules ban them because an interface does not have feet.
- **Cinematic.** Build from the back: the place, then things that move, then one close detail, then music. Long, ringing and low sounds are allowed when something in the scene makes them. A stock boom or riser is still the first thing that sounds cheap.

## Times in a kit film

`spot.py` gives film seconds and film frames. `<Cues>` wants film frames, so they go in as they are. Titles, zooms and layers of a film that has a `cut.ts` count in **source** seconds: `filmFrame(CUT, second, fps)` and `sourceSecond(CUT, frame, fps)` go between them (`references/footage.md` of the `launchxd` skill). Tie an effect that belongs to a layer to that layer's own `from`, through `filmFrame`. It then moves with the cut.
