// Faces for the panels (drawn in world/portrait.js) and the title.
import { P, mk, R, outline, text, textWidth, clean } from '../world/art.js';
import { drawPortrait } from '../world/portrait.js';

export function portrait(who, mood = '') {
  const c = document.createElement('canvas');
  c.className = 'portrait';
  c.dataset.who = who;
  c.dataset.mood = mood;
  c.setAttribute('aria-hidden', 'true');
  paint(c);
  return c;
}
// Called a few times a second while they speak.
export const paint = (c, mouth, blink) => drawPortrait(c, c.dataset.who, blink ? 'blink' : mouth ? 'talking' : c.dataset.mood);

// The title in the room's own pixel letters, thick, lit from above.
export function logo(words) {
  const all = clean(words).split(' '), lines = [''];
  const most = textWidth(clean(words)) > 70 ? Math.max(textWidth(clean(words)) * 0.6, ...all.map(textWidth)) : 999;
  for (const w of all) { const next = (lines.at(-1) + ' ' + w).trim(); if (textWidth(next) > most) lines.push(w); else lines[lines.length - 1] = next; }
  const W = Math.max(...lines.map(textWidth)) * 3 + 8, LH = 29, H = lines.length * LH + 7, face = mk(W, H);
  lines.forEach((s, i) => {
    const w = textWidth(s), one = mk(w + 1, 10);
    text(one, 0, 0, s, P.white);
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) face.drawImage(one.canvas, Math.round((W - w * 3) / 2) + x, 2 + i * LH + y, (w + 1) * 3, 30);
  });
  const low = mk(W, H);
  low.drawImage(face.canvas, 0, 2); low.globalCompositeOperation = 'source-in'; R(low, 0, 0, W, H, P.amber);
  const g = mk(W, H);
  g.drawImage(low.canvas, 0, -1); g.drawImage(low.canvas, 0, 0); g.drawImage(face.canvas, 0, 0);
  outline(g, 0, 0, W, H, 1);
  g.canvas.setAttribute('aria-hidden', 'true');
  return g.canvas;
}
