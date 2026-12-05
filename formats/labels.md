---
id: labels
dim: 1
label: Labels
file: data.json
maxMinutes: 2
makers: investor, expert
---
# Make: labels

The player's own real items, sorted under names you chose, in **`data.json`**. The game draws it as a wall of cards in columns. The value is in the names. A person should read the column heads, laugh or wince, and know what to do differently on Monday.

## The file, exactly this shape

```json
{
  "title": "max 8 words",
  "question": "the question this sort answers, one sentence",
  "labels": [
    { "name": "max 5 words", "means": "one sentence: the test an item passes to land here", "do": "what to do with everything in here, max 8 words" }
  ],
  "rows": [
    { "item": "the item in its original words, max 140 characters", "label": "exactly one of the names above", "why": "max 12 words, about this item only", "source": "where it came from: file and row, or date and project" }
  ],
  "takeaway": "what the sort shows that the pile did not, max 30 words",
  "notSorted": "what you left out and why, or an empty string"
}
```

Valid JSON, UTF-8, no comments, nothing else in the folder.

## How to sort

1. **Find the pile.** Feature requests, tickets, interview lines, ideas, a month of asks. Use the biggest real one you can reach. 12 to 40 rows. If there are more, take a fair slice (all of one kind, or every nth) and say which in `notSorted`. Fewer than 10 real items: sort the player's own asks instead.
2. **Read all of it before naming anything.**
3. **Choose four to six names that force a decision.** A good name is a verdict or a situation, said the way a person would say it: *They already left over this*, *Asked once, by someone loud*, *We shipped this, nobody noticed*, *A setting pretending to be a feature*. A bad name is a department or a theme: *UX*, *Performance*, *Quick wins*, *Other*, *High / Medium / Low*.
4. **One test per name.** Two people using your `means` line should put the same item in the same place. If you are torn over many items, the names are wrong: fix the names.
5. **One name should be uncomfortable**, and at least one should be bigger than expected. No name may hold more than half of the rows or fewer than two.
6. **Copy items, do not improve them.** Original spelling, trimmed with … if long. Never merge two into one and never write one yourself.
7. `why` says what in this item put it there. Not a restatement of the label.

Order `labels` by what matters most. Order `rows` inside a label with the strongest example first. Count your columns and make sure that any number in `takeaway` is the number in the file. The game prints how many rows sit under each name, so a number in a `name`, `means` or `do` line is that count, or says that only some are shown ("5 of 31").

## What bad looks like

Five themes any AI would give any product. Reasons like "improves user experience". Invented rows to fill a column. A takeaway that says "there are several areas to improve".
