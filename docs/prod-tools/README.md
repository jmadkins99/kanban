# Prod tools

Read-only lookups against the live Firebase project (jmadkins-kanban), for
diagnosing a bug on Josh's real board. They use the signed-in firebase-tools
token. If a call answers 401, refresh the token from `firebase/` with
`npx -y firebase-tools@15.36.0 projects:list`, then run it again.

- `node read.js <path>` reads one document, such as the board at
  `users/<uid>/kanban/board` (the uid is in `firebase/firestore.rules`) or a
  History day at `users/<uid>/history/<day>`. It prints Firestore's REST shape.
- `node rates.js [metric] [hours]` gives the document write or read counts per
  period, oldest first. `P=60s` sets per-minute periods. A burst of board
  writes with no one editing points to two devices trading a board (#90).
  Writes the rules refuse aren't counted.
