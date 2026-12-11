# AGENTS.md

Working agreement for kanban: Nullboard plus Josh's changes (see
`README.md`). Live at https://jmadkins99.github.io/kanban/.

## Getting to main

`main` is protected by the ruleset "protect main" (https://github.com/jmadkins99/kanban/rules/27327671): no direct
pushes; merge only by squash, once the `test` check is green on a branch up to
date with `main`. So start each ticket on a fresh branch off an up-to-date
`main` (`git checkout main && git pull && git checkout -b feat/<name>`), and
merge it as `C:/Users/josh/Documents/programming/workflow/docs/merging/merging-a-pr.md`
says. An implement-spec PR merges the same way once `test` is green, after
it is marked ready.

Merging publishes the site (GitHub Pages) but not the Firestore rules. If the
PR changed `firebase/firestore.rules`, deploy them yourself right after the
merge (the CLI is already signed in to Josh's account), then check the output
says the rules were released:

```bash
cd firebase && npx -y firebase-tools@15.36.0 deploy --only firestore:rules
```

## Prod

Prod board, History or write rates: `docs/prod-tools/`.

## Screenshot check: only what tests can't cover

If a change has something the E2E tests can't verify (how it looks),
screenshot the changed screens at phone (390×844) and desktop (1280×800)
sizes with `tests/shots.js`, and show them to Josh per the root AGENTS.md
(Showing Josh screenshots):

```bash
node tests/shots.js <seed-board.json> <out-dir> [--clock "YYYY-MM-DD HH:MM"] [--lists 2,3] [--themes dark,light] [--sizes desktop,half,phone] [--deck <n>]
```

The seed file holds the board's `{ title, lists }` as `seedBoard` takes it. It
writes, per theme, a desktop shot of the whole board and one phone shot per
List (the phone shows one List per screen), `--lists` picking Lists by
position from 1, and prints each path. `--sizes` adds `half` (640×800), and
`--deck <n>` shoots List n's Play deck (open, DONE and EXIT revealed) instead
of the board.
Don't push until Josh says it looks good. A change the tests fully cover needs
no check.

A change to how something feels (a gesture, an animation) also gets a hand
test: serve localhost as below and have Josh try it at phone size and in his
own desktop window before the PR is marked ready.

When Josh asks for localhost, serve the app and give him the link:

```bash
python -m http.server 8003 --directory /c/Users/josh/Documents/programming/kanban
```

Don't open a browser, and stop the server once he's done.

## Tests

Locally, run only the cases your ticket touches: `cd tests && bash run.sh <pattern>`.
CI's required `test` job is the gate; run `bash all.sh` only when Josh asks or
a change reaches every case. After a failure, read `tests/.last-run/`
(`summary.txt`, `<case>.log`, `sync.log`) instead of rerunning; never pipe a
run through `tail` or `head`. A FLAKY line (a retry or a board-shown reload)
needs looking into, not ignoring. Everything else (env vars, `@serial`, the
lock, sync, skew, emulators, shellcheck, TDD seams): `tests/README.md`.

## Finding your way in index.html

`index.html` is one ~3,700-line file of markup and script; its CSS lives in
`css/kanban.css` (~1,800 lines). `grep -n '@section' index.html css/kanban.css`
lists their sections with line numbers; read one section's range at a time. A
new block gets its own `// @section <name>` (or `/* @section <name> */` in CSS)
line.

Cache-busting `?v=N` bumps are enforced by lint (`tests/cache-bust.sh`, self-test `tests/check-cache-bust.sh`).

## Agent skills

### Issue tracker

Issues live in GitHub Issues for jmadkins99/kanban, via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Ticket size

A ticket here changes one behaviour, so one `/implement` should fit in a
fresh context window. What fills the window is how many functions in
`index.html` it touches, and screenshot rounds, more than its file count. A
ticket touching more than ~5 functions should expect a compaction after
`/code-review`.

### Triage labels

The five default label names: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and one `docs/adr/` at the repo root. See `docs/agents/domain.md`.
