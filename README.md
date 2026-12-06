# How to be ambitious with AI

A game that plays out the article "How to be more ambitious with AI": delegate instead of doing it yourself, give agents your context, confirm their understanding, use several focused agents at once, and build improvement loops. Six teammates live in a top-down tile world and take on real unfinished work from your last month of chats: Ines (designer), Omar (investor), Kit (engineer), Dot (marketer), Milo (storyteller), and Wren (subject expert).

## Run it

Paste this into Claude Code, Codex or Gemini:

```
Open https://ambitious-with-ai.surge.sh/llms.txt and follow the instructions to set up How to be ambitious with AI, a game, on my computer.
```

Or do it yourself:

```bash
node server.mjs            # your own chats
node server.mjs --sample   # a made-up month
```

The first command reads your own chats. The second plays a made-up product manager's month ("Nell"). Requires Node 20.11 or later (22.15 for Codex chats stored compressed), working `git`, and at least one of `claude`, `codex`, `agy`, or `gemini` installed and signed in. Nothing to install. Optional: Chrome (checks made pages first) and `ffmpeg` (turns films into mp4). Options: `--days 30`, `--port 4747`, `--no-open`, `--data <home folder>` to read another home's chats, and `TEAM_HOME=<folder>` to keep all state and writes in that folder.

## What happens

Your own agent reads your last month of chats. A board shows up to five missions from real unfinished work. Code checks every quote against your logs for date, project, and chat count. A quick call then reads each quoted chat to its end (how the AI ended that answer, every later line you typed, the AI's last words) and drops what was already done, withdrawn, or out of reach, and corrects what the records do not carry. A mission it cannot check, or one whose chat is too long to read whole, stays off the board. Each card names one teammate, cites your words, and gives a one-line reason saying what happened and what should have happened. It also says what it makes (doc, table, page, code, film, or game) and where it will land. Press **Go** or **Stop**. On Go, the teammate reads only the quoted lines and the two either side of each and says a one-sentence plan, which is the card's first working line and their speech bubble; the work starts right after it, up to three at once, and **Stop** is there the whole time. Each job sees the last eight pieces the others handed over and, of each doc or table, the first 4,000 characters (redacted); what is further down a long file is not seen. Delivered work lands on its own (below) and shows as a file you can open: the file name, and **Try it** for pages, games and a code change to a page, with the changed files one tap away. **See work** opens the rest. Then **Comment** or **Stop**: the teammate suggests two or three short comments to tap, or you type your own; the comment becomes the note for the next version, and its lasting part becomes a rule for next time. Tap any teammate, in the room or in the row of faces on the board, to type a new request, which becomes a card. Work you started stays on the board through a new reading until you stop it. A corner icon opens the Logbook to read your local chats turn by turn (tool calls folded), search what you typed, and jump from any quote to its exact turn. When you are done, **Teach my AI** writes six skills and a short marked block of lines for your agent. In the sample it writes only the six skills, without Nell's rules, and shows the command to play your own month.

## Where the work lands

Code, in a git project, commits to a new branch `team/<name>`, which the game never checks out. Each attempt (the first and every Comment) runs in a fresh worktree of its own in `~/.ambition-team/work/`, and the branch moves only if it is still where the attempt began. Once the work is committed, that worktree is removed with a plain `git worktree remove`, only if nothing else is in it. An attempt that fails or is interrupted leaves its worktree exactly as it was, and the card says where. The game never resets, cleans or force-removes anything, never pushes, and never changes your checkout or other branches. A clean or smudge filter your git config sets for the repo (git-lfs is one) runs as it does for any checkout; hooks, signing and diff tools do not. A doc, table, page, film or game is made in `~/.ambition-team/work/` and, once delivered, copied into your project folder (git or not) under a name nothing has yet (`name-2.md`), never over anything; each version after a Comment lands beside the last. With no folder, files stay in `~/.ambition-team/work/`. With Gemini, code becomes a patch file there.

**Stop** takes the card off the board; nothing the game made is deleted. A card not started just goes. A job at work stops, and its attempt stays where it is, as any unfinished one does. Delivered work stays where it landed: the files in your folder, the `team/` branch, and the job's folder in `~/.ambition-team/work/`. The game says where, so you can delete what you do not want yourself.

## What it reads and where it goes

| Topic | What happens |
| --- | --- |
| Reads | `~/.claude/projects`, `~/.codex/sessions`, and `~/.gemini` for ticked agents. Only what you typed counts; pasted text is kept apart and never quoted as yours. |
| Strips first | Keys, tokens, passwords, emails, and phone numbers are removed before anything is stored or sent. |
| Sends | Selected lines, project file names, and the AI's turns around a quote go only to the coding agents on your computer, through their own CLIs and your own accounts (each kind of work to the one best at it; a box on the first screen keeps it all on the one you picked). Nowhere else. The Logbook uploads and caches nothing. Docs, tables and changes are shown redacted too. |
| While working | Claude reads and writes only its work folder or worktree and reads one project folder (no shell, no web). Codex gets a shell limited to the work folder (no network, no keys). Gemini touches no files and returns the finished file as text. |
| Made pages | Run in a sealed frame on a second local port with no network. A page that writes a frame, link or WebRTC goes back to its maker. Known gap: Chrome looks up the name of an address a page tries to move to before refusing the move. |
| Your plan | Uses your own plan: one reading, one quick check per mission, one quick call per plan, and one job per mission. |
| State and writes | State lives in `~/.ambition-team` (delete it to start over). Writes elsewhere only the work you pressed Go on (a new file in its project folder, or a `team/` branch; see above) and, on **Teach my AI**, six skills (`~/.claude/skills/team-<id>/` or Codex/Gemini equivalent) and one marked block in `~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`, or `~/.gemini/GEMINI.md`. Never replaces a file it did not write or one you edited. |

## Change it

Edit people in `people/<id>.md` (how they think and talk; `makes` says what they make), forms in `formats/<id>.md`, prompts in `prompts/*.md`, and everything the game says in `web/copy.json`.

## Check it

```bash
node --test test/*.test.mjs
node test/seal.mjs
```

The first checks redaction, log reading, mission checks against logs, worktree and branch safety, Go (plan, then work), work that lands without overwriting, Stop deleting nothing, suggested comments, and the viewer. The second checks every known way out of a made page.


The team's memory and top-down tile-world look (each person with a name and an emoji for what they are doing now) follow Park et al., [Generative Agents](https://arxiv.org/abs/2304.03442).

## Who does which work

When more than one coding agent is installed, each kind of work goes to the one best suited to it: writing to Gemini, pages, games and films to Claude, code and tables to Codex, and the second review (the fact check of each mission) to Codex. Gemini also watches each film and its notes become the suggested comments. The reading, plans and talk use the agent you chose. With one agent installed, it does everything. The routing is `ROUTE` in `server/engines.mjs`.
