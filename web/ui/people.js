export const PEOPLE = [
  { id: 'designer', name: 'Ines', role: 'Designer', makes: ['page', 'world'] },
  { id: 'investor', name: 'Omar', role: 'Investor', makes: ['labels', 'words'] },
  { id: 'engineer', name: 'Kit', role: 'Engineer', makes: ['game', 'world', 'page'] },
  { id: 'marketer', name: 'Dot', role: 'Marketer', makes: ['words', 'page'] },
  { id: 'storyteller', name: 'Milo', role: 'Storyteller', makes: ['film', 'motion', 'words'] },
  { id: 'expert', name: 'Wren', role: 'Subject expert', makes: ['labels', 'words', 'page'] },
];
export const person = (id) => PEOPLE.find((p) => p.id === id) || { id, name: 'Someone', role: '', makes: ['words'] };

// Smallest to biggest, and who takes each when work is handed on.
export const FORMATS = ['words', 'labels', 'page', 'motion', 'world', 'film', 'game'];
export const TAKES = { words: 'marketer', labels: 'investor', page: 'designer', motion: 'storyteller', world: 'designer', film: 'storyteller', game: 'engineer' };
export const LADDER = ['words', 'page', 'motion', 'world', 'film', 'game']; // labels counts as words
export const biggerThan = (f) => FORMATS.slice(FORMATS.indexOf(f) + 1);

// "Make me a film about…" → film. Used only when the person did not make an offer themselves.
const WORDS_FOR = [
  ['game', /\b(game|playable|arcade|quiz|simulator)\b/i],
  ['film', /\b(film|movie|video|trailer)\b/i],
  ['world', /\b(3d|three-?d|world|walk ?through)\b/i],
  ['motion', /\b(animat\w*|motion|gif|loop)\b/i],
  ['page', /\b(page|site|website|mock-?up|prototype|chart|graph|map|diagram|dashboard|visual\w*|screen|poster|picture)\b/i],
  ['labels', /\b(sort|label\w*|group|table|rank|categor\w*)\b/i],
  ['words', /\b(write|post|email|memo|doc|note|letter|story|script|brief|summary|headline)\b/i],
];
export function ownIdea(text, who) {
  if (!/\b(make|build|write|draw|create|design|animate|film|turn|sort|give me)\b/i.test(text)) return null;
  const format = WORDS_FOR.find(([, re]) => re.test(text))?.[0] || person(who).makes[0];
  const title = text.replace(/^\W*(can|could|would|will) you\s+/i, '').replace(/^\W*(please\s+)?(make|build|write|draw|create|give)\s+(me\s+)?(a |an |the )?/i, '').replace(/[.?!]+$/, '').trim();
  const words = (title || text).split(/\s+/);
  return { who, format, title: cap(words.slice(0, 8).join(' ')), brief: text };
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
