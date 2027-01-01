# Setting up a game

The host screen (the TV) and any team's controller set up a game; viewers only see the settings.

## From a controller

In the lobby, a phone that plays for a team shows the same summary, «Jugar» and «Editar partida» as the TV, because a phone is easier to use than a remote. «Editar partida» opens the same settings, and «Listo» comes back. The phone only asks: it sends each change as an `opts` command and «Jugar» as `start`, and the screen applies them, only in the lobby. A change from a phone is checked against what the settings screen offers (`phoneOptions` in `game.ts`): an unknown setting, a value the screen doesn't offer, a category that doesn't exist, or weights that turn every kind off are dropped. The TV saves the options a phone changed, as it saves its own. The phone draws each change at once and builds the next one on it, until the screen's snapshot shows the same settings (or 3 s go by without it): built on the last snapshot, a second quick tap used to undo the first while the first was still on its way (`pendingOptions.ts`). A team's phone also changes its own character (`avatar`, lobby only), and the TV any team's: each tap moves on to the next character no other team has.

## The lobby: one screen, one OK

The lobby is a single screen: the join QR and code, a summary of the settings, the teams and «Jugar». «Jugar» has the focus when the lobby opens, so one OK on the remote starts a game with the current settings (the defaults, or what this TV saved last time). «Editar partida», next to it, opens the full settings; «Listo» comes back.

## The full settings

Everything fits a 1920×1080 TV without scrolling, in three columns: what is guessed (the clue weights), the categories, and every other option. All of it is buttons that a remote moves between with the arrows. The screen opens with the focus on the first clue row.

## Clue weights

Each clue kind (frame, hidden poster, cast, characters, synopsis, soundtrack, emojis, quiz, curiosities, «Dibújala», «Mímica», «Escenas de sofá») has a weight from 0 to 9 in the game options (`Options.weights`); each turn draws a kind by weight among those the film has material for. Weight 0 means the kind is off.

- Defaults: frame 6, poster 3, emojis 3, «Escenas de sofá» 3, quiz 2, curiosities 2, «Dibújala» 2, «Mímica» 2, cast 1, characters 1, synopsis 1, soundtrack 1.
- «Dibújala» and «Mímica» need no material from the film, but they need a performer: they are only drawn when the team in turn has at least one phone and the game is not solo. Otherwise they don't take part in the draw, so their weight goes to the other kinds.
- «Escenas de sofá» only has material for the films with a drawn scene (`web/src/scenes/catalog.ts`). Its turn draws a film from that list that fits the game's categories; with none left, another kind is played.
- On the TV each kind is one focusable row: left and right change its weight (1 to 9), OK turns it off or on. Off keeps the weight it had, shown dimmed, and brings it back when turned on again (only while the page stays open; after a reload an off kind comes back at its default).
- The last kind on can't be turned off. «Restablecer valores por defecto» restores the default weights.
- The TV saves the weights with the other options. Saved options from before the weights existed (an on/off list of kinds) are dropped and the defaults apply; a kind added later starts at its default weight.
