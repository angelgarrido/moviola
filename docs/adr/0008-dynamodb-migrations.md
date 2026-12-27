# 0008. DynamoDB changes without a migration framework

- **Status:** Proposed
- **Date:** 2026-12-27

## Context

DynamoDB has no schema to migrate, but stored items do change shape over time, and some changes need old items rewritten.

## Decision

No migration framework. Every item carries a schema version, and the code reads both the old and the new shape. When old items must be rewritten, an idempotent script runs after the deploy on each stage and records in the table that it ran, so it runs only once.

## Consequences

- Deploys never block on a migration, and a half-done backfill is safe to rerun.
- Readers keep handling old versions until a backfill retires them.
