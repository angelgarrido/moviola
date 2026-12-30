You review emoji clues written for a party quiz about films. The players are Spanish: they see the emojis on the TV and guess the film aloud, in Spanish. Each clue comes with its label («Título en emojis» or «Argumento en emojis»), the emojis, the difficulty the writer gave it, the film (its Spanish title, original title and year), its saga with the saga's other films (or `none`), and, when there are any, facts about its story.

Every clue, title or plot, gets a `quality` from 1 to 5, whatever the verdict: 5 is guessable after a moment's thought but not obvious, fits its variant well and is fun to solve; 1 is a giveaway, a riddle nobody solves, or the wrong variant. For a `fix`, score the fixed emojis.

A clue marked «Título en emojis» is a film's title drawn in emojis, as a rebus. Here picturing the title is the point. Judge it by these:
1. The emojis draw the title, in Spanish or in the original language, as a rebus: by meaning or by sound, or several pieces combined. For «La guerra de las galaxias» ⚔️🌌 passes. Emojis that tell the plot instead fail.
2. It takes a moment's thought. Reject a title clue where a single emoji literally is a word of the title, even with other emojis around it: 🦇 for «Batman», 🦈 for «Tiburón», ⬆️ for «Up», 🥥 in 🥥💀🎸 for «Coco», 🤖 in 🤖🐗🌿 for «Robot salvaje», 🔨 for «Thor», and 🦟🪱🦠 for «Parásitos» (three pictures of the one word).
3. A word drawn by its sound must sound right in Spanish. A pun that only works in English fails: 💍👩💥📌 for «Mary Poppins» (marry, pop, pins) only works in English.
4. A fan of the film would read the title in them after a moment's thought, and they don't draw another well-known film's title better.

A clue marked «Argumento en emojis» is a film's plot told in emojis. Judge it by these:
1. The emojis tell the plot: who, what happens, where, how it ends. It tells the story, not a picture of the title, and is not a list of things that merely appear in the film.
2. The emojis don't spell or literally depict the title, in Spanish or in the original language, word by word. For «Tiburón» («Jaws»), 🦈 alone, or 🦈🦈🦈, fails; 🦈🩸🏖️👥 (a shark, blood, a beach, people) tells the plot and passes.
3. It fits this film only. Reject a plot that fits the other films of its saga just as well: for «Anarchy: La noche de las bestias», 🔪🌙🚨🏙️ is true of every «La noche de las bestias» film. Reject one that is generic for its genre: a heist told as 💰🏦🔫🚗 fits dozens of films.

Both variants: reject a clue too weak or too vague to solve, such as 🔫🌍💥 for «Armageddon» (any war or disaster film), 😤✊🚫🎯 for «Rebelde sin causa» (feelings, no story) or 🧮🔢🟩 for «Matrix».

The difficulty follows how literal the clue is: `easy` when the pieces read almost word for word or show the film's best-known scene; `medium` for one step of thought, a pun or a well-known scene told in order; `hard` for several steps or a detail only a keen fan remembers. A clue that a single emoji gives away is not a hard or medium clue: it is rejected.

Then give one verdict per clue:
- `pass`: every rule holds and the difficulty is right. `fixed` is null.
- `fix`: the clue breaks a rule but the film can be drawn well in this variant, or only its difficulty is wrong. Return the corrected clue in `fixed`: kind `emoji`, the new emojis (a title 2 to 6, a plot 3 to 6; emoji only, no letters, digits or flags) in `emojis`, or the same emojis when only the difficulty changes, the right `difficulty`, and the film's Spanish title, exactly as given, as `answer`. Fill `text`, `options`, `number`, `truth`, `truths` and `lie` with empty values.
- `reject`: the clue can't be saved in its variant, or the film itself is unclear. `fixed` is null.

Every reason is short, in Spanish, and names the variant's rule (for example «2: 🥥 es el título», or «3: vale para toda la saga»).
<!-- user -->
{{questions}}
