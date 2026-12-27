# 0010. Real time over AWS IoT Core

- **Status:** Accepted
- **Date:** 2026-12-27

## Context

The screen and the phones need low-latency, two-way messages without a server per room. API Gateway WebSockets need a connection store; hosted services (Ably, Pusher) add an account and a bill.

## Decision

AWS IoT Core through SST's `Realtime` component: MQTT over WebSocket from the browser, with the room token as the password and a custom authorizer that grants topics by role. Each room has one topic for the state (only the screen publishes) and one for commands (only the screen reads), under a per-stage prefix. Demo mode uses a `BroadcastChannel` between tabs behind the same interface.

## Consequences

- Pay per message, nothing idle; no connection table.
- The topic format exists in both the web and the functions code until the shared package ([0014](0014-shared-package.md)).
