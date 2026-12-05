// The sample month, as source. `node sample/month.mjs` rewrites sample/home from it.
// Everything here is made up: Nell, Tubside (booking software for dog groomers), every colleague, salon, dog and number.
// The log lines follow the real Claude Code and Codex file shapes, so the reader is tested on the real formats.
import { createHash } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync, utimesSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), 'home');
const HOME = '/Users/nell';

const uuid = (s) => createHash('sha1').update(s).digest('hex').replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/, '$1-$2-4$3-a$4-$5');
const rng = (seed) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);

// [engine, project, local start, [[you typed, they answered, minutes until your next message], ...]]
const C = 'claude', X = 'codex';
const S = [
  [C, 'weekly-update', '2026-11-06 09:12', [
    ['write my weekly update for margo. 5 bullets, lead with the number, no emojis, she reads it on her phone while walking the dog. this week: 11 new salons, waitlist spec started, gus fixed the double booking bug, deposits PRD kicked off, support is drowning in reschedule calls', 'Here is your update:\n\n🚀 **Weekly Update**\n- 11 new salons joined Tubside this week...', 2],
    ['shorter', 'Trimmed to 5 short bullets.', 1],
    ['no emojis. i said no emojis', 'Sorry about that. Removed.', 1],
    ['ok thats the one', 'Glad it works.', 0]]],
  [C, 'deposits', '2026-11-06 14:05', [
    ['write a PRD for taking deposits when people book their dog in. groomers lose money on no shows. make it thorough', 'I have written PRD_deposits_v1.md with 11 sections.', 14],
    ['add a section on edge cases', 'Added 14 edge cases.', 9],
    ['more detail on refunds', 'Expanded the refunds section to cover 6 scenarios.', 11],
    ['also a success metrics section', 'Added.', 0]]],
  [C, 'deposits', '2026-11-09 10:20', [
    ['heres the bookings export for sept and oct. how bad are no shows. i need one number for the PRD', 'I looked at data/bookings_sep_oct.csv. 124 of 400 bookings did not happen, which is 31%.', 3],
    ['31% is perfect. put it in the first line of the PRD', 'Done. The PRD now opens with the 31% figure.', 1],
    ['ok looks good', 'Great.', 0]]],
  [C, 'research', '2026-11-09 16:40', [
    ['summarise these 8 groomer interviews into 3 bullets for the PRD', 'Three themes: no-shows hurt, phones interrupt work, mixed views on deposits.', 4],
    ['make them support the deposits thing a bit more clearly', 'Reworded so that the bullets lead with the cost of no-shows.', 2],
    ['great thx', 'Any time.', 0]]],
  [C, 'deposits', '2026-11-10 11:02', [
    ['pretend youre a groomer with a 2 table salon. would you want deposits', 'As a groomer, absolutely! No-shows cost me a lot and a deposit would give me peace of mind.', 2],
    ['nice. write that up as a customer quote for the PRD', '"Deposits would give me peace of mind." Independent groomer, two tables', 2],
    ['make it sound less keen so its believable', '"I was sceptical at first, but honestly, deposits would make my Mondays easier."', 1],
    ['perfect', 'Added to section 2.', 0]]],
  [C, 'waitlist', '2026-11-10 20:45', [
    ['describe the waitlist screen for gus so he can build it. a dog cancels, groomer sees whos waiting, taps one, they get a text, slot is filled', 'I wrote a one-page description of the waitlist screen.', 6],
    ['more detail. he didnt get it last time', 'Expanded to three pages with states and transitions.', 8],
    ['add what happens if two people say yes', 'Added a section on simultaneous acceptance.', 0]]],
  [C, 'deposits', '2026-11-11 09:31', [
    ['v3. update the PRD with margos comments, shes asking if its deposits or a cancellation fee. say were exploring both', 'Updated. Section 4 now explores both options.', 0]]],
  [C, 'roadmap', '2026-11-11 22:50', [
    ['heres 22 ideas for q1. rank them', 'Ranked by overall value.', 3],
    ['by impact', 'Re-ranked. 19 of the 22 ideas are high impact.', 3],
    ['now effort as well', 'Added effort estimates.', 2],
    ['why is everything high impact', 'Each idea could have a significant effect, depending on execution.', 0]]],
  [X, 'calendar', '2026-11-12 13:15', [
    ['fix the typo on the booking page it says grooomer', 'Fixed in one place.', 0]]],
  [C, 'waitlist', '2026-11-12 15:31', [
    ['turn the waitlist description into tickets', 'Created 9 tickets.', 5],
    ['theyre too long', 'Shortened each one.', 4],
    ['gus says he still doesnt know what it looks like. rewrite it clearer', 'Rewritten with clearer language and more examples.', 0]]],
  [C, 'weekly-update', '2026-11-13 09:05', [
    ['weekly update for margo again. 5 bullets max, number first, no emojis, she reads on her phone. this week: 9 new salons, waitlist tickets written, deposits PRD v4, two salons asked if we work on ipads (we do)', 'Here is your weekly update. ✨', 1],
    ['too long', 'Shortened.', 1],
    ['you put an emoji in again', 'Apologies, removed.', 0]]],
  [C, 'deposits', '2026-11-13 17:20', [
    ['reword the PRD intro so it sounds more confident', 'The introduction now uses more assertive language.', 0]]],
  [C, 'deposits', '2026-11-16 10:00', [
    ['write the board slide for deposits. use the 31% no show number. 3 lines', '31% of appointments are lost to no-shows. Deposits fix this.', 2],
    ['bigger. margo wants it to land', 'Nearly one in three dogs never shows up.', 1],
    ['ha ok looks good, sending it', 'Good luck with the board.', 0]]],
  [C, 'roadmap', '2026-11-16 14:02', [
    ['summarise the feature requests csv into themes', 'Five themes: Scheduling, Communication, Payments, Reporting, User Experience.', 2],
    ['those are the same 5 themes as last time', 'These themes reflect consistent patterns in the feedback.', 0]]],
  [X, 'calendar', '2026-11-17 19:41', [
    ['make the booking blocks draggable in the day view mock', 'Blocks can be dragged now.', 5],
    ['its jumping when i let go', 'Adjusted the snap.', 4],
    ['still jumping', 'Changed the rounding.', 6],
    ['no the other column', 'Applied to the second table column.', 3],
    ['too far', 'Reduced the offset.', 4],
    ['4px left', 'Moved 4px left.', 3],
    ['the dogs name is cut off', 'Widened the label.', 5],
    ['now the short ones look weird', 'Set a minimum width.', 4],
    ['short dogs i mean. short names', 'Understood.', 6],
    ['why is everything blue', 'Restored the colours.', 4],
    ['the 10:30 is on top of the 10', 'Fixed the overlap.', 5],
    ['now theres a gap', 'Closed the gap.', 4],
    ['bigger gap than that but not that big', 'Set to 6px.', 5],
    ['can you just look at it', 'I cannot see the screen. Could you describe it?', 3],
    ['ok so theres a blue box and its wrong', 'Which box?', 4],
    ['the tuesday one', 'This is a day view, so there is only one day.', 6],
    ['why did you take out tuesday', 'Tuesday was not in the mock.', 7],
    ['its jumping again', 'Reverted the rounding change.', 8],
    ['go back to how it was an hour ago', 'I can undo the last change.', 5],
    ['which version was the good one', 'I am not certain which one you preferred.', 9],
    ['make the text 1px smaller', 'Done.', 6],
    ['1px bigger', 'Done.', 8],
    ['its 10pm', 'Would you like to continue tomorrow?', 9],
    ['drag still doesnt work on my phone', 'I had only added mouse events. Adding touch.', 12],
    ['ok leave it ill ask gus', 'Understood.', 0]]],
  [C, 'waitlist', '2026-11-18 11:10', [
    ['write the launch post for the waitlist. make it punchy', 'Say goodbye to empty slots! Introducing Waitlist, the game-changing way to...', 2],
    ['punchier', 'Empty slots? Dead. Waitlist? Live.', 1],
    ['no less punchy it sounds like an energy drink', 'We are excited to announce Waitlist...', 2],
    ['it sounds like ai', 'Here is a more human version.', 2],
    ['can you make it sound like me', 'Absolutely! Here is a version in your voice.', 1],
    ['you dont know what i sound like do you', 'I do not have examples of your writing yet.', 0]]],
  [C, 'research', '2026-11-18 15:04', [
    ['write 5 interview questions for groomers about deposits', 'Here are five questions.', 2],
    ['good, ill call some next week', 'Sounds like a plan.', 0]]],
  [C, 'deposits', '2026-11-19 08:50', [
    ['margo is asking where 31% comes from. where does it come from', 'It is every booking in the export that did not take place: no-shows, cancellations and test bookings.', 2],
    ['it has the test salons in it??', 'Yes, 16 rows are from test salons.', 1],
    ['and cancellations', 'Yes, cancellations by customers and by salons are counted.', 2],
    ['ok write her a reply that sounds relaxed', 'Hi Margo! Great question. The 31% covers all lost appointments...', 0]]],
  [C, 'deposits', '2026-11-19 09:42', [
    ['change 31% to a significant share everywhere in the PRD', 'Replaced in 7 places.', 0]]],
  [C, 'weekly-update', '2026-11-20 09:10', [
    ['weekly update. you know the format', 'Happy to help! What format would you like?', 1],
    ['5 bullets. number first. no emojis. margo reads it on her phone', 'Got it. What happened this week?', 2],
    ['14 new salons, board went ok, waitlist in build, deposits PRD v6, support calls down a bit', 'Here is your update. 🐶', 1],
    ['the dog emoji is still an emoji', 'Removed.', 0]]],
  [C, 'waitlist', '2026-11-20 13:30', [
    ['3 subject lines for the waitlist email to salons', 'Here are three options.', 2],
    ['whats a normal open rate', 'Many emails see 20 to 40%.', 0]]],
  [C, 'roadmap', '2026-11-22 23:48', [
    ['is this q1 roadmap stupid. be honest', 'It is ambitious, but six of the items depend on deposits, which is undecided.', 4],
    ['ok but nicer', 'It is an exciting and ambitious roadmap!', 1],
    ['so its good', 'Yes, it is a strong plan.', 0]]],
  [C, 'deposits', '2026-11-23 10:15', [
    ['v7. make the PRD cover both options, deposit and card on file, so nobody is upset', 'Both options are now covered equally.', 0]]],
  [C, 'deposits', '2026-11-23 14:20', [
    ['write the user stories for deposits', 'As a groomer, I want to take a deposit, so that...', 3],
    ['do the ones for card on file too just in case', 'Added 12 more.', 0]]],
  [X, 'calendar', '2026-11-23 16:00', [
    ['change the button on the booking page from Submit to Book', 'Changed.', 25],
    ['change it back, margo liked submit', 'Changed back.', 0]]],
  [C, 'waitlist', '2026-11-24 09:45', [
    ['gus asked what happens on the groomers phone when a slot opens up. explain it in words he cant misunderstand', 'When a booking is cancelled, the groomer receives a notification that...', 6],
    ['longer, step by step', 'Expanded to 17 steps.', 0]]],
  [C, 'research', '2026-11-24 11:30', [
    ['how do dog groomers feel about no shows', 'Groomers often find no-shows frustrating.', 1],
    ['like in general', 'In general, they are a common pain point.', 0]]],
  [C, 'deposits', '2026-11-24 20:10', [
    ['what do other booking apps charge for deposits', 'Typically between 10% and 50%.', 2],
    ['are you sure', 'These are general estimates.', 1],
    ['ok put it in', 'Added to the competitor section.', 0]]],
  [C, 'weekly-update', '2026-11-25 08:40', [
    ['early update bc thanksgiving. 5 bullets, start with the number, NO EMOJIS, shes reading it on her phone at the airport. 6 new salons, waitlist nearly built, deposits PRD v8, nobody is working friday', 'Here is your update.', 2],
    ['shorter', 'Shortened to 5 one-line bullets.', 0]]],
  [C, 'waitlist', '2026-11-25 12:05', [
    ['make the waitlist launch post shorter', 'Shortened.', 2],
    ['now its too short', 'Extended slightly.', 0]]],
  [C, 'deposits', '2026-11-26 21:31', [
    ['make the PRD shorter. nobody read it', 'Reduced from 14 pages to 12.', 0]]],
  [C, '', '2026-11-28 10:20', [
    ['something to do with leftover turkey that isnt soup', 'Turkey tacos, or a pie.', 0]]],
  [C, 'deposits', '2026-11-30 10:02', [
    ['v9. final. take out card on file', 'Removed.', 6],
    ['actually leave it in as an appendix', 'Restored as Appendix C.', 0]]],
  [C, 'waitlist', '2026-11-30 13:40', [
    ['write a script for a 2 min demo of the waitlist for all hands on friday', 'Here is a two minute script.', 4],
    ['its just me reading out tickets', 'Made it more engaging.', 2],
    ['add a joke', 'Why did the poodle miss the appointment? It was a ruff day.', 1],
    ['take out the joke', 'Removed.', 0]]],
  [X, 'calendar', '2026-11-30 15:15', [
    ['export the day view mock as a png', 'Saved day-view.png.', 0]]],
  [C, 'deposits', '2026-12-01 09:20', [
    ['write an agenda for the meeting to decide deposits vs just better reminders', 'Here is a 60 minute agenda.', 2],
    ['add 15 min for open discussion', 'Added.', 0]]],
  [C, 'deposits', '2026-12-01 16:50', [
    ['summarise the meeting notes. we didnt decide', 'Summary: the team discussed deposits and reminders and did not reach a decision.', 2],
    ['make it sound like we decided something', 'The team aligned on continuing to explore both directions.', 0]]],
  [C, 'research', '2026-12-01 17:32', [
    ['marnie from the shed just rang support. a man turned up 9am with a soaking wet dog on the wrong day, stood in the doorway, and the dog shook all over her only dry towels. she was laughing so hard she had to call back. save this somewhere', 'Saved to notes/misc.md.', 3],
    ['anyway can you summarise the tickets', '42 tickets, mostly about rescheduling.', 0]]],
  [C, 'waitlist', '2026-12-02 10:10', [
    ['turn the all hands script into 6 slides, text only is fine', 'Here are 6 slides with 4 bullets each.', 4],
    ['less text', 'Reduced to 3 bullets each.', 0]]],
  [C, 'deposits', '2026-12-02 14:30', [
    ['theres a goldendoodle called kevin with 6 no shows at 4 salons lol. is that a bug', 'The rows look valid. It appears to be a real customer.', 2],
    ['ok not a bug. just kevin', 'Just Kevin.', 0]]],
  [X, 'calendar', '2026-12-02 17:05', [
    ['three salons try the day view on their phones monday. drag still doesnt work on a phone and it still jumps when you let go', 'I can add touch support and look at the snap. Should I change day-view.js?', 4],
    ['not now. gus will do it after the waitlist', 'Understood.', 0]]],
  [C, 'roadmap', '2026-12-02 23:10', [
    ['what should i actually do about deposits', 'There are several factors to consider.', 2],
    ['just tell me', 'It depends on your priorities.', 0]]],
  [C, 'weekly-update', '2026-12-03 08:55', [
    ['margo moved the update to thursdays. 5 bullets, number first, no emojis, shes reading it on her phone. 12 new salons, waitlist is built, deposits still open, all hands friday', 'Here is your update.', 1],
    ['shorter', 'Done.', 1],
    ['perfect. same again next week ok', 'Of course! I will remember.', 0]]],
  [X, 'calendar', '2026-12-03 11:20', [
    ['add the dogs name to the waitlist card', 'Added.', 0]]],
  [C, 'waitlist', '2026-12-03 15:02', [
    ['gus finished the waitlist. its not what i meant', 'What is different from what you expected?', 3],
    ['it texts everyone at once and the groomer doesnt pick. i wrote that she picks. its on page 3', 'Page 3 does say that the groomer picks.', 2],
    ['how do i tell him', 'Here is a kind way to phrase it.', 0]]],
];

const put = (rel, text, at) => {
  const p = join(OUT, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, text);
  if (at) utimesSync(p, at, at);
};
const local = (s) => new Date(s.replace(' ', 'T') + ':00-05:00');

function claudeLog(project, start, turns, id) {
  const cwd = project ? `${HOME}/work/${project}` : HOME;
  const lines = [];
  let parent = null, t = local(start).getTime(), n = 0;
  const base = (ms) => ({ isSidechain: false, userType: 'external', entrypoint: 'cli', cwd, sessionId: id, version: '2.1.320', gitBranch: '', uuid: uuid(id + n++), timestamp: new Date(ms).toISOString() });
  const add = (o) => { const l = { parentUuid: parent, ...o }; parent = l.uuid; lines.push(l); };
  const ask = (text, o) => add({ type: 'user', message: { role: 'user', content: text }, promptId: uuid(id + 'p' + n), permissionMode: 'default', ...o });
  const reply = (content, ms) => add({ type: 'assistant', message: { id: 'msg_' + uuid(id + 'm' + n).slice(0, 8), type: 'message', role: 'assistant', model: 'claude-sonnet-5', content, stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 2100 + n * 40, cache_creation_input_tokens: 0, cache_read_input_tokens: 9000, output_tokens: 180 + n * 7 } }, requestId: 'req_' + uuid(id + 'r' + n).slice(0, 8), ...base(ms) });
  lines.push({ type: 'mode', mode: 'normal', sessionId: id });
  turns.forEach(([you, they, wait], i) => {
    if (i === 0) ask('<system-reminder>\nThe date is ' + start.slice(0, 10) + '.\n</system-reminder>', { isMeta: true, ...base(t) });
    ask(you, base(t));
    if (i === 0 && project) {
      const tool = 'toolu_' + uuid(id + 'tool').slice(0, 10);
      reply([{ type: 'tool_use', id: tool, name: 'Glob', input: { pattern: '**/*' } }], t + 4000);
      add({ type: 'user', message: { role: 'user', content: [{ tool_use_id: tool, type: 'tool_result', content: 'Found files' }] }, toolUseResult: { numFiles: 4 }, ...base(t + 5000) });
    }
    reply([{ type: 'text', text: they }], t + 25000);
    t += Math.max(wait, 1) * 60000;
  });
  lines.push({ type: 'last-prompt', lastPrompt: turns.at(-1)[0], sessionId: id });
  put(`.claude/projects/${cwd.replace(/[^A-Za-z0-9]/g, '-')}/${id}.jsonl`, lines.map((l) => JSON.stringify(l)).join('\n') + '\n', new Date(t));
}

function codexLog(project, start, turns, id) {
  const cwd = `${HOME}/work/${project}`, lines = [];
  let t = local(start).getTime(), n = 0;
  const add = (type, payload, ms = t) => lines.push({ timestamp: new Date(ms).toISOString(), ordinal: n++, type, payload });
  const msg = (role, text, ms) => add('response_item', { type: 'message', id: 'msg_' + uuid(id + n).slice(0, 8), role, content: [{ type: role === 'assistant' ? 'output_text' : 'input_text', text }] }, ms);
  add('session_meta', { id, session_id: id, timestamp: new Date(t).toISOString(), cwd, originator: 'codex_cli_rs', cli_version: '0.168.0', source: 'cli', model_provider: 'openai' });
  msg('user', `<environment_context>\n  <cwd>${cwd}</cwd>\n  <shell>zsh</shell>\n</environment_context>`);
  turns.forEach(([you, they, wait], i) => {
    const turn = uuid(id + 'turn' + i);
    add('event_msg', { type: 'task_started', turn_id: turn, started_at: t, model_context_window: 258000 });
    add('turn_context', { turn_id: turn, cwd, approval_policy: 'on-request', model: 'gpt-5.5-codex', effort: 'medium', summary: 'auto' });
    msg('user', you);
    add('event_msg', { type: 'item_completed', thread_id: id, turn_id: turn, item: { type: 'UserMessage', id: uuid(turn), content: [{ type: 'text', text: you }] } });
    const call = 'call_' + uuid(turn + 'c').slice(0, 8);
    add('response_item', { type: 'custom_tool_call', id: call, status: 'completed', call_id: call, name: 'apply_patch', input: '*** Begin Patch' }, t + 9000);
    add('response_item', { type: 'custom_tool_call_output', call_id: call, output: [{ type: 'input_text', text: 'ok' }] }, t + 10000);
    msg('assistant', they, t + 30000);
    add('event_msg', { type: 'token_count', info: { total_token_usage: { input_tokens: 5200 * (i + 1), cached_input_tokens: 4000 * i, output_tokens: 240 * (i + 1), reasoning_output_tokens: 80, total_tokens: 5520 * (i + 1) } } }, t + 31000);
    add('event_msg', { type: 'task_complete', turn_id: turn, last_agent_message: they, duration_ms: 31000 }, t + 31000);
    t += Math.max(wait, 1) * 60000;
  });
  const d = start.slice(0, 10);
  put(`.codex/sessions/${d.replaceAll('-', '/')}/rollout-${d}T${start.slice(11).replace(':', '-')}-00-${id}.jsonl`, lines.map((l) => JSON.stringify(l)).join('\n') + '\n', new Date(t));
}

// ---------- the bookings export: 400 rows, 37 real no-shows, 124 that "did not happen" ----------
function bookings() {
  const r = rng(1107), pick = (a) => a[Math.floor(r() * a.length)];
  const salons = ['The Damp Corgi', "Marnie's Shed", 'Poodle Logistics', 'Second Rinse', 'Gerald', 'The Tall Schnauzer', 'Low Bark', 'Wet Wednesday'];
  const dogs = [['Biscuit', 'cockapoo'], ['Susan', 'pug'], ['Admiral', 'newfoundland'], ['Noodle', 'whippet'], ['Trevor', 'shih tzu'], ['Pickle', 'dachshund'], ['Mabel', 'labrador'], ['Gravy', 'spaniel'], ['Dr. Paws', 'bichon'], ['Olive', 'poodle'], ['Big Ron', 'chihuahua'], ['Hazel', 'terrier'], ['Toast', 'corgi'], ['Linda', 'afghan hound'], ['Moss', 'border collie'], ['Duke', 'yorkie']];
  const services = [['wash and dry', 35], ['full groom', 62], ['nails', 15], ['de-shed', 48], ['puppy first visit', 30]];
  const rows = [];
  for (let i = 0; i < 400; i++) {
    const day = new Date(Date.UTC(2026, 8, 1) + Math.floor((i / 400) * 61) * 864e5).toISOString().slice(0, 10);
    const [dog, breed] = pick(dogs), [service, price] = pick(services);
    rows.push({ booked_for: day, time: `${String(9 + Math.floor(r() * 8)).padStart(2, '0')}:${pick(['00', '30'])}`, salon: pick(salons), customer: 'C' + String(100 + Math.floor(r() * 170)), dog, breed, service, price, visits_before: r() < 0.3 ? 0 : 1 + Math.floor(r() * 14), days_booked_ahead: 1 + Math.floor(r() ** 2 * 27), reminder_sent: r() < 0.55 ? 'yes' : 'no', status: 'completed' });
  }
  const order = rows.map((_, i) => i).sort((a, b) => ((a * 7919) % 400) - ((b * 7919) % 400));
  const take = (n) => order.splice(0, n).map((i) => rows[i]);
  take(16).forEach((b, i) => Object.assign(b, { status: i % 3 ? 'cancelled_by_salon' : 'cancelled_by_customer', salon: 'TEST SALON (do not use)', customer: 'TEST', dog: i % 2 ? 'asdf' : 'test dog', breed: 'test', reminder_sent: 'no' }));
  take(49).forEach((b) => Object.assign(b, { status: 'cancelled_by_customer' }));
  take(22).forEach((b) => Object.assign(b, { status: 'cancelled_by_salon' }));
  const gone = take(37);
  gone.forEach((b, i) => {
    b.status = 'no_show';
    if (i < 6) Object.assign(b, { customer: 'C142', dog: 'Kevin', breed: 'goldendoodle', service: 'full groom', price: 62, salon: ['The Damp Corgi', "Marnie's Shed", 'Second Rinse', 'Gerald'][i % 4], visits_before: 0, days_booked_ahead: 15 + i * 2, reminder_sent: 'no' });
    else if (i < 29) Object.assign(b, { visits_before: 0, days_booked_ahead: 14 + Math.floor(r() * 20), reminder_sent: r() < 0.15 ? 'yes' : 'no' });
    else Object.assign(b, { visits_before: 2 + (i % 5), reminder_sent: i % 4 ? 'no' : 'yes' });
  });
  const head = Object.keys(rows[0]);
  return [head.join(','), ...rows.map((b) => head.map((k) => (/,/.test(b[k]) ? `"${b[k]}"` : b[k])).join(','))].join('\n') + '\n';
}

const { files } = await import('./files.mjs');
rmSync(OUT, { recursive: true, force: true });
S.forEach(([engine, project, start, turns], i) => (engine === C ? claudeLog : codexLog)(project, start, turns, uuid('tubside' + i)));
put('work/deposits/data/bookings_sep_oct.csv', bookings());
for (const [rel, text] of Object.entries(files)) put('work/' + rel, text);
writeFileSync(join(dirname(OUT), 'sample.json'), JSON.stringify({ firstName: 'Nell', home: HOME, now: '2026-12-03T22:00:00.000Z', label: 'Nell, product manager at Tubside (made up)', sessions: S.length }, null, 2) + '\n');
console.log(S.length, 'sessions,', S.reduce((a, s) => a + s[3].length, 0), 'messages');
