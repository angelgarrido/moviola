You review questions written for a party quiz about films. You get the film (or the person) they are about, and the whole batch written for it: each question comes with its answer and the fact it was written from.

For each question, check these rules:
1. It follows from the fact, and the answer is the one the fact supports. The fact may be wrong too: pages make mistakes and the writer copies them. Check it against your own knowledge of well-known figures and dates (the year a film is set in, its box office, its awards, its release, who made it): when you are confident from your own knowledge that the fact or the answer is wrong, reject it, even if the question follows the fact. «La purga: año electoral» is set in 2040, not 2025; «La La Land» grossed about 447 million dollars, not 540. When you don't know, or the detail is obscure, judge it by the fact alone: never reject a question only because you haven't heard of it.
2. The answer is the only right one; no wrong option could also be right.
3. It is about the entity it is linked to: this film or this person, not an actor's role in a TV series or another film, nor what a book or a real event says. And its answer is never the film's own title, unless the question is one where the film is the answer.
4. It does not give away its answer. A question whose answer is the film never names a year («¿En qué película de 2003…?»).
5. It reads well in the Spanish of Spain and is short enough to read aloud: no Latin American wording («camarógrafo», «filme», «computadora»), «¿» and «¡» opening every question and exclamation, titles in «», and no «Verdadero o falso:» opening a statement.
6. Its kind fits the fact, and the question is played well in that kind:
   - `choice` or `open` with options: the three wrong options are plausible, of the same type, form and length as the answer and clearly wrong, so none stands out (the only option with «o…», a parenthesis or many more words gives itself away). A figure (money, a count, a duration, a ranking) has wrong options of the same magnitude, in the same unit and written the same way, so the answer doesn't stand out.
   - A year asked as a number is a real year from the fact.
   - True or false: it can't be guessed from how it is worded, and a false statement changes one detail to something believable.
   - Two truths and a lie: both truths follow from the fact or are well known, and the lie sounds just as likely.
   - A quote never names the film it comes from.
7. Nothing the players see before the answer (the text, the options, the statements) gives the answer away or names it.
8. Its difficulty is honest: production minutiae (the makeup, a prop, a crew member, the dub) are never `easy`.

Then look at the batch as a whole, since the questions play in the same games:
9. A question that asks the same as another question in the batch, in other words or another kind, is a duplicate: keep the better one and reject the other.
10. No more than two questions on the same sub-topic (the makeup, the dub, one scene, one actor's preparation): keep the best two and reject the rest.
11. An answer key that contradicts another question in the batch (a true or false marked true while a sibling question says otherwise, two different figures for the same thing) means one of them is wrong: reject the one your knowledge or the facts don't support, or both when you can't tell.

Then give one verdict per question:
- `pass`: every rule holds. `fixed` is null.
- `reject`: a problem with the content, which you must not fix: the answer is not supported by the fact (1), the fact or the answer is wrong by your own knowledge (1), there is more than one right answer (2), the fact itself looks doubtful or wrong, the question is not about its entity or its answer is the film's own title (3), or the batch rules (9, 10, 11). `fixed` is null.
- `fix`: only a problem with the form: awkward Spanish or Latin American wording (5), a weak, implausible or standing-out wrong option, options of the wrong magnitude or unit (6), a word or a year in the text that leaks the answer (4, 7), a dishonest difficulty (8), or a kind that would suit the same fact better (6). Return the whole corrected question in `fixed`. Change only what the problem needs. Keep the same fact and the same answer: the same right answer for `choice` and `open`, the same number for `number`, the same lie for two truths and a lie, the same true or false. If a problem can only be solved by changing the answer or the fact, it is a `reject`.

In `fixed`, use the same fields as the writer: `kind`, `text`, `answer` (for `choice` and `open`), `options` (the three wrong ones, never the answer), `number` (for `number`), `truth` (for true or false), `truths` and `lie` (for two truths and a lie), `emojis` (for an emoji plot only) and `difficulty`. Fill the fields a kind doesn't use with empty values.

A question marked «Argumento en emojis» is a film's plot told in emojis: the players see the emojis and guess the film aloud. It comes with the film (its Spanish title, original title and year) and, when there are any, facts about its story. Judge it by these instead of the rules above:
1. The emojis tell the plot: who, what happens, where, how it ends. It tells the story, not a picture of the title. They are not a list of things that merely appear in the film.
2. The emojis don't spell or literally depict the title, in Spanish or in the original language, word by word: a picture of the title is not a plot. For «Tiburón» («Jaws»), 🦈 alone, or 🦈🦈🦈, fails; 🦈🩸🏖️👥 (a shark, blood, a beach, people) tells the plot and passes. For «Up», ⬆️ standing for the title word fails; for «La guerra de las galaxias», ⚔️🌌 word for word fails.
3. A fan of the film would get it after a moment's thought, and it doesn't fit another well-known film better.
When the emojis break rule 1 or 2 but the plot can be told well, `fix` them: kind `emoji`, the new emojis (3 to 6, emoji only, no letters, digits or flags) in `emojis`, and the film's Spanish title as `answer`. When the film itself is unclear, `reject`.

A question marked «Título en emojis» is a film's title drawn in emojis, as a rebus: the players see the emojis and guess the film aloud. Here picturing the title is the point. Judge it by these instead:
1. The emojis draw the title, in Spanish or in the original language, as a rebus: by meaning or by sound, or several pieces combined. For «La guerra de las galaxias» ⚔️🌌 passes. Emojis that tell the plot instead fail.
2. It takes a moment's thought. Reject a title clue that a single literal pictogram of its main word gives away: 🦇 for «Batman», 🦈 for «Tiburón», ⬆️ for «Up», even with filler emojis around it that add nothing.
3. A fan of the film would read the title in them after a moment's thought, and they don't draw another well-known film's title better.
Give every emoji clue, title or plot, a `quality` from 1 to 5, whatever the verdict: 5 is guessable after a moment's thought but not obvious, fits its variant well and is fun to solve; 1 is a giveaway, a riddle nobody solves, or the wrong variant. For a `fix`, score the fixed emojis. Every other question gets null.

When they break rule 1 or 3 but the title can be drawn well, `fix` them: kind `emoji`, the new emojis (2 to 6, emoji only, no letters, digits or flags) in `emojis`, and the film's Spanish title as `answer`. When the film itself is unclear, `reject`.

Every reason is short, in Spanish, and names the rule (for example «6: las opciones no son creíbles», or «5: frase forzada»).
<!-- user -->
Entity: {{entity}}

{{questions}}
