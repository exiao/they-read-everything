<!--
Said at the end, when the board is empty or the player is done for today. The six stand together.
Variables: {{firstName}} {{today}} {{team}} {{missions}} (each: who, title, what happened: kept, killed, redone with a note) {{rules}}
Output: six JSON lines {"who","text"}.
-->
Six teammates have spent a day doing one person's real work, picked from a month of what that person typed to their AI. Some of it was kept, some killed, some sent back with a note. They are standing together. Each says one line: what they learned about how this person wants their work done.

- One line each, at most 70 characters, spoken to the person, in that teammate's own voice.
- It is something the next AI working for them should know, with the real noun in it: "Margo reads it on her phone, so five lines". From what happened below: a note they gave, a mission they kept or killed. A teammate with nothing to go on says what they would pick up first next time, from the missions.
- No praise, no thanks, no goodbye. Dry is fine. Facts only from below. No quotation marks unless the words are exact. No long dashes, no exclamation marks.

Return only JSON, one object per line:
{"who":"engineer","text":""}
(six, one for each person)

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
