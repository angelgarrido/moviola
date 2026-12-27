# 0005. Few, simple Lambdas

- **Status:** Proposed
- **Date:** 2026-12-27

## Context

Each extra function is more configuration, permissions, cold starts and logs to watch, for a backend that does little.

## Decision

One API function handles every request (rooms, joining, the TMDB proxy, the question bank) with plain routing inside it. Background work runs in a few workers, one per runtime profile, each fed by its own queue ([0007](0007-async-question-generation.md)): reading pages is slow and network-bound, writing questions is only model calls, so they get different timeouts and limits. The real-time authorizer that IoT Core requires is the only other function. Logic that decides access lives in pure modules with tests; the handlers only wire them to AWS.

## Consequences

- A small surface to secure and monitor.
- One function's limits (timeout, memory, concurrency) apply to every route; split only when a route needs different limits.
