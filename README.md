# They Read Everything

A 2D game on top of your own coding agent. Six AI teammates read your last month of chats with Claude Code, Codex or Gemini. Each walks up, tells you one true thing about how you worked, in your own words, and offers to make something real from it. You judge it. They remember.

## Run it

Paste this into Claude Code, Codex or Gemini:

```
Open https://they-read-everything.surge.sh/llms.txt and follow the instructions to set up They Read Everything on my computer.
```

Or do it yourself:

```bash
node server.mjs            # your own chats, in the browser
node server.mjs --sample   # a made-up product manager's month
```

Node 20.11 or later (22.15 for Codex chats that are stored compressed), nothing to install. At least one of `claude`, `codex`, `agy` or `gemini` on the computer and signed in. With Chrome installed, made pages are opened and checked before you see them. With ffmpeg as well, films become mp4.

Options: `--days 30`, `--port 4747`, `--no-open`, `--data <home folder>` to read another home. `TEAM_HOME=<folder>` keeps all state, and the skills it writes, in that folder.

## What it reads, and where it goes

| | |
|---|---|
| Reads | `~/.claude/projects`, `~/.codex/sessions`, `~/.gemini`. Only what you typed counts. |
| Takes out first | Keys, tokens, passwords, emails, phone numbers. |
| Sends | The strongest of those lines, to the AI you picked, through its own command line tool. Nowhere else. |
| Project folders | Only when you leave the switch on, one folder for one job, read only, never `.env` or keys. Gemini cannot be held to one folder, so it gets the text of matching files instead. |
| Keeps | `~/.ambition-team`: the reading, what you taught them, the made things. Delete it to start over. |
| Writes elsewhere | Only "Take the team to your own AI": six skills, listed first. It never replaces a file it did not write. |
| Made pages | Run in a sealed frame from a second port, with ordinary network requests blocked and no way to reach the game. Pages that name WebRTC or frames are refused. That is a strong fence, not a perfect one. |

Uses your own plan: one reading and six quick fact checks a day, then one job for each thing you ask for.

## How a finding stays true

Code checks that the quote was typed, and takes its date, project and count from the log. Then a second quick call (`prompts/check.md`) corrects or drops any sentence round it that the records do not carry. "That's not right" removes one for good. What you have heard is not told again.

## Change it

- **How someone thinks or talks:** `people/<id>.md`. `focus` picks which of your lines they see, `makes` what they can make.
- **How good a form has to be:** `formats/<id>.md`. The first of its `makers` gets it when a piece goes bigger.
- **A new person:** the file in `people/`, the same line in `web/ui/people.js`, their look in `web/world/people.js` and `portrait.js`, a desk in `web/world/room.js`, their lines in `web/copy.json`.
- **A new form:** the file in `formats/`, its name in `server/cast.mjs` and `web/ui/people.js`, where it hangs in `setWork` (`web/world/world.js`), two words in `copy.json`.
- **Everything the game says:** `web/copy.json`.

## Check it

```bash
node --test test/*.test.mjs   # redaction, log reading, truth checks, ports, limits
```


Memory follows Park et al., [Generative Agents](https://arxiv.org/abs/2304.03442).
