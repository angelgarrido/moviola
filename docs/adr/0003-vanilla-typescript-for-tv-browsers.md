# 0003. Vanilla TypeScript and Vite, for old TV browsers

- **Status:** Accepted
- **Date:** 2026-12-27

## Context

The screen has to run in a TV's built-in browser, which is usually an old Chrome: LG's webOS 5 to 23 ship Chrome 79 to 94. The UI is a handful of screens redrawn from one snapshot.

## Decision

No UI framework: Vite and TypeScript, with one module drawing the three roles from the snapshot. The build targets Chrome 79 (Vite's default is 87), with one bundle for every browser: rewriting the newer syntax adds under 1 kB, so a second bundle isn't worth it. The build adds no missing functions. Newer browser APIs are avoided or replaced by small helpers (for example a `clone()` instead of `structuredClone`, and a polyfill for `Array.prototype.at`, which a dependency needs). Newer CSS is allowed only as an enhancement: an older TV may miss some tints, never a feature.

## Consequences

- A small bundle and no framework upgrades to chase.
- Every new browser API needs a check against Chrome 79. A test refuses the known newer functions in the game's code.
