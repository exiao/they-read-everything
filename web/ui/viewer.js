// Puts a made thing on screen: text, a wall of sorted cards, a film, or a page in a sealed frame.
import { h } from './dom.js';
import { t } from './copy.js';

export function renderWork(work) {
  if (work.format === 'words') return work.text?.trim() ? h('div', { class: 'sheet-wrap', tabIndex: 0 }, h('article', { class: 'sheet' }, markdown(work.text))) : empty(work);
  if (work.format === 'labels') {
    const data = parse(work.data ?? work.text);
    return data?.rows?.length ? wall(data) : empty(work);
  }
  if (!work.url) return empty(work);
  if (/\.(mp4|webm)(\?|$)/.test(work.url))
    return h('video', { class: 'film', src: work.url, autoplay: true, loop: true, muted: true, playsInline: true, onclick: (e) => (e.target.paused ? e.target.play() : e.target.pause()), onerror: (e) => e.target.replaceWith(note(t('view.gone'))) });
  // Generated code: no same-origin, no forms, no popups. It cannot see the game.
  return h('iframe', { class: 'frame', src: work.url, title: work.title, sandbox: 'allow-scripts allow-pointer-lock', allow: 'fullscreen', onload: (e) => e.target.focus({ preventScroll: true }) });
}
const note = (text) => h('p', { class: 'viewer-note' }, text);
const empty = (work) => note(t('view.unread', { name: work.makerName || '' }));
const parse = (d) => { if (typeof d !== 'string') return d; try { return JSON.parse(d); } catch { return null; } };

function wall(d) {
  const groups = (d.labels || []).map((l) => ({ ...l, rows: d.rows.filter((r) => r.label === l.name) }));
  const named = new Set(groups.map((g) => g.name));
  const loose = d.rows.filter((r) => !named.has(r.label));
  if (loose.length) groups.push({ name: t('view.loose'), rows: loose });
  return h('div', { class: 'wall-wrap', tabIndex: 0 },
    h('div', { class: 'wall' },
      h('header', { class: 'wall-head' }, h('h2', {}, d.title), d.question && h('p', {}, d.question)),
      d.takeaway && h('p', { class: 'wall-takeaway' }, d.takeaway),
      h('div', { class: 'wall-cols' }, groups.filter((g) => g.rows.length).map((g) =>
        h('section', { class: 'wall-col' },
          h('h3', {}, g.name, h('span', { class: 'count' }, String(g.rows.length))),
          g.means && h('p', { class: 'means' }, g.means),
          g.do && h('p', { class: 'do' }, g.do),
          h('ul', {}, g.rows.map((r) => h('li', {}, h('p', { class: 'item' }, r.item), r.why && h('p', { class: 'why' }, r.why), r.source && h('p', { class: 'source' }, r.source))))))),
      d.notSorted && h('p', { class: 'wall-rest' }, d.notSorted)));
}

// Enough markdown for a finished piece of writing. Builds nodes, never HTML strings.
export function markdown(src) {
  const out = document.createDocumentFragment();
  const lines = String(src).replace(/\r/g, '').split('\n');
  let i = 0;
  const isList = (l) => /^\s*([-*+]|\d+[.)])\s+/.test(l);
  const special = (l) => !l.trim() || /^(#{1,6}\s|>|```|\s*([-*_])(\s*\2){2,}\s*$)/.test(l) || isList(l) || /^\s*\|.*\|\s*$/.test(l);
  while (i < lines.length) {
    const l = lines[i];
    let m;
    if (!l.trim()) { i++; continue; }
    if ((m = l.match(/^(#{1,6})\s+(.*)/))) { out.append(h('h' + Math.min(4, m[1].length + 1), {}, inline(m[2]))); i++; continue; }
    if (/^```/.test(l)) {
      const code = [];
      for (i++; i < lines.length && !/^```/.test(lines[i]); i++) code.push(lines[i]);
      i++;
      out.append(h('pre', {}, h('code', {}, code.join('\n'))));
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out.append(h('hr')); i++; continue; }
    if (/^>/.test(l)) {
      const q = [];
      while (i < lines.length && /^>/.test(lines[i])) q.push(lines[i++].replace(/^>\s?/, ''));
      out.append(h('blockquote', {}, markdown(q.join('\n'))));
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(l)) {
      const rows = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(lines[i++].trim().slice(1, -1).split('|').map((c) => c.trim()));
      const head = rows[1]?.every((c) => /^:?-+:?$/.test(c)) ? rows.splice(0, 2)[0] : null;
      out.append(h('div', { class: 'table' }, h('table', {},
        head && h('thead', {}, h('tr', {}, head.map((c) => h('th', {}, inline(c))))),
        h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, inline(c)))))))));
      continue;
    }
    if (isList(l)) {
      const ordered = /^\s*\d/.test(l);
      const items = [];
      while (i < lines.length && (isList(lines[i]) || (lines[i].trim() && /^\s{2,}/.test(lines[i])))) {
        if (isList(lines[i])) items.push(lines[i].replace(/^\s*([-*+]|\d+[.)])\s+/, ''));
        else items[items.length - 1] += ' ' + lines[i].trim();
        i++;
      }
      out.append(h(ordered ? 'ol' : 'ul', {}, items.map((x) => h('li', {}, inline(x.replace(/^\[[ xX]\]\s*/, ''))))));
      continue;
    }
    const para = [lines[i++]];
    while (i < lines.length && !special(lines[i])) para.push(lines[i++]);
    const p = h('p');
    para.forEach((x, n) => { if (n) p.append(h('br')); p.append(inline(x.trim())); });
    out.append(p);
  }
  return out;
}
function inline(s) {
  const f = document.createDocumentFragment();
  const re = /(`[^`]+`)|\*\*(.+?)\*\*|__(.+?)__|\*(?!\s)([^*]+?)\*|(?<!\w)_(?!\s)([^_]+?)_(?!\w)|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0, m;
  while ((m = re.exec(s))) {
    f.append(s.slice(last, m.index));
    if (m[1]) f.append(h('code', {}, m[1].slice(1, -1)));
    else if (m[2] || m[3]) f.append(h('strong', {}, inline(m[2] || m[3])));
    else if (m[4] || m[5]) f.append(h('em', {}, inline(m[4] || m[5])));
    else f.append(m[6], /^https?:/.test(m[7]) && m[7] !== m[6] ? ` (${m[7]})` : '');
    last = m.index + m[0].length;
  }
  f.append(s.slice(last));
  return f;
}
