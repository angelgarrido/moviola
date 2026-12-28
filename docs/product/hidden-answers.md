# What the phones can see, and when

Every phone and viewer in a room receives the same snapshot, and anyone can open the browser's developer tools. So the snapshot is treated as public to every player, and the answer stays out of it while someone can still guess.

- **The year** appears only in the `reveal` phase, because it is what teams place on the timeline.
- **The title** appears only once nobody can guess any more: when a rival uncovers it in voice mode, or from the end of the question on (`solution`, then `place.title`). `solution` also carries the poster and, on a soundtrack turn, the track that played (name, artist, album cover); never the year. When nobody guessed the film it is first shown on its own, in the `answer` phase («Era esta película»), which only the team in turn (or the TV) moves on with «Continuar», and any device can hold with «¡Esperad!». A «Quiz» turn skips it, since its clue showed the film throughout.
- **Quiz clues** (hidden poster, cast, characters, synopsis, curiosities) never carry the title or the year, and the title is masked in their texts; curiosities mask the year too.
- **A «Quiz» turn** shows the title, since nobody guesses the film (the question is about it), but never the year: it is masked in the question, and a question whose options would give it away is not asked. The right option enters the snapshot only once the team has answered (it picks an option, also aloud, or says «No lo sé»).
- **The lightning round's year hint** («Pista: ese año cayó el Muro de Berlín») is shown with a «¿En qué año…?», on the TV and the phones. The year is that question's answer, not a turn's secret; the hint is an event of that year and never carries the year (in any form) or a film, which the bank checks before keeping it.
- The secrets of a turn (title, year, TMDB id) live only in the screen's private turn state (`Turn` in `web/src/game.ts`).

Accepted as is: the frame or poster image URL is visible, so a determined player could reverse-search it. It's a party game; the room would notice.

Any new field in `Snapshot` has to be checked against this page, and the engine tests assert what must *not* be in the snapshot.
