export const PEOPLE = [
  { id: 'designer', name: 'Ines', role: 'Designer' },
  { id: 'investor', name: 'Omar', role: 'Investor' },
  { id: 'engineer', name: 'Kit', role: 'Engineer' },
  { id: 'marketer', name: 'Dot', role: 'Marketer' },
  { id: 'storyteller', name: 'Milo', role: 'Storyteller' },
  { id: 'expert', name: 'Wren', role: 'Subject expert' },
];
export const person = (id) => PEOPLE.find((p) => p.id === id) || { id, name: 'Someone', role: '' };
