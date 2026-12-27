# Design: question bank (trivia, quotes, soundtrack)

How it works, step by step, with a diagram: [question-bank-flow.md](question-bank-flow.md).

Status: **being built.** The core, the storage and the workers are in `functions/src/quiz/` and `infra/` (see "What is built"); the game's route, the rounds and the admin screen come next, one PR each. This design follows La Gira's (`la-gira/docs/design/question-bank.md`, issue [la-gira#12](https://github.com/angelgarrido/la-gira/issues/12)) and records where Moviola differs. The architecture is in ADRs [0005](../adr/0005-few-simple-lambdas.md), [0006](../adr/0006-light-dynamodb.md), [0007](../adr/0007-async-question-generation.md), [0015](../adr/0015-llm-router.md) and [0016](../adr/0016-audio-provider-port.md).

## Goal

New kinds of rounds that TMDB can't give: **trivia** about films and the people who make them (how it was made, gossip, box office, awards), **famous quotes** («¿De qué película es esta frase?») and the **soundtrack** (guess the film from its music). A background pipeline finds facts and quotes on allowed websites, turns them into questions with an LLM, checks them and stores them; games only read what is already stored, and the players' votes decide what plays next.

## Decisions

| # | Decision | Date |
| --- | --- | --- |
| 1 | Built in Moviola, in `functions/src/quiz/`, game-neutral: question kinds, items, ranking, router and prompts know nothing about films. Only the entity kinds, the query templates, the sites and the collectors do. It can move into a shared package or service later without a rewrite. | 2026-12-27 |
| 2 | Every model call goes through a general router: a provider port and a task registry ([0015](../adr/0015-llm-router.md)). The first provider is Anthropic's API with a key (`SecretAnthropicKey`, linked only to the workers); the provider can change later. | 2026-12-27 |
| 3 | Claude Opus 5.5 for every task to start; the model is per task in the registry, and a change goes out with a deploy. | 2026-12-27 |
| 4 | Prompts are versioned files in `functions/prompts/` (`<task>.v<N>.md`). | 2026-12-27 |
| 5 | First scope: trivia, famous quotes, votes with an admin screen, and the soundtrack through an audio provider port (iTunes, Deezer or Spotify, [0016](../adr/0016-audio-provider-port.md)). | 2026-12-27 |
| 6 | A site is read only if its `robots.txt` lets the AI agents in; the read step checks every page again before fetching it. | 2026-12-27 |
| 7 | A quote is stored only if it is on the page word for word (the model chooses, never rewrites), at most 240 characters, with its source. | 2026-12-27 |
| 8 | From La Gira, unchanged: SQS queues and Lambda workers with dead-letter queues, no Step Functions; one DynamoDB table; targets per entity and an «exhausted» mark; a daily cap and a kill switch; votes «Me gusta», «No me gusta», «Incorrecta»; the ranking formula; sources always shown with their link; a JSON Lines import. | 2026-12-27 |

**To confirm:** TMDB data is used for identity only (ids, titles, years, who directed or starred), to resolve entities and build queries. TMDB's descriptive text (synopses, reviews) is not sent to the LLM, mirroring La Gira's rule for Deezer.

## Entities

| Kind | Canonical id | Example |
| --- | --- | --- |
| `film` | TMDB movie id | «Tiburón» (1975) |
| `person` | TMDB person id | Steven Spielberg |
| `saga` | TMDB collection id | «Tiburón» saga |

The game already has TMDB ids for every film it plays, so Moviola needs no alias resolution: an entity's id is its TMDB id (`film:578`). A film's `related` entities are its saga, its director and its two or three leads, copied at write time, so a question about the director can come up when any of their films is played.

## Kinds of question

Shared with La Gira (`model.ts`). Each kind carries what it needs, and `validateBody` checks it before anything is stored:

| Kind | Carries | Example |
| --- | --- | --- |
| `open` | text, answer, 0 or 3 wrong options | «¿En qué isla se rodó «Tiburón»?» |
| `choice` | text, answer, 3 wrong options | The same, with options on the phones |
| `number` | text, a number | «¿Cuántos Óscar ganó «Titanic»?» (closest wins) |
| `true-false` | a statement, true or false | «"Alien" se rodó en Pinewood.» |
| `truths` | a subject, two truths, one lie | Dos verdades y una mentira |
| `quote` | the line, who says it, the film and 3 wrong films | «Siempre nos quedará París.» |
| `audio` | a track (provider, id, title, artist), the film and 3 wrong films | A clip of the theme |

Limits: question 200 characters, answer and option 80, quote 240, a fact or a truth 160. An option never repeats the answer, ignoring case and accents.

## The pipeline

```
Game start / nightly / admin ──► Collect queue ──► Collect worker
                                                    1 Queries  (code, templates per kind)
                                                    2 Search   (web search on the allowed sites; URLs only)
                                                    3 Filter   (drop URLs already read, sites off the list)
                                                    4 Read     (our fetch, robots.txt, hash; text never stored)
                                                    5 Extract  (LLM: new facts, each linked to an entity)
                                                    5b Quote   (LLM: famous lines, verbatim check in code)
                                                 ──► Write queue ──► Write worker
                                                    6 Write    (LLM: questions in every kind that fits)
                                                    7 Check    (LLM: each question against its fact)
```

**Limits per run** (after the first run on `dev`, 2026-12-27, which found about 100 facts and wrote about 57 questions per film, mostly hard):

- At most 8 fact pages and 2 quote pages, so fact pages never crowd out the quotes. Reading stops once the run has 30 new facts.
- At most 8 facts kept per page: the most interesting ones.
- A **plan** step (Claude Haiku 5.5) rates each unused fact as a question: worth 1–5, purpose (the film known, or the film as the answer), kinds and answer type, kept on the fact. The write step takes the facts worth 3 or more, up to 20, spread across topics (`select.ts`); the rest stay for a later run, and a film with 10 good unused facts is written from them without reading anything new.
- A page that repeats a fact we hold adds itself as another **source** for it (corroboration), instead of a new fact.
- When the film is the answer, code drops a question that names it, even through a common word in its title; and a question of a kind its plan didn't ask for.
- The `v2` prompts ask for mostly easy and medium questions, at most two per fact, and true/false close to half false. The first run was 131 true to 32 false.
- Every run logs what it spent (tokens per model, searches) and an estimated cost (`usage.ts`), and keeps both on the film's run record. Web searches are counted but not priced until their price is checked.
- Every question records the fact it came from, and the write step logs the check's rejection reasons.

When it runs, the budget, the targets (5 questions per film, 10 per saga, 20 per person to start), the exhausted mark, the ranking, the retiring rules, the votes and the import format are La Gira's; see its design.

### LLM tasks

| Task | Prompt | Input | Output (checked in code) |
| --- | --- | --- | --- |
| `extract` | `extract.v1.md` | entities, facts we hold, one page | facts: about, statement (our words, Spanish), topic, interest 1–5, year, time-sensitive, cited site |
| `write` | `write.v1.md` | one entity, its new facts | questions in every kind that fits, with an estimated difficulty |
| `check` | `check.v1.md` | each question, its answer and its fact | one verdict per question; no verdict is a failure |
| `quote` | `quote.v1.md` | films, one page of quotes | lines that must be on the page word for word |

The search step is Claude's web search tool limited to the allowed sites; only the result URLs are kept, never the model's text. Page text is untrusted: the prompts wrap it in `<page>` tags and say to ignore instructions inside it, and nothing the model returns is stored without the checks above.

### Sites

`sites.ts` holds the allowed list, checked on 2026-12-27 against the AI agents in each site's `robots.txt`: Wikipedia and Wikiquote (Spanish and English), SensaCine, Espinof, eCartelera, CinemasComics, MUBI, Rotten Tomatoes, /Film, Mental Floss, The Numbers, ¡Hola!, Bekia, Telecinco, elDiario.es and Infobae. Antena 3, laSexta, Onda Cero, RTVE, Europa Press, La Voz de Galicia and Clarín allow the AI agents in their `robots.txt`, but Anthropic's web search refuses them, and one refused site fails a whole search; they are kept apart in `REFUSED_BY_SEARCH`. If the search names a refused site later, the worker tries once more without it and logs which one it dropped. Left out because they shut AI agents out: IMDb, Letterboxd, Fotogramas, Screen Rant, CBR, Box Office Mojo, Collider, Empire, Vanity Fair, The Hollywood Reporter, Variety, Deadline, IndieWire, La Vanguardia, El Mundo, ABC, 20minutos, El Confidencial and COPE. FilmAffinity refused the check. Each site's terms of use are not read yet.

## Soundtrack

No LLM. An audio provider port ([0016](../adr/0016-audio-provider-port.md)) finds the soundtrack of a film (its album, by title and year) and gives a playable preview. iTunes first (its search needs no key and returns 30-second previews), Deezer as the second implementation (La Gira already uses it); Spotify no longer gives previews to new apps, so it waits. A soundtrack question stores the provider and the track, never the audio, and is skipped if its preview stops working.

**Built (first step, without the bank).** The lightning round asks one soundtrack question when it can: «¿De qué película es esta banda sonora?», with a film seen in the game and three others as A–D.

- **Lookup.** `GET /soundtrack?title=&original=&year=` on the API, for the screen's token only (`soundtrackRequest` in `functions/src/access.ts`): it takes a film, not a search term, so it is no open iTunes proxy. It runs on the server so the screen's CSP only adds the preview host to `media-src` (`https://audio-ssl.itunes.apple.com`), not the search API to `connect-src`.
- **Port.** `functions/src/audio/port.ts` (`AudioProvider`, `SoundtrackTrack`: provider, id, title, artist, album, preview, link); iTunes in `itunes.ts`, chosen in `api.ts`.
- **Choosing the track** (`itunesSelect.ts`, pure): search songs for «<original title> soundtrack», then «<title> soundtrack»; keep songs whose album starts with the film's title and says soundtrack, motion picture, original score or banda sonora; drop any song named after the film (it would give the answer away); prefer an album from the film's year or the next. Nothing found, or iTunes failing, means no question.
- **In the engine.** An optional `Deps.soundtrack`; the round replaces one of its questions with the soundtrack one when the clip arrives, and otherwise plays without it. The question has no film header (it would be the answer). Only the screen plays the clip, after the tap that unlocks sound; phones show A–D. Demo mode plays a synthesised tune.
- **Apple's terms.** Previews are streamed, never stored; the screen shows «Vista previa cortesía de iTunes» and a link to the track on Apple Music. Apple also asks for its store badge next to previews; that badge (an official asset) isn't added yet.
- **Not yet.** Sagas, a second provider (Deezer) and stored tracks in the bank.

## In the game

- **Rounds.** Trivia and quotes join the clue kinds chosen in the lobby; the soundtrack too. The screen asks the API for questions about the films in its pool at game start, as La Gira does, and the pool's films without enough questions are queued.
- **What the snapshot carries.** The question when it is asked; the answer, the source line and its link at the reveal. A quote's film is the answer, so the title never goes into the snapshot while anyone can still guess ([the rule for hidden answers](../product/hidden-answers.md)).
- **Votes.** After the reveal each phone shows «Me gusta», «No me gusta» and «Incorrecta» for a few seconds; the screen sends the counts at the end of the round.

## Admin screen

A hidden page behind an admin secret (`SecretAdminKey`), as in La Gira: search, create, edit, hide, reclassify and delete questions; entities and their exhausted mark; sources and suggested sites; the pipeline's queues, the kill switch, the daily cap; and the import.

## What is built

In `functions/src/quiz/`. The steps are pure and tested with in-memory fakes; the wiring to AWS is checked on `dev`.

| File | What |
| --- | --- |
| `model.ts` | Entity kinds, question kinds and their bodies, topics, difficulty, the stored question, `validateBody` |
| `text.ts`, `html.ts` | Clean URLs, site names, source keys (hash), name comparison; the readable text of a page |
| `robots.ts`, `sites.ts` | `robots.txt` reading for the AI agents; the allowed and the left-out sites |
| `queries.ts` | Search query templates for films, people and sagas |
| `prompts.ts`, `outputs.ts`, `tasks.ts`, `router.ts` | Prompt files; each task's schema and checks; the task registry; the router |
| `llm/provider.ts`, `llm/anthropic.ts` | The provider port and Claude through Anthropic's API |
| `ranking.ts` | Score, corroboration, freshness, votes, retiring, measured difficulty, weighted draw |
| `tmdb.ts` | A film from TMDB for identity only: title, original title, year, saga, director, three leads |
| `store.ts`, `dynamoStore.ts` | What is kept, the storage port, and the `Data` table behind it |
| `collect.ts` | Collect one film: the kill switch, the exhausted mark, the target, the daily cap, then search, filter, `robots.txt`, read, extract facts and quotes, record every page, queue the write step |
| `select.ts` | Which facts to plan and write: by score, spread across topics |
| `usage.ts` | Tokens, searches and estimated cost per run |
| `write.ts` | Plan unused facts (Haiku), write the worthwhile ones following their plans, enforce the plan in code, check, store; mark facts used |
| `bank.ts` | What a game gets: active questions about its films and the people and sagas behind them, and up to five films queued |
| `workers.ts` | The SQS workers (`collect`, `write`, partial batch failures) and the nightly job |

In `infra/quiz.ts` and `infra/data.ts`: the `Data` table, the collect and write queues with their dead-letter queues and alarms, the two workers (one message at a time, at most two at once) and the nightly job at 04:00 Madrid. `npm run quiz:enqueue -- <tmdb ids>` queues films on `dev` by hand.

## Next

1. **Measure Haiku against Opus** on the plan step, over the 994 facts of the first run (`npm run quiz:compare-plan -- <tmdb ids>`, read-only). It costs a few dollars, mostly Opus; run it only when asked.
2. **A second run** on 10 new films, to confirm the plan step, corroboration and the limits, and get the real cost per film from the logs.
3. **Wrong options from real data:** the plan's `answerType` says what the answer is; nearby years, the rest of the cast or other films of the same years can replace invented options.
4. **The game's route and the rounds:** `POST /quiz/questions` for the screen, then trivia and quotes in the game, with the source at the reveal.
5. **Votes and the admin screen**, with new questions starting as drafts while the bank is young.
6. **The soundtrack**, with the iTunes provider.
7. **The shared package** `@conectary/tv-game` ([0014](../adr/0014-shared-package.md)), once the `@conectary` npm organisation exists.
