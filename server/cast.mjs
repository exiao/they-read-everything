// The people, the kinds of deliverable and the prompts, from their .md files. File name = id.
import fs from 'node:fs';
import path from 'node:path';

// From one dimension to a game: words, rows, a page, a place you can walk round, a film, something to play. And the code itself.
export const KINDS = ['doc', 'table', 'page', 'world', 'film', 'game', 'code'];
export const EXT = { doc: '.md', table: '.csv', page: '.html', world: '.html', film: '.html', game: '.html', code: '' };
export const THING = { doc: 'a document', table: 'a table', page: 'a page', world: 'a 3D world', code: 'a change to the code', film: 'a short film', game: 'a small game' };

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
    return { id, name: meta.name, role: meta.role, makes: list(meta.makes).filter((k) => KINDS.includes(k)), focus: list(meta.focus), description: meta.description, body };
  });
  const formats = KINDS.map((id) => { const { meta, body } = readMd(dir('formats'), id); return { id, label: meta.label, body }; });
  return { people, formats, person: (id) => people.find((p) => p.id === id), format: (id) => formats.find((f) => f.id === id), prompt: (id) => readMd(dir('prompts'), id).body };
}
