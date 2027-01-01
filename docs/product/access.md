# Who can use what

There are no accounts and no database. Two things keep the backend from being an open TMDB mirror paid for with our key: creating a room needs the host code, and each role's room token only reaches the TMDB calls the game makes from that role.

## Creating and joining a room

- **Host code.** Creating a game asks for it on the home screen (`SecretHostCode`). Each device asks once and keeps it in `localStorage`; if the code changes, it asks again. There is no limit on attempts, so the code must be long.
- **Room token.** Creating a room returns a `host` token; joining returns a `pad` (controller) or `viewer` token. Tokens are signed, carry room, role and expiry, and last 12 hours. Joining doesn't need the host code.
- **Invite.** Joining as a controller or viewer also needs an invite that only the screen can get, with its host token. It is shown in the QR and in the code to type (room + invite), and lasts between 2.5 and 5 minutes; the screen fetches a new one every 2 minutes while the lobby is showing. A phone that already joined keeps its token across a reload, so it doesn't need a new invite.
- **Closing a room.** «Terminar partida» and «Salir al inicio» close the room from the screen: it publishes a last `closed` snapshot (the phones show «La partida ha terminado» and disconnect) and stops publishing. While it closes it ignores commands and answers a hello only with that closed snapshot, so a phone joining or reconnecting then disconnects too. A closed phone stops its channel, its hellos and its reconnects, forgets its session and drops the room and invite from its address, so a reload goes to the home page instead of rejoining. Rooms have no server state, so a token or invite already issued for it stays valid until it expires, but it only reaches a silent room; the screen's next game is a new room with a new code.
- **Rotating.** Changing the host code stops new rooms, but host tokens already issued keep working until they expire. To cut off every device at once, rotate `SecretRoomTokenKey` as well.

## What each role may ask TMDB for

| Role | TMDB calls |
| --- | --- |
| Screen (`host`) | Movie lists for the categories, a film's details and images, trailers, a director's films (for the lightning round), title search |
| Controller (`pad`) | Title search only, for typing the answer |
| Viewer | Nothing |

The proxy refuses any route or parameter the game doesn't use, so a new category or TMDB call has to be added to `TMDB_ROUTES` in `functions/src/access.ts`. TMDB gets the read access token in a header, never in a URL.

## The question bank

Only the screen's token reaches the bank's routes: `POST /quiz/questions` (up to 100 TMDB ids; the questions come with their answers, so a phone must never get them, and the curiosities of a «Curiosidades» turn, whose answer is the film), `POST /quiz/content-films` (only the TMDB ids of the films with an emoji plot, a quiz question or two curiosities) and `POST /quiz/votes` (how often each thing was shown in a game, sent once when its results screen closes or the game is ended). Nobody votes on questions any more: the route still takes votes, and the bank keeps the ones it has.

## The results screen

Everyone in the room sees the night's poster. Any team's controller can write who played and change the poster, for everyone; a viewer can't, and the screen can only when no team has a phone. Every device but a screen with phones can save the poster and leave a message.

Two routes take any valid room token, whatever its role:

- `POST /feedback`: a message of up to 1,000 characters, stored with its date and nothing about the room or the sender. Only the admin page reads them. At most 20 per room.
- `POST /poster-email` (switched off for now, with its «Compartir» button: `posterEmail` in `infra/mail.ts`; it answers 404): the poster, as a JPEG the device draws, to one address, at most 10 per room. The text is ours. The address is stored only when the sender ticks the box that asks for the merchandise, and it is never logged. The server can't tell what the picture shows, which is why the allowance is small.

## Real time

The screen is the only one that can publish the game state; controllers only send commands; viewers only listen. Each token reaches its own room's topics and nothing else. A «Dibújala» drawing needs no other grant: the performer's strokes are commands on the `cmd` topic, and the screen puts them in the snapshot. Only the screen reads `cmd`, which is why a phone's id, sent only there, can key the performer's title (see [`hidden-answers.md`](hidden-answers.md)).

## The admin page

`/admin` lets whoever knows both the host code and the admin key (`SecretAdminKey`) see and edit the question bank: list and search questions with their votes, edit a question's text, answer, options and difficulty, retire or restore it, and read the votes on turns built from TMDB. Its «Emojis» screen lists every emoji clue with its emojis, film, variant (title or plot), difficulty, the check's quality score, status, votes and whether the check fixed it, filtered by variant, status and quality; a clue is edited (the emojis, with the same 2–6 or 3–6 rule as the pipeline) and retired or restored like any question. Its «Banda sonora» screen groups the soundtrack tracks by film: each track's name, artist, album cover, the model's fame (0–3) and reason, its votes, a 30-second preview (only from Apple's preview host) and whether a turn plays it. The admin can set a track's fame (0–3) and switch it on or off («Se juega»); either change marks it «manual», and the judging script never touches it again. Its «Mensajes» screen shows the latest 200 messages from the results screen. Players never see it.

- **Login.** Both values go to the server once (`POST /admin/login`) and are compared in constant time; a wrong or missing one gets the same answer, which doesn't say which. Neither is stored in the browser. After 5 failed logins in a 15-minute window, every login (even with the right values) gets 429 «Demasiados intentos. Prueba más tarde.» until the window ends; the counter is global, because the API sees no client IP it can trust, and a successful login doesn't reset it.
- **Admin key.** It must be a random value of at least 24 characters; a shorter one lets nobody in.
- **Admin token.** The server returns a token that lasts one hour, signed with a key derived from the admin key (`HMAC(SecretAdminKey, 'admin-token-v1')`), never the raw key; the page keeps it in `sessionStorage`, so closing the tab ends the session. It opens only the `/admin/*` routes: no room, no MQTT topic, no TMDB call. Room tokens, the screen's included, can't reach `/admin/*`.
- **Rotating.** Changing `SecretAdminKey` closes the page to the old key and ends every admin session at once.
