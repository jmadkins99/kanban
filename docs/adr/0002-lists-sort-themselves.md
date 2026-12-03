# Lists sort themselves; no manual ordering

Unlike Nullboard, Cards can't be dragged and there are no hotkeys to place them.
Each List orders itself: Late, then Recurring, Critical, Medium, Low, and first in,
first out by Arrival within each tier. Done ignores Priority and sorts by Arrival
alone, so it reads as the day in order. Cards change List only with the card
menu's arrows. We dropped manual ordering so the order on screen can never
disagree with Priority, and so dragging doesn't suggest a control that sorting would
immediately undo.

## Consequences

Nullboard's hotkeys went with it (except Enter to finish a title and Esc to close
an overlay), and so did raw mode and collapse, which only hotkeys could reach.
