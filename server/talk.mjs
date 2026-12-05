// A conversation with one person: what they know about you, what happened between you, and up to two offers.
import { THING } from './cast.mjs';
import { run } from './engines.mjs';
import { newId, retrieve } from './memory.mjs';
import { fill, askLine, findingText } from './prompts.mjs';
import { findQuote, redact, speech, squash, words } from './text.mjs';

/**
 * Passes speech through as it arrives. Holds back the OFFER lines, and holds a quotation until it ends:
 * words in quotation marks that nobody typed lose the marks. Long dashes become commas.
 */
export function speechFilter(onText, isReal) {
  let line = '', sent = 0, offers = '', inOffer = false;
  const flush = (final) => {
    if (inOffer) return;
    let upto = line.length;
    if (!final) {
      const open = [...line.matchAll(/(?<![\w"])["\u201c](?=\w|$)/g)].map((m) => m.index).find((i) => i >= sent && !/["\u201d]/.test(line.slice(i + 1)));
      if (open !== undefined && line.length - open < 400) upto = open;
      const dash = /\s*[\u2014\u2013]?\s*$/.exec(line); if (dash) upto = Math.min(upto, dash.index);
      const start = line.trimStart(); if ('OFFER'.startsWith(start.slice(0, 5)) && start.length < 6) return;
    }
    if (upto <= sent) return;
    const out = line.slice(sent, upto).replace(/["\u201c]([^"\u201c\u201d]{2,400})["\u201d]/g, (m, q) => (words(q).length < 4 || isReal(q) ? m : q)).replace(/\s*[\u2014\u2013]\s*/g, ', ').replace(/\*\*|^#+\s/g, '');
    sent = upto; if (out) onText(out);
  };
  const push = (chunk) => {
    for (const part of chunk.split(/(\n)/)) {
      if (part === '\n') { flush(true); if (!inOffer && line.trim()) onText('\n'); if (inOffer) offers += '\n'; inOffer = false; line = ''; sent = 0; continue; }
      if (!part) continue;
      line += part;
      if (inOffer) offers += part; else if (/^\s*(?:[*`-]+\s*)?OFFER\b/.test(line)) { inOffer = true; offers += line; } else flush(false);
    }
  };
  return { push, end() { flush(true); return [...offers.matchAll(/OFFER[^{\n]*(\{.*\})/g)].map((m) => { try { return JSON.parse(m[1]); } catch { return null; } }).filter(Boolean); } };
}

export async function talk({ engine, cwd, cast, store, asks, now, read, who, text, firstName, works, signal, onDelta, onOffer }) {
  const p = cast.person(who), said = redact(squash(text)).slice(0, 2000);
  const finding = read?.findings?.find((f) => f.who === who && !store.isWrong(f));
  const recent = (store.data.talks[who] ?? []).slice(-10);
  const topic = [said, ...recent.slice(-3).map((t) => t.text)].join(' ');
  const typed = retrieve(asks, { focus: p.focus, topic, now, limit: 14 }).sort((a, b) => (a.t < b.t ? -1 : 1));
  const game = retrieve(store.known(who), { focus: p.focus, topic, limit: 8 });
  const made = works.filter((w) => w.state === 'ready').slice(-6).map((w) => `${cast.person(w.who)?.name} made ${THING[w.format]} called "${w.title}"${w.summary ? ` and said: ${w.summary}` : ''}${w.kept ? ' They kept it.' : ''}`);
  const { system, prompt } = fill(cast.prompt('talk'), {
    firstName: firstName ?? 'the player', today: now.slice(0, 10), domain: read?.domain || 'not known yet', makes: p.makes.join(', '),
    team: cast.people.map((x) => `${x.name}, ${x.role.toLowerCase()}, makes ${x.makes.join(', ')}`).join('\n'),
    rules: store.rules(who).map((r) => r.text).join('\n') || 'none yet', finding: findingText(finding),
    memories: [...typed.map(askLine), ...game.map((m) => `In this game: ${m.text}`), ...made].join('\n') || 'nothing yet',
    history: recent.map((t) => `${t.from === 'player' ? 'Player' : p.name}: ${t.text}`).join('\n') || '(just started)',
    text: said,
  }, { before: p.body, after: 'An offer is one line: OFFER {"format":"","title":"","line":"","brief":"","project":null}. At most two.' });

  let reply = '';
  const isReal = (q) => findQuote(said, q) || recent.some((t) => findQuote(t.text, q)) || asks.some((a) => findQuote(a.text, q)) || [finding?.title, finding?.did, finding?.should, finding?.why].some((s) => s && findQuote(s, q));
  const f = speechFilter((d) => { reply += d; onDelta(d); }, isReal);
  await run({ id: engine, job: 'talk', system, prompt, cwd, onText: f.push, signal, timeoutMs: 90000 });
  const offers = f.end().slice(0, 2).map((o) => {
    const format = p.makes.includes(o.format) ? o.format : p.makes[0];
    const project = read?.projects?.find((x) => x.name === o.project) ?? { name: o.project ? String(o.project) : null, path: null };
    return store.addOffer({ id: newId('o'), who, format, title: speech(o.title || said, 80), brief: squash(o.brief || said).slice(0, 2400), line: speech(o.line || '', 200), project: project.name, projectPath: project.path });
  });
  offers.forEach(onOffer);
  store.said(who, 'player', said); store.said(who, who, reply);
  store.remember(who, 'told', `They said to ${p.name}: ${said}`, said.length > 60 ? 6 : 4);
  return { reply: reply.trim(), offers };
}
