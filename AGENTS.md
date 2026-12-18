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

## Main ruleset

`main` is protected by the ruleset "protect main"
(https://github.com/jmadkins99/kanban/rules/27327671).

## Prod

Prod board, History or write rates: `docs/prod-tools/`.

## Troubleshooting Auto-submit

When Josh reports that Auto-submit misbehaved on a device (a day not filed,
Done not cleared, Cards coming back), remind him that the device keeps an
Auto-submit trace: ≡ menu → Auto-submit trace, then Copy. Ask him to paste it
from the device where it happened, since the trace lives in that device's
localStorage only. It lists the last 60 events (day filed, Cards cleared or
sent back to wait, the save, a refused board write, the board replaced by the
cloud's, a back-forward cache restore); `js/autotrace.js` documents each one.

## Screenshot tool

When the web-app playbook's screenshot check applies, take the shots with
`tests/shots.js` at phone (390×844) and desktop (1280×800) sizes:

```bash
node tests/shots.js <seed-board.json> <out-dir> [--clock "YYYY-MM-DD HH:MM"] [--lists 2,3] [--sizes desktop,half,phone] [--deck <n> | --steplist <n>]
```

The seed file holds the board's `{ title, lists }` as `seedBoard` takes it. It
writes a desktop shot of the whole board and one phone shot per
List (the phone shows one List per screen), `--lists` picking Lists by
position from 1, and prints each path. `--sizes` adds `half` (640×800), and
`--deck <n>` shoots List n's Play deck (open, DONE and EXIT revealed) instead
of the board, and `--steplist <n>` its first Card's Step list (read, then edit
after a tap on a Step; the seed's `progress` field holds the Checklist's
progress, see the header of `tests/shots.js`).

## Tests

The tests' mechanics, and which suite to run when, are in `tests/README.md`.

## Finding your way in index.html

`index.html` is one ~3,700-line file of markup and script; its CSS lives in
`css/kanban.css` (~1,800 lines). `grep -n '@section' index.html css/kanban.css`
lists their sections with line numbers; read one section's range at a time. A
new block gets its own `// @section <name>` (or `/* @section <name> */` in CSS)
line.

Cache-busting `?v=N` bumps are enforced by lint (web-test-kit's `cache-bust.sh`, run from `tests/lint.sh`).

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
