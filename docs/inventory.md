# Inventory

Everything Robaplanos depends on outside this repository, and every file inside it that holds configuration. Keep it up to date when you add, rename or retire something. Never write secret values here, only names and where they live.

Last reviewed: 2026-12-26.

## Planning, tickets and AI

| What | Where | Notes |
| --- | --- | --- |
| Ticket system | GitHub Issues: <https://github.com/angelgarrido/moviola/issues> | One issue per piece of work; branches and PRs reference it (see `CLAUDE.md` → "Branches, commits and PRs"). |
| Board | GitHub Projects: <https://github.com/users/angelgarrido/projects/2> | "Moviola" board, linked to the repo. Items without a status are unprioritized backlog. Managing it from `gh` needs the `project` scope; the stored login has it, but the `GITHUB_TOKEN` env var overrides it, so run `env -u GITHUB_TOKEN gh project …`. |
| Roadmap | `docs/next-steps.md` | The order of the next steps and why, including work that has no issue yet. |
| Docs map | `README.md` (players), `docs/user/`, `docs/dev/`, `docs/product/`, `docs/adr/`, `docs/brand/` | Rules, setup, product behaviour, design decisions, brand and sounds. |
| Backlog: deploy from Actions | [#3](https://github.com/angelgarrido/moviola/issues/3) | Not prioritized. Manual deploy button through AWS OIDC. |
| Claude Code config | `CLAUDE.md`, `.claude/` | Rules, reviewer agents (`pr-`, `security-`, `adversarial-reviewer`), `/commit-push-pr` and settings (attribution off, secrets and deploys blocked). Personal overrides go in `.claude/settings.local.json`, which git ignores. |
| Claude Code memory | `~/.claude/projects/<repo path with dashes>/memory/` | Local to this machine, and tied to the folder path: renaming the folder starts a new, empty memory. |
| Reference repo | `today`: <https://github.com/angelgarrido/today> (local `~/code/today`) | Source of the working principles, agents, branch, PR and testing conventions, secrets scripts and the coverage-floor approach. |

## Code and delivery

| What | Where | Notes |
| --- | --- | --- |
| Repository | <https://github.com/angelgarrido/moviola> | Public. Renamed from `Moviola` on 2026-12-26; GitHub redirects the old URL. Default branch `main`. Merged branches are deleted automatically. |
| Pull requests | <https://github.com/angelgarrido/moviola/pulls> | #1 (SST real-time app), #2 (brand and characters) and #4 (Claude Code setup, CI) merged. |
| CI | GitHub Actions, `.github/workflows/ci.yml` | Jobs `checks`, `attribution`, `secrets` (gitleaks). |
| Deploys | GitHub Actions, `.github/workflows/deploy.yml` | `dev` on every push to `main`, `prod` on a `v*` tag. Checks run again first. |
| Environments | GitHub → Settings → Environments | `dev` (deploys only from `main`) and `prod` (only from `v*` tags), each with the variable `AWS_ROLE_ARN`. |
| Branch protection | GitHub → Settings → Branches → `main` | On since 2026-12-26, for admins too. Requires a PR (no approval needed, since there's a single developer), the `checks`, `attribution` and `secrets` jobs passing on the PR, and resolved conversations. The PR doesn't have to be up to date with `main` (turned off 2026-12-26: GitHub still blocks conflicts, and CI runs again on `main` after each merge). No force pushes or deletion. |
| Legacy site | Retired (#19) | The old single-file version is deleted from `main` (it stays in git history) and GitHub Pages is off, so nothing is published at `angelgarrido.github.io/moviola`. |

## AWS

`dev` and `prod` are deployed. The resources below are what `infra/` creates for each stage.

| What | Value |
| --- | --- |
| Account | The one behind the `moviola-temp` profile (`aws sts get-caller-identity --profile moviola-temp`) |
| Login | `npm run sso` → `aws sso login --profile moviola-temp` |
| Deploy role | IAM role `moviola-github-deploy`, trusted by the GitHub OIDC provider (`token.actions.githubusercontent.com`) only for this repo's `dev` and `prod` environments. GitHub sends the repo's immutable subject (`repo:angelgarrido@<owner id>/moviola@<repo id>:environment:<env>`), so the trust policy matches the ids, not just the name. Created by hand (see `docs/dev/github-deploy-setup.md`), not by SST. |
| CLI profile | `moviola-temp` (dropped in CI, when `CI` is set) |
| Region | `eu-west-3` (Paris) |
| Stages | `dev`, `prod`, and personal stages for `npm run dev` / `npm run deploy` |
| Tags on every resource | `project=moviola`, `owner=angelgarrido`, `managed_by=sst`, `environment=<stage>` |
| SST state | Kept by SST in the account (`home: 'aws'`) |

Resources for each stage:

- **`Web`** (`sst.aws.StaticSite`): S3 and CloudFront, serving `web/dist`.
- **`Api`** (`sst.aws.Function`): a Lambda with a Function URL. CORS allows the stage domain and `http://localhost:5173`. Linked to `Data` and `QuizCollectQueue` for the question bank's routes (`POST /quiz/questions`, `POST /quiz/content-films`, `POST /quiz/votes`) and the results screen's messages, and to `PosterMail`.
- **`PosterMail`** (`sst.aws.Email`, `infra/mail.ts`): the SES identity of the stage's domain, with its DKIM and DMARC records in Route 53. Sends the poster from `poster@<domain>`. In SES's sandbox until AWS grants production access ([0018](adr/0018-poster-email-through-ses.md)).
- **`Realtime`** (`sst.aws.Realtime`): IoT Core with a custom authorizer (`functions/src/authorizer.ts`). Topics live under `moviola/<stage>`.
- **`Data`** (`sst.aws.Dynamo`, `infra/data.ts`): the app's one table (`pk`/`sk`, on demand, TTL on `expiresAt`). Key layout in `functions/src/quiz/dynamoStore.ts` for the question bank, and in `functions/src/souvenirStore.ts` for the players' messages (`message`), the addresses that asked for merchandise (`merch`) and each room's allowance (`allowance`).
- **`QuizCollectQueue`** and **`QuizWriteQueue`** (`sst.aws.Queue`, `infra/quiz.ts`), each with a dead-letter queue (`QuizCollectDLQ`, `QuizWriteDLQ`, three tries) and a worker (`functions/src/quiz/workers.ts`: `collect`, 14 min, and `write`, 10 min; one message at a time, at most two at once).
- **`QuizNightly`** (`sst.aws.CronV2`): 04:00 Madrid, puts films that waited for the daily cap back in the collect queue.
- **`QuizWeeklySeed`** (`sst.aws.CronV2`): Mondays 03:00 UTC, builds the seed lists again from TMDB and queues only the entities the bank has never run, at most the daily cap. Linked to `Data`, `QuizCollectQueue` and `SecretTmdbToken`.
- **`QuizCollectDLQAlarm`**, **`QuizWriteDLQAlarm`** (CloudWatch): fire on the first dead-lettered message. No notification yet; they show in the console.

Outside `eu-west-3`: the CloudFront certificate (in `us-east-1`) and the DNS records in Route 53, which is global. `npm run remove -- --stage <stage>` deletes those as well.

## Domains

| Stage | Domain |
| --- | --- |
| `prod` | `robaplanos.agp.cat` |
| any other | `<stage>.robaplanos.agp.cat` (e.g. `dev.robaplanos.agp.cat`) |

The former addresses, `moviola.agp.cat` and `<stage>.moviola.agp.cat`, are aliases of the same CloudFront distribution and redirect to the new ones (`infra/web.ts`).

| What | Value (checked 2026-12-26) |
| --- | --- |
| Registrar | Dinahosting s.l. (<https://dinahosting.com>). Registered 2013-06-06, **expires 2028-06-06**. |
| DNS | Route 53 public hosted zone `agp.cat`, in the same account. Its name servers match the ones the registry delegates to. |
| Records | `robaplanos.agp.cat`, `dev.robaplanos.agp.cat` and the former `moviola.agp.cat` and `dev.moviola.agp.cat`, created by SST. Each stage's new record appears with its first deploy after the rename. |

## Secrets

| Name | Used by | Stored in |
| --- | --- | --- |
| `SecretTmdbToken` | `Api` (TMDB proxy, `Authorization: Bearer`) | SST secret per stage, loaded from `.secrets.<stage>` |
| `SecretTmdbApiKey` | Nothing in the app (TMDB issues it together with the token); kept as a fallback for manual tests | `.secrets.<stage>` only (not declared in `sst.config.ts`) |
| `SecretRoomTokenKey` | `Api`, `Realtime` authorizer (signs and checks room tokens) | SST secret per stage, loaded from `.secrets.<stage>` |
| `SecretHostCode` | `Api` (asked for when creating a room; without it there is no host token and no TMDB access) | SST secret per stage, loaded from `.secrets.<stage>`. Each screen also keeps the code it was given in its browser's `localStorage` (`moviolaHostCode`). |
| `SecretAdminKey` | `Api` (asked for, with the host code, by the admin page `/admin`; signs the one-hour admin tokens) | SST secret per stage, loaded from `.secrets.<stage>`. Never kept in the browser: the page keeps only the admin token, in `sessionStorage`. |
| `SecretAnthropicKey` | The question bank's `collect` and `write` workers (model calls and web search) | SST secret per stage, loaded from `.secrets.<stage>`. Created in the Anthropic console; set a spend limit there. |

- **Local files:** `.secrets` (personal stage), `.secrets.dev` and `.secrets.prod`. Git ignores every `.secrets*` file; `secrets.template` lists the keys.
- **Loading:** `npm run secrets:load*`, or automatically by `npm run deploy*`.
- **CI:** no secrets in GitHub. The deploy workflow reuses the ones SST keeps in the account, loaded by a person with `npm run secrets:load-<stage>`.
- **Source of the TMDB key:** the maintainer's TMDB account, under Settings → API on <https://www.themoviedb.org/settings/api>. Renew or rotate it there, then update `.secrets.<stage>` and run `npm run secrets:load-<stage>`.

## Third-party services

| Service | Used for | Where in the code | Notes |
| --- | --- | --- | --- |
| TMDB API | Movie data and search | `functions/src/api.ts` (proxy), `web/src/api.ts` | `https://api.themoviedb.org/3`. The proxy only allows the routes in `TMDB_ROUTES` (`functions/src/access.ts`). TMDB's terms require the notice at the end of the README. |
| TMDB images | Frames and posters | `web/src/api.ts` → `imageUrl` | `https://image.tmdb.org/t/p/` |
| iTunes Search API | Soundtrack clips for soundtrack turns, kept in the question bank once found | `functions/src/audio/` (`itunes.ts`, `itunesSelect.ts`), route `GET /soundtrack` in `functions/src/api.ts` (screen token only), `web/src/api.ts` → `makeSoundtrack` | `https://itunes.apple.com/search`, no key, about 20 calls a minute. Previews (30 s) stream from `https://audio-ssl.itunes.apple.com`, the only extra `media-src` in the CSP (`infra/web.ts`). The album cover shown once the question is over comes from Apple's image hosts, `https://*.mzstatic.com`, the one extra `img-src` for it. Apple's terms: streamed only, never stored; «provided courtesy of iTunes» attribution on the screen; the link to the track is kept in the bank (provider, id and names only, never the audio). |
| Sound recordings | Optional files in `web/public/sounds/`, played under the synthesised sounds | `web/src/sound.ts` (`RECORDINGS`) | CC0 or public domain only. The file list, the licence rule and each file's source are in [`docs/brand/sounds.md`](brand/sounds.md). None added yet. |
| YouTube (no-cookie) | Trailers | `web/src/ui.ts` | `https://www.youtube-nocookie.com/embed/` |
| Google Fonts | Bebas Neue, DM Sans | `web/index.html` | |
| Anthropic API | The question bank's model calls and web search | `functions/src/quiz/llm/anthropic.ts`, through `router.ts` | Claude Opus 5.5 (`tasks.ts`). Key: `SecretAnthropicKey`, linked only to the workers. Sites read are in `functions/src/quiz/sites.ts`. |
| Allowed websites | Pages the question bank reads for facts and quotes | `functions/src/quiz/workers.ts` (`fetchText`); the AFI quotes seed (`scripts/quiz-seed-quotes.ts`) reads Wikipedia's «AFI's 100 Years...100 Movie Quotes» and Wikiquote the same way; the year events (`scripts/quiz-year-events.ts`) read the year pages of es.wikipedia.org (`/wiki/1989`), one per year from 1900 | Only the sites in `sites.ts`, and only where their `robots.txt` lets Anthropic's agents in. User agent `MoviolaQuizBot/1.0`. The text is never stored. |

## Configuration sources in the repo

| File | Configures |
| --- | --- |
| `sst.config.ts` | AWS provider, profile, region and tags; all resources; domains; the `VITE_*` values injected into the web build |
| `package.json` | Workspaces and scripts (`sso`, `dev`, `demo`, `test`, `test:coverage`, `typecheck`, `build`, `secrets:load*`, `deploy*`, `remove`) |
| `web/package.json`, `functions/package.json` | Workspace dependencies and the Vite scripts |
| `vitest.config.ts` | Test run and the coverage floor |
| `web/tsconfig.json`, `functions/tsconfig.json` | TypeScript per workspace |
| `.nvmrc` | Node version (CI reads it too) |
| `secrets.template` | Names of the secrets each stage needs |
| `.github/workflows/ci.yml` | CI jobs |
| `.claude/settings.json` | Claude Code: attribution off, denied commands and files |
| `.gitignore` | Build output, coverage, `.sst/`, secrets, local Claude settings |
| `web/src/categories.ts` | TMDB IDs for the categories. All verified against the TMDB API on 2026-12-26: companies, watch providers in `ES`, genres, and each category returns enough movies (smallest: Studio Ghibli, 26). |

## Brand

- **Brand book:** `docs/brand/brand-book.md`
- **Logo originals:** `assets/brand/`
- **Web logo and favicon:** `web/public/`
- **Characters:** drawn in code, in `web/src/characters.ts`
