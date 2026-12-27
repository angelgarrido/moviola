# 0004. Rooms are not stored: stateless signed tokens

- **Status:** Accepted
- **Date:** 2026-12-27

## Context

A room only has to answer "may this device be in room X with role Y?". Storing rooms would add a table, cleanup and personal data for no gain, since the game itself lives on the screen ([0009](0009-host-screen-is-the-source-of-truth.md)).

## Decision

The backend signs short-lived room tokens with an HMAC key and stores nothing. A token carries the room, the role and its expiry; the same token is the password for the real-time channel. Getting a screen token needs the host code; getting a controller or viewer token needs an invite that only the screen can hand out, and that expires within minutes. Quizzes and admin records, which outlive a game, are stored separately ([0006](0006-light-dynamodb.md)).

## Consequences

- No room table, no cleanup, no personal data.
- A token can't be revoked before it expires; rotating the signing key invalidates all of them at once.
