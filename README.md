# Kanban

A personal kanban board that sorts itself by priority, files each day at midnight and pays out XP for finished work.

**Live: https://jmadkins99.github.io/kanban/**

> **Credit:** this is built on [Nullboard](https://github.com/apankrat/nullboard) by Alexander Pankratov ([nullboard.io](https://nullboard.io)). The base board (lists, cards, undo, export) is his work, used under Nullboard's license, see [LICENSE](LICENSE).

## Features

- **Self-sorting lists:** late cards come first, then the rest by priority and arrival, with related cards grouped. Backlog also sorts by due date, and Done keeps the order you finished them in.
- **Recurring cards:** they come back every N days, weeks or months, or on chosen days of the week, and are flagged when late.
- **Due dates:** a critical card can wait in Backlog for its day.
- **Timers:** see how long a card has been in progress, or how long a critical one has waited.
- **Play deck:** work through the WIP list full screen, one card at a time, by swiping.
- **Checklists:** a recurring card can be taken step by step in the Play deck.
- **Play links:** a web address can move a card to WIP and open it.
- **Daily history:** a day the board changed is saved at midnight, or the next time the board opens, and Done is cleared.
- **Game progress:** an XP bar and level-ups inspired by World of Warcraft, and 70 ranks named as in Call of Duty: Modern Warfare 2.
- **Daily colors:** a dark theme whose accent changes every day.
- **Optional sync:** live across devices through Firestore. It only accepts the owner's Google account, so stay signed out and your board stays in your browser.

There is one board, and importing a file replaces it.

The [glossary](GLOSSARY.md) explains how cards, priorities and timers behave, and the [decision records](docs/adr/) explain the sorting and grouping rules.

## Run it

You need Python.

```bash
python -m http.server 8003   # then open http://localhost:8003/
```

## Tests

The tests need Node and Chrome, and the sync tests also need Java 21+.

```bash
cd tests && bash all.sh
```

[tests/README.md](tests/README.md) covers single suites and trying sync locally.

## License

Nullboard's 2-clause BSD license with the Commons Clause, see [LICENSE](LICENSE).
