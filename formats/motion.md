---
id: motion
dim: 2
label: Motion
file: index.html
maxMinutes: 2
makers: storyteller
---
# Make: motion

One self-contained **`index.html`**: a moving picture of 6 to 10 seconds that loops for ever. A quick sketch, not a film: no story, no cast, one thing happening to one object. One idea that only makes sense because it moves: something fills up, gets passed along, goes missing, gets stuck, gets shorter. The player drops it into a message or leaves it running behind them in a meeting and people understand.

## Find the movement first

Write one line: "**[a thing]** goes from **[state]** to **[state]** because **[cause]**." If nothing changes state, it is a page. Choose one hero object from the real situation and keep it on screen from the first second to the last. It carries the story by what happens to it.

## Stage it

- Three beats on one fixed timeline: how it is, what happens to it, how it is now. Put the beats in an array at the top with start and end times, so the timing can be read and changed.
- **One thing moves at a time** and the rest holds still. Before a big move a small one the other way; after it, a settle. Ease out when arriving, ease in when leaving. Never linear, except for conveyor belts and clocks.
- The important moment gets stillness after it: hold for a full second.
- Big shapes. The hero fills half of the picture. Solid flat colour with real shadows where things touch. Four or five colours taken from the subject. Draw objects with enough parts that they are that object: a phone has a cracked corner, a kettle has a lid.
- **At most 10 words on screen at a time, and two captions in all.** Each stays up long enough to read twice, sits in the same place, and never overlaps the drawing.
- The last frame leads back into the first, on purpose. Either the picture returns to where it began, or the loop itself is the joke.

## Build it so it cannot drift

Draw everything from one number. `draw(t)` with `t` in seconds from 0 to DURATION paints the whole picture on a canvas (or sets every transform in one SVG) with no memory of the last frame. Play with `requestAnimationFrame` and `t = (now - start) / 1000 % DURATION`. No CSS animation chains, no setTimeout chains, seeded random numbers only. Scale one 1600x1000 stage to fit the window; in portrait use a 1000x2000 arrangement of the same parts instead of shrinking the wide one. The room carries on to every edge of the window: no plain bands above and below the picture. Text inside a shape has air round it (check with `measureText`). Cap devicePixelRatio at 2. A tap or Space pauses and resumes. With `prefers-reduced-motion`, show the most telling frame and a small Play button.

## Limits

One file, inline everything, no network, no libraries, no sound. Sandboxed frame: no storage, popups, alerts or links. `<!doctype html>`, viewport meta, `<title>`. Facts come only from the job and the files; a scene you imagined is called an example in its caption or title. 120 to 200 lines: it should be in their hands in about a minute.

## What bad looks like

Slides that fade into each other. Text flying in. Icons that bob. Particles, glowing lines joining dots, spinning gradients. Boxes with words in them connected by arrows. A progress bar. A logo at the end. Six things moving at once and no idea where to look.

## Before you finish

Step through your beats and ask at each boundary: what is on screen, what just left, is anything on top of anything else? Check the caption times (words × 0.35s + 1s). Check portrait. Check the seam from last frame to first.
