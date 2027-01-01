# 0018. Email through Amazon SES, each stage from its own domain

- **Status:** Proposed
- **Date:** 2027-01-01

## Context

The results screen sends the souvenir poster to an email address. It is the first email the game sends, and the first personal data the server sees: until now everything about the players stayed in their browsers ([0012](0012-player-data-in-the-browser.md)). The alternatives were a mail provider outside AWS (Resend, Postmark), with one more account and secret, or opening the phone's own mail app, which can't attach the picture.

## Decision

Email goes out through SES, set up with the rest of the infrastructure, and each stage sends from its own domain. The API function sends it directly, with no queue. The server writes every word of an email; a caller only chooses the address and the picture, and each room has a small allowance. An address is kept only when its owner ticks a box that asks for something more than the poster, as a deliberate exception to 0012.

## Consequences

- No new account or secret, and the domain's records are created by the deploy.
- A new SES account only reaches verified addresses until AWS grants production access, which a person has to ask for.
- We now hold personal data: before the game opens to the public it needs a privacy notice and a way to be forgotten.
- A failed email is not retried: the players see it and try again. Sending in bulk would need a queue, bounce handling and a way to unsubscribe.
