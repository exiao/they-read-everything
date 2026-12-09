// short: the one word under their face. words: what each one knows the name of. We can only prompt what we know; tap one to say it to them.
export const PEOPLE = [
  { id: 'designer', words: ["Progressive disclosure", "Visual hierarchy", "Affordance", "Juice"], name: 'Ines', role: 'Designer', short: 'Designer' },
  { id: 'investor', words: ["Risk vs reward", "Meaningful choice", "Core loop", "Variable reward"], name: 'Omar', role: 'Investor', short: 'Investor' },
  { id: 'engineer', words: ["Frame budget", "Idempotency", "Race conditions", "Optimistic UI"], name: 'Kit', role: 'Engineer', short: 'Engineer' },
  { id: 'marketer', words: ["Onboarding (FTUE)", "Information scent", "Teach by doing", "Breadcrumbing"], name: 'Dot', role: 'Marketer', short: 'Marketer' },
  { id: 'storyteller', words: ["Environmental storytelling", "Golden path", "Anticipation", "Easing curves"], name: 'Milo', role: 'Storyteller', short: 'Storyteller' },
  { id: 'expert', words: ["Invariants", "Property-based testing", "Snapshot tests", "Regression gates"], name: 'Wren', role: 'Subject expert', short: 'Expert' },
];
export const person = (id) => PEOPLE.find((p) => p.id === id) || { id, name: 'Someone', role: '' };
