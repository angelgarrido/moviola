# Next steps

Where Robaplanos goes from here, in the order it makes sense to do it. Work is tracked in GitHub issues (see `docs/inventory.md`); this document gives the order and the reasons, and lists what has no issue yet. When a step is done or the order changes, update it in the same change.

Last reviewed: 2026-12-27.

## Where we are

- **Live on two stages**, deployed from GitHub Actions (#3): `dev.robaplanos.agp.cat` on every merge to `main`, `prod` (`robaplanos.agp.cat`) on a `v*` tag. `prod` runs v1.0.1.
- **On `dev`, not yet on `prod` and not yet played with a real TV and phones:**
  - «Siguiente turno» and «¡Acción!» press themselves after 3 s unless a team asks to wait (#82);
  - a team's phone fits one screen, with an «i» button for the details (#83);
  - long titles shrink to fit the TV's announcement card (#84);
  - the TV's setup screens: button choices instead of dropdowns, the remote's arrows, focus on the main action (#85).
- Done since the last review: joining needs a short-lived invite from the screen (#70), the authorizer refuses bad tokens (#71), the security hardening (#73), the onboarding guide, and the old single-file version retired (#19).

## 1. Play the new version on `dev`, then ship it

No issue. A full game with a real TV and phones. Things to look at:

- **The auto-press.** Whether 3 s is enough on the reveal to read who scored what, and whether «¡Esperad!» is found when needed.
- **The phone.** The one-screen layout on the phones people actually bring.
- **The TV remote.** The arrows and the focus on the TV's own browser, and the TV layout on a real TV (only a desktop browser at TV sizes has been checked).
- **An older LG TV**: the curtain, the frame, the clues and «¡Robo!» show on the TV where they were missing (fixed against Chrome 87 on a computer, not yet seen on that TV).
- **A 2021 LG TV** (Chrome 79): the game starts and a game reaches the results (checked with that browser on a computer, not yet on a TV). Boxes sit closer together there, because it has no flex `gap`.
- **The Content-Security-Policy** ([#72](https://github.com/angelgarrido/moviola/issues/72)): no CSP errors in the console during a game with a trailer. Close #72 after.
- **Quiz clues and categories with real data**, and the 5-second trailer on a TV browser.
- **«Escenas de sofá»** (only checked in the demo, on a computer, with today's Chromium and with Chrome 87): how smoothly the scenes and the camera move on the older LG TV, and whether the close-ups are fair for 3 points. All 100 planned scenes are in.
- **«Dibújala» and «Mímica»** (only checked in the demo, in a desktop browser at phone and TV sizes): drawing with a finger on real phones (no scroll or zoom, the paper's size), how live the drawing looks on the TV over IoT Core and how many messages a minute of drawing costs, whether one minute and 3/2/1 by thirds feel right, and the performer's title on the phone (it needs HTTPS). Known limits, no issue yet: if nobody presses «Dibujo yo», only the team's «No lo sé» moves the turn on (no timeout); and if the performer's phone dies, nobody else can take over, so the minute runs out into the rebound.

Then a person tags the release (`git tag v1.1.0 && git push origin v1.1.0`), which deploys `prod`.

## 2. Robustness before showing it to anyone outside

- **Rate limits and a cost cap** ([#18](https://github.com/angelgarrido/moviola/issues/18)): parked, to decide later. Until then nothing limits requests or AWS spend; an AWS budget alert is the cheapest safety net.
- **A phone that drops out mid-game** can only rejoin with the code, and the code only shows in the lobby. Decide whether the TV shows it during a game too.

- **The poster by email.** Built, and switched off on every stage since 2027-01-01: «Compartir» is hidden and its route answers 404. Setting `posterEmail` to `'on'` in `infra/mail.ts` brings both back (and the sentence about it in `docs/user/rules.md`). Before that, it needs what follows. Before it works for everyone, the owner asks AWS for SES production access in `eu-west-3` (until then it only reaches addresses verified in SES). Before `prod`, the page needs a privacy notice and a way to ask for an address to be deleted. The merchandise itself doesn't exist yet: the addresses wait in the `Data` table (`pk` `merch`).
- **What replaces the votes.** Without them nothing hides a wrong question by itself; watch the messages in `/admin` and keep the weekly bank review.
- **The saved poster on a real iPhone.** Saving goes through the share sheet there, and was only tried in Chromium.

## 3. More kinds of rounds

The four quiz clues (hidden poster, cast, characters, synopsis) use data TMDB already gives. The next ones need something new, and are planned together with La Gira so the work is done once.

**Being built:** the question bank ([`docs/design/question-bank.md`](design/question-bank.md)). The core, the `Data` table, the queues and the workers are in; next comes the first run by hand on about 50 films, to measure the cost per film and how many questions pass the check, then the game's route and the rounds. Costs are booked per film and per day, with a monthly budget and a pause on provider limits (`npm run quiz:costs`, `quiz:resume`); open: the dead-letter alarms notify nobody (no SNS subscription; it needs the owner's address), and the budget's default ($150) is a guess to tune once a month's cost is known. The route and the bank questions in the lightning round, with the phones' votes, are in. The seed lists (`npm run quiz:seed`) and collecting for people are in; the owner decides when to queue the seed (`--queue`, it spends money), the weekly seed (`QuizWeeklySeed`, Mondays) queues what is new on the lists from then on, and people's questions need a round that plays them (the lightning round only takes questions about a film). Questions are generated on `prod` and copied to `dev` with `quiz:export` and `quiz:import`; before the first import into each stage, the owner runs `npm run quiz:backfill-hash` there once.


- **Famous quotes and trivia.** TMDB has neither. They need the question bank generated by an LLM, with likes and dislikes, designed in La Gira ([la-gira#12](https://github.com/angelgarrido/la-gira/issues/12)). It is the first feature that needs storage, so the design comes before any code.
- **Soundtrack.** Built with iTunes (up to 3 tracks per film, rotating by `shown`). Open: run `npm run quiz:soundtracks` on the seed in `dev` and then `prod` (the owner, `prod` with `--yes`), a second provider (Deezer, as La Gira), and refreshing a preview link that stops working.
- **Famous songs on `prod`.** `npm run quiz:soundtracks-famous` adds the hits a film's kept tracks miss («My Heart Will Go On», «Gonna Fly Now»). Open: run `--sample --yes 597 1366 155`, review it, then the full run. On 2026-12-29 a `prod` dry run found 474 films with tracks but 314 of them with no film entity in the bank (their tracks came from a seed file), so both this script and `quiz:soundtracks-pick` skip them: import their entities first.
- **Wrong-film soundtrack albums on `prod`.** The title search kept other films' albums (Blackmail 1929 a 1973 Hindi album, Scarface 1932 the 1983 remake's, Sonic Sega's game music). New films are checked every night; the stored ones are not yet. Open: `npm run quiz:soundtracks-album-check -- --stage prod` (dry run: the free rules' verdicts and the estimate, about $0.07), then `--sample --yes <ids>` with the TMDB ids of those films to review Haiku's verdicts on the known cases, then `--yes` for the full run. A first sample with `soundtrack-album-check.v1.md` got 8 of 9 films right and answered true for La mujer pantera's (1942) 1982 remake album while its reason said it was the remake's; `v2` asks for the reason first and a verdict that agrees with it, so sample those films again (25508 among them) before the full run. After the full run, `npm run quiz:soundtracks-rehome -- --stage prod` (dry run) lists the switched-off albums that belong to another bank film (Rocky IV's for Rocky, Batman Begins' for Batman 1989); review the plan, run it with `--yes`, then `npm run quiz:soundtracks-pick -- --stage prod --yes` to judge the moved tracks.
- **Trivia quality after the 2026-12-30 review.** A review of 209 new prod trivia questions found wrong facts that passed the check, years in guess-the-film questions, off-film questions, five questions on one sub-topic, Latin American wording and obscure 1904–1912 shorts. `write.v7.md`, `check.v6.md`, the code checks in `write.ts`/`outputs.ts` and a TMDB votes floor of 200 in the collect step (`MIN_VOTES`) answer them ([question-bank-flow.md](design/question-bank-flow.md)). Open: review the next prod batch for what still gets through; the check sees only one run's batch, not the questions a film already has, so duplicates across runs remain; the weekly seed never re-queues a film the floor skipped (it has a run record), so a new release under 200 votes that week comes back only through a game or by hand; early shorts with 200 or more votes still pass the floor (a runtime filter, as the game's «sin cortos», would catch them).
- **Soundtrack and emoji turns on `prod`.** A game with only «Banda sonora» and «Emojis» showed no such turn on v1.3.0. A miss on one kind now tries the other, but why the lookups found nothing is not confirmed: the API now logs one line per `/soundtrack` (`bank-hit`, `provider-hit`, `none`, or `error` with iTunes' status) and per bank lookup (`quiz/questions` with how many emoji plots came back). On v1.4.1 every `quiz/questions` came back with no emojis: the drawn films had none. An «Emojis», «Quiz» or «Curiosidades» turn now draws, uniformly, any listed film that fits the game's categories (`POST /quiz/content-films`, cached for 10 minutes in the API), not only one in the pages fetched so far; the API logs one `quiz/content-films` line per game with the categories and each kind's count. A streaming category («En Netflix»…) can't be checked from the details, so there only listed films its fetched pages brought count. The bank had 86 emoji plots on 2026-12-28 (write-step outcomes: 82 done, 4 fixed, 12 invalid model output, 1 rejected, 1 failed). Open: check the next prod game's turns, and whether the 12 invalid emoji answers need a prompt change.
- **Why emoji plots are rare.** The prod review of 2026-12-30 found 15 plots among 114 new emoji clues. The code asks for both variants of every film that lacks them; a plot is only left out for a film that already has one (an older plot-only row) or one whose plot was tried with the same emoji prompt and kept nothing. The likely causes, not yet confirmed on the data: plots rejected by the check or by their quality (`check.v5.md` asked for the quality in its title section), plots of 7+ emojis dropped as invalid (12 of 86 in 2026-12-28 were), and those attempts never retried under `emoji.v2.md`. `emoji.v3.md` retries every recorded attempt the next time each film is written; `emoji-check.v1.md` asks for a quality for every clue. Open: read the reasons on the `emoji#plot` attempt items (`npm run quiz:emojis -- --dry-run` counts the tried ones, with no call) after a week of nightly runs, and compare the plot share.

## 4. Decisions before publishing or charging

- **The name.** The game is called Robaplanos since January 2027; it was Moviola, a registered trademark in the United States (Filmtools Inc., class 41). Still open: nobody has searched the trademark registers for Robaplanos (OEPM, EUIPO and USPTO; classes 9, 28 and 41, plus 16 and 21 for posters and mugs). Do it before selling anything.
- **TMDB terms.** The free API is for non-commercial use. A commercial plan is around 149 USD a month according to TMDB's forum; there is no official published price.
- **Language.** The game speaks to «vosotros», for Spain. Other countries would need a review.

## 5. Nice to have

- **The rest of the admin page** (`/admin` lists, edits, retires and restores questions): create, reclassify and delete questions, entities, sources, the pipeline's switches and the import (see `docs/design/question-bank.md`). An edit also does not yet travel to the other stage through export/import: an update there brings only the status.

- **Approve each `prod` deploy by hand**: a required reviewer on the `prod` environment. Optional.
- **Brand:** the slogan is still open in the brand book.
- **A shared package with La Gira** for the realtime channel, room tokens, characters and QR, which today are copied. Only once both games have been played for real.
