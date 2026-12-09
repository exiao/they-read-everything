// words: plain-English prompt starters for each teammate; tap one to say it to them.
export const PEOPLE = [
  { id: 'designer', emoji: '🎨', words: ['Make it clickable', 'Simpler layout', 'Mobile view', 'Show 2 options'], name: 'Ines', role: 'Designer' },
  { id: 'investor', emoji: '🧭', words: ['Build a calculator', 'Test what-ifs', 'Compare options', 'Check the math'], name: 'Omar', role: 'Mentor & Strategist' },
  { id: 'engineer', emoji: '🛠️', words: ['Build a 3D view', 'Fix the bug', 'Phone touch', 'Add a test'], name: 'Kit', role: 'Engineer' },
  { id: 'marketer', emoji: '✍️', words: ['Cut the fluff', 'Plain English', '5 short bullets', 'No buzzwords'], name: 'Dot', role: 'Writer' },
  { id: 'storyteller', emoji: '🎬', words: ['Show before & after', '30s visual pitch', 'Cut to the point', 'Storyboard it'], name: 'Milo', role: 'Storyteller' },
  { id: 'expert', emoji: '🔍', words: ['Check my chats', 'Find repeat snags', 'Spot blind spots', 'Map the flow'], name: 'Wren', role: 'Researcher' },
];
export const person = (id) => PEOPLE.find((p) => p.id === id) || { id, emoji: '✨', name: 'Someone', role: '' };
export const personLabel = (id) => { const p = person(id); return p.emoji ? `${p.emoji} ${p.name}` : p.name; };
