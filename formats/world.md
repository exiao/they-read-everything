---
id: world
dim: 3
label: 3D world
file: index.html
maxMinutes: 4
makers: designer, engineer
---
# Make: world

One **`index.html`** with a small 3D place you can look round, built with three.js. It makes something from the player's work into somewhere you can stand. A backlog becomes a queue of people out of a shop door. A month becomes a street. A floor plan of who waits for whom. You understand it because of where things are and how big they are.

## Decide what the space means

Write one line before any code: "**Size** means ___, **distance** means ___, and the thing you notice first is ___." If place and size mean nothing, it is a page wearing a costume. Choose a real sort of place from the work (a depot, a ward, a kitchen, a street), about 12 to 30 metres across, seen from slightly above like a model on a table. One landmark in the middle of interest. 10 to 60 items in it that stand for real items, and each is an object from that place, not a cube.

## Make it look like a made thing

- **Light does most of it.** Warm key light with soft shadows (`renderer.shadowMap.type = THREE.PCFSoftShadowMap`, 2048 map, tight shadow camera, `normalBias` about 0.03), a cool hemisphere fill, a background colour that matches the fog. `outputColorSpace` left at sRGB, `toneMapping = THREE.ACESFilmicToneMapping`, exposure about 1.1.
- **Materials:** `MeshStandardMaterial`, roughness 0.7 to 0.95, real colour, five or six colours in the whole place. One accent colour reserved for what matters.
- **Objects from simple parts, with one more detail than needed.** Small helper functions (`box`, `cyl`, `ball`, `put`) and then builders: `makeChair()`, `makeLadder()`. Round the silhouettes with capsules, spheres and lathes. Every object touches the ground. Vary size, turn and colour a little with a seeded random.
- **Ground it:** a floor with an edge, like a diorama on a plinth, not a plane that ends in nothing. Walls only where they help, cut low.
- Something lives: steam, a swinging sign, somebody shifting from foot to foot. Small and slow.

## Make it usable

- Drag or swipe to turn, pinch or wheel to come closer, arrow keys too. OrbitControls is **not** available: write the twenty lines yourself (spherical angles round a target, with damping, kept between steep and shallow so nobody goes under the floor). It turns slowly by itself until the first touch.
- Tapping an item eases the camera to it and shows its story in one card of real words, 30 at most, in a place that covers neither the item nor the title. Tell taps from drags (moved less than 8px). Make hit areas generous: invisible spheres round small things. A clear way back.
- At the start the camera shows the whole idea, centred and filling the frame, in portrait as well as landscape: on a narrow screen move the camera back only until the place fills the full width (it may run 5 percent off both sides), look from steeper above so that it takes up the height too, and keep text out of its way. A toy-sized disc in the middle of an empty phone screen is the usual failure.
- One title line and one line saying what size or place means, both in one box with a solid background of its own, at the top, at most a fifth of the height on a phone. Never letters straight on the scene: people zoom, and then nobody can read them. Labels inside the scene are canvas-texture sprites, few and large enough to read on a phone, or HTML placed by projecting a point. Never let labels pile up: show the nearest or most important.

## Limits

One HTML file next to `three.module.js` (r170, already there: do not read it, do not edit it, do not copy it). Import it exactly like this, with nothing from `examples/` or `addons/`:

```html
<script type="module">
import * as THREE from './three.module.js';
```

No network, no textures from files (draw them on a canvas), no models, no web fonts. Sandboxed frame: no storage, popups, alerts or links. Cap pixel ratio at 2. Under about 300 draw calls: share geometry and materials, use `InstancedMesh` for crowds. Resize properly. No console errors or warnings. If WebGL cannot start, show one plain sentence. Facts come only from the job and the files; anything invented to fill the place is called an example. Around 300 to 420 lines: every line is time that they spend waiting.

## What bad looks like

A dark void with glowing cubes. Bars of a bar chart standing in space. A starfield. Floating panels of text. Everything the same size. A grey plane. Objects half in the floor. A camera that starts inside something. A legend needed to understand it.

## Before you finish

Walk through the code as the machine: is each mesh added to the scene, above the floor, inside the camera's view at start, lit, casting a shadow? Are the first position and target right for 390x640? Does a tap reach the object or its invisible sphere? Was `Vector3.clone()` used where you change a shared vector?
