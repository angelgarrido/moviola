# 0016. Music clips through an audio provider port

- **Status:** Proposed
- **Date:** 2026-12-27

## Context

A soundtrack round plays a short clip of a film's music. Clips can come from iTunes, Deezer or Spotify; each has its own search, its own preview rules and its own terms, and any of them can change or disappear. La Gira already plays Deezer previews.

## Decision

The game asks for music through one audio provider port: find the tracks of a film's soundtrack, and give a playable preview for a track. Each provider is an implementation behind it, chosen in configuration. A stored clip records which provider and which track it is, never the audio. No model is involved.

## Consequences

- Switching or adding a provider touches one implementation, not the round.
- A clip whose provider no longer serves its preview is skipped, and the round falls back to another clip or round.
- Each provider's terms (attribution, preview length) are followed in its implementation.
