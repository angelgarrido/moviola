# 0003. Vanilla TypeScript and Vite, for old TV browsers

- **Status:** Accepted
- **Date:** 2026-12-27

## Context

The screen has to run in a TV's built-in browser, which is usually an old Chrome: LG's webOS 5 to 23 ship Chrome 79 to 94. The UI is a handful of screens redrawn from one snapshot.

## Decision

No UI framework: Vite and TypeScript, with one module drawing the three roles from the snapshot. The target is Chrome 87, Vite's default. Newer browser APIs are avoided or replaced by small helpers (for example a `clone()` instead of `structuredClone`, and a polyfill for `Array.prototype.at`, which a dependency needs). Newer CSS is allowed only as an enhancement: an older TV may miss some tints, never a feature.

## Consequences

- A small bundle and no framework upgrades to chase.
- Every new browser API needs a check against Chrome 87.
