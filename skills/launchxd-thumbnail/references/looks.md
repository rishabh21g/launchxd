# Looks

A thumbnail is the film's best scene, staged again for one glance. It takes its type, colours, objects and light from **this** video, so two videos never get the same thumbnail, and the first second of the video keeps what the picture promised.

It is rich because of a real thing that makes the argument, not because of effects.

## 1. Read the film's design

Write these down before you draw. In a film project they are in the code; for any other video, read them off the sheet of frames.

| What | Where | Goes into |
| --- | --- | --- |
| Type | `look.ts` (`titles`), the brand's files | the headline: the same family, heavier and tighter |
| Colours | `look.ts` (`colors`), the scenes' own constants | the ground and the one accent |
| Ground | the scenes' background: a grid, paper, a room, a photo | what is behind everything |
| Scenes | `graphics.tsx` and what it imports, `EDIT.md` | the object that makes the argument |
| Real things | `public/logos`, `public/icons`, `public/img`, `public/broll` | the pieces round it |

```sh
node scripts/frames.mjs sheet --film main --grid 6 --out work/film.png   # the whole film in one picture
```

Without a project, `launchxd-inspire`'s `dna.py` measures a video's palette, and the product's own site shows its type, colours and icons.

Then name the two or three moments that one would remember, each with its scene and its frame.

## 2. Find the object that makes the argument

Say the idea as a thing one can point at: a sent folder where every line failed, three covers in a row, six tools wired together, a calendar filled to day 60. A face with a sentence is the plain version: use it only when the video shows nothing.

A thing from the video comes first. If there is none, rebuild the real product's screen from its own type, colours and icons, or take a licensed photo or object ([materials.md](materials.md)). Names in it are invented and look so; a result, a number or a message is never shown as proof when it did not happen.

## 3. Stage it

| Look | Take it when | Back to front |
| --- | --- | --- |
| **The film's own ground** | the film draws its scenes on a ground | ground, a window from the film run off two edges, the headline above it, the person over its far side |
| **Their room** | someone speaks to the camera | the room dark and soft, the headline, real things to both sides, the person over all of it |
| **The object alone** | the film has strong covers, tiles, products | ground, headline, one or two objects as large as they go |
| **The photograph** | the footage itself is beautiful | the frame, graded, and a few words in its empty part |

Three ideas use at least two looks, and one of them has no face if the film has an object that can carry it.

**A scene of the film, stopped and enlarged**

```tsx
<Scene width={width} height={height} frame={97} focus={[0.36, 0.05]} at={[0.17, 0.285]} zoom={1.62}>
  <GmailMailboxes frame={97} length={119} moreAt={9} turnAt={1.5} failAt={3.33} />
</Scene>
<ThumbWords width={width} height={height} lines={['why cold emails *fail*']} x={0.04} y={0.045} size={0.2} font={fonts.inter} weight={760} tracking={-0.045} color="#111114" accent={LOOK.colors.accent} />
<Person width={width} height={height} src="thumbs/face-cut.png" source={[1920, 1080]} face={[0.557, 0.45]} at={[0.81, 0.56]} zoom={1.16} grade={{ contrast: 0.45, saturation: -0.12 }} />
```

`frame` is counted from the scene's first frame: choose the one where the thing has happened. A scene that takes `frame` as a value gets the same number twice. Its times can be moved, as `moreAt` is here, to leave out what the picture does not need.

**Their room, with real things in it**

`Shot` with `cut`, `room`, `depth={0.6}` and `dim={0.55}`. What stands in its children is behind the person: the headline, then `BrandTile`s, lines or cards. Give the things on both sides a small turn toward the person (a `perspective` with `rotateY` of 10 to 18 degrees) and one soft shadow each.

## What makes it rich

- **Four to six layers that overlap.** The person covers the end of a window; hair may reach a letter's foot, never hide a letter.
- **Two to four readable strings** in an interface, at least 0.035 of the height. Enlarge until the rest runs off the frame. Never shrink a whole window.
- **Real marks, large:** a tile is a fifth of the height. Six are many, twenty are noise.
- **One accent**, on one word of the headline and on what it speaks about in the picture, and nowhere else.
- **One light, one corner radius, one kind of shadow.**

## The person

- Skin stays that person's skin: a little contrast, a little less saturation, compared with the frame.
- A piece of a chair beside the head shows on a light ground. Take another frame.
- On a light ground, something from the film stands behind them, so that they do not float.

## The words

- The film's own family and weight, two to five words, 0.18 to 0.24 of the short side high.
- They have a strip of their own, a quarter of the height, with nothing behind it that can be read.
- They say what the object does not. If the object has words that say it all, there is no headline.

## Start again when

- you could put it on another video and nothing would be wrong
- it uses a font, a colour or an object that the film does not have
- the only layers are a photo and a sentence
- there is a glow, an outline round a person, a gradient of two loud colours, a badge
- two things ask to be looked at first
