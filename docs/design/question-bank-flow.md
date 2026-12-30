# How the question bank works

This explains, step by step, how a film becomes trivia and quote questions: who starts the work, what each worker does, which model does what, and what decides that a fact becomes a question. The reasons behind each choice are in [question-bank.md](question-bank.md); the architecture is in ADRs [0006](../adr/0006-light-dynamodb.md), [0007](../adr/0007-async-question-generation.md) and [0015](../adr/0015-llm-router.md). Code: `functions/src/quiz/`.

**Built:** everything up to storing checked questions (steps 1–5). **Coming:** the game reading them, votes and the admin screen (step 6).

## The whole flow

```mermaid
flowchart TD
    G["Game starts<br/>(coming)"] --> Q
    N["Nightly job, 04:00<br/>films that waited for the daily cap"] --> Q
    M["By hand<br/>npm run quiz:enqueue"] --> Q
    SD["Seed, by the owner<br/>npm run quiz:seed -- --queue"] --> Q
    W["Weekly seed, Mon 03:00 UTC<br/>the seed lists again,<br/>only entities never run, up to the cap"] --> Q
    Q[("Collect queue")] --> C

    subgraph C["1–2 · Collect worker (one film per run)"]
        C1{"Kill switch on?<br/>Exhausted? Enough questions?<br/>Daily cap left?"} -->|"10+ good facts waiting"| STOCK["Skip reading:<br/>write from them"]
        C1 -->|go| C2["Who is the film?<br/>TMDB: title, year, saga,<br/>director, three leads, votes"]
        C2 -->|"under 200 votes"| OB["Skip and rest 90 days<br/>(nothing paid)"]
        C2 --> C3["Search the allowed sites<br/>(queries from templates)"]
        C3 --> C4["Drop pages already read,<br/>sites off the list,<br/>pages robots.txt closes"]
        C4 --> C5["Read up to 8 fact pages<br/>(stop at 30 new facts)"]
        C4 --> C6["Read up to 2 quote pages<br/>(Wikiquote)"]
        C5 --> X["Extract · Sonnet<br/>new facts, linked to an entity;<br/>repeats add a source instead"]
        C6 --> QT["Quote · Opus<br/>famous lines, kept only<br/>if word for word on the page"]
        QT --> QC["Code: clean, fame 4+,<br/>no duplicates, up to 3 per film"]
        QC --> DB["Dub · Opus<br/>the Spanish line of each<br/>English one, on es.wikiquote"]
    end

    X --> F[("Facts")]
    DB --> QS[("Questions")]
    STOCK --> W
    X --> WQ[("Write queue")]
    WQ --> W

    subgraph W["3–5 · Write worker (one film per run)"]
        P["Plan · Haiku<br/>worth 1–5, purpose, kinds,<br/>answer type, per fact"] --> S["Select<br/>worth 3+, up to 20,<br/>spread across topics"]
        S --> WR["Write · Opus<br/>questions following each plan"]
        WR --> CC["Code checks<br/>tidy «¿» and «Verdadero o falso:»,<br/>format, limits, options,<br/>only years as number,<br/>never the film's name or a year<br/>when the film is the answer,<br/>never the film as the answer otherwise"]
        CC --> CK["Check · Sonnet<br/>pass, fix the form<br/>or reject the content;<br/>own knowledge of known facts,<br/>the batch as a whole"]
        CK -->|fix| RC["Code checks again<br/>same rules, same fact,<br/>same answer"]
        CK --> EM["Emoji · Opus<br/>the title and the plot in emojis,<br/>once per missing variant, then the check"]
    end

    F --> P
    CK -->|pass| QS
    RC -->|holds| QS
    QS --> R["6 · The game reads them<br/>(coming), votes and admin"]
    R -.->|"likes, «Incorrecta»,<br/>share of right answers"| QS
```

## Step by step

### Who starts the work

A film or a person enters the **collect queue** in five ways: from the seed lists, when the owner runs `npm run quiz:seed -- <file> --queue` (without `--queue` it only builds the file), from the **weekly seed**, which builds the lists again every Monday and queues only the entities the bank has never run (at most the daily cap; nothing with the kill switch off), when a game starts with films that need questions (coming with the game's route), from the **nightly job** for films that waited because the day's cap was used up, or **by hand** (`npm run quiz:enqueue -- <tmdb ids>`, with `--again` to ignore the exhausted mark).

**People** go through the same steps, with these differences: TMDB gives the name, birth year and five best known films; the queries are the person templates, without the year; the extract prompt keeps only facts about the person's public life and work (never health, sexuality or family not made public by them); no quote pages are read; and every question is `about-person`, names the person, and is linked to their films (see [People](question-bank.md#people)). The target is 20 questions. Each film is one message; the worker takes one film at a time, two at most in parallel. A message that fails three times lands in a dead-letter queue, which fires an alarm.

### 1. Collect: should we spend anything on this film?

Before any model call, in this order:

| Check | If so |
| --- | --- |
| The kill switch is off | Nothing happens |
| The film is **exhausted** (recent runs found nothing) | Nothing, unless queued by hand with `--again` |
| It already has **enough questions** (5 for a film to start) | Nothing |
| The **day's cap** (20 films) is used up | It waits for the nightly job |
| It has **10 or more good facts not yet written from** | No reading: the write step is queued with them |
| TMDB gives the film **fewer than 200 votes** (`MIN_VOTES`) | Nothing is searched or read; the run is marked `done` with `belowFloor: { votes, floor }` and rested 90 days |

The votes floor comes from the same TMDB details call that gives the film's identity (`vote_count`, step 2.1), so it costs nothing, and it is checked before the first paid call (the searches). 200 is the lowest floor any game deck asks (Pixar, Marvel Studios and Studio Ghibli in `web/src/categories.ts`; «Cine español» asks 300 and every other deck 800), so it never skips a film a game can deal. It keeps out the least known of the early shorts the year lists bring in (the 2026-12-30 review found 1904–1912 shorts in the pipeline); the classics a party knows («Viaje a la Luna», «Nosferatu», «Metrópolis», «Casablanca») have thousands of votes. A skipped run is `done`, not `waiting`, so the nightly job leaves it; its rest keeps a game or a seed from bringing it back every time, and after 90 days it gets another look (a new release gains votes). The floor holds for the admin's `--again` too: it is about the film, not about when it last ran. People have no floor. The weekly seed never queues an entity with a run record, so a film skipped there comes back only through a game or by hand.

### 2. Collect: from the web to facts

1. **Identity.** TMDB gives the film's title, original title, year, saga, director and three leads. Only identity: TMDB's synopses and reviews never reach a model.
2. **Search.** Queries come from templates in code (`"Tiburón" 1975 curiosidades`, `"Jaws" 1975 behind the scenes trivia`, `… frases célebres`), never from the model. Claude's web search only looks at the allowed sites (`sites.ts`); only the result addresses are kept.
3. **Filter.** Pages already read (every page is recorded, whatever came of it), sites off the list and pages the site's `robots.txt` closes to Anthropic's agents are dropped.
4. **Read.** Up to 8 fact pages, stopping once the run has 30 new facts, and up to 2 quote pages, so the facts never crowd out the quotes. The page text goes to the model and is never stored.
5. **Extract** (Sonnet). From each fact page: the new facts, in our own words, each linked to the film, with a topic, an interest from 1 to 5, its year and whether it can go out of date. At most 8 per page. The model sees the facts we already hold, numbered; when a page repeats one, it returns that number instead, and the page is added as **another source** for it (more sites, a higher rank).
6. **Quote** (Opus, `quote.v2.md`). From each Wikiquote page: at most 6 famous lines, kept only if they are on the page **word for word**, each with a fame from 1 to 5 on a stated scale (5: people quote it without having seen the film; 4: most who saw the film remember it; 3: its fans recognise it; 2: only someone who knows the film well places it; 1: any line). They are questions already («¿De qué película es esta frase?»), once they pass the rules in code (`quotes.ts`) and the dub. The prod review of 2026-12-30 found 153 raw English lines in two days, up to 26 per film, mostly obscure, which is why:
   - **Cleaned.** Stage directions in `[…]` or `(…)` and speaker names («Hedwig: », a dialogue's second «Han: ») are removed.
   - **Rejected** when nothing is left, when longer than 140 characters once cleaned (a speech, too long to read aloud), or with strong swearing or a slur, English or Spanish (a short list of whole words; mild ones like «damn» or «mierda» stay).
   - **Fame 4 or more** (`QUOTE_FAME_FLOOR`): a 3 is a line only fans place, and those were most of prod's obscure ones. Difficulty comes from fame: 5 easy, 4 medium.
   - **No near-duplicates**: a line sharing more than 60% of the shorter one's words (compared as `normalise` does) with a line the film holds, or with a better one from this run, is dropped.
   - **At most 3 per film**, the film's active quotes included, the best known first (at equal fame, a line from the Spanish page first: it needs no dub). A film that has 3 reads no quote page at all.
   - **Dubbed.** A line from an English page goes to the `dub` task (Opus, `dub.v1.md`, the same as the AFI seed) with the film's Spanish Wikiquote page: the search's, or the one the English page links in its language menu. The stored `quote` is the Spanish line (cleaned and checked by the same rules, and not a near-duplicate of a line the film holds), `original` the English one, `lang: es`, and the sources are both pages. With no dub (no Spanish page, the line isn't on it, or it fails a rule), the line is kept in English (`lang: en`) only at fame 5, where players know it in any language; otherwise it is dropped. At most 4 dub calls per film (`DUB_CALLS_PER_FILM`: one per quote it can keep, and one more for a line whose dub is missing). A line from the Spanish page is already Spanish and is stored as it is, with no `original`.
7. New facts go to the **write queue**. A run that found nothing marks the film exhausted for 30 days, then 90, then 180; a run that failed (no credit, an outage) marks nothing and is retried.

### 3. Plan: is each fact worth a question? (Haiku)

The write worker takes every fact of the film **not yet written from**, and plans the ones without a plan (up to 40 at a time, the most interesting first). For each fact, Claude Haiku 5.5 decides:

| Field | What it is |
| --- | --- |
| `worth` | 1 to 5: one short clear answer, checkable, fun at a party, within reach of friends who like films. 1–2 means it isn't written. |
| `purpose` | `about-film`: the players know the film and the question is about it. `guess-film`: the film is the answer. `about-person`: for a person, always, set in code. |
| `kinds` | Which kinds of question are suggested (a preference, not a filter: the writer may choose another): choice, number (years only: a plan with answer type `number` gets choice instead), true or false, two truths and a lie, open. |
| `answerType` | Year, number, person, film, place, organisation, character, statement or other; later used to take wrong options from real data. |

The plan is kept on the fact, so no fact is planned twice. Planning is classification over short texts, which is why it runs on the cheapest model; whether Haiku plans as well as Opus is measured with `npm run quiz:compare-plan` before relying on it.

### 4. Write: from plans to questions (Opus, medium effort)

The facts worth 3 or more are ranked by worth and spread across topics; the best **20** are written. Opus writes each one guided by its plan: the plan's kinds are a suggestion from a quick first pass, and Opus may use another playable kind when it fits the fact better. It writes for its purpose, in Spanish, aiming for mostly easy and medium questions and true-or-false statements about half false. Since `write.v7.md` (after the 2026-12-30 review of 209 prod questions) it also: never puts a year in a question whose answer is the film, and never makes the film's own title the answer of a question about it; stays about this film (no actor's role in a TV series, no book the film quotes); writes the Spanish of Spain («cámara», not «camarógrafo»), titles in «», «¿» on every question and no «Verdadero o falso:» prefix; writes at most two questions on one sub-topic (the makeup, the dub); never rates production minutiae `easy`; and gives wrong options of the same form and length as the answer (none with an «o…» that stands out). Every fact sent to be written is marked **used**; the ones that didn't make the 20 stay for a later run.

### 5. Check and store

Code first tidies the wording (`tidyText` in `outputs.ts`, on written and fixed questions alike): a «Verdadero o falso:» opening a statement is cut, and a question ending in «?» with no «¿» anywhere gets one. Then it checks every question: the format, the length limits, three distinct wrong options that never repeat the answer, a `number` only for a year (or when the plan itself asked for one, which it never does for a figure), only kinds the game can play; when the film is the answer, that nothing the players see names the film (not even a common word its title uses) or a year (four digits from 1800 on: «¿En qué película de 2003…?» narrows it down); and when it isn't, that the answer of a choice or open question is not the film's own title (or, for a person, their own name), compared with `normalise`. Then a second call (Sonnet, another prompt) reviews each question against its fact: it follows from the fact, has one right answer, is about the film and doesn't give itself away, and that its kind fits the fact: a figure as a choice with believable wrong options of the same magnitude, a true or false that can't be guessed from its wording, two truths and a lie with a plausible lie, a quote that never names the film; wrong options plausible, clearly wrong and none standing out, Spanish of Spain, nothing the players see leaking the answer. Since `check.v6.md` it gets the film's identity with the batch and also rejects a question when it is confident from its own knowledge of well-known figures and dates that the fact is wrong (a page's mistake copied faithfully: «La purga: año electoral» set in 2025 instead of 2040), but never only because it hasn't heard of a detail; and it judges the batch as a whole: a duplicate of another question, more than two questions on one sub-topic, and an answer key that contradicts another question are rejected. It still only sees this run's batch, not the questions the film already has.

Each question gets one of three verdicts, with a reason naming the rule:

| Verdict | When | Then |
| --- | --- | --- |
| `pass` | Every rule holds | Stored as written |
| `reject` | A content problem: the answer isn't supported by the fact or is wrong by the check's own knowledge, there is more than one right answer, the fact is doubtful, the question is off the film, or a batch rule (duplicate, a third question on one sub-topic, a contradiction) | Lost, its reason logged |
| `fix` | Only a form problem: awkward or Latin American Spanish, a weak, implausible or standing-out wrong option, options of the wrong magnitude or unit, a word or a year that leaks the answer, a dishonest difficulty, a better kind for the same fact | The check returns the whole corrected question, in the writer's shape |

The check may fix the form, never the content, and code holds it to that: a fixed question goes through every code check again (the format and limits, only years as `number`, the film's and the person's naming rules) and must keep the same fact (a fix can't name another) and the same answer, compared with `normalise` (the right answer of a choice or open question, the number, the lie of two truths and a lie, the verdict of a true or false; a year may move between `number` and `choice`). If it doesn't, it is dropped and counted as `fixFailed`; there is no second call. A fixed question is stored with `fixedByCheck` (the reason and the check's prompt version), so the review page can tell it apart. The write summary counts `passed`, `fixed`, `rejected` and `fixFailed`, the check's rejections per kind (`rejectedByKind`) and the questions written in a kind their plan didn't suggest (`offPlan`, written and rejected), to see whether the plan's kind choice holds up. What passes is stored with its fact, its sources, its purpose, its estimated difficulty and the model and prompt version that wrote it.

Then the **emoji** step (Opus, `emoji.v3.md`), for the variants the film lacks: one call answers both the film's **title** in 2–6 emojis (a rebus) and its **plot** in 3–6 emojis, each with its own difficulty, from its identity, its saga and up to five story facts. The saga is the saga's name and its other films' Spanish titles and years, from TMDB's collection (the write worker reads TMDB for it; when that fails, the name alone; `none` without a saga). The prompt carries the bad clues of the 2026-12-30 prod review as counter-examples: a single emoji that literally is a title word (Coco 🥥, Robot salvaje 🤖, Thor 🔨, Parásitos 🦟🪱🦠), a pun that only works in English (Mary Poppins 💍👩💥📌), weak or unsolvable pictures (Armageddon 🔫🌍💥, Rebelde sin causa 😤✊🚫🎯, Matrix 🧮🔢🟩), and a plot that fits the saga's other films or any film of its genre (a generic heist); and it ties the difficulty to how literal the emojis are (easy: read almost word for word; medium: one step; hard: several, or a detail only a fan knows). Each variant is checked in code (only emoji, no letters, digits or flags; a broken one is dropped, not the other), then both go to the **emoji check** in one call (Sonnet, its own task and prompt, `emoji-check.v1.md`, so the trivia check's versions move on their own; each clue labelled «Título en emojis» or «Argumento en emojis», with its difficulty, the film, the saga and the facts). It holds the same rules: a title must draw the title and no single emoji of it may literally be a title word, and a sound pun must work in Spanish; a plot tells the story, never pictures the title word by word (🦈 alone for «Tiburón» fails), and fits this film only, not the saga's other films nor any film of its genre. It may fix the emojis, or only the difficulty when that doesn't follow how literal the clue is; a fix is kept only if it still passes that variant's rules and answers the same film. The stored answer is always the entity's Spanish title as it is, whatever the check's fix wrote. The check also scores each clue's `quality` from 1 to 5 (guessable but not obvious, fits its variant, fun); a clue below `emojiMinQuality` in the bank's settings (3 by default), or with no valid score, is rejected with the reason «quality N < T». Each kept variant is stored, with its score, as its own guess-the-film question (`body.variant`; older rows without it are plots) for the «Emojis» turn clue. A film with both is never asked again. A variant that kept nothing (rejected by the check or by its quality, a fix that broke the rules, or an invalid answer) is remembered as an attempt, its own item `entity#<film> / emoji#<variant>` with the outcome, reason, date and emoji prompt file, and is not asked for again with the same prompt: a new prompt version (as `emoji.v3.md` did for every attempt of `emoji.v2.md`) tries it again. A model failure or refusal leaves no record, so the next run tries again. Films stored before titles existed get theirs with `npm run quiz:emojis` (only missing, untried variants; `--retry-rejected` tries the recorded ones again; `--dry-run` prints the films, how many it skips as tried and the estimate).

The **year events** don't either: the owner fills them once with `npm run quiz:year-events -- --stage prod` (one Haiku call per year from 1900, about 127; `--refresh` redoes the years with fewer than 10; see [question-bank.md](question-bank.md#year-events-the-hint-under-a-year-question)), from each year's Spanish Wikipedia page. The lightning round shows one under each «¿En qué año…?» as a hint, the famous ones more often and never the same one twice in a game. The only automatic call is the weekly seed's: while the current year has no events, it collects that year's.

The **famous quotes** don't come through the queues: the owner seeds the AFI hundred once with `npm run quiz:seed-quotes -- --stage prod` (dev by default) (see [question-bank.md](question-bank.md#famous-quotes-the-afi-hundred)), with the `dub` task (Opus) picking each line's Spanish version on Wikiquote.

The **soundtrack fame** doesn't either: the owner runs `npm run quiz:soundtracks-pick` once (one Haiku call per film with kept tracks, `soundtrack-pick.v2.md`). For each film it sends the Spanish and original titles, the year and the kept tracks (name, artist, album) and gets back, for each track, a `fame` from 0 to 3 (0: a party audience would not recognise it; 3: everyone knows it) and a short reason. The answer must have exactly one whole 0–3 per listed track (`parseSoundtrackFame`); anything else drops the whole answer and nothing is stored. Each verdict is stored on the track's question (`fame`, `fameReason`, `fameAt`, `model`, `prompt`). A track an admin set by hand (`manual`) is never sent nor overwritten; a film whose tracks are all judged with the current prompt is skipped, so a stopped run is run again (`--redo` judges them again, except manual ones). `--dry-run` counts the films and estimates the cost without a call; `--sample --yes <ids…>` judges only those films and prints the verdicts without writing anything, not even the cost, to review a few before the full run. A film that fails is listed at the end and the run still exits 0.

The **famous songs** a film's kept tracks miss come the same way, by hand: `npm run quiz:soundtracks-famous` (`functions/src/audio/famousSongs.ts`, task `soundtrack-famous` on Haiku, `soundtrack-famous.v2.md`; v1 only named songs to search). For each film with kept tracks and fewer than 6, it first looks up the film's own album on iTunes, free and paced (`pace.ts`): an album search by each bare title, the album closest to the film's year (`pickSoundtrackAlbums`) and its lookup (`itunesLookupUrl`), kept as a tracklist in album order without lesser takes, covers, a second version of a piece or names that give the title away (`albumTracklist`), and without the pieces already kept; at most 40. Haiku gets the titles, the year, the kept track names and that numbered tracklist, and answers the famous pieces on it **by number**, each with a fame of 1–3 and a reason, plus at most 2 famous songs the list lacks (a hit released on its own single), by title and artist (`parseFamousSongs`: numbers on the list and once, at most 6 picks and 2 others, each with a fame and a reason; anything else drops the whole answer, nothing is looked up and the film is tried again next run). Only a song of fame 2 or more is added (`MIN_FAMOUS_FAME`), picked or named: a prod sample showed fame-1 album picks (Titanic «The Sinking», The Dark Knight «I Am the Batman») judged 0 right after, taking places under the cap, so a fame-1 song is reported as `skipped` and neither stored nor searched. A pick is the album's own track, so it needs no search. Only the songs named off the list are searched on iTunes by song and artist and kept when `pickFamousSong` finds them on an album of the film out the film's year or the next, with a preview from Apple's host, a name that doesn't give the title away once a note like «(Love Theme from "Titanic")» is cut, and not a cover, karaoke, remix or other lesser take. With no album of the film in the store, only that path is left. A song already stored (same iTunes id, or the same piece by name, whatever its status) is skipped, and the film never goes past 6 playable tracks: the best-known picks first, then the others. The found songs are stored as new soundtrack questions (`soundtrackQuestion`, with cover, id and active), and then `judgeTrackFame` judges every non-manual track of the film again, old and new together. A track an admin set by hand is never touched. The film's entity is marked `famousSearch: { prompt, at }`, so a rerun skips it (`--redo` searches it again, a new prompt version too); a failed model call or iTunes request leaves it unmarked. Each call's cost is booked on the film and the day. `--dry-run` counts and estimates without a call; `--sample --yes <ids…>` calls Haiku and iTunes for those films and prints what it would add and the fame of every track, writing nothing.

The **album check** (`functions/src/audio/albumCheck.ts`, task `soundtrack-album-check` on Haiku, `soundtrack-album-check.v2.md`) makes sure an album found for a film is that film's own. The iTunes searches go by title, so on prod (2026-12-30) they kept another film's music: a 1973 Hindi «Blackmail» for Hitchcock's 1929 film, the 1983 remake's tracks for Scarface (1932) and for La mujer pantera (1942), Netflix's 2024 animated Spellbound for Recuerda (1945), Wakanda Forever's for Black Panther, Sega's game music for Sonic, Mockingjay's songs for Los Juegos del Hambre. Free code rules come first (`otherFilmAlbum` in `itunesSelect.ts`, which every album choice in that file applies too): a sequel's number or a part right after the title («Rocky II», «The Hunger Games: Mockingjay, Pt. 1», before the soundtrack words, so «Interstellar (…) [Pt. 2]» stays), another year right after the title («Scarface (1983 …)», unless a reissue word such as «Remastered» or «Version» says it is a later edition: Chaplin's «The Gold Rush (1942 Version)» stays), a longer word that starts with the title («Aliens» for «Alien»), or a video game («game» in the name when the title lacks it, or a game studio as the artist). An album named only after the film plus soundtrack words and released within a year of it is taken as the film's own without a call (`namedOnlyAfterFilm`). Haiku judges every other album, one call per film for all of them: it gets the Spanish and original titles, the year, the people TMDB lists (the director first), the saga, and each album's name, artist, release year and first 8 tracks, and answers per album a short reason and then `belongs: true|false` (`parseAlbumCheck`: exactly one verdict per album, by number; anything else drops the whole answer). The prompt says a late release alone is no reason to say false, since reissues of old scores are common, and to answer true only when the reason itself is unsure. The reason comes first, and the verdict must agree with it: `v1` asked for the verdict first, and on a prod sample (2026-12-30) Haiku answered true for La mujer pantera's (1942) Giorgio Moroder album while its reason said it was the 1982 remake's. A new prompt version checks every track again on the next run. **On an invalid answer or a failed call nothing is dropped**: the album stays as it was, and the run reports the film. It runs where an album is chosen for a film: on the album the famous-songs step lists (a namesake's album is not listed; its picks carry the album's verdict), on a new film's kept tracks before the nightly judge (below), and over the bank by hand with `npm run quiz:soundtracks-album-check` (dry run unless `--yes`). A track whose album is another film's is switched off (`playable: false`, without `manual`) and keeps the verdict (`albumCheck: { belongs, reason, by: rule|model, prompt, at }`); it is never judged for its fame nor counted among the film's tracks (`offAlbum` in `bank.ts`). A track an admin set by hand is never sent nor touched, and an admin can switch any track back on. A track checked with the current prompt is skipped on a rerun (`--redo` checks it again, and switches a track back on when its album now belongs). Each call is booked on the film and the day. Cost: about 900 tokens in and 120 out a film, about $0.00015 (`estimateAlbumCheckCostUsd`), about $0.07 for the bank's ~475 films; an album the rules decide costs nothing.

The soundtrack turn then **draws** a film's track (`drawStoredTrack` in `functions/src/audio/bank.ts`): among its tracks with a fame of 1 or more, or switched on by an admin («Se juega»), weighted by fame × the votes' factor (`voteFactor`, as every bank question); a track switched off never plays. **A track never judged never plays**, whether its film has no judged track or it was kept after the judging: on 2026-12-30 new films played what the iTunes ranking kept alone (Total Recall: three obscure score cues). A film whose tracks are all fame 0, switched off or waiting for a fame gets no soundtrack turn (the API answers no track, logs `off` or `unjudged`, and never asks iTunes again).

**New films' soundtracks** get the same steps automatically. A film's first soundtrack turn asks iTunes and keeps what it finds (up to 3 tracks), but plays none of them. Every night at 04:30 (Madrid), after the nightly job, `workers.newSoundtracks` scans the bank for films with an active track that has no fame and no admin setting (`filmsAwaitingFame`), and for up to 16 of them (`NEW_SOUNDTRACK_FILMS_PER_NIGHT`, 20 before the album check added a lookup per kept album; the rest wait for the next night) runs `judgeNewSoundtracks` (`functions/src/audio/newSoundtracks.ts`): the album check of the kept tracks (`checkStoredAlbums`, as above: a track of another film's album is switched off before anything counts or judges it, and no longer waits for a fame), the album-first famous songs (`addFamousSongs`, fame 2 or more, as above) and then the fame judge (`judgeTrackFame`, which costs nothing when the songs step already judged every track). A film kept without its entity row gets it from TMDB first (with its saga, director and leads, as the collect step stores them); one TMDB doesn't know is skipped. The kill switch, the month's budget and a provider pause are read before each film, so a stop asks iTunes for nothing more; every call goes through the router and is booked on the film and the day. Cost: up to three short Haiku calls a film, about $0.0006 (`estimateFamousCostUsd` and `estimateAlbumCheckCostUsd`); 16 films a night is about a cent.

### 6. In the game (coming)

The screen will ask for the questions about the films in its pool, draw them weighted by their score (interest, topic, freshness, number of sources, votes), and show the source at the reveal. After each question the phones vote «Me gusta», «No me gusta» or «Incorrecta»; two «Incorrecta» or a run of dislikes hide a question, and after five plays the share of right answers replaces the estimated difficulty.

## Which model does what

| Task | Model | Why |
| --- | --- | --- |
| Search | Opus, with web search on the allowed sites | Only the result addresses are kept |
| Extract | Sonnet | Reads long pages and rewrites facts in our own words; half the price of Opus |
| Quote | Opus | Chooses famous lines; code checks they are verbatim |
| Dub | Opus | Picks the Spanish line that matches a famous original one (the AFI seed, and every English line the collect step keeps); a loose translation needs judgement, and code checks it is verbatim |
| Emoji | Opus | Creative: a title and a plot in pictures, guessable but not obvious; one short call per film |
| Plan | **Haiku** | Short classification; a fortieth of Opus's price |
| Year events | **Haiku** | Picks up to 20 of a year's events from its Wikipedia page, each with a fame of 1–3; code drops any with the year, a film, words not on the page or no valid fame |
| Write | Opus | The question's wording and believable wrong options need judgement |
| Check | Sonnet | A second, independent opinion; reading against a fact needs less than writing |
| Emoji check | Sonnet | Judges the emoji clues against the film, its saga and its facts; its own prompt, apart from the trivia check |
| Soundtrack fame | **Haiku** | Rates each of a film's kept tracks 0–3 by name; code keeps the answer only with one whole 0–3 per track |
| Famous songs | **Haiku** | Picks a film's famous pieces from its album by number; code checks they are on the list |
| Soundtrack album check | **Haiku** | Says whether each album found for a film by its title is that film's own; free code rules decide the clear cases first, and an invalid answer drops nothing |

Every call goes through the task registry (`tasks.ts`): a worker names the task, never the model, so changing one is one line. Prompts are versioned files in `functions/prompts/`.

## What is kept

| Item | What | Why |
| --- | --- | --- |
| Entity | A film, person or saga: TMDB id, name, year, related entities | What questions are about |
| Fact | Statement, topic, interest, year, sources, plan, used | Raw material, planned once, written once |
| Question | Category (`cinema`, or `music` for La Gira) and type within it (`trivia`, `quote`, `soundtrack`, more later), body, answer, options, purpose, difficulty, sources, fact, model and prompt, votes. Items stored before category and type existed read as cinema, and quote, soundtrack or trivia by their body (ADR 0008) | What the game plays |
| Source | Every page looked at: address, site, outcome (never the text) | Never read a page twice |
| Year events | Per year: up to 20 short events with their fame (3–5 bare strings in v1 items), the page, model and prompt | The hint under a year question |
| Run | Per film: last outcome, pages read, facts found, tokens, cost, exhausted mark | What happened and what it cost |

## What each run costs

Every collect and write run logs its tokens per model, its searches and an estimated cost, and keeps them on the film's run record. The first run (10 films, before the plan step and the limits) read 100 pages and wrote 570 questions; the next run gives the real cost per film with the current limits.
