# How a team answers

Robaplanos is played in one room, out loud: people talk, shout the answer and steal. Typing a title on a phone is slow and quiets the room, so it is the alternative, never the default.

- **Voice aloud («En voz alta») is the default.** The team that knows presses «¡Lo sé!» and says the title.
- **A rival judges.** A rival presses «Destapar», sees the title and decides «Acertó» or «Falló». Nobody judges their own answer. If no rival has a phone, the buttons appear on the screen.
- **Solo mode («Modo solitario») is the one exception.** With a single player there is no rival, so the player presses «Destapar» and judges their own answer on their phone. Voice aloud stays the default there too: saying it out loud and checking honestly is quicker than typing, and typing stays one setting away for a player who wants the game to judge.
- **No accidental taps.** The buttons that change the turn or the score («Destapar», «Acertó», «Falló», «No lo sé», «Paso» and the hints) ignore taps for 1.5 seconds after the play changes, so nobody lands on the button that just replaced the one they meant: reaching for «¡Robo!» as a rival steals, or tapping a moment after a teammate's «¡Lo sé!» on another phone. The screen counts the wait from the change itself (`situationKey` in `guard.ts`), whichever phone taps next and however late its copy arrived; each phone also dims the buttons while they wait. «¡Lo sé!», «¡Robo!» and «¡Rebote!» are races and never wait, and «Colocar aquí» never waits either: it only confirms the gap the team has just aimed at.
- **A «Quiz» turn is the exception to judging.** Its question has options, so the team in turn always picks A–D on its phone (on the screen's controls if it has none), in voice mode too. The pick is final and nobody judges it.
- **Typing** the title is the option for groups that prefer it; it uses the controller's title search.
- **«Dibújala» and «Mímica»** are guessed like any turn, aloud or typing, by the performer's own team. Only a phone of the team in turn can take the performance («Dibujo yo», «Actúo yo»), never the TV (everyone sees it), and the first one to press it keeps it. Only that phone may draw (the screen checks its phone id), and only while the clock runs.

Honesty is social, not technical: the room keeps the judge fair. The full rules are in [`docs/user/rules.md`](../user/rules.md).

## What the phone shows

The TV and the phone have different jobs. The TV shows the question and its options to the room; a team's phone needs the whole question and its own answer buttons.

- **When the stage is words** (a lightning question, a «Quiz» question, curiosities, a synopsis, characters, and the lightning round's «Fin de la ronda» summary), the phone shows it as a card that wraps at the phone's width, with the film's title and a small poster. Nothing is cut off; if the screen is short, the buttons below scroll.
- **The options are never in that card.** On a phone they appear only as the A–D buttons, so they're never shown twice. After a lightning answer the phone shows its own small reveal (its pick and the right one) under the question.
- **Once a «Quiz» question is answered** the phone shows no card: the controls already say how it went and what to do next.
- **Pictures** (a frame, a poster, faces, emojis, the soundtrack, a drawing) keep the small copy of the TV screen.
- **The performer's phone** is the whole screen: the title to draw or act, the time left, and for a drawing the biggest paper that fits, three inks, two widths, «Deshacer» and «Borrar», with «¡Lo han dicho!» (aloud) and «No lo sé» below. The page doesn't scroll or zoom under the finger. The paper keeps the shape that phone had when it took the drawing, and the TV draws it in that shape.
