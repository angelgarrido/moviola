# 0002. General architecture

- **Status:** Proposed
- **Date:** 2026-12-27

## Context

Today the game needs no storage: rooms are stateless and the game lives in the TV's browser. The next round kinds (quotes, trivia) need a question bank that grows and improves, which brings the first stored data and the first background work.

## Decision

One SST app ([0001](0001-sst-on-aws.md)) with five parts, and nothing else unless an ADR adds it:

| Part | What it is |
| --- | --- |
| Web | Vite static site on CloudFront, for the screen, the controllers and viewers ([0003](0003-vanilla-typescript-for-tv-browsers.md)) |
| API | A small Lambda API: rooms, joining, the TMDB proxy ([0005](0005-few-simple-lambdas.md)) |
| Rooms | Stateless, signed tokens; no room is stored ([0004](0004-stateless-rooms.md)) |
| Data | One light DynamoDB table for quizzes, questions and admin records ([0006](0006-light-dynamodb.md)) |
| Background | A queue and a worker that generate questions ([0007](0007-async-question-generation.md)) |

Real time goes over IoT Core ([0010](0010-realtime-over-iot-core.md)), and the screen stays the only source of truth for a game ([0009](0009-host-screen-is-the-source-of-truth.md)).

## Consequences

- Rooms and games stay free of storage; only content that outlives a game is stored.
- Data and background parts are built when the first stored round kind is, not before.
