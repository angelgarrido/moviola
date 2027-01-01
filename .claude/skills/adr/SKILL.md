---
name: adr
description: Decide whether something is an ADR and write it. Use before adding or changing a file in docs/adr/, or when a change picks a service, a data store, a deployment method or a pattern the rest of the code will follow.
---

# ADRs in Robaplanos

An ADR records a choice about how the system is built, not what the game does.

## Is it an ADR?

Write one only if both are true:

1. It sets the architecture or a pattern that other code will follow, or it is a deliberate exception to one.
2. There were real alternatives, and changing it later would be expensive.

If either is false, it goes somewhere else:

| What it is | Where it goes |
| --- | --- |
| How a feature behaves, who can do or see what | `docs/product/` |
| Rules the players need | `docs/user/rules.md` |
| Setup, commands, deploys | `docs/dev/` |
| Work still to do | `docs/next-steps.md` |
| A detail of one function or file | A code comment |

## Examples

- ADR: SST on AWS; DynamoDB for quizzes; a queue and a worker to generate questions; real time over IoT Core.
- Not an ADR: which TMDB routes a phone may call; when the title is revealed; who judges an answer; points per attempt.

## Writing it

- Look in `docs/adr/` first. If one already covers the topic, don't add a second: before version 1, edit it; after, supersede it.
- One decision per file: `docs/adr/NNNN-short-title.md`, next free number, from `0000-template.md`.
- Until version 1 is out, files can be renamed and renumbered; fix every link in the same change. After that, a number never changes and is never reused.
- Sections: Status, Context, Decision, Consequences. One page at most, in English.
- Name the pattern and the reason. Leave out field names, limits and route lists.
- Start as Proposed. Only the maintainer moves it to Accepted.
- Add it to the list in `docs/adr/README.md`.
- Never name a person in an ADR.
