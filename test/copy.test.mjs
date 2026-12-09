// What the player reads: no day framing, an intro that teaches the loop, and a reveal before every draft.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const copy = JSON.parse(fs.readFileSync(new URL('../web/copy.json', import.meta.url), 'utf8'));

test('no line the player sees frames the game as a day', () => {
  const dayish = Object.entries(copy).filter(([, v]) => /\b(today|tonight|day recap|finish(ed)? (the )?day)\b/i.test(v) || /\bday\b(?!-)/i.test(v.replace(/rainy-day/gi, '')));
  assert.deepEqual(dayish, []);
  assert.equal(copy['board.done'], copy['step.teach.desc'].match(/tap (.+)\.$/)?.[1], 'the lesson names the finish button as it reads');
});

test('Omar teaches the loop: first version, new version, a saved rule', () => {
  for (const k of ['intro.welcome', 'intro.purpose', 'intro.how.demo', 'intro.how.live', 'intro.loop1', 'intro.loop2', 'intro.loop3']) assert.ok(copy[k]?.trim(), k);
  assert.match(copy['intro.loop1'], /first version/);
  assert.match(copy['intro.loop2'], /new version/);
  assert.match(copy['intro.loop3'], /rule/);
});

test('every builder has a reveal line, for a first and a new version', () => {
  for (const who of ['designer', 'engineer', 'marketer', 'storyteller', 'expert', 'default', 'prev']) assert.ok(copy[`reveal.look.${who}`]?.trim(), who);
  for (const k of ['reveal.title.first', 'reveal.title.new', 'reveal.open.first', 'reveal.open.new']) assert.ok(copy[k]?.trim(), k);
  for (const who of ['designer', 'engineer', 'marketer', 'storyteller', 'expert']) assert.ok(copy[`reveal.made.${who}`]?.trim() && !/^First version/.test(copy[`reveal.made.${who}`]), who);
  assert.match(copy['reveal.look.prev'], /Before/, 'points at the Before tab the viewer offers');
});

test('no em dashes in new or changed lines', () => {
  const keys = Object.keys(copy).filter((k) => /^(intro\.(welcome|purpose|how|loop)|reveal\.|board\.done|end\.(title|built)|step\.teach|steps\.goal|dock\.goal|guide\.wait1)/.test(k));
  assert.deepEqual(keys.filter((k) => copy[k].includes('—')), []);
});

// Versions are "first version" and "new version" (Before / After when compared). Keys and ids may say v1, v2 or
// draft; what the player reads may not. A web address (ambition-game-v1) is not a version label.
const VERSIONISH = /\bdrafts?\b|\bv[0-9]+\b/i;
const shown = (s) => String(s).replace(/https?:\/\/\S+/g, '');
test('no "draft", "v1" or "v2" in what the player reads', () => {
  assert.deepEqual(Object.entries(copy).filter(([, v]) => VERSIONISH.test(shown(v))), []);
});

test('the sample builds and recorded summaries the viewer shows use the same naming', () => {
  const root = new URL('../sample/recorded/', import.meta.url);
  const rec = JSON.parse(fs.readFileSync(new URL('index.json', root), 'utf8'));
  const summaries = rec.works.map((w) => w.work?.summary).filter(Boolean);
  assert.deepEqual(summaries.filter((s) => VERSIONISH.test(s)), []);
  // Labels the sample builds draw: quoted strings in their scripts and text between tags (not class names or code).
  const files = ['w_daytrip_map/daytrip-3d-map.html', 'w_daytrip_launch/daytrip-launch-page.html', 'w_daytrip_story/daytrip-launch-story.html', 'w_daytrip_proto_v1/daytrip-prototype.html', 'w_daytrip_proto_v2/daytrip-prototype.html', 'w_daytrip_research/daytrip-traveler-notes.md'];
  const labels = files.flatMap((f) => {
    const s = fs.readFileSync(new URL(`w/${f}`, root), 'utf8');
    if (f.endsWith('.md')) return s.split('\n').filter((l) => l.startsWith('#'));
    return [...s.matchAll(/'([^'\n]{3,})'|>([^<>\n]{3,})</g)].map((m) => m[1] || m[2]).filter((x) => /\s/.test(x));
  });
  assert.deepEqual(labels.filter((x) => /\bdraft [0-9]\b|\bv[0-9]\s*·/i.test(x)), []);
});
