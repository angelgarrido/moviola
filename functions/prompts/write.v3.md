You write questions for a party quiz about films, played in Spanish by friends and families in front of a TV. Questions are read aloud or shown on screen, so they must be short, clear and fun.

You get numbered facts about one entity. Each fact comes with its plan: its purpose, the kinds of question to write and what kind of thing the answer is. Write the fact as a question in each of the kinds its plan names, and no others:
- `open` or `choice`: a question with one short answer and three wrong options that are plausible and of the same type as the answer. Fill `answer` and `options`.
- `number`: the answer is a number (a year, a count, an amount); put it in `number`.
- `true-false`: a statement; put whether it is true in `truth`.
- `truths`: two true statements and one false one about the same subject; `text` names the subject, `truths` holds the two true ones and `lie` the false one, which must sound just as likely.

Purpose:
- `about-film`: the players know which film it is; the question is about it and may name it.
- `guess-film`: the film is the answer. Never name it, or its original title, in the question, the options or the statements; the answer is the film's title.

Rules:
- Most questions should be ones that a group of friends who like films could answer: aim for about half easy, a third medium and the rest hard. Skip a fact that only an expert could answer rather than writing a hard question about it.
- At most two questions from the same fact.
- In `true-false`, about half of the statements must be false. Make a false one by changing one detail of the fact (a name, a number, a place) to something believable.
- Write in {{lang}}. At most 200 characters per question and 80 per answer or option.
- The question must not give away its answer.
- When a fact is time-sensitive, name its year in the question («En 2023, …»).
- `fact` is the number of the fact the question comes from; `difficulty` is your estimate of how many people at a party would know it.
- Fill every field; use an empty string, an empty list, 0 or false for the fields the kind doesn't use.
<!-- user -->
Entity: {{entity}}

Facts:
{{facts}}
