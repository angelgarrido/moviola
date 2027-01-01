# Architecture decision records

An ADR records a choice about how the system is built: a service, a data store, a deployment method, or a pattern the rest of the code follows. How the game behaves goes to [`docs/product/`](../product/), and the players' rules to [`docs/user/rules.md`](../user/rules.md). The [`adr` skill](../../.claude/skills/adr/SKILL.md) says what is and isn't an ADR; new ones start from [`0000-template.md`](0000-template.md).

Until version 1 is out, ADRs can be renamed, renumbered, rewritten or removed; fix every link in the same change. From then on a number never changes, and a changed decision gets a new ADR that supersedes the old one.

| ADR | Decision | Status |
| --- | --- | --- |
| [0001](0001-sst-on-aws.md) | SST on AWS, one region, `dev` and `prod` | Accepted |
| [0002](0002-general-architecture.md) | General architecture | Proposed |
| [0003](0003-vanilla-typescript-for-tv-browsers.md) | Vanilla TypeScript and Vite, for old TV browsers | Accepted |
| [0004](0004-stateless-rooms.md) | Rooms are not stored: stateless signed tokens | Accepted |
| [0005](0005-few-simple-lambdas.md) | Few, simple Lambdas | Proposed |
| [0006](0006-light-dynamodb.md) | One light DynamoDB table | Proposed |
| [0007](0007-async-question-generation.md) | Questions generated in the background | Proposed |
| [0008](0008-dynamodb-migrations.md) | DynamoDB changes without a migration framework | Proposed |
| [0009](0009-host-screen-is-the-source-of-truth.md) | The host screen is the only source of truth | Accepted |
| [0010](0010-realtime-over-iot-core.md) | Real time over AWS IoT Core | Accepted |
| [0011](0011-pure-engine-and-tests.md) | Pure engine, deterministic tests and a coverage floor | Accepted |
| [0012](0012-player-data-in-the-browser.md) | Player data stays in the browser | Accepted |
| [0013](0013-deploy-from-github-actions.md) | Deploy from GitHub Actions through AWS OIDC | Accepted |
| [0014](0014-shared-package.md) | A shared package with La Gira | Accepted, not built |
| [0015](0015-llm-router.md) | LLM calls through a provider port and a task registry | Proposed |
| [0016](0016-audio-provider-port.md) | Music clips through an audio provider port | Proposed |
| [0017](0017-sealed-secrets-for-one-phone.md) | Secrets for one phone travel sealed in the snapshot | Proposed |
| [0018](0018-poster-email-through-ses.md) | Email through Amazon SES, each stage from its own domain | Proposed |
