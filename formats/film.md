---
label: Film
---
# Make: film

A short film in one self-contained HTML file, named in the job, drawn by code, frame by frame. 15 to 24 seconds, 16:9. It is turned into an MP4 after you finish. It is for opening a meeting, or for sending to someone who will not read the document. It has a person in it, something happens to them, and the last picture is different from the first.

## The contract (the recorder depends on it)

```js
window.FPS = 24;
window.TOTAL_FRAMES = 480;           // 360 to 576
window.renderFrame = function (i) {} // draws frame i completely, from nothing
```

- One `<canvas id="film" width="1280" height="720">`, black page behind, scaled with CSS to fit the window and centred. Nothing else is visible on the page: no controls, no titles in HTML.
- `renderFrame(i)` depends on `i` alone. Same number, same picture, in any order. No `Date`, no `Math.random` (use a seeded one), no state carried between frames, no waiting. It must draw in under 30 ms.
- On its own, the page plays from frame 0 at 24 fps with `requestAnimationFrame`, then holds the last frame for two seconds and starts again. The first outside call to `window.renderFrame` stops this playback for good (keep an inner `draw(i)`; the loop calls `draw`, the outside calls `renderFrame`, which sets `stopped = true`).
- Set all three globals straight away while the script loads. No modules, no libraries, no network, no sound, no images: canvas drawing only.

## Write it as a film

1. **Person, want, trouble** from the material. One quote, ticket or message can be the whole film. If the person is made up, they are a type with a job ("a night porter, Sunday"), and the first or last caption says "an example".
2. **The last picture first.** Then five to seven shots that get there, each caused by the one before. Put them in a `SHOTS` array: start and end in seconds, what happens, the caption.
3. **An object that stays.** It is in every shot and it changes.
4. **The turn is an action**, done by a hand, on screen, and slow enough to see. The product, if there is one, appears as one thing being used for two seconds, never as a logo.
5. **End on a picture.** Hold it. No slogan, no list, no thank you.

## Shoot it

- Distance changes at every cut: wide for the place, middle for the person, close for the hand or the face. Draw the same set with a camera (`ctx.save(); translate; scale`) so that close and wide are the same room.
- **Things are drawn, not boxed.** People are simple and solid, and built from big shapes: a head, a body with weight, two arms that bend at an elbow, a face of two eyes, brows and a mouth that change. Give them one memorable thing (a yellow apron, a huge bun). Same proportions in every shot. Hands hold the things they hold.
- A palette of five or six colours, chosen like a poster, with light from one side: soft gradients for sky and walls, a cast shadow under every person and object, a little texture (grain, paper, brick) so no surface is a flat fill. A dark shape in front for depth. Lines of one weight or none at all.
- Motion: anticipate, act, settle. A slow push-in of 3 to 6 percent on held shots so that nothing is frozen. Cut on the action. At most one thing in a shot asks to be looked at.
- Captions: 5 at most, 8 words at most, 44px or larger on the 1280 canvas, always in the same calm strip at the bottom, plain type with strong contrast, up for at least 2 seconds. Try it without: if the picture says it, cut the words.
- First two seconds: something is already happening. No title card.
- On a phone it is shown small: the person and the object each fill at least a third of the height in most shots.

## Limits

Facts come only from the job and the files. Quotes on screen are exact. Sandboxed frame: no storage, popups or links. 350 to 550 lines: every line is time that they spend waiting. Write small helpers first (`ease`, `lerp`, `clamp`, `seg(t, a, b)`, `roundRect`, `person(x, y, scale, pose)`), then the sets, then the shots.

## What bad looks like

Slides. Words flying in. Icons in circles. A stick figure with a round head and no arms. People who slide along without walking. Five captions that tell the story while nothing happens in the picture. Objects floating above the table. "Introducing". Confetti.

## Before you finish

Go through your shots one by one at their middle frame: what is the largest shape, where is the person looking, is anything cut off by the frame or drawn over the face, is the caption clear of it? Check the frame on each side of every cut. Check `renderFrame(0)` and `renderFrame(TOTAL_FRAMES - 1)`.
