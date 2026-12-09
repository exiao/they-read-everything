import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { beat, liveBeat } from '../web/ui/guide.js';

const web = path.resolve(import.meta.dirname, '../web');
const rec = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../sample/recorded/index.json'), 'utf8'));
const month = rec.read.missions, game = rec.talks.flatMap((x) => x.events).find((e) => e.event === 'mission').data;
const card = (who, kind, more = {}) => ({ ...(who === 'engineer' && kind === 'game' ? game : month.find((m) => m.who === who && m.deliverable.kind === kind)), state: 'new', ...more });

test('the sample guide walks the story one tap at a time: Omar, his comment, Ines and Milo at once, then Kit\'s game', () => {
  const omar = (s, v, seen) => card('investor', 'table', { state: s, work: v && { version: v }, seen });
  const ines = (s, seen, startedAt) => card('designer', 'page', { state: s, seen, startedAt });
  const milo = (s, seen) => card('storyteller', 'film', { state: s, seen });
  const kit = (s, seen) => card('engineer', 'game', { state: s, seen });
  const steps = [
    [[], 'omar', { mate: 'investor', who: 'expert' }],
    [[omar('new')], 'go1', { go: month.find((m) => m.who === 'investor').id }],
    [[omar('working')], 'wait1', {}],
    [[omar('ready', 1)], 'see1', { who: 'investor' }],
    [[omar('ready', 1, true)], 'see1', {}], // seen but no comment yet: still the comment
    [[omar('ready', 2)], 'ines', { mate: 'designer' }],
    [[omar('ready', 2), ines('new')], 'go2', {}],
    [[omar('ready', 2), ines('working', false, 1000)], 'wait2', {}],
    [[omar('ready', 2), ines('working', false, 1000 - 5000)], 'milo', { mate: 'storyteller' }],
    [[omar('ready', 2), ines('working'), milo('new')], 'go3', {}],
    [[omar('ready', 2), ines('working'), milo('ready')], 'film', {}], // the film lands first: only a ring, no line
    [[omar('ready', 2), ines('ready'), milo('working')], 'try2', { say: 'guide.try.ines' }],
    [[omar('ready', 2), ines('ready', true), milo('working')], 'kit', { mate: 'engineer', talk: true }],
    [[omar('ready', 2), ines('ready', true), milo('ready'), kit('new')], 'go4', {}],
    [[omar('ready', 2), ines('ready', true), milo('ready'), kit('ready')], 'try4', { say: 'guide.try.kit' }],
    [[omar('ready', 2), ines('ready', true), milo('ready'), kit('ready', true)], 'end', { last: true, who: 'marketer' }],
  ];
  for (const [list, key, has] of steps) {
    const g = beat(list, 1000);
    assert.equal(g?.key, key, `${list.map((m) => `${m.who}:${m.state}`).join(' ')}`);
    for (const [k, v] of Object.entries(has)) assert.equal(g[k], v, `${key}.${k}`);
  }
});

test('while the guide is on someone, the others know who: every beat names who is next, or is the last', () => {
  for (const list of [[], [card('investor', 'table')], [card('investor', 'table', { state: 'ready', work: { version: 2 } })]]) assert.ok(beat(list).next, beat(list).key);
});

test('your own month: one line while nothing has started, pointing at the first Go; none once one has', () => {
  const list = [card('investor', 'table'), card('designer', 'page')];
  assert.deepEqual(liveBeat(list), { key: 'live', who: 'investor', say: 'guide.live', go: list[0].id });
  assert.equal(liveBeat([{ ...list[0], state: 'working' }, list[1]]), null);
  assert.equal(liveBeat([]), null);
});

test('every line the guide says is in copy.json, and the old disclaimer is gone', () => {
  const copy = JSON.parse(fs.readFileSync(path.join(web, 'copy.json'), 'utf8'));
  const code = ['main.js', 'ui/guide.js', 'ui/panels.js', 'ui/logbook.js'].map((f) => fs.readFileSync(path.join(web, f), 'utf8')).join('\n');
  const keys = [...new Set([...code.matchAll(/'((?:guide|log|card|rec)\.[a-z.]+)'/g)].map((m) => m[1]))];
  assert.ok(keys.length > 12);
  for (const k of keys) assert.ok(copy[k], `copy.json has ${k}`);
  assert.equal(copy['log.sample'], undefined);
  assert.ok(!Object.values(copy).some((v) => /made-up chats/.test(v)));
});
