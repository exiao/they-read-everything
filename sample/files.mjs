// Nell's project folders, as text. month.mjs writes them to sample/home/work. All made up.
export const files = {};

const PRD = `# PRD: Deposits for bookings (v9 FINAL)

Owner: Nell. Reviewers: Margo (CEO), Gus (engineering), Teddy (support). Status: still in review.

## 1. Summary

No-shows cost groomers a significant share of their appointments. Deposits will give salons confidence and protect their income.

## 2. What customers say

> "I was sceptical at first, but honestly, deposits would make my Mondays easier."
> Independent groomer, two tables

Interviews with 8 groomers confirm that no-shows hurt and that phones interrupt work.

## 3. Goals

- Reduce no-shows by a significant share
- Keep groomers happy
- Keep dog owners happy
- Not upset anybody

## 4. Options

We are exploring both a deposit and better reminders. Card on file is in Appendix C.

| | Deposit | Better reminders |
|---|---|---|
| Who pays | Dog owner, 20% when booking | Nobody |
| Build | 5 to 6 weeks (Gus) | 1 week (Gus) |
| Refunds | 6 scenarios, see section 7 | None |
| Risk | Regulars annoyed | Might not be enough |

## 5. Competitors

Other booking apps typically charge between 10% and 50%. [source?]

## 6. User stories

1. As a groomer, I want to take a deposit, so that people turn up.
2. As a groomer, I want to choose who pays a deposit, so that I do not insult Mrs. Hale.
3. As a dog owner, I want my deposit back if my dog is ill.
(21 more in the sheet)

## 7. Refund scenarios

Dog ill. Owner ill. Groomer ill. Snow. Dog too dirty. Wrong dog.

## 8. Success metrics

To be agreed once we know which option we are doing.

## 9. Open questions

- Deposit or reminders? (open since v1)
- Everyone, or only new customers?
- Where did the original no-show number come from?

## Appendix C: Card on file

In or out: to be decided.
`;
files['deposits/PRD_deposits_v9_FINAL.md'] = PRD;

files['deposits/data/README.txt'] = `bookings_sep_oct.csv
400 bookings booked for 1 Sep to 31 Oct 2026, exported by Teddy from 8 salons.
status: completed, cancelled_by_customer, cancelled_by_salon, no_show
no_show means the dog never came and nobody called.
Rows where the salon is "TEST SALON (do not use)" are ours. Sorry. Teddy
`;

files['deposits/notes/meeting-1-dec.md'] = `# Deposits or reminders, 1 Dec, 75 min

There: Margo, Gus, Teddy, Nell

- Margo: the board remembers "one in three dogs". She needs the real number before Friday.
- Gus: reminders is a week. Deposits is five or six, mostly refunds. Wants to know who decides.
- Teddy: support hears about rescheduling ten times for every no-show.
- Teddy: the no-shows he remembers are nearly all people nobody has met before.
- Gus: so could we do deposits only for new people? Margo: maybe. Nell: will add to PRD.
- 15 min open discussion. Talked about Gus's boiler.
- Decision: none. Meet again.
`;

files['weekly-update/sent.md'] = `# What Nell actually sent Margo (after fixing it by hand)

## Fri 6 Nov
- 11 new salons this week.
- Double booking bug is fixed (Gus).
- Waitlist: spec started.
- Deposits: first draft of the PRD.
- Support is swamped with people moving appointments. I need a decision on who owns that.

## Fri 13 Nov
- 9 new salons.
- Waitlist tickets are with Gus.
- Deposits PRD is on v4. Still choosing between deposits and reminders.
- Two salons asked if we work on iPads. We do. Nobody can find where we say so.

## Fri 20 Nov
- 14 new salons, best week since spring.
- Board went fine.
- Waitlist is being built.
- Deposits: v6. You asked about the 31%. I owe you a better answer.

## Wed 25 Nov
- 6 new salons (short week).
- Waitlist nearly built.
- Deposits: v8.
- Nobody is working Friday, including me.
`;

files['waitlist/waitlist-description-v4.md'] = `# Waitlist (description for Gus, v4)

**Page 1.** Salons lose money when a dog cancels late. The waitlist lets a salon fill the slot.

**Page 2.** Owners can join the waitlist for a day. They give the dog's name, the service and the times that they can do. A salon usually has between 3 and 12 dogs waiting for a Saturday.

**Page 3.** When a booking is cancelled the groomer sees the open slot (for example Saturday 10:30, 90 minutes, table 2). Under it are the dogs who are waiting and would fit, best fit first. The groomer picks one. That owner, and only that owner, gets a text: "A 10:30 has opened up for Biscuit on Saturday. Want it? Reply YES within 20 minutes." If they say yes the slot fills. If they say no, or nothing for 20 minutes, the groomer is asked to pick the next dog.

**Page 4.** If two people say yes: cannot happen, because only one is asked at a time.

**Page 5 to 7.** States and transitions.

Groomers look at this with wet hands, on a phone propped against the shampoo.
`;

files['waitlist/all-hands-script.md'] = `# All hands, Friday 4 Dec, 2 minutes

Slide 1: Waitlist. Slide 2: The problem. Slide 3: The solution. Slide 4: How it works. Slide 5: Benefits. Slide 6: Next steps.

"Hi everyone. Today I want to talk about the waitlist. When a booking is cancelled, salons are left with an empty slot. The waitlist lets them fill it. The groomer sees a list of waiting dogs. They choose one. The owner gets a text. Benefits include fewer empty slots and happier salons. Next steps are rollout to 20 salons."

(joke removed)
`;

files['waitlist/support-chats.md'] = `# Chats Teddy saved for me (names of owners removed)

- The Damp Corgi, 9 Nov: "lost the 10.30 again. by the time ive dried my hands and rung three people its eleven and theres no point"
- Poodle Logistics, 12 Nov: "I keep the waiting list on the back of a dog food bag. It is a good system until we finish the dog food."
- Second Rinse, 17 Nov: "Don't text all of them!! I did that once. Four dogs came. One slot. One of them was a Newfoundland."
- Low Bark, 18 Nov: "if i could just tap a dog and carry on that would be the whole thing"
- Gerald, 24 Nov: "Can it ring instead of beep. I am deaf in the left ear and the dryer is on the right"
`;

const iv = (n, who, date, body) => { files[`research/interviews/${n}.md`] = `# ${who}\n\nCall, ${date}, about 25 min. Notes by Nell.\n\n${body.trim()}\n`; };
iv('01-the-damp-corgi', 'Fern, The Damp Corgi, two tables', '6 Oct', `
No-shows: "maybe one a week. I know exactly who it'll be. It's always somebody new who booked ages ago and forgot they've got a dog."
Deposits: "From Mrs. Hale? She's been coming nineteen years. She'd never speak to me again. She'd be right."
Real headache is the phone. Hands are wet, it rings, it's someone moving Thursday to Friday. Nine or ten a day.
A cancellation at 8am is worse than a no-show, because she tries to fill it and burns half an hour.`);
iv('02-poodle-logistics', 'Idris, Poodle Logistics, four tables', '7 Oct', `
Already takes a deposit, by bank transfer, £10, new customers only. "New dog, new rules. After three visits you're family."
Says it works. No-shows "almost nil" since. Does not want software to do it for regulars by accident.
Waiting list is on a dog food bag.`);
iv('03-marnies-shed', "Marnie, Marnie's Shed, one table", '8 Oct', `
"I don't get no-shows, love. I get turn-ups. They come on the wrong day with the dog already wet."
Laughed at the word deposit. Would not use it. Texts everyone herself the night before, from bed. "That's my system. Me, in bed."
Wishes the texts sent themselves but still sounded like her.`);
iv('04-second-rinse', 'Dace, Second Rinse, three tables', '9 Oct', `
Would like deposits "for Saturdays only, and only for the big dogs". A Newfoundland that does not come is two hours gone.
Once texted the whole waiting list about one slot. Four dogs came.
Reminders: "The ones who get the text come. The ones who book on the phone don't get the text. Nobody types their number in."`);
iv('05-gerald', 'Gerald, Gerald, one table', '13 Oct', `
Did not want to talk about software. Talked about his knee.
"If they don't come I have a sandwich."
Deposits: "I'd have to give it back when they cried. They always cry."`);
iv('06-the-tall-schnauzer', 'Bea and Tom, The Tall Schnauzer, two tables', '14 Oct', `
Disagree with each other. Tom wants deposits. Bea does the front desk and does not want to be the one to explain it.
Bea: "It's always people who've never been before. If they've met me they turn up."
Both want to see tomorrow on one screen without scrolling.`);
iv('07-low-bark', 'Sunny, Low Bark, mobile van', '15 Oct', `
Drives to the dog, so a no-show is an empty driveway. "I've stood in the rain ringing a bell with a dryer under my arm."
Would not take deposits ("I'm in their house, it's awkward"), but wants a text on the morning that says she is on her way and they have to answer it.`);
iv('08-wet-wednesday', 'Col, Wet Wednesday, five tables', '20 Oct', `
Biggest salon. Expected to be the keenest. Is not.
"The deposit isn't the problem. The refund is the problem. Every refund is a conversation and I've got five dogs drying."
Stopped taking bookings more than two weeks ahead from new people. "Sorted most of it overnight."`);

files['research/notes/misc.md'] = `# Misc, do something with these

- 1 Dec. Marnie rang. A man turned up at 9am on the wrong day with a soaking wet dog, stood in the doorway, and the dog shook all over her only dry towels. She was laughing so hard that she had to call back.
- A goldendoodle called Kevin. Six no-shows, four salons.
- Gerald: "If they don't come I have a sandwich."
`;

const reqs = `The Damp Corgi|2026-10-02|let me move a booking without opening it
The Damp Corgi|2026-10-06|can the owner move it themselves so they stop ringing me
Poodle Logistics|2026-10-07|Deposit for NEW customers only. Not regulars. Please not regulars.
Poodle Logistics|2026-10-07|a colour for dogs that bite
Second Rinse|2026-10-08|Text people who booked by phone as well, not only the ones who booked online
Second Rinse|2026-10-09|90 minute slots. A Newfoundland is not 60 minutes
Gerald|2026-10-13|make the writing bigger
Gerald|2026-10-13|make the writing bigger please
The Tall Schnauzer|2026-10-14|see all of tomorrow on one screen
The Tall Schnauzer|2026-10-14|Tom wants deposits. Ignore Tom (Bea)
Low Bark|2026-10-15|"on my way" text that they have to answer
Low Bark|2026-10-15|the app in the van when there is no signal
Wet Wednesday|2026-10-20|stop new people booking more than 2 weeks ahead
Wet Wednesday|2026-10-20|print the day. On paper. For the wall
Marnie's Shed|2026-10-21|reminders that sound like me and not like a bank
Marnie's Shed|2026-10-21|can it send them at 9 at night from bed but without me
Curl Up and Dry|2026-10-22|Does it work on an iPad?
Curl Up and Dry|2026-10-22|owner to add a photo so I know what I am getting
Dogstar Deluxe|2026-10-23|AI that suggests haircuts
Dogstar Deluxe|2026-10-23|loyalty points and tiers (gold, platinum)
Dogstar Deluxe|2026-10-23|an app for the dog's birthday
The Damp Corgi|2026-10-27|when someone cancels tell me who else wants it
Second Rinse|2026-10-27|waiting list where I PICK. not a free for all
Poodle Logistics|2026-10-28|waiting list that is not on a dog food bag
Harbour Hounds|2026-10-28|two dogs, one family, one booking
Harbour Hounds|2026-10-29|same family again. they have a third dog now
Low Bark|2026-10-30|map of my day in order
Wet Wednesday|2026-10-30|owners ring to ask what time they are. they have a text. they ring anyway
The Tall Schnauzer|2026-11-02|does this work on ipad
Gerald|2026-11-03|louder beep
Curl Up and Dry|2026-11-04|let people move their own appointment, it is most of my calls
Harbour Hounds|2026-11-05|notes that stay with the dog (hates the dryer, loves cheese)
Second Rinse|2026-11-06|notes on the dog! not on the booking! I write it every time
Dogstar Deluxe|2026-11-09|dark mode
Margo|2026-11-09|one in three dogs, can we do something big with that
Margo|2026-11-10|could it have a chat thing
Wet Wednesday|2026-11-11|export to my accountant. she is frightening
Marnie's Shed|2026-11-12|when they come on the wrong day can it tell me when their right day was
The Damp Corgi|2026-11-13|move it from the text. reply with a new time
Harbour Hounds|2026-11-16|ipad?
Low Bark|2026-11-17|take the card at the door
Gerald|2026-11-18|I turned it off and on and it is all right now`;
files['research/feature-requests.csv'] = 'salon,date,request\n' + reqs.split('\n').map((l) => { const [s, d, r] = l.split('|'); return `${s},${d},"${r.replace(/"/g, '""')}"`; }).join('\n') + '\n';

files['roadmap/q1-ideas.md'] = `# Q1 ideas (unsorted)

1. Deposits
2. Better reminders
3. Reminders for phone bookings
4. Waitlist
5. Owners move their own booking
6. iPad page on the website that says it works on iPad
7. Dog notes that stay with the dog
8. Two dogs, one booking
9. 90 minute slots
10. Print the day
11. Van mode, no signal
12. "On my way" text
13. Bigger writing
14. AI haircut suggestions (Margo saw one)
15. Loyalty points
16. Chat thing
17. Card at the door
18. Accountant export
19. Owner app
20. Dark mode
21. A number for the board
22. Something for spring

Team in Q1: Gus, half of Priti, and whoever we hire.
`;

files['calendar/day-view.html'] = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Day view mock</title>
<style>body{font:14px sans-serif;margin:16px}.day{position:relative;width:320px;height:560px;border:1px solid #999;background:repeating-linear-gradient(#fff 0 69px,#eee 69px 70px)}.b{position:absolute;width:150px;background:#88a;color:#fff;padding:4px;box-sizing:border-box;cursor:grab;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}</style>
<!-- 9:00 is 0px, one hour is 70px. Table 1 left, table 2 right. Drag still jumps on drop, see Tue 17 Nov. Ask Gus. -->
<div class="day" id="day"></div>
<button>Submit</button>
<script src="day-view.js"></script>
`;

files['calendar/day-view.js'] = `// Day view mock. Bookings from the export, Tuesday 17 Nov, The Damp Corgi.
const HOUR = 70, START = 9, TABLES = [6, 164];
const bookings = [
  { time: '09:00', mins: 60, table: 0, dog: 'Biscuit', what: 'wash and dry' },
  { time: '10:00', mins: 30, table: 1, dog: 'Susan', what: 'nails' },
  { time: '10:30', mins: 90, table: 0, dog: 'Admiral', what: 'full groom, big' },
  { time: '13:00', mins: 60, table: 1, dog: 'Dr. Paws', what: 'de-shed' },
];
const day = document.getElementById('day');
const topOf = (t) => { const [h, m] = t.split(':').map(Number); return (h - START) * HOUR + (m / 60) * HOUR; };
const timeAt = (y) => { const m = Math.round(y / HOUR * 60); return String(START + Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };

function draw() {
  day.innerHTML = '';
  for (const b of bookings) {
    const el = document.createElement('div');
    el.className = 'b';
    el.style.top = topOf(b.time) + 'px';
    el.style.left = TABLES[b.table] + 'px';
    el.style.height = (b.mins / 60) * HOUR + 'px';
    el.textContent = b.time + ' ' + b.dog + ', ' + b.what;
    el.onmousedown = (e) => drag(e, b, el);
    day.appendChild(el);
  }
}

// Mouse only. Snaps to 15 minutes on drop.
function drag(e, b, el) {
  const startY = e.clientY, startTop = topOf(b.time);
  const move = (m) => { el.style.top = startTop + (m.clientY - startY) + 'px'; };
  const up = (m) => {
    document.removeEventListener('mousemove', move);
    document.removeEventListener('mouseup', up);
    const y = startTop + (m.clientY - startY);
    // snap: quarter hours
    const snapped = Math.round(y / (HOUR / 4)) * (HOUR / 4) + HOUR / 4;
    b.time = timeAt(snapped);
    const x = m.clientX - day.getBoundingClientRect().left;
    b.table = x > 160 ? 1 : 0;
    draw();
  };
  document.addEventListener('mousemove', move);
  document.addEventListener('mouseup', up);
}

draw();
`;
