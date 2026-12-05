// The little that stays on screen in the room: who is making what, your biggest ask, and one next thing to do.
import { h, icon, clock, num } from './dom.js';
import { t } from './copy.js';
import { LADDER, person } from './people.js';
import { portrait } from './portraits.js';

export function tray(jobs, onOpen) {
  return jobs.map((j) => {
    const p = person(j.who);
    const ready = j.state === 'ready', bad = j.state === 'failed';
    return h('li', {}, h('button', { type: 'button', class: `job ${j.state}`, onclick: () => onOpen(j), 'aria-label': `${p.name}: ${j.title}` },
      portrait(j.who, bad ? 'sorry' : ''),
      h('span', { class: 'job-main' },
        h('span', { class: 'job-top' }, h('b', {}, p.name), ' ', h('span', { class: 'job-form' }, t('format.' + j.format)),
          h('span', { class: 'job-time', 'data-job': j.id }, ready ? icon('keep') : bad ? '!' : clock(elapsed(j)))),
        h('span', { class: 'job-line' }, ready ? t('tray.ready') : bad ? t('tray.failed') : jobLine(j)))));
  });
}
export const elapsed = (j) => Math.max(0, (Date.now() - j.startedAt) / 1000);
export const jobLine = (j) => j.state === 'queued' ? t('work.queued') : j.state === 'rendering' ? t('work.rendering') : j.line || t('work.starting');

export function ladder(made, onOpen) {
  const top = [...LADDER].reverse().find((f) => made.has(f)), name = top ? t('format.' + top) : t('ladder.none');
  return h('button', { type: 'button', class: 'ladder', onclick: onOpen, 'aria-label': `${t('ladder.title')}: ${name}` },
    h('span', { class: 'ladder-title' }, t('ladder.title')), h('b', { class: 'ladder-top' }, name),
    h('span', { class: 'steps' }, LADDER.map((f, i) => h('span', { class: `step ${made.has(f) ? 'lit' : ''} ${f === top ? 'top' : ''}`, style: `--i:${i}` }, h('span', {}, t('format.' + f))))));
}

// While the player has a piece in their hands: who could take it, and as what.
export function carrying(list, onGive, onDrop) {
  return h('section', { class: 'panel carrying', 'aria-label': t('carry.ask') },
    h('header', {}, h('h3', {}, t('carry.ask')), h('button', { type: 'button', class: 'btn small', onclick: onDrop }, h('span', {}, t('carry.drop')))),
    h('div', { class: 'takers' }, list.map(({ format, who }) => h('button', { type: 'button', class: 'taker', onclick: () => onGive(format, who) }, portrait(who), h('span', {}, h('b', {}, t('format.' + format)), h('span', {}, person(who).name))))));
}

export function nextButton({ who, pic, text, go }) {
  return h('button', { type: 'button', class: 'next', onclick: go }, pic || (who ? portrait(who) : h('span', { class: 'next-icon' }, icon('door'))), h('span', {}, text), icon('go'));
}

export function scanNote(scan, engine) {
  if (scan.reading) {
    const sec = (Date.now() - scan.readingAt) / 1000;
    return [h('b', {}, t('scan.reading', { engine })), h('span', { class: 'tnum' }, sec > 120 ? t('scan.slow') : t('scan.reading.sub', { time: clock(sec) }))];
  }
  if (!scan.totalFiles) return [h('b', {}, t('scan.starting'))];
  return [h('b', { class: 'tnum' }, t('scan.files', { n: num(scan.files), total: num(scan.totalFiles) })), scan.asks > 0 && h('span', { class: 'tnum' }, t('scan.asks', { n: num(scan.asks) }))];
}
