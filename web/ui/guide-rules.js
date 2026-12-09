// Small rules the guided first minutes depend on, kept free of the DOM so they can be tested on their own.

// While the guide waits on a build, nothing may start work out of order.
export const GUIDED_WAITS = ['wait1', 'rebuilding1', 'wait_parallel'];
export const inGuidedWait = (guide) => !!guide?.active && GUIDED_WAITS.includes(guide.stage);
const isBusy = (x) => x.state === 'working' || x.state === 'queued';

// A tap on someone without a build of their own only gets a hello. Omar's help questions are fine in the demo;
// live Omar can turn a question into a task.
export function guidedWaitBlocks({ guide, missions = [], recorded = false }, id) {
  if (!inGuidedWait(guide)) return false;
  if (missions.some((x) => x.who === id && isBusy(x))) return false;
  if (id === 'investor') return !recorded;
  return true;
}

// Stop only ever stops a build that is still running; a draft that finished meanwhile stays.
export const canStop = (m) => !!m && isBusy(m);

// A busy teammate's sheet during a guided wait: only their running builds (status and Stop), nothing to start.
export const guidedSheetMissions = (guide, mine) => (inGuidedWait(guide) ? mine.filter(isBusy) : mine);

// The draft reveal is acknowledged once per work and version, and only by pressing See draft.
// With a storage prefix each acknowledgment gets its own key, so two open tabs never overwrite each other.
export const revealId = (m) => `${m.workId || m.work?.id || m.id}:v${m.work?.version || 1}`;
export function revealAcks(storage = null, prefix = null) {
  const set = new Set();
  const stored = (id) => { try { return !!(storage && prefix && storage.getItem(prefix + id)); } catch { return false; } };
  return {
    has: (m) => set.has(revealId(m)) || stored(revealId(m)),
    ack(m) {
      const id = revealId(m);
      set.add(id);
      try { if (storage && prefix) storage.setItem(prefix + id, '1'); } catch { /* memory only */ }
    },
  };
}

// Where opening a finished draft goes: straight to the draft once its reveal was acknowledged (or it was kept),
// nowhere while its reveal is already on screen, and to the reveal otherwise.
export function viewerGate({ m, acks, view }) {
  if (m.kept || acks.has(m)) return 'viewer';
  if (view?.name === 'reveal' && view.reveal === revealId(m)) return 'stay';
  return 'reveal';
}
