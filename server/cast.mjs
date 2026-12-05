// The people, the formats and the prompts, from their .md files. File name = id.
import fs from 'node:fs';
import path from 'node:path';

export const FORMATS = ['words', 'labels', 'page', 'motion', 'world', 'film', 'game']; // smallest first
export const DIM = { words: '1D', labels: '1D', page: '2D', motion: '2D', world: '3D', film: 'film', game: 'game' };
export const THING = { words: 'a piece of writing', labels: 'a wall of sorted cards', page: 'a page', motion: 'an animation', world: 'a 3D world', film: 'a film', game: 'a game' };

// The note to developers at the top ends at a line that is only -->. It may mention other comments.
const notes = (s) => s.replace(/^\s*<!--(?:[^\n]*-->[ \t]*(?=\n)|[\s\S]*?\n-->)/, '').trim();
function parse(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  const meta = {};
  if (m) for (const line of m[1].split(/\r?\n/)) { const kv = /^([A-Za-z_]+):\s*(.*)$/.exec(line); if (kv) meta[kv[1].toLowerCase()] = kv[2].trim().replace(/^["']|["']$/g, ''); }
  return { meta, body: notes(m ? text.slice(m[0].length) : text) };
}
const list = (s) => String(s ?? '').replace(/[[\]]/g, '').split(',').map((x) => x.trim()).filter(Boolean);
const readMd = (dir, id) => parse(fs.readFileSync(path.join(dir, `${id}.md`), 'utf8'));

export function loadCast(teamDir) {
  const dir = (d) => path.join(teamDir, d);
  const people = fs.readdirSync(dir('people')).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3)).sort().map((id) => {
    const { meta, body } = readMd(dir('people'), id);
    return { id, name: meta.name, role: meta.role, makes: list(meta.makes), focus: list(meta.focus), description: meta.description, body };
  });
  // The first maker named in a format is the one it is handed to when a piece goes bigger.
  const formats = FORMATS.map((id) => { const { meta, body } = readMd(dir('formats'), id); return { id, file: meta.file, label: meta.label, owner: list(meta.makers)[0], body }; });
  return { people, formats, person: (id) => people.find((p) => p.id === id), format: (id) => formats.find((f) => f.id === id), prompt: (id) => readMd(dir('prompts'), id).body };
}
