# 0009. The host screen is the only source of truth

- **Status:** Accepted
- **Date:** 2026-12-27

## Context

A game runs on one shared screen and several phones. Someone has to decide scores, phases and timers. On a server that needs storage or a process per room; on every device it needs agreement between them.

## Decision

The game engine runs only in the screen's browser. After every change it publishes a snapshot of the game; phones and viewers only draw it and send commands, and never decide anything. Snapshots carry a version so clients drop old ones, and the screen re-sends the latest one periodically and when a phone says hello, so late or reconnected phones catch up.

## Consequences

- No game server; the backend stays tiny ([0004](0004-stateless-rooms.md)).
- The rules are pure code that can be tested on its own ([0011](0011-pure-engine-and-tests.md)).
- A game lasts as long as the screen's tab: a reload restores it, closing the tab ends it.
