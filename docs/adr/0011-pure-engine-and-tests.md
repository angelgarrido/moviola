# 0011. Pure engine, deterministic tests and a coverage floor

- **Status:** Accepted
- **Date:** 2026-12-27

## Context

Most regressions are rule bugs, and rules interact in many ways. UI and real-time behaviour are checked by hand; rules can be checked by machine.

## Decision

Game and access logic is pure: it never touches the DOM, the network, real timers or randomness directly, and gets them injected instead. Every rule has a unit test, written first, with deterministic inputs. One coverage floor over the pure modules is enforced in CI, and it only goes up.

## Consequences

- Fast tests with no flakiness.
- New pure logic must join the coverage list, or it escapes the floor.
- The glue code (DOM, network) is checked by hand in demo mode.
