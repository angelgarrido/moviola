# 0017. Secrets for one phone travel sealed in the snapshot

- **Status:** Proposed
- **Date:** 2026-12-30

## Context

Every phone in a room gets the same snapshot on one topic, and that snapshot is public (see [0009](0009-host-screen-is-the-source-of-truth.md) and [0010](0010-realtime-over-iot-core.md)). The drawing and mime turns break that model: one phone, the performer's, has to see the film's title while the rest of the room must not.

The options were a private topic per phone, or encrypting the secret for one phone and sending it in the public snapshot. A private topic needs the token to name the phone, so the API, the invite flow, the authorizer and the grants would all change, and a wildcard grant would let any phone read every private topic. Putting the secret in the snapshot as plain text, as La Gira does, would only hide it from the screen layout, not from anyone who opens the developer tools.

## Decision

A secret meant for one phone is encrypted for that phone and sent in the public snapshot. The key is derived from the phone's own id, which works as a secret the phone and the screen already share: the id travels only on the command topic, which only the screen may read, and never goes into the snapshot. Every phone tries to open the secret, and only the right one can. The engine only says which phone gets what; the screen seals the secret on its way out to the channel, never on the TV's own copy.

## Consequences

- No new topic, grant, token claim or API route. Any later private message for one phone (a hint, a role) follows the same pattern.
- The phone id is now a key, so it must be random enough to be unguessable, must never be shown or put in the snapshot, and the command topic must stay readable only by the screen. A change to the grants has to keep that true.
- It needs Web Crypto, which browsers give only on HTTPS and localhost. A plain-http page (a phone on the local network's IP in the demo) gets no secret.
- A command's team is still the phone's word: a rival phone can claim to be the team in turn and take the secret first. Accepted for a party game played in one room.
- We would revisit it if tokens ever name the phone (a private topic would then be simple), or if a secret has to be hidden from the team's own other phones on the room's channel in a stronger way.
