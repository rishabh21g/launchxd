# Edit grammar for a talking head

Three layers take turns: **the person**, **words and cards** in the open space beside them, and **cutaways** that take the whole frame while the voice goes on.

**The numbers are from one kind of film:** a fast founder announcement of 45 s ([story.md](story.md)). They are an example, not a target. Decide this film's own pace first, from the speaker, the viewer and the goal (LaunchXd's `references/editing.md`, when it is installed), and write it in `EDIT.md`. Where `EDIT.md` and a number here disagree, `EDIT.md` wins. A slow teacher should not be cut to a founder's speed, and a silence that means something is not a gap.

**These hold in every film:** never cut mid-word, never change what the speaker meant, one place to read at a time, nothing over a face, and every number, name and logo true to the voice.

## Pace

- **Change the picture when the thought changes.** In the reference that is every 1.5–3 s: a cut, a punch-in, a card, a word line or a cutaway. `compose.py --plan` flags a stretch over 4 s. That is a question, not a fault: keep it when `EDIT.md` says why.
- **Cut on the thought.** Change the picture where a sentence starts, or just before its stressed word. Never cut mid-word. Cut mid-sentence only when the picture has a reason to change there.
- **The voice's own rhythm.** The reference runs at 190–230 words a minute with 50–150 ms between sentences. Start from how this person speaks. Take out what is empty and keep the pauses that do work.
- **J and L cuts.** Over a cutaway the voice keeps going. A cutaway can start a word before the sentence it illustrates. The face can come back a word before the next personal line.

## The person

- **Framing.** Medium shot from chest up. Eyes on the top third. Face off-centre, around 0.55–0.6 or 0.4–0.45 of the width, which leaves open space on the far side for words and cards. Shoot the open side against a calm part of the background.
- **Two angles.** A frontal medium shot and a second shot about 45° off and tighter. Switch angles at a change of thought ("Because…", "That's why…"). With one camera, use **punch-ins**: hard cuts between zoom 1.0 and 1.12–1.25 on sentence starts. Upscaling 1080p footage softens past about 1.15. 4K footage allows 1.3.
- **Slow push.** 2–4% over a long on-camera sentence (`"push": 0.03`) keeps a held shot alive. Never zoom in and out on the same sentence.
- **Return to the face** for who, belief, the turn, gratitude and the ask. Those lines need a face to be believed.

## Words

Use one reading place at a time. `compose.py` hides captions while a words, name, chips-title, inset-title, cutaway or end layer is on screen.

- **Captions.** Bottom centre, at about 0.86 of the height. 1–4 words per phrase, laid out as a whole line and revealed word by word as spoken. Regular or medium weight, 44–48 px at 1080, white with a soft shadow, no box. Trailing punctuation is dropped. A phrase breaks at punctuation, at a pause and at a cut.
- **Side words.** A short phrase (1–6 words, at most two lines) in the open space at head height, 56–72 px, each word arriving on its syllable with a short rise and focus pull. Use it for the line that should stick, about once every 3–4 sentences, not for every sentence. An accent colour on one word at most.
- **Name.** Name and role at head height in the open space for the first 2–3 s. No box and no bar. The role is smaller and dimmed.

## Cards on the person

- **Inset.** The frame shrinks into a rounded card on the brand ground (in 0.5 s with an exponential ease) while the voice continues, then grows back or cuts. Use it for the company name, a headline number or a change of chapter. It keeps the human present while the world changes colour.
- **Counter.** A number rolls up and lands on the word that says it (`"word": "million"`). Fixed-width digits so it doesn't jitter. It sits on a dark glass plate, with the label landing with the number.
- **Chips.** Logos or names on glass pills that arrive one per spoken name ("led by General Catalyst, with Orange Collective and Robinhood"). Use a short title above them ("Led by") in place of a caption. Show real marks only, unaltered.
- **Logo lockup.** The product's mark and name beside the head on "that's why we built…".

## Cutaways

- **One idea per cutaway, 2–6 s.** Use the brand ground with one accent. Things enter on the word that names them.
- **Make abstract things concrete.** A list becomes three objects. A mechanism becomes a small diagram that moves. A problem becomes the broken state (a red ERROR, a slow spinner). The product appears as its real screen or a measured reconstruction.
- **Transform rather than fade.** Text resolves out of scrambled characters. Documents fan into an arc. Cards flip from fine to broken. Results stream out of the mark. Fade only a supporting element.
- **Keep the speaker present** when the cutaway runs long. A small card of them inside the graphic (`"speaker": {...}`) can take a place on a timeline as if it were one of the items.
- Built-in kinds are `title`, `list` and `media`. Write a `custom` scene for anything else. Placing a clip rendered by LaunchXd Studio or the Remotion kit as `media` is also fine.

## Transitions

- **Hard cut** by default, on a word boundary.
- **Whip** (8 frames at 30 fps): the outgoing picture slides out with horizontal motion blur and the next slides in. Use it to enter a cutaway with energy, at most 3–4 times in 45 s.
- **Inset** shrink and grow, 0.4–0.5 s.
- **Freeze** (0.6–1.2 s): hold one frame, tint it in the brand colour and push in 5%. It marks a turn ("…is really hard").
- **Flash** only on a single big reveal. **Fade** only into the end card.

## The end

The last line is on camera. Then comes the end card: the mark on the brand ground for 1.5–2.5 s, with the music alone and no sound effect. Add the URL or a single call to action under the mark only if the brief asks for one.

## Sound

- The voice sits around −16 LUFS before the master. The whole mix is −14 LUFS integrated, below −1 dBTP.
- Keep the music bed 16–22 dB under the voice and ducked by it. Let it rise a little in long cutaways and come up for the end.
- Use few effects: a soft tick as a chip lands, a low thump on the number landing, texture under a whip. Effects should be dry and quiet, and placed on their visual event.
- Remove breaths between sentences. Keep the breath before a big line if it sounds human.

## Checklist before the long render

1. Every long stretch `--plan` shows is there on purpose, with its reason in `EDIT.md`, and the opening gives this viewer a reason to stay.
2. Stills at every card landing: is the card beside the face, on its word, and readable at phone width?
3. Is there ever more than one place to read at once?
4. Does every number, name and logo match the voice and the facts?
5. A 6–10 s proof at half size across the hardest transition.
