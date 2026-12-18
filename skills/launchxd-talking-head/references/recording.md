# Recording a talking head

Use this when there's no footage yet. A good recording makes the edit fast. A bad one can't be saved by animation, and sound matters more than picture.

## Before the shoot

1. **Script.** Write `SCRIPT.md` from [story.md](story.md), one sentence per line, with cues as `# …` lines.
2. **Teleprompter.** Open `assets/prompter.html` on a laptop or tablet placed directly under or beside the lens, or behind beam-splitter glass using its mirror option. Set the speed near 150–160 words a minute. The edit will tighten it.
3. **Rehearse aloud twice.** Rewrite any line that trips. A line that is hard to say is hard to hear.

## Picture

- **Camera.** Use 4K if the camera allows it, to leave room for punch-ins. Use 25 or 30 fps, with the shutter at twice the frame rate (1/50, 1/60). Lock exposure, focus and white balance. Phones: use the main (1×) lens at eye height, with Cinematic mode off and HDR video off. Phones record variable frame rate. Convert to constant first (`ffmpeg -i in.mov -vf fps=30 -c:v libx264 -crf 14 -c:a copy cfr.mp4`).
- **Framing.** Chest up, with the eyes on the top third. Put the face at about 0.55–0.6 of the width, leaving the other side open for words and cards. Leave a little space above the head, since punch-ins crop it. Sit 1.5–2 m in front of the background so it falls soft.
- **Second angle (optional).** A second camera or phone about 45° to the side and a little tighter, rolling for the whole take. Clap once on camera at the start so `sync.py` locks the two.
- **Light.** One large soft light (a window or softbox) about 45° to the side and slightly above the eyes, plus something warm and practical in the background (a lamp, a shelf light). Avoid overhead light, which shadows the eyes, and a bright window behind the head.
- **Look.** Wear a solid colour, with no fine stripes and no big logos unless it's the product's own. Tidy the background, which is in every frame.

## Sound

- **A microphone close to the mouth:** a lavalier clipped 20 cm below the chin, or a shotgun just out of frame above. Never rely on the camera's built-in microphone at 2 m.
- **A quiet, soft room.** Use a room with rugs, curtains and a sofa, and turn off fans, air conditioning and the fridge.
- Record 10 s of **room tone** (silence) before the first line.
- Keep levels peaking around −12 dBFS, never clipping.

## Delivery

- Look into the lens as if it were one person. Speak about 10% bigger than feels natural, because the camera flattens energy.
- **One sentence, a beat of silence, the next sentence.** The silence gives the cut a clean edge.
- **After a slip, pause and say the whole sentence again** from its first word. `cut.py` keeps the later of two takes that start alike, so you don't need to stop the recording.
- Do two or three full passes. The best sentence may come from any of them, and `cut.py --only` / `--drop` picks it.
- Smile on the first line and the last.

## Without a camera

- **Voice only.** Record the script with the same sound advice. Transcribe and cut it (`cut.py` accepts an audio file). Then build the film from cutaways, with a portrait still as the `A` angle for the on-camera beats (a still gets the same punch-ins, inset and freeze).
- **Synthetic voice.** Use this only when the brief allows it, and say so in the credits. LaunchXd Studio's `voice.py` makes a timed read.
- **An avatar clip** from a service the user chooses is just footage. Use it only with the depicted person's consent, and label it. This skill never generates a real person's likeness.

## Handoff to the edit

Put the takes in `footage/`, named `front.mp4` and `side.mp4`. If either camera recorded separate sound, keep it as `footage/voice.wav` and set it as `audio.voice` once it's synced. Then run step 1 of the skill: `transcribe.py`.
