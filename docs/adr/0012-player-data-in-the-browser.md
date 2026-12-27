# 0012. Player data stays in the browser

- **Status:** Accepted
- **Date:** 2026-12-27

## Context

Without stored rooms ([0004](0004-stateless-rooms.md)), anything that must survive a reload or a new game lives on the device. Room tokens are credentials and shouldn't outlive the game.

## Decision

Session data (the room token, the saved game, a phone's team) goes in `sessionStorage`: it survives a reload, not closing the tab. Preferences and caches that help the next game (the host code, lobby options, films already played, TMDB movie lists) go in `localStorage`. Storage failures are caught, and the game works without it.

## Consequences

- No personal data on the server.
- Played films and caches belong to one screen, not to a group.
