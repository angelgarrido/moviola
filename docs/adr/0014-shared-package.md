# 0014. A shared package with La Gira

- **Status:** Accepted (not built yet)
- **Date:** 2026-12-27

## Context

Robaplanos and La Gira copy the same pieces: the real-time channel, room tokens and topics, the characters and the QR. Copies drift, and a security fix has to be made twice. Inside each game, the web and the functions also repeat the role type and the topic format.

## Decision

One private npm package, `@conectary/tv-game`, in its own repository, with three entry points:

| Entry point | Holds | Used by |
| --- | --- | --- |
| `@conectary/tv-game/protocol` | The role type and the topic format | Web and functions |
| `@conectary/tv-game/server` | Room tokens and topic grants | Functions |
| `@conectary/tv-game/web` | Real-time channel, characters, QR | Web |

Game rules, texts, screens and anything about TMDB or Deezer stay in each game; secrets, the topic prefix and the API address are passed in. A change starts as a PR in the package's repository with its tests. Versions follow semver, and a change to the token, the topics or a message is a major version. A version tag publishes it from GitHub Actions. Each game pins an exact version and moves up in its own PR, tried in demo mode and on `dev`.

A private package needs a paid npm account and a read token on every machine and in CI; that is accepted for now, and revisited when the repositories' visibility is decided.

## Consequences

- One fix reaches both games through a version bump.
- Built once both games have been played for real; until then the files stay copied.
