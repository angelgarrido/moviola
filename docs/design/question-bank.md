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

The game already has TMDB ids for every film it plays, so Moviola needs no alias resolution: an entity's id is its TMDB id (`film:578`). A film's `related` entities are its saga, its director and its two or three leads, copied at write time, so a question about the director can come up when any of their films is played. A person's `related` entities are their five best known films (acted in or directed, the most voted on TMDB first), and their `year` is the year they were born.

### People

The collect worker takes `person:<id>` as well as `film:<id>` (sagas wait). For a person:

- **Identity** (`personFromTmdb`): `/person/{id}?append_to_response=movie_credits` gives the name, the birth year and the films; the biography is never kept or sent to a model.
- **Queries**: the person templates in `queries.ts` (anécdotas, curiosidades, entrevista, biography trivia), with the name only: a birth year narrows nothing.
- **Extract** (`extract.v4.md`): the model sees the person with their birth year and known films («person:488: Steven Spielberg (n. 1946; Tiburón, …)»), and keeps facts about the person, not about those films. The prompt spells out the rules for people: public figures and their public life only; never health, sexuality or family life unless the person made it public themselves; never people around them who aren't public, unproven crimes, or mockery of their body or age. No quote pages are read for a person.
- **Plan and write** (`plan.v2.md`, `write.v6.md`): every question about a person has the purpose `about-person` (`QuestionPurpose`), decided in code from the entity whatever the plan says, and a film's never does. Code drops a person's question that doesn't name them (full name or surname). Category `cinema`, type `trivia`, `about: person:<id>`, `related` their known films. The target is 20 questions per person.
- **Not played yet**: the lightning round only takes questions about a film (`forGame.ts`), so a person's questions wait for a round that names the person.

### Seed

`npm run quiz:seed -- <file.jsonl>` (`scripts/quiz-seed.ts`, the shared code in `seed.ts` with TMDB behind a port, `seedTmdb.ts`) builds the starting lists from TMDB, identity only:

| List | From TMDB | Size |
| --- | --- | --- |
| `top-rated` | `/discover/movie`, `vote_average.desc`, at least 5,000 votes | 100 |
| `year:<year>` | `/discover/movie` per `primary_release_year`, 1900 to the current year (UTC), `vote_count.desc` | up to 5 a year; fewer in early years |
| `spanish` | `/discover/movie`, `with_origin_country=ES`, `vote_count.desc` | 100 |
| `actors` | The leads (first three billed) of every film above, ranked by how many of them they lead; half actresses and half actors as far as there are enough of each | 100 |

The people come from the films' leads rather than `/person/popular`: popularity is TMDB's traffic of the week (TV, influencers, whoever is in the news), while leads of the seed films are the people its questions will be about, and the same lists always give the same people. Wikipedia's list of Spanish films isn't read: TMDB's vote count already ranks them, and one more source would need its own check.

The file is La Gira's import format: one line per entity, films then people, `{"v":1,"type":"film","ref":"film:578","tmdbId":578,"name":"Tiburón","originalName":"Jaws","year":1975,"lists":["top-rated","year:1975"]}` and `{"v":1,"type":"person","ref":"person:3037","tmdbId":3037,"name":"Roy Scheider","films":["film:578"],"lists":["actors"]}`; a film on several lists appears once. The script prints how many of each and the days the pipeline needs at the daily cap. **It queues nothing** unless run with `--queue`; then each entity goes to the collect queue with the `seed` trigger, films first. Entities past the day's cap wait and the nightly job takes them a cap at a time, so a seed never spends more than the cap a day.

### Weekly seed

The lists change: each year brings new releases, and someone who leads more of the seed films enters the 100. The **weekly seed** (`weeklySeed` in `workers.ts`, the `QuizWeeklySeed` cron, Mondays 03:00 UTC) builds the same lists again with the same code (`buildSeed` in `seed.ts`) and queues, at the `seed` trigger and films first, only the entities the bank has never run:

- **New** means no run record (`store.run`, one `GetItem` each). The collect worker writes a run for every job it takes, even one that waits for the cap, so anything already collected, waiting or exhausted is skipped. An entity stored only as another film's related entity (a lead nobody collected yet) has no run, so it is queued.
- **The kill switch**: with `aiEnabled` off it returns at once, before any TMDB call.
- **The cap**: it queues at most `dailyCap` entities per run. The rest has no run record yet, so the nightly job doesn't see it; it gets in on a later week. After the first full seed only a handful are new each week, well under the cap.
- **The record**: one log line, `{"job":"weeklySeed","outcome":"queued","listed":…,"known":…,"queued":…,"left":…}` (or `"outcome":"disabled"`). Nothing is written to the table.

TMDB calls are free; the money is spent by the collect worker, which still checks the kill switch and takes the daily cap per entity. A job in the queue but not yet taken has no run, so a weekly run in the same minute as a game's could queue it twice; the second only finds it done or exhausted.

## Kinds of question

Shared with La Gira (`model.ts`). Each kind carries what it needs, and `validateBody` checks it before anything is stored:

| Kind | Carries | Example |
| --- | --- | --- |
| `open` | text, answer, 0 or 3 wrong options | «¿En qué isla se rodó «Tiburón»?» |
| `choice` | text, answer, 3 wrong options | The same, with options on the phones |
| `number` | text, a number | «¿Cuántos Óscar ganó «Titanic»?» (closest wins) |
| `true-false` | a statement, true or false | «"Alien" se rodó en Pinewood.» |
| `truths` | a subject, two truths, one lie | Dos verdades y una mentira |
| `quote` | the line as players hear it (the Spanish dub when known), the `original` line when known, who says it, the film and 0 or 3 wrong films | «Siempre nos quedará París.» / *We'll always have Paris.* |
| `emoji` | 3–6 emojis that tell the plot, the film and 0 or 3 wrong films | 🦈🩸🏖️👥 |
| `audio` | a track (provider, id, title, artist; album, preview and store links when kept from a lookup), the film and 0 or 3 wrong films | A clip of the theme |

Besides its kind (the body's shape), every stored question has a **category** and a **type** within it, so a game can ask for one sort of question whatever its shape. Categories (`QuestionCategory`): `cinema` for everything in Moviola, `music` for La Gira. Types (`QuestionType`): `trivia` (written from facts), `quote` (collected lines), `soundtrack` (kept iTunes tracks), `emoji-plot` (the plot in emojis), with room for `title`, `actor-photo`, `frame`, `higher-lower`, `odd-one-out` and `match-character`. Both are required on new items; `readQuestion` reads an older item without them as `cinema`, and `quote`, `soundtrack`, `emoji-plot` or `trivia` by its body (ADR 0008). A quote stored before `original` existed has only its line, and plays as such. They overlap with `domain` and `topic` for now; those stay as they are.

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
- A **plan** step (Claude Haiku 5.5) rates each unused fact as a question: worth 1–5, purpose (the film known, or the film as the answer), suggested kinds and answer type, kept on the fact. The kinds are a preference for the writer, not a filter: Opus may write another playable kind that fits better, and the check (`check.v4.md`) judges whether the kind fits. The write step takes the facts worth 3 or more, up to 20, spread across topics (`select.ts`); the rest stay for a later run, and a film with 10 good unused facts is written from them without reading anything new.
- A page that repeats a fact we hold adds itself as another **source** for it (corroboration), instead of a new fact.
- When the film is the answer, code drops a question that names it, even through a common word in its title; and a question of a kind its plan didn't ask for.
- The `v2` prompts ask for mostly easy and medium questions, at most two per fact, and true/false close to half false. The first run was 131 true to 32 false.
- Every run logs what it spent (tokens per model, searches) and an estimated cost (`usage.ts`). See **Costs and the budget** below.
- Every question records the fact it came from, and the write step logs the check's rejection reasons. The check may fix a question's form (Spanish, wrong options, a leaking word, a better kind) but never its content: a fixed question is checked in code again (`validateBody`, only years as `number`, the film and person naming rules, the emoji rules) and must keep its fact and its answer (the right answer, the number or the lie, compared with `normalise`), or it is dropped, with no second call. The summary counts `passed`, `fixed`, `rejected` and `fixFailed`; a fixed question is stored with `fixedByCheck: { reason, prompt }` so the review page can tell it apart.

### Costs and the budget

- **Prices** (`usage.ts`, from [Anthropic's pricing page](https://platform.claude.com/docs/en/about-claude/pricing), checked 2026-12-28): Opus 5.5 $4 / $20 per million input / output tokens, Sonnet 5.5 $2 / $10, Haiku 5.5 $0.10 / $0.50 (prompts under 100,000 tokens), and a web search $10 per 1,000. The estimate ignores prompt caching and the Haiku long-prompt price. Over 12 hours on `prod` (2026-12-28), before searches were priced, 100 collect runs logged $40.37 for tokens and made 700 searches (another $7), and 100 write runs $15.99.
- **What is counted.** A collect run's searches and calls; a write run's plan, write and check calls plus the emoji step and its check (`writeWithEmoji` in `write.ts`); `quiz:seed-quotes` and `quiz:year-events` print their own. A run that stops early (a failure, the budget, a limit) still books what it spent.
- **The cost table.** Each run adds its cost, atomically (`ADD`), to the film's run record (`costUsd`, the total; `lastCostUsd`, the last run) and to the day's row `bank / day#<date>` (`costUsd`, and `questions` stored; `used` is the daily slots, so the entities processed). Day rows live 400 days (TTL). `npm run quiz:costs -- --stage <dev|prod> [--days 7]` prints them, the averages per entity and per question, and the month against the budget. Read-only.
- **The monthly budget** (`monthlyBudgetUsd` in the bank's settings, $150 by default). Before each model call and each search the router asks the gate (`spend.ts`): the month's (UTC) day rows are summed once per invocation, so a run may overshoot by its own cost. Once the budget is reached, a job ends with outcome `budget`: no slot taken, the film left `waiting` with its misses and rest untouched, and success to SQS so it is not redelivered. The nightly job queues nothing while the budget is spent, and starts again on the 1st by itself.
- **Provider limits.** An Anthropic error that means no credit or a spend limit (a 400 «credit balance is too low», a 403 or 429 naming a spend, usage or billing limit) or a daily rate limit (a 429 naming a per-day limit) is thrown as `LlmLimitError` (`llm/limits.ts`). The job ends with outcome `limit`, logs one `{"llm":"limit"…}` line, leaves the film waiting and sets `pausedUntil` in the settings: tomorrow for a daily rate limit, the 1st of next month for credit or spend, so every other job stops calling too. A per-minute 429 is still retried by the SDK, and a run that still fails is an ordinary failure. When the owner tops up early, `npm run quiz:resume -- --stage <dev|prod>` clears the pause.
- **Alarms.** The dead-letter alarms (`infra/quiz.ts`) notify nobody yet: no SNS topic or subscription, they only show in the CloudWatch console. A budget or limit stop never reaches the dead-letter queue, so it raises no alarm either; `quiz:costs` shows it.

When it runs, the budget, the targets (5 questions per film, 10 per saga, 20 per person to start), the exhausted mark, the ranking, the retiring rules, the votes and the import format are La Gira's; see its design.

### LLM tasks

| Task | Prompt | Input | Output (checked in code) |
| --- | --- | --- | --- |
| `extract` | `extract.v1.md` | entities, facts we hold, one page | facts: about, statement (our words, Spanish), topic, interest 1–5, year, time-sensitive, cited site |
| `write` | `write.v1.md` | one entity, its new facts | questions in every kind that fits, with an estimated difficulty |
| `check` | `check.v5.md` (v4 plus criteria for a title in emojis) | each question, its answer and its fact | per question `pass`, `fix` (with the corrected question) or `reject`; no verdict is a rejection |
| `quote` | `quote.v1.md` | films, one page of quotes | lines that must be on the page word for word |
| `dub` | `dub.v1.md` | a film, a famous original line, who says it, the film's Spanish Wikiquote page | the Spanish line, kept only if it is on the page word for word (`parseDub`) |
| `emoji` | `emoji.v2.md` (was `emoji.v1.md`: the plot only) | a film's title, original title and year, and up to 5 of its story facts | `title` (2–6 emojis) and `plot` (3–6), each with a difficulty, a broken one dropped alone; only emoji characters (no letters, digits, flags, keycaps or letter-like symbols such as 🅰️ ©), spaces dropped (`emojiProblem`) |
| `yearEvents` | `yearEvents.v2.md` | a year and the text of its Spanish Wikipedia page | up to 20 distinct events, most famous first, each with a `fame` of 1, 2 or 3 (an event without a valid one is dropped, not guessed), each ≤ 70 characters, never the year in any form (1989, 89, '89), no cinema word (película, cine, Óscar, estreno…), and at least half its key words (five letters or more) on the page (`yearEventProblem`) |

The search step is Claude's web search tool limited to the allowed sites; only the result URLs are kept, never the model's text. Page text is untrusted: the prompts wrap it in `<page>` tags and say to ignore instructions inside it, and nothing the model returns is stored without the checks above.

### Sites

`sites.ts` holds the allowed list, checked on 2026-12-27 against the AI agents in each site's `robots.txt`: Wikipedia and Wikiquote (Spanish and English), SensaCine, Espinof, eCartelera, CinemasComics, MUBI, Rotten Tomatoes, /Film, Mental Floss, The Numbers, ¡Hola!, Bekia, Telecinco, elDiario.es and Infobae. Antena 3, laSexta, Onda Cero, RTVE, Europa Press, La Voz de Galicia and Clarín allow the AI agents in their `robots.txt`, but Anthropic's web search refuses them, and one refused site fails a whole search; they are kept apart in `REFUSED_BY_SEARCH`. If the search names a refused site later, the worker tries once more without it and logs which one it dropped. Left out because they shut AI agents out: IMDb, Letterboxd, Fotogramas, Screen Rant, CBR, Box Office Mojo, Collider, Empire, Vanity Fair, The Hollywood Reporter, Variety, Deadline, IndieWire, La Vanguardia, El Mundo, ABC, 20minutos, El Confidencial and COPE. FilmAffinity refused the check. Each site's terms of use are not read yet.

## Soundtrack

No LLM. An audio provider port ([0016](../adr/0016-audio-provider-port.md)) finds the soundtrack of a film (its album, by title and year) and gives a playable preview. iTunes first (its search needs no key and returns 30-second previews), Deezer as the second implementation (La Gira already uses it); Spotify no longer gives previews to new apps, so it waits. A soundtrack question stores the provider and the track, never the audio, and is skipped if its preview stops working.

**Built.** A soundtrack turn: a clue kind (`soundtrack` in `web/src/clues.ts`) next to the frame, poster, cast, characters and synopsis, not a lightning-round question (it broke the round's quick rhythm). The TV plays the clip and the team guesses the film with the usual commands, points and timeline.

- **Levels** (`soundtrackClue`): 1, the clip alone; 2, the clip again plus «Música de <composer>» (the track's artist, with the title masked; the genres when there is none); 3, also «Con <lead> y <second lead>». Never the album year (the timeline asks for the year) nor the track name (it may be the film's). The store link is not in the snapshot either: its address names the album, so the film.
- **Lookup while the turn loads.** `startTurn` already awaits the film's details; when the draw picks `soundtrack` it also awaits `Deps.soundtrack`. No clip, or a failure, and it draws again among the other kinds (or the frame), as with a kind without material.

- **Route.** `GET /soundtrack?id=&title=&original=&year=` (`id` is the TMDB id) on the API, for the screen's token only (`soundtrackRequest` in `functions/src/access.ts`): it takes a film, not a search term, so it is no open iTunes proxy. It runs on the server so the screen's CSP only adds the preview host to `media-src` (`https://audio-ssl.itunes.apple.com`), not the search API to `connect-src`.
- **Port.** `functions/src/audio/port.ts` (`AudioProvider`, `SoundtrackTrack`: provider, id, title, artist, album, preview, link); iTunes in `itunes.ts`, chosen in `api.ts`.
- **Choosing the tracks** (`itunesSelect.ts`, pure): search songs for «<original title> soundtrack», then «<title> soundtrack»; when neither finds a track, search albums by the bare titles and look up the tracks of the film's albums (a song search can bury the album under other songs, as with The Godfather Part II). Keep songs whose album starts with the film's title and says soundtrack, motion picture, original score or banda sonora, or is named exactly after the film and came out with it («The Shawshank Redemption»), or, when the original title is in another script (기생충), any soundtrack album out with the film; never an album from before the film (another film of that name). Cut a «(from "…")» note from the track name; then drop any song named after the film or its album, with or without the article (it would give the answer away), and karaoke, covers, tributes and «made famous by» versions. Rank by a score: an album from the film's year or the next (4); on a score (one artist plays more than half of the album's tracks in the results) a main theme (main title, theme, opening, prologue: 2); on a song album (several singers) a piece the results hold in more than one version or album, which is how a hit shows up (1: «Recuérdame», «Shallow»); and a reprise, demo, dialogue, instrumental, interlude, live take or remix down (−3); ties keep iTunes' order, which on a score is the best guide to the piece people know. A score gets neither the repeated-piece bonus nor an opening-track bonus: on real answers they put minor cues first («We're In the Club Now» over «Married Life» for Up, «Totally Fine» over «Portals» for Endgame, «Never an Absolution» over «Hymn to the Sea» for Titanic); `functions/src/audio/__tests__/itunesRank.test.ts` keeps those cases on recorded answers. Until a film's tracks are judged by the model's fame (below), the game plays the first kept track (`pickStoredTrack`): one the players voted down (2 or more 👎 and more 👎 than 👍) goes last, then the v1 model's pick (`pickedBy`) first, then a lesser take last, then a theme name first, then the one kept first. `npm run quiz:soundtracks-rerank` asks iTunes again for films already kept and moves today's best ahead (dry run unless `--write`), but only when it beats the track played now by 2 points or more (`RERANK_MARGIN`, `--margin` to change it) or the track played now gives the title away under today's rules (one merely missing from today's 25 results stays): a smaller lead is mostly iTunes' order, and changing on every lead made about half the changes worse. Without a model or votes the choice can't tell a film's hit from an album's first song when iTunes ranks them alike, nor a remake's album from a reissue of the original's (the 1937 «A Star Is Born» kept the 2018 album); keep up to 3 distinct pieces (a remix, remaster or alternate version of a piece already taken is the same piece). Nothing found, or iTunes failing, means no question.
- **The model's fame** (`functions/src/audio/iconicPick.ts`, task `soundtrack-pick` on Haiku, prompt `soundtrack-pick.v2.md`; v1 picked one track among 15 iTunes candidates and was never run on prod). The ranking can't tell a film's famous theme from a minor cue, and a film may have two hits (Rocky: «Eye of the Tiger» and «Burning Heart», while «Going the Distance» played), so `npm run quiz:soundtracks-pick` asks Haiku once per film to rate each kept track (name, artist, album) with a `fame` of 0–3 and a short reason. `parseSoundtrackFame` keeps the answer only with exactly one whole 0–3 per listed track; anything else drops it all. The verdicts are stored on each track's question (`fame`, `fameReason`, `fameAt`, `model`, `prompt`). The game then draws among the tracks with fame 1 or more, weighted by fame × the votes' factor (`drawStoredTrack`), and a film whose tracks are all 0 gets no soundtrack turn; until a film is judged it plays the first kept track as before. The admin page's «Banda sonora» screen can set a track's fame or switch it on or off; that marks it `manual`, and the script never sends nor overwrites it. Films already judged with the current prompt are skipped (`--redo` judges them again), so a stopped run is run again. It prints an estimate first (about 700 tokens in and 200 out per film: about $0.08 for 470 films), respects the kill switch, the month's budget and `pausedUntil` through the router, and books each call's cost on the film and the day like the pipeline's runs. `--dry-run` counts the films and the estimate and calls nothing; `--sample --yes <ids…>` judges those films only and prints the verdicts without writing anything.
- **The famous songs the ranking misses** (`functions/src/audio/famousSongs.ts`, task `soundtrack-famous` on Haiku, prompt `soundtrack-famous.v1.md`). Judging the fame of the kept tracks can't add a track that was never kept: Titanic kept three James Horner cues and no «My Heart Will Go On», Rocky no «Gonna Fly Now». So `npm run quiz:soundtracks-famous` asks Haiku once per film for up to 3 of its best-known songs or themes missing from the kept ones, with their artists, and searches each on iTunes by song and artist. A song is kept only on an album of the film released with it or the year after (stricter than the ranking, since a sequel's album starts with the same title: «Eye of the Tiger» is on Rocky III's, not Rocky's), with an Apple preview, a name that doesn't give the title away and not a cover or remix (`pickFamousSong`). Duplicates (same id or same piece) are skipped, a film keeps at most 6 tracks, and the film's non-manual tracks are judged again together so the new ones get a fame against the old. The film is marked searched with the prompt and the date. About 600 tokens in and 150 out for the songs call plus the fame call: about $0.05 for 160 films.
- **Kept in the bank** (`functions/src/audio/bank.ts`). Each track is its own `audio` question (category `cinema`, type `soundtrack`, topic `soundtrack`, purpose guess-film, answer the Spanish title, no options: the game takes the others from its pool), with the track's provider, id, title, artist, album, preview link and store link as its source. The content fingerprint is the film plus provider and track id, so the same track is never kept twice for a film. The route looks in the bank first and plays the active, playable track shown least (the first kept on a tie), adding 1 to its `shown` so the film's next turn plays another piece. Only with none kept does it ask iTunes, keep all it finds and play the first. A bank that can't be read or written still lets the turn play. The API is linked to the `Data` table for this.
- **Prefetch** (`npm run quiz:soundtracks`, `functions/src/audio/prefetch.ts`). Fills the bank ahead of play so turns don't wait on iTunes: for each film of a seed file (or TMDB ids the bank's entities know), skip it if it already has a kept track (so a stopped run is just run again), else look it up and keep up to 3 tracks. No model and no key, so no kill switch; requests are spaced 3.5 s apart (iTunes allows about 20 a minute) and a 403 or 429 is retried after 30 s, 60 s and 120 s (`pace.ts`) before the film counts as failed. It ends with found, already kept, none and failed; `--dry-run` writes nothing, and prod needs `--yes`.
- **A preview that stops working** is not checked on the turn: a HEAD request per turn would add latency for a rare case. Refreshing it by track id is in «Not yet».
- **Playback.** Only the screen plays the clip, after the tap that unlocks sound, again at each level, and stops when the clue goes. Demo mode plays a synthesised tune.
- **Apple's terms.** Previews are streamed, never stored (the bank keeps which track, not the audio); the screen shows «Vista previa cortesía de iTunes». The link to the track is kept in the bank but not shown yet (see above). Apple also asks for its store badge next to previews; that badge (an official asset) isn't added yet.
- **Not yet.** Sagas, a second provider (Deezer), refreshing a kept preview link that stops working (a lookup by track id), and showing the store link at the reveal.

## Famous quotes: the AFI hundred

A seed of the best-known lines, so the bank has famous quotes before the pipeline finds any: the hundred of AFI's «100 Years...100 Movie Quotes», from [Wikipedia's table](https://en.wikipedia.org/wiki/AFI%27s_100_Years...100_Movie_Quotes) (`functions/src/quiz/famousQuotes.ts`). The owner runs it once with `npm run quiz:seed-quotes -- --stage prod` (`--stage dev|prod`, dev by default, passed to `sst shell --stage` by `scripts/quiz-shell.mjs`); a second run skips what is stored.

- **Parse** (`parseAfiQuotes`, pure, tested on a recorded copy of the table): rank, line (quote marks and footnotes dropped), character, film, year and the film's English article.
- **Film** (`matchFilm`, pure): TMDB's search by the English title; the one whose title or original title is the same (case, accents and punctuation aside) and whose year is at most one off, the exact year first. Then the film's details in Spanish (identity only, as in the pipeline), so the answer is the Spanish title. No match, no question.
- **Spanish line.** Wikiquote titles can't be guessed («El padrino» has no page, «Casablanca» is «Casablanca (película)»), so the seed follows links: the English article's language link to the Spanish article, then its «En otros proyectos» link to `es.wikiquote.org`. The `dub` task (Opus) picks the line that is the Spanish version of the original; `parseDub` keeps it only if it is on the page word for word.
- **Stored** as a `quote` (category `cinema`, type `quote`, topic `quote`, purpose guess-film, created by `import`, answer the Spanish title, no options), linked to `film:<tmdb id>` and with the film's director and leads stored as entities. With a Spanish line: `quote` is the dub, `original` the AFI line, `lang: es`, and the sources are the AFI page and the Wikiquote page. Without one: the AFI line alone, `lang: en`. Difficulty by rank: 1–30 easy, 31–70 medium, the rest hard.
- **Rules.** Every page is read only from an allowed site and where its `robots.txt` lets AI agents in, as in the pipeline. Only the short line is kept, never page text; the source stays on the question. The kill switch stops it.

## The plot in emojis

A guess-the-film question type (`emoji-plot`, kind `emoji`), written by the `emoji` task (`functions/src/quiz/emoji.ts`) after the write step in the same worker, in two variants stored as separate questions (`body.variant`: `title`, the title as a rebus; `plot`, the story; a row without it is a plot), each with its own id, votes and difficulty. Only the variants a film lacks are asked for. The paragraph below describes the plot; the title is judged by `check.v5.md`'s own «Título en emojis» criteria (it must draw the title). It gets the film's identity and up to five of its story facts; it answers 3–6 emojis, checked in code (above), then by the `check` task like every written question: `check.v4.md` has emoji criteria (the emojis tell the plot; none spells or literally depicts the Spanish or original title word by word, so 🦈 alone for «Tiburón» fails and 🦈🩸🏖️👥 passes; a fan would get it). Code can't tell a plot from a picture of the title, so this is the judge's job, not only the prompt's. The check scores every emoji clue's `quality` (1–5: guessable but not obvious, fits its variant, fun; null for other kinds); a clue scored below `emojiMinQuality` (bank settings, 3 by default) or with no valid score is rejected («quality N < T»), and a kept one stores its score as `quality`. Stored with topic `story`, purpose guess-film, the difficulty the model rated (or the check's, on a fix), answer the Spanish title and no options, with TMDB and the facts' pages as sources. When the check fixes the emojis, they are kept only if they still pass the emoji rules and answer the same film (outcome `fixed`, else `fixFailed`). A film that has both variants is never asked again; a failure or a rejection is logged, not retried, and the film's next write run tries again.

**In the game: the «Emojis» turn clue**, chosen in the lobby like «Banda sonora», never a lightning question (it is said aloud). While the turn loads the screen asks `POST /quiz/questions` for that one film and reads the response's `emojis` field (`emojiPlots` in `forGame.ts`: the first emoji question per film and variant, with its `variant`, its vote weight and its difficulty, apart from `questions`). The screen picks one of the film's variants by weight (`pickBank`, as every bank question; difficulty is served but not used by any draw yet) and its kicker says «Título en emojis» or «Argumento en emojis» on the TV and the phones. None, or a failure, and the turn draws another kind. Levels, for 3, 2 and 1 points: 1, the emojis alone; 2, the emojis and the genres (up to two); 3, also «Con <lead>». Never the title or the year (`emojiClue` in `web/src/clues.ts`).

**«Quiz» and «Curiosidades» turns.** `POST /quiz/content-films` lists, per kind, the films with an active emoji plot, a trivia question the screen can ask with options that does not ask for the film, and at least two curiosities (`contentFilmIds` in `forGame.ts`, from a filtered scan, cached 10 minutes); an «Emojis», «Quiz» or «Curiosidades» turn draws one of them uniformly at random, wherever it sits in the chosen categories' catalog (checked against the categories' filters from the film's details, `catalog.ts`), never one already played in the game. The screen asks once per game and sends its categories; the API logs one `quiz/content-films` line with them and each kind's count. A curiosity is a trivia question with purpose guess-film (Open or Choice): its answer is the film, so it stays out of `questions` (the lightning round names a question's film above it) and comes apart in the response's `curiosities` field, text only. A «Quiz» turn asks one of `questions` for its film, as the lightning round would; a «Curiosidades» turn shows one curiosity per level. The screen masks the title and the year, and marks what it showed so the game's lightning rounds don't ask it again.

Opus, not Haiku: telling a plot in pictures that are guessable but not obvious is creative work, where a cheaper model is weakest, and it is one short call per film. The `dub` task is on Opus too: a dub is often a loose translation, and a wrong pick is a wrong quote that no code check catches; it runs about a hundred times in all.

## Year events: the hint under a year question

Under every lightning «¿En qué año…?» (the generated «¿En qué año se estrenó «F»?» and the bank's year questions) the TV and the phones show «Pista: ese año cayó el Muro de Berlín»: one notable event of the answer's year, drawn at random among the year's events with its fame as the weight (3, 2 or 1: the famous ones come up more, the rest still vary), and never one already shown in the same game (`pickYearHint` in `lightning.ts`; the used ones are kept per game in `game.ts` and forgotten at a new game). A year whose events are all used gets no hint. It is public like the question, and safe because the events never carry the year or a film (checked in code, above). A year with nothing stored gets no hint.

- **Collection** (`functions/src/quiz/yearEvents.ts`, `collectYears`). One item per year from 1900 to the current one: pk `year#<year>`, sk `events`, with up to 20 events `{ text, fame }`: a Spanish phrase that follows «ese año…» and how widely it is known in a Spanish room (3 everyone, 2 most, 1 some). Items written by `yearEvents.v1.md` hold 3–5 bare strings; every reader (`storedEvents` on the server, `yearHintsOf` on the screen) takes a bare string as fame 2. Then the page they came from, and the model and prompt. Source: the year's page on es.wikipedia.org (`https://es.wikipedia.org/wiki/1989`), read only if its `robots.txt` lets the AI agents in (`robots.ts`, read once per run), cut to its first 30,000 characters (the events section comes first). The `yearEvents` task picks the events; nothing that fails the checks is kept, and a year with no event left stores nothing (to be run again).
- **Model.** Haiku: the task picks and shortens lines already on the page rather than writing, and every slip a cheap model might make (the year, a film, an invented event) is a code check, so a bad event is dropped, not kept. Opus would cost about forty times more for the same filtered result.
- **Script.** `npm run quiz:year-events -- --stage <dev|prod> [--from 1900] [--to <year>] [--refresh] [--dry-run] [--yes]` (`scripts/quiz-year-events.ts`, through `scripts/quiz-shell.mjs`). It lists the years without events and prints the estimated cost first (one Haiku call per year, about 127 for 1900–2026, well under a dollar); `--dry-run` stops there, prod needs `--yes`, and the kill switch (`aiEnabled`) stops it. Years already stored are skipped, so a run that stops is run again; `--refresh` also asks again for the years with fewer than 10 events (the v1 items), whose old item stays unless the new answer passes the checks. The output is longer than v1's (about 1,000 tokens a year), still well under a dollar for the 127 years.
- **Weekly.** The weekly seed job (`weeklySeed` in `seed.ts`, wired in `workers.ts`) also collects the current year's events while it has none: one page and one Haiku call, run inside the job rather than queued, only after the kill switch check, and at most once a week since the job is weekly. A new year thus gets its hint without anyone running the script; earlier years stay with the script.
- **Serving.** `POST /quiz/questions` (host token only) puts the stored events, `{ text, fame }`, on each bank year question (`hints`) and takes an optional `years` list (whole years 1900–2100, at most 100: `hintYears` in `access.ts`) whose events it returns as `yearHints`. The screen sends the years of the films seen in the game, with no films, during the turn before the round (`fetchYearHints` in `game.ts`); like the bank, it never waits.

## Copying the bank between stages

Questions are generated on `prod` only (it is the stage that pays), and `dev` needs them to play; the copy goes both ways. `npm run quiz:export` writes a stage's bank to JSON Lines and `npm run quiz:import` reads it into the other (`functions/src/quiz/transfer.ts`; commands in the quickstart). Neither calls a model nor queues anything, and an import into `prod` needs `--yes`.

**Format.** La Gira's import shape with `v` and `type`, one item per line, entities first: `{"v":1,"type":"entity","item":{…}}`, `{"v":1,"type":"fact","hash":"…","item":{…}}`, `{"v":1,"type":"question","hash":"…","item":{…}}`. The item goes under `item` rather than flat because a question has a `type` of its own. Only the entities the exported facts and questions need are written; runs, sources and settings belong to a stage and are not copied.

**Fingerprint.** Every question and fact has a content `hash` (`fingerprint.ts`): sha256 of its entity, its kind, what it asks (text, quote, the emojis as written, or the audio track's provider and id) and its answer, with text compared as `normalise` does (no case, accents, punctuation or extra spaces); options are left out, the order of two truths too. A fact's is its entity and its statement. The store sets it on every put and computes it on read for older items.

**No duplicates, without an index.** The table holds one more item per fingerprint, `hash#<sha256>` / `question` (or `fact`), naming the id that owns that content. Every put of a question or fact, from the pipeline or an import, is one `TransactWriteItems`: the `hash#` item with `attribute_not_exists(pk) OR id = :id`, plus the item itself. If another id owns the content, the transaction fails, nothing is written and the put answers false: no read before the write, so two writers can't both store it. No GSI and no infra change. Items stored before this get their `hash#` item from `npm run quiz:backfill-hash`, once per stage; when two old items share content the first keeps it and the other is listed, not deleted.

**Import, per line.** Checked as the pipeline checks its own output (`validateBody`, the extract step's fact check, the enums, sources, counts), and its `hash` recomputed: a line whose hash doesn't match was edited or damaged and is refused. A fact or question whose entity is neither in the file nor the stage is refused. Then, against what the stage holds for that entity: the same id is skipped, unless the incoming copy changed later (`updatedAt`, set when a question is hidden, else `createdAt`), and then only its status is taken; another id with the same fingerprint is skipped as a duplicate and reported with the id it repeats; anything else is added, and the store's guard has the last word. An entity already there is never overwritten. Running the same import twice adds nothing.

**Counts.** A new question's `shown`, `asked`, `correct`, `likes`, `dislikes` and `wrong` start at 0, unless `--keep-counts`: counts measure how a question plays on the stage it was played on, and copying `dev`'s test games into `prod` would rank questions on votes no player gave. An update never touches the counts the target has.

**What an import would do.** `--dry-run` decides every line the same way (duplicates inside the file included) and prints the report without writing; it reads the target, so it needs no separate diff command.

## In the game

- **Rounds.** Trivia and quotes join the clue kinds chosen in the lobby; the soundtrack too. The screen asks the API for questions about the films in its pool at game start, as La Gira does, and the pool's films without enough questions are queued.
- **What the snapshot carries.** The question when it is asked; the answer, the source line and its link at the reveal. A quote's film is the answer, so the title never goes into the snapshot while anyone can still guess ([the rule for hidden answers](../product/hidden-answers.md)).
- **Votes.** Only on the results screen, never during play. «Todas las preguntas» lists every question of the game in play order (`Snapshot.played`, only in the `end` phase): each turn and each lightning question, with its answer, how each team did and its points. Every item can be voted on «Bien», «Incorrecta» or «Floja». Bank content (lightning and «Quiz» questions, curiosities, emoji plots, soundtrack tracks) is voted on under its bank id. What the game built from TMDB (frame, hidden poster, cast, characters, synopsis, tagline turns, generated lightning questions, a track the bank could not keep) is voted on as `tmdb-<kind>-<film>`, with a lightning kind written `blitz_<kind>` and film 0 for a question about no single film. The screen sends the anonymous counts once the results close, in requests of at most 20.

### Built: the lightning round

**Generated kinds** (`buildLightning` in `web/src/lightning.ts`, no bank and no model). From what the turn's details call (`append_to_response=images,credits`) already returns for each film seen in the game (`filmFor` in `game.ts`, never a film still in the deck): year, «¿Cuál se estrenó antes?», original title and its reverse «¿Cómo se tituló en España «X»?» (only films whose original differs; no header, the film is the answer). Both ask about a film whose Spanish title is not a literal translation when the round has one (`isLiteralTitle` in `web/src/titleLiteral.ts`: the same title, the original plus a subtitle, or more than half of its words found in the Spanish title, through a small English→Spanish word list, cognates and edit distance); a literal one is still a wrong option, and the fallback when every film is literal, «¿A quién da vida X en «F»?» and its reverse «¿Quién da vida a P en «F»?» (actors of that film; voices and characters carrying the title are left out), «¿Quién sale en esta foto?» (a lead's `profile_path`, four names from the same film's cast), «¿De qué película es este fotograma?» (one of up to 3 backdrops its turn did not show; no header), «¿Cuál recaudó más?» (`revenue`, skipping 0) and «¿Cuál tiene mejor nota en TMDB?» (`vote_average` rounded to one decimal, at least 500 votes, distinct values). All are A–D. Pictures go into the snapshot as a TMDB path only (`question.image`), shown big on the TV and small on the phones.

«¿Cuál NO es de <director>?» needs three films by one director, which a game rarely has, so during the turn before each round the screen asks `/person/{id}/movie_credits` (host only, `language` only, in `TMDB_ROUTES`) once per director seen and keeps the 8 directed films with the most votes (`fetchDirectors`). The odd one is always a film seen in the game by another director and not in that director's list. A failed call only leaves this kind out.


The first place bank questions play is the lightning round («ronda relámpago», `web/src/lightning.ts`):

- **Fetch.** During the turn before each round, the screen sends `POST /quiz/questions` with the TMDB ids of the films seen in the game and not asked about yet (`fetchBank` in `game.ts`, through the `bank` dependency). It never waits: a slow or failed answer means a round of generated questions.
- **What it gets** (`forGame.ts`). Only questions about a film (`film:<id>`, so the screen can name it) and only kinds that fit options on a phone, never a free-text answer: `choice` (A–D); `open` only with exactly 3 stored wrong options (then A–D); `true-false` (two options, «Verdadero» first); `truths` as «¿Cuál es la mentira?» (the three statements as A–C, the lie is the answer); and every `number` (a negative one is skipped). A `number` is a **year** when it is a whole number in 1880–2100 and either the text asks for a date («cuándo», «año», «fecha», accents and case ignored; «años» of age doesn't count) or the plan of the fact it was written from says `answerType: year`. The server decides this (`gameQuestions` reads the facts' plans, once per entity and only for number questions) and sends just `year` or `figure`, so the response stays small and the plan never leaves the API. The screen turns a year into four years within ±5, and a figure into four nearby figures (`figureOptions`): up to 20, whole numbers in even steps (8, 11, 14, 17 around 11), never negative; above, proportional steps (×0.5, ×0.65, ×0.8, ×1.25, ×1.5, ×2) rounded to the answer's significant figures (2 or 3), written in Spanish («150 millones de dólares», «1,2 millones», «4.500», «136 minutos»). Where the right one falls among them is drawn at random. A `quote` has the film as its answer (`film`, with its stored wrong options) and carries what the TV shows: the line and its original (never the speaker, whose name often gives the film away). `audio` and `emoji` are turns of their own (above).
- **Writing figures.** Since `write.v4.md`, figures (money, counts, durations, rankings) are written as `choice` with three written wrong options, and only years as `number`. `parsePlan` holds it in code too: a plan with `answerType: number` that asks for `number` gets `choice` instead. Older `number` figures in the table still play, through `figureOptions`. Each comes with its weight (`voteFactor`, as there is no stored interest score yet).
- **Draw.** Up to 2 of the 5 questions, drawn by weight; never one already played in the game, nor one of the last 300 this screen showed (`localStorage`, `moviolaBankSeen`). Each shows its film's title and poster above it, except a quote: the film is the answer, so the TV shows the line big («…» with the original smaller below), and the options are the film's title and three other films seen in the game (the stored wrong options only when the game has fewer than three others). The round's summary names the film. The answer stays on the screen until the reveal.
- **Votes.** Only on the results screen (`Snapshot.bankReview` holds the counts, `Snapshot.played` the list), never during play, so a bank question's reveal and the summary take the usual 3 s and 5 s. 👍 Bien · ⚠️ Incorrecta · 👎 Floja on each phone (a `vote` pad message, one per phone and item, changeable until the results close). At the end the screen sends `POST /quiz/votes` with `shown`, `likes`, `dislikes` and `wrong` per question; the API adds them with one atomic `UpdateItem ADD` each and hides the question when `shouldRetire` says so (`votes.ts`).
- **Feedback on TMDB-built items.** A vote whose id is `tmdb-<kind>-<film>` (the film must match the vote's `film`, checked in `parseVotes`) is not a bank question: `applyVotes` adds it to its own row in the `Data` table, pk `feedback`, sk `<kind>#<film>`, with `shown`, `likes`, `dislikes` and `wrong` (`feedbackUpdate`: one atomic `UpdateItem ADD`, created by the first vote, refused over an item of another type). These rows say which kinds of turn and which films are too hard or disliked; nothing is hidden by them.
- **Soundtrack.** `GET /soundtrack` returns `{ track, question }`: `question` is the bank id of the track (`findSoundtrack`), or null when it could not be kept. The API counts its showing when it serves a kept track, so the screen sends `shown: 0` for it with the votes.

## Admin screen

**Built (first part): `/admin`.** A page of the web app (`web/admin.html`, `web/src/admin.ts`) that asks for the host code and `SecretAdminKey` and gets a one-hour admin token (`functions/src/adminAuth.ts`). It lists the questions (filtered by film, kind, status and text; sorted by most «no me gusta», most «incorrecta», most shown or newest; with their vote counters), shows one with its film, sources and facts, edits its text, answer, options and difficulty, and retires (`hidden`) or restores it. Logic in `functions/src/quiz/admin.ts`, store calls in `adminStore` (`dynamoStore.ts`), routes under `/admin/*` in `api.ts`:

| Route | What |
| --- | --- |
| `POST /admin/login` | `{ code, key }` → `{ token, exp }`; 403 when either is wrong or missing; 429 after 5 failures in 15 minutes (counter `admin / login#<window>`, expires on its own) |
| `GET /admin/questions?film&kind&status&q&sort&page` | 50 per page; `kind` is `trivia`, `curiosity` (trivia whose answer is the film), `emoji-plot`, `quote` or `soundtrack`; `status` is `active` or `retired` |
| `GET /admin/questions/{about}/{id}` | The question, its film entity and the facts it was written from |
| `POST /admin/questions/{about}/{id}` | An edit: `text`, `answer`, `options`, `difficulty` |
| `POST /admin/questions/{about}/{id}/status` | `{ status: 'active' \| 'retired' }` |
| `GET /admin/feedback?sort` | Read-only votes on turns built from TMDB (the rows `feedback / <kind>#<film id>` that the results screen's votes write through `feedbackUpdate`) |

An edit is checked with `validateBody`, the same rule the pipeline and the import apply. For a quote the «text» is the line, for an emoji plot the emojis, and for two truths and a lie the «answer» is the lie; a soundtrack's clip is not editable. It stores `editedAt`, `editedBy: 'admin'` and `updatedAt` (so an import sees the newer copy), recomputes the fingerprint, and in one transaction writes the question (only if it still exists), claims the new `hash#` item (refused, 409, when another question owns that content) and deletes the old one. Retiring and restoring change only `status` and `updatedAt`, so the fingerprint stays put. The list scans the bank on each request: fine for one person on a small table.

Still to do, as in La Gira: create, reclassify and delete questions; entities and their exhausted mark; sources and suggested sites; the pipeline's queues, the kill switch, the daily cap; and the import.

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
| `tmdb.ts` | A film from TMDB for identity only: title, original title, year, saga, director, three leads; a person: name, birth year, five best known films |
| `seed.ts` | The seed: films from a TMDB list, each year's most voted, merging the lists, choosing the actors and actresses, the JSON Lines and the jobs; building the lists through a TMDB port, and the weekly diff against the bank |
| `seedTmdb.ts` | The seed's TMDB port over the network (Bearer token, retries on 429), for the script and the weekly job |
| `store.ts`, `dynamoStore.ts` | What is kept, the storage port, and the `Data` table behind it |
| `collect.ts` | Collect one film or person: the kill switch, the exhausted mark, the target, the daily cap, then search, filter, `robots.txt`, read, extract facts and quotes, record every page, queue the write step |
| `select.ts` | Which facts to plan and write: by score, spread across topics |
| `usage.ts` | Tokens, searches and estimated cost per run |
| `spend.ts`, `costs.ts`, `llm/limits.ts` | The monthly budget, the pause and the nightly queueing; the `quiz:costs` report; which provider errors are a limit |
| `write.ts` | Plan unused facts (Haiku), write the worthwhile ones following their plans, enforce the plan in code, check, store; mark facts used |
| `bank.ts` | What a game gets: active questions about its films and the people and sagas behind them, and up to five films queued |
| `forGame.ts`, `bankRoute.ts` | What the lightning round gets of each question; the API's wiring to the table and the queue |
| `votes.ts` | The phones' vote counts: checking them, the atomic update, hiding a question that should retire |
| `workers.ts` | The SQS workers (`collect`, `write`, partial batch failures) the nightly job and the weekly seed |

In `infra/quiz.ts` and `infra/data.ts`: the `Data` table, the collect and write queues with their dead-letter queues and alarms, the two workers (one message at a time, at most two at once) the nightly job at 04:00 Madrid and the weekly seed on Mondays at 03:00 UTC. `npm run quiz:enqueue -- <tmdb ids>` queues films on `dev` by hand.

## Next

1. **Measure Haiku against Opus** on the plan step, over the 994 facts of the first run (`npm run quiz:compare-plan -- <tmdb ids>`, read-only). It costs a few dollars, mostly Opus; run it only when asked.
2. **A second run** on 10 new films, to confirm the plan step, corroboration and the limits, and get the real cost per film from the logs.
3. **Wrong options from real data:** the plan's `answerType` says what the answer is; nearby years, the rest of the cast or other films of the same years can replace invented options.
4. **The rounds:** the route and the lightning round are in (above); next, trivia and quotes as their own rounds, with the source at the reveal.
5. **The admin screen**, with new questions starting as drafts while the bank is young (the votes are in).
6. **The soundtrack**, with the iTunes provider.
7. **The shared package** `@conectary/tv-game` ([0014](../adr/0014-shared-package.md)), once the `@conectary` npm organisation exists.
