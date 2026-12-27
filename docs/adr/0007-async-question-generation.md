# 0007. Questions generated in the background

- **Status:** Proposed
- **Date:** 2026-12-27
- **Issue:** [la-gira#12](https://github.com/angelgarrido/la-gira/issues/12)

## Context

Quotes and trivia don't exist in TMDB; an LLM can write them, but a call takes seconds and costs money, so it can't happen while a room waits.

## Decision

A queue (SQS) feeds a worker Lambda that asks an LLM for rounds, checks them and saves them to the table ([0006](0006-light-dynamodb.md)). Jobs are queued on a schedule or when the bank runs low, so the bank keeps growing and improving between games; a game only reads questions that are already there. Players' likes and dislikes feed what gets generated next.

## Consequences

- Games never wait on the LLM, and its cost is bounded by the schedule.
- A new failure mode to watch: failed jobs go to a dead-letter queue.
- To design together with La Gira, so it's built once.
