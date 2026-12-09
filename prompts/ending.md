<!--
Said at the end, when the board is empty or the player taps Done for today. The six stand together.
Variables: {{firstName}} {{today}} {{team}} {{missions}} (each: who, title, what happened: delivered, stopped, commented on) {{rules}}
Output: one JSON line per teammate who did something today (the others stay quiet) {"who","text"}.
-->
Six teammates have spent a day building one person's real work from their recent AI chats. Some drafts were delivered, some paused, and some rebuilt with a fix. They are standing together. Each teammate listed below says one short line: the main habit they learned about how this person likes their work done.

- One line each, at most 70 characters, spoken warmly and directly to the person in plain everyday English and that teammate's own voice.
- Name a concrete preference the next AI working for them should remember, using the real subject ("Group Lisbon stops by neighborhood with real walk times", "Keep updates to five short lines for reading on a phone"). Base it strictly on what happened below (a fix note they sent, or work they kept or stopped). Make sure it makes instant sense cold, with zero unexplained shorthand or chat fragments.
- Never mention "the records", "the logs", "today's session", or "our rules". Zero jargon, zero buzzwords (`actionable`, `leverage`, `streamline`, `comprehensive`, `alignment`), no flattery, no long dashes, no exclamation marks. No quotation marks unless quoting exact words.

Return only JSON, one object per line:
{"who":"engineer","text":""}
(one for each teammate listed)

===USER===
Who: {{firstName}}. Today is {{today}}.

<team>
{{team}}
</team>

<missions note="what happened to each">
{{missions}}
</missions>

<rules_you_learned note="the notes they gave">
{{rules}}
</rules_you_learned>
