// The first-time guide (design/onboarding/spec.md). One line at a time, said by a teammate, pointing at the real thing to tap.
// beat() is pure: from the cards on the board it says what to point at now, or null. main.js draws it.
//   say: copy key, or none (just the ring); who: who says it; mate: a teammate to tap; go / see: the button on that card.

// The sample's story: Omar's recount, the comment, Ines and Milo at once, then Kit's game.
export function beat(list, now = Date.now()) {
  const of = (who, kind) => list.find((m) => m.who === who && (!kind || m.deliverable?.kind === kind));
  const omar = of('investor'), ines = of('designer'), milo = of('storyteller'), game = of('engineer', 'game');
  const ready = (m) => m?.state === 'ready', fresh = (m) => ready(m) && !m.seen;
  if (!omar) return { key: 'omar', who: 'expert', say: 'guide.omar', mate: 'investor', next: 'investor' };
  if (omar.state === 'new') return { key: 'go1', who: 'investor', say: 'guide.go', go: omar.id, next: 'investor' };
  if (ready(omar) && (omar.work?.version || 1) < 2) return { key: 'see1', who: 'investor', say: 'guide.see', see: omar.id, next: 'investor' };
  if (!ready(omar)) return { key: 'wait1', next: 'investor' };
  if (!ines) return { key: 'ines', who: 'designer', say: 'guide.ines', mate: 'designer', next: 'designer' };
  if (ines.state === 'new') return { key: 'go2', go: ines.id, next: 'designer' };
  if (!milo && ines.state === 'working' && now - (ines.startedAt || now) < 4000) return { key: 'wait2', next: 'designer' };
  if (!milo) return { key: 'milo', who: 'storyteller', say: 'guide.milo', mate: 'storyteller', next: 'storyteller' };
  if (milo.state === 'new') return { key: 'go3', go: milo.id, next: 'storyteller' };
  if (fresh(ines)) return { key: 'try2', who: 'designer', say: 'guide.try.ines', see: ines.id, next: 'designer' };
  if (!ready(ines)) return fresh(milo) ? { key: 'film', see: milo.id, next: 'designer' } : { key: 'wait3', next: 'designer' };
  if (!game) return { key: 'kit', who: 'engineer', say: 'guide.kit', mate: 'engineer', talk: true, next: 'engineer' };
  if (game.state === 'new') return { key: 'go4', go: game.id, next: 'engineer' };
  if (fresh(game)) return { key: 'try4', who: 'engineer', say: 'guide.try.kit', see: game.id, next: 'engineer' };
  if (!ready(game)) return fresh(milo) ? { key: 'film', see: milo.id, next: 'engineer' } : { key: 'wait4', next: 'engineer' };
  return { key: 'end', who: 'marketer', say: 'guide.end', done: true, last: true };
}

// Your own month: one line, once, while nothing has started.
export const liveBeat = (list) => list.length && list.every((m) => m.state === 'new') ? { key: 'live', who: 'investor', say: 'guide.live', go: list[0].id } : null;

// Remembered on this device; private browsing just sees it again.
export const seen = (key) => { try { return !!localStorage.getItem(key); } catch { return false; } };
export const remember = (key) => { try { localStorage.setItem(key, '1'); } catch { /* then it shows again */ } };
