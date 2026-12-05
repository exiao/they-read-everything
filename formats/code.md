---
label: Code
---
# Make: code

A real change to the player's own code, in the current folder. The folder is a separate copy of their repository on its own branch: their checkout and every other branch stay as they were. The game commits your change on this branch after you finish and shows them the diff. They keep the branch or throw it away.

## How

1. **Read before you touch.** Find the files the job is about and read them through. Follow the thing end to end once. Most wrong fixes are right fixes in the wrong place.
2. **The smallest change that does the whole job.** Change what the job needs and nothing else: no reformatting, no renaming, no new dependencies, no new framework, no tidying of code nobody asked about. Match the style that is there.
3. **Fix the cause.** If the same mistake is in two places, fix both.
4. **Work one case through by hand** in your head against the new code: the normal case, the empty case, the second go.
5. If the job needs a note for whoever reviews it, put it in the code as a short comment where it matters, not in a new file.

## Limits

Edit files in the current folder only. Never touch `.git`, never create commits or branches: the game does that. No secrets, no `.env`, no keys. No network. Do not add files that are not part of the change (no notes, no backups, no copies).

## What bad looks like

A rewrite when a fix was asked for. A change that only works with a mouse when the problem was a phone. Comments that explain what the code obviously does. "TODO" in place of the work.
