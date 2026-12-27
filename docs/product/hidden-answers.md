# What the phones can see, and when

Every phone and viewer in a room receives the same snapshot, and anyone can open the browser's developer tools. So the snapshot is treated as public to every player, and the answer stays out of it while someone can still guess.

- **The year** appears only in the `reveal` phase, because it is what teams place on the timeline.
- **The title** appears only once nobody can guess any more: when a rival uncovers it in voice mode, or from the placement on (`place.title`).
- **Quiz clues** (hidden poster, cast, characters, synopsis) never carry the title or the year, and the title is masked in their texts.
- The secrets of a turn (title, year, TMDB id) live only in the screen's private turn state (`Turn` in `web/src/game.ts`).

Accepted as is: the frame or poster image URL is visible, so a determined player could reverse-search it. It's a party game; the room would notice.

Any new field in `Snapshot` has to be checked against this page, and the engine tests assert what must *not* be in the snapshot.
