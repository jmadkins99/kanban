# AGENTS.md

Working agreement for kanban: Nullboard plus Josh's changes (see
`README.md`). Live at https://jmadkins99.github.io/kanban/.

## Merging

After a merge, GitHub Pages publishes the site but not the Firestore rules. If
the PR changed `firebase/firestore.rules`, deploy them yourself right after the
merge (the CLI is already signed in to Josh's account), then check the output
says the rules were released:

```bash
cd firebase && npx -y firebase-tools@15.36.0 deploy --only firestore:rules
```

## Prod

Prod board, History or write rates: `docs/prod-tools/`.

## Screenshot tool

Screenshot the changed screens at phone (390×844) and desktop (1280×800)
sizes with `tests/shots.js`:

```bash
node tests/shots.js <seed-board.json> <out-dir> [--clock "YYYY-MM-DD HH:MM"] [--lists 2,3] [--themes dark,light] [--sizes desktop,half,phone] [--deck <n>]
```

The seed file holds the board's `{ title, lists }` as `seedBoard` takes it. It
writes, per theme, a desktop shot of the whole board and one phone shot per
List (the phone shows one List per screen), `--lists` picking Lists by
position from 1, and prints each path. `--sizes` adds `half` (640×800), and
`--deck <n>` shoots List n's Play deck (open, DONE and EXIT revealed) instead
of the board.

## Tests

Mechanics: `tests/README.md`. Locally, run only the cases your ticket touches
(`cd tests && bash run.sh <pattern>`); run `bash all.sh` only when Josh asks or
a change reaches every case. `all.sh` also keeps `sync.log` in
`tests/.last-run/`.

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
