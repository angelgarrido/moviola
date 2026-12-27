# 0006. One light DynamoDB table

- **Status:** Proposed
- **Date:** 2026-12-27
- **Issue:** [la-gira#12](https://github.com/angelgarrido/la-gira/issues/12)

## Context

Generated rounds need a store for quizzes and questions, with likes and dislikes, plus a few admin records. Traffic is tiny and bursty, around game nights.

## Decision

A single on-demand DynamoDB table, with items told apart by their key prefixes, created by SST in the same app. No relational database and no second table until an access pattern needs it. Rooms and games are never stored in it ([0004](0004-stateless-rooms.md)).

## Consequences

- Pay per request, nothing idle, nothing to patch.
- Access patterns have to be designed up front; ad-hoc queries are awkward.
- Schema changes follow [0008](0008-dynamodb-migrations.md).
