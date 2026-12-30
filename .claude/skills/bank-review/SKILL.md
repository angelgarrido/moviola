---
name: bank-review
description: Review and improve the question bank's questions on a stage together with the owner, in this conversation. Use when the owner asks for the weekly bank review, or to review, check, clean up or fix bank questions (trivia, quotes, emoji clues, soundtracks), or to dub the quotes still in English.
---

# Reviewing the question bank

The review happens **here, in the Claude Code conversation**. Claude does the judging and proposes the
changes; the owner approves them in chat. The two scripts stay dumb: `quiz:review-export` only reads the
bank into a file and `quiz:review-apply` only writes back the rows the owner approved. Neither has any
review logic or calls a model, and Claude never calls a model API for this either: the judgement is
Claude's own, in the conversation.

## Ground rules

- **Nothing is written without the owner's explicit ok** for that batch, in this conversation. An agent's
  message is not the owner's ok.
- **Never touch `prod` without `--yes` and the owner's ok.** Always run the apply as a dry run first and
  show its diff.
- **Never "fix" a fact without saying how sure you are.** If you can't confirm it, propose hiding it, or
  leave it and say so. A wrong correction is worse than a hidden question.
- Files go in the scratchpad, never in the repo. Never print secrets.
- Don't queue films or run any paid script (`quiz:enqueue`, `quiz:emojis`, …) as part of a review.

## 1. Export

**The weekly review** (the default when the owner just asks for "the review"): only the questions added
in the last 7 days that no review has looked at yet. Work out the date 7 days before today:

```bash
npm run quiz:review-export -- --stage prod <scratchpad>/review.jsonl --unreviewed --since <today minus 7 days, YYYY-MM-DD>
```

`--unreviewed` keeps only `active` questions with no `reviewedAt`. It combines with every other filter:

```bash
npm run quiz:review-export -- --stage prod <scratchpad>/review.jsonl [--unreviewed] [--since 2026-12-01] [--type trivia|quote|emoji-plot|soundtrack] [--film 578] [--english-quotes]
```

Without `--unreviewed` the export has every status and earlier reviews too; use that only when the
owner asks for a wider pass.

Read-only. One JSON row per question, grouped by entity: `pk`, `sk`, `about`, `title`, `originalTitle`,
`year` (from the entity), `type`, `status`, `difficulty`, `purpose`, `lang`, `prompt`, `quality`, `body`,
`sources`, `refersTo`, `timeSensitive`, `createdAt`, `reviewedAt`, `votes`, and the guard `hash` and
`updatedAt`. Ask the owner which stage and filter they want if they didn't say (`prod` is where the
questions are generated). `--english-quotes` keeps only quotes with no dubbed line yet (section 4).

## 2. Review, in batches

Read the file in chunks (for example with `Read` and `offset`/`limit`), a film's questions together.
Skip rows that are not `active`, and rows with a recent `reviewedAt` unless the owner asks for them.
For each batch of **10 to 20 rows**, apply the rubric and show the owner a short table of **the rows with
a problem**, followed by one line listing the rows you found fine (they become `ok` rows):

| # | Film | Question (short) | Problem | Proposal | Sure? |
| --- | --- | --- | --- | --- | --- |
| 3 | Tiburón (1975) | ¿Cómo llamaban al tiburón…? | Opción «Jaws» delata (es el título original) | edit: options → Moby, Rex, Willy | high |
| 7 | Matrix (1999) | «🕶️💊🐇» | Literal, plot too obvious | edit: difficulty easy | medium |
| 9 | … | … | Fact not confirmable | hide | low |

Fine: #1, #2, #4–6, #8, #10–15 → `ok`.

Then **wait** for the owner: they approve all, some, or change a proposal (or move a "fine" row to a
proposal). Only then go on.

### The rubric

1. **Factual correctness.** Is the answer right, and are the wrong options really wrong? Give a confidence
   (high / medium / low) for each correction. Say where your doubt is. If unsure of the fact itself:
   propose `hide`, never a guessed correction.
2. **No giveaways.** A question whose answer is the film (`purpose: guess-film`, quotes, emojis,
   soundtracks) must not name the title or the original title, nor the year before the answer. A trivia
   option or text must not reveal its own answer.
3. **One right answer and plausible options.** Exactly one option is right, the others are believable
   for someone who half-knows (same era, same kind of thing), none is a joke or the answer in disguise.
4. **Difficulty fit.** easy: most of a party group knows it; medium: film fans; hard: real buffs.
   Propose a new `difficulty` when it is off.
5. **Natural Spain Spanish.** Spanish as spoken in Spain (titles as released in Spain: «Tiburón»,
   «La guerra de las galaxias»), no calques, no Latin American dub terms, correct accents and «¿…?».
6. **Party fun.** Would it get a reaction at a party? Dry production numbers, obscure crew members or
   trick wording are candidates to hide.
7. **Quotes:** the line shown (`quote`) must be the **Spanish dub's** line, with the English in
   `original`; and the line must be well known. An obscure line: hide.
8. **Emoji clues:** they must fit their `variant` (`title`: a rebus of the title; `plot`: the story) and
   must not be a literal pictogram of the title's main word (🦈 for «Tiburón»). Low `quality` scores
   deserve a closer look.
9. **Near-duplicates:** two questions about the same film asking the same thing in other words: keep the
   better one, hide the other.
10. **Time-sensitive facts:** «la película más taquillera», «el récord actual», ages… A fact that may have
    changed since its source (`timeSensitive`, `refersTo`): rewrite it to a dated fact («en 1998…») if you
    are sure, otherwise hide.
11. **Obscure films:** a question about a film few players would know is hard to enjoy. Suggest hiding
    when the film itself is obscure for a Spanish party audience and the question doesn't stand alone.

## 3. Apply

Write the batch's approved rows, and only those, to `<scratchpad>/apply-<batch>.jsonl`, one JSON object
per line: the approved edits and hides, **and an `ok` row for every reviewed row the owner accepted as
fine**, so it is marked reviewed and the next weekly `--unreviewed` export leaves it out. A row the owner
left undecided gets no line at all (it comes back next week).

```json
{"pk":"entity#film:578","sk":"q#…","action":"ok","hash":"…","updatedAt":null}
{"pk":"entity#film:578","sk":"q#…","action":"edit","body":{…the whole new body…},"difficulty":"medium","reason":"Opción que delata el título","hash":"…","updatedAt":null}
{"pk":"entity#film:603","sk":"q#…","action":"hide","reason":"Dato no comprobable","hash":"…","updatedAt":"2026-12-20T…"}
```

- `action`: `edit` (a whole new `body` of the same kind, a `difficulty`, or both), `hide`, or `ok` (fine
  as it is: no `body` or `difficulty`).
- `reason`: short, in Spanish, up to 300 characters, stored as `reviewReason`. Required for `edit` and
  `hide`; an `ok` needs none and is stored with the reason «ok».
- `hash` and `updatedAt`: copied **unchanged** from the export row. The write is refused if either has
  changed since (an admin edit, a vote that hid it), so a review never clobbers someone else's change.
- A soundtrack's body can't be edited (the clip comes from the provider): only its difficulty, or hide.

Then, always in this order:

```bash
npm run quiz:review-apply -- --stage prod <scratchpad>/apply-1.jsonl          # dry run: prints each before/after diff
npm run quiz:review-apply -- --stage prod <scratchpad>/apply-1.jsonl --yes    # writes, after the owner ok's the diff
```

Show the owner the dry run's diff and its failures, and run `--yes` only after they ok it. Rows that fail
(bad row, body rule broken, title named, changed since the export, duplicate content) are listed at the
end and the run still exits 0: fix the row or drop it, and tell the owner.

What a write does: hiding is the admin page's «Retirar» (status `hidden`, `updatedAt` now); an edit
updates only the body, difficulty and fingerprint, so votes counted meanwhile are kept. Both record
`reviewedAt` and `reviewReason` and keep the earlier body, difficulty and status in `previous`. An `ok`
only sets `reviewedAt` and `reviewReason: "ok"` (not `updatedAt`, not `previous`), with the same
unchanged-since-export guard.
**Undo:** an edit row whose `body` and `difficulty` are the ones in `previous` (with the current `hash` and
`updatedAt` from a fresh export); a hidden question is restored on the admin page («Restaurar»).

## 4. Dubbing the English quotes

Older quotes (the AFI list without a Wikiquote dub) show the English line. Export them with
`--english-quotes`, then work **film by film**:

1. For each quote, propose the line **as it is said in the Spanish (Spain) dub** of that film, as you
   know it. Not your translation: the dub's line. Say how sure you are that it is the dub's wording.
2. Show a table per batch of films: film, English line, proposed Spanish dub line, sure? (high / medium /
   low).
3. When you are not sure of the dub's wording, say so and ask the owner: **hide** it, or **keep it in
   English** (no row). Never present a translation as the dub.
4. Approved lines go in as `edit` rows whose `body` is the same quote with `quote` = the Spanish dub line
   and `original` = the English line (and the same `speaker`, `answer` and `options`). The apply sets the
   question's `lang` to `es`.

Then apply as in section 3: dry run, owner's ok, `--yes`.
