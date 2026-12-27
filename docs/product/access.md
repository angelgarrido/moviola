# Who can use what

There are no accounts and no database. Two things keep the backend from being an open TMDB mirror paid for with our key: creating a room needs the host code, and each role's room token only reaches the TMDB calls the game makes from that role.

## Creating and joining a room

- **Host code.** Creating a game asks for it on the home screen (`SecretHostCode`). Each device asks once and keeps it in `localStorage`; if the code changes, it asks again. There is no limit on attempts, so the code must be long.
- **Room token.** Creating a room returns a `host` token; joining returns a `pad` (controller) or `viewer` token. Tokens are signed, carry room, role and expiry, and last 12 hours. Joining doesn't need the host code.
- **Rotating.** Changing the host code stops new rooms, but host tokens already issued keep working until they expire. To cut off every device at once, rotate `SecretRoomTokenKey` as well.

## What each role may ask TMDB for

| Role | TMDB calls |
| --- | --- |
| Screen (`host`) | Movie lists for the categories, a film's details and images, trailers, title search |
| Controller (`pad`) | Title search only, for typing the answer |
| Viewer | Nothing |

The proxy refuses any route or parameter the game doesn't use, so a new category or TMDB call has to be added to `TMDB_ROUTES` in `functions/src/access.ts`. TMDB gets the read access token in a header, never in a URL.

## Real time

The screen is the only one that can publish the game state; controllers only send commands; viewers only listen. Each token reaches its own room's topics and nothing else.
