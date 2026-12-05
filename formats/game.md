---
label: Game
---
# Make: game

One self-contained HTML file, named in the job: a small game that somebody understands in five seconds, plays for a minute, and sends to a colleague because it is about *their* problem and it is funny. It must be playable inside the first 30 seconds, with a thumb or a keyboard, by a person who does not play games.

## Find the verb

Write one line first: "You **[verb]** the **[real thing]** before **[real consequence]**, and it is hard because **[the real reason]**." The verb is what the person in the real situation does: give the slot away, catch the wrong number, say no, keep six regulars happy. The rule that makes it hard is the rule that makes the real thing hard. Take the theme off in your head: if it is still Snake, match-three or Flappy, start again. The hand acts on things in the scene (grab the dish, drag the van, hold the door), not on a row of buttons with words on them. If the job asks for choices between named options, turn each option into an object that behaves differently.

Good shapes: choosing who gets the one free place while the clock runs. Spotting the false row before it reaches the boss. Holding plates that all need you at once. Dragging things into the right hands while they pile up. One mechanic, two things to weigh, speeding up.

## Make it good in the hand

- **No instructions screen.** The first screen is the game, waiting, with one line of at most 9 words and one thing that plainly wants touching. The first touch starts it. The first 8 seconds cannot be lost and teach the verb.
- 45 to 75 seconds a round. Pressure rises in three clear steps. Losing is quick, fair and funny.
- **Everything answers in a tenth of a second:** it squashes, snaps, tilts, puffs. A good move and a bad move look different from across the room. Small sound through WebAudio made on the first touch (blips, a bark, a bell), with a mute button, and nothing breaks if sound is refused.
- **Touch:** pointer events, targets of 48px or more, `touch-action: none` on the play area, nothing important under a thumb or outside the safe area. **Keyboard:** arrows or number keys and Space, shown in small type only when there is a real keyboard (`matchMedia('(hover: hover)')`). Call `focus()` on the play area on the first tap, because it runs in a frame.
- One kind of input event for everything (`pointerdown`, or `click`, never both), and after any screen change ignore input for half a second. Otherwise the tap that ends the game also presses Play again, and nobody ever sees the ending.
- Generous hit areas. Forgiving timing. Pause when hidden. Restart in one tap with no reload.
- **The end says something true.** A score in real units ("4 slots saved, 1 regular gone"), then one sentence that ties it to the real situation, taken from the material, then Play again.

## Make it look like something

Draw characters and things big, solid and particular, on canvas or in SVG, from the world of the work. Real names from the material where they are public things like products or places; made-up customers are obviously comic ones. Four to six colours. Faces that react. A full-bleed scene that is composed for 390x640 **and** for 1440x750: scale one stage and fill the rest with more of the place, not with black bars. Numbers on screen: two at most.

## Build it simply

One canvas or one DOM scene, one `state` object, one `update(dt)` with `dt` capped at 0.05, one `render()`. `state.phase` is `'ready' | 'play' | 'over'`. Levels and jokes in arrays at the top. Every timer lives in `update`, none in setTimeout. Expose `window.__game = { state, start }` so it can be checked.

## Limits

One file, inline everything, no network, no images or fonts from files. No libraries, except that a 3D game may use three.js: `three.module.js` (r170) is already next to the file; import it with `import * as THREE from './three.module.js';` and nothing from `examples/` or `addons/`, and never read, edit or copy it. Sandboxed frame: no storage (keep the best score in memory), no alerts, popups or links. `<!doctype html>`, viewport meta with `viewport-fit=cover`, `<title>`. No console errors. Facts come only from the job and the files; invented people and numbers are plainly part of a game. 300 to 450 lines: every line is time that they spend waiting.

## What bad looks like

A quiz. Multiple choice with a paragraph to read. A menu. "Click to earn points". Coloured rectangles falling. A tutorial. A score that means nothing. Text that has to be read while something is moving. A game that plays itself if you do nothing, or that cannot be lost, or that is lost in four seconds.

## Before you finish

Play it through in your head with numbers: at second 0, 5, 20 and 60, what is on screen, how many decisions per second, can a person of fifty with one thumb keep up? Simulate doing nothing: do you lose, and why? Simulate tapping wildly: does that win? It must not. Check what happens on the second round and that no timer survives from the first.
