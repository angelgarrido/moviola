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

## In the game

- **Rounds.** Trivia and quotes join the clue kinds chosen in the lobby; the soundtrack too. The screen asks the API for questions about the films in its pool at game start, as La Gira does, and the pool's films without enough questions are queued.
- **What the snapshot carries.** The question when it is asked; the answer, the source line and its link at the reveal. A quote's film is the answer, so the title never goes into the snapshot while anyone can still guess ([the rule for hidden answers](../product/hidden-answers.md)).
- **Votes.** After the reveal each phone shows «Me gusta», «No me gusta» and «Incorrecta» for a few seconds; the screen sends the counts at the end of the round.

### Built: the lightning round

The first place bank questions play is the lightning round («ronda relámpago», `web/src/lightning.ts`):

- **Fetch.** During the turn before each round, the screen sends `POST /quiz/questions` with the TMDB ids of the films seen in the game and not asked about yet (`fetchBank` in `game.ts`, through the `bank` dependency). It never waits: a slow or failed answer means a round of generated questions.
- **What it gets** (`forGame.ts`). Only questions about a film (`film:<id>`, so the screen can name it) and only kinds that fit options on a phone, never a free-text answer: `choice` (A–D); `open` only with exactly 3 stored wrong options (then A–D); `true-false` (two options, «Verdadero» first); `truths` as «¿Cuál es la mentira?» (the three statements as A–C, the lie is the answer); and every `number` (a negative one is skipped). A `number` is a **year** when it is a whole number in 1880–2100 and either the text asks for a date («cuándo», «año», «fecha», accents and case ignored; «años» of age doesn't count) or the plan of the fact it was written from says `answerType: year`. The server decides this (`gameQuestions` reads the facts' plans, once per entity and only for number questions) and sends just `year` or `figure`, so the response stays small and the plan never leaves the API. The screen turns a year into four years within ±5, and a figure into four nearby figures (`figureOptions`): up to 20, whole numbers in even steps (8, 11, 14, 17 around 11), never negative; above, proportional steps (×0.5, ×0.65, ×0.8, ×1.25, ×1.5, ×2) rounded to the answer's significant figures (2 or 3), written in Spanish («150 millones de dólares», «1,2 millones», «4.500», «136 minutos»). Where the right one falls among them is drawn at random. `quote` and `audio` wait.
- **Writing figures.** Since `write.v4.md`, figures (money, counts, durations, rankings) are written as `choice` with three written wrong options, and only years as `number`. `parsePlan` holds it in code too: a plan with `answerType: number` that asks for `number` gets `choice` instead. Older `number` figures in the table still play, through `figureOptions`. Each comes with its weight (`voteFactor`, as there is no stored interest score yet).
- **Draw.** Up to 2 of the 5 questions, drawn by weight; never one already played in the game, nor one of the last 300 this screen showed (`localStorage`, `moviolaBankSeen`). Each shows its film's title and poster above it. The answer stays on the screen until the reveal.
- **Votes.** A bank question's reveal lasts 5 s instead of 3 and the summary 10 s instead of 5, with 👍 Bien · ⚠️ Incorrecta · 👎 Floja on each phone (a `vote` pad message, one per phone and question, changeable until the next question; the summary lists the round's bank questions again). At the end the screen sends `POST /quiz/votes` with `shown`, `likes`, `dislikes` and `wrong` per question; the API adds them with one atomic `UpdateItem ADD` each and hides the question when `shouldRetire` says so (`votes.ts`).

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
| `forGame.ts`, `bankRoute.ts` | What the lightning round gets of each question; the API's wiring to the table and the queue |
| `votes.ts` | The phones' vote counts: checking them, the atomic update, hiding a question that should retire |
| `workers.ts` | The SQS workers (`collect`, `write`, partial batch failures) and the nightly job |

In `infra/quiz.ts` and `infra/data.ts`: the `Data` table, the collect and write queues with their dead-letter queues and alarms, the two workers (one message at a time, at most two at once) and the nightly job at 04:00 Madrid. `npm run quiz:enqueue -- <tmdb ids>` queues films on `dev` by hand.

## Next

1. **Measure Haiku against Opus** on the plan step, over the 994 facts of the first run (`npm run quiz:compare-plan -- <tmdb ids>`, read-only). It costs a few dollars, mostly Opus; run it only when asked.
2. **A second run** on 10 new films, to confirm the plan step, corroboration and the limits, and get the real cost per film from the logs.
3. **Wrong options from real data:** the plan's `answerType` says what the answer is; nearby years, the rest of the cast or other films of the same years can replace invented options.
4. **The rounds:** the route and the lightning round are in (above); next, trivia and quotes as their own rounds, with the source at the reveal.
5. **The admin screen**, with new questions starting as drafts while the bank is young (the votes are in).
6. **The soundtrack**, with the iTunes provider.
7. **The shared package** `@conectary/tv-game` ([0014](../adr/0014-shared-package.md)), once the `@conectary` npm organisation exists.
