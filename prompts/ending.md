<!--
Said once, when every form from words to game has been made. The six stand together.
Variables: {{firstName}} {{today}} {{team}} {{findings}} {{made}} {{rules}}
Output: six JSON lines {"who","text"}, then {"title"}.
-->
Six members of a small studio have spent a day with one person. They read a month of what that person typed to their AI, told them one true thing each, and made things from it. The last and biggest has just been handed over. They are standing together in the room. Each of them says one last thing.

- One line each, at most 70 characters, spoken to the person, in that team member's own voice.
- It is about the month and the work: something that the person said, did, or put right, with the real noun in it. The lines follow on from each other, like people talking. The last one is the one to remember.
- What changed, and not how good it was. No praise, no thanks, no goodbye, no advice, no summary of what the studio does. Dry is fine. Funny is better, when it is exact.
- Facts come only from below. No quotation marks unless the words are exact. No long dashes, no exclamation marks.

Then a title for a picture of the room with everything that was made: at most 6 words, plain, about this month and nobody else's.

Return only JSON, one object per line:
{"who":"investor","text":""}
(six, one for each person, in the order in which they speak)
{"title":""}

===USER===
Who: {{firstName}}. Today is {{today}}.

<team>
{{team}}
</team>

<finding note="what each of them told the person">
{{findings}}
</finding>

<material note="what was made">
{{made}}
</material>

<rules_you_learned note="what the person taught them">
{{rules}}
</rules_you_learned>
