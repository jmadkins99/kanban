# Kanban

A personal kanban board, built on Nullboard, for moving one person's work from
Backlog to Done, one day at a time.

## Language

### The board

**Card**:
One piece of work on the board, with its name and a Priority.
_Avoid_: Note, ticket

**Name**:
What a Card says: the piece of work, in a line. A Card shows at most two
lines of it; the Card editor shows it whole.
_Avoid_: Text, title

**Group name**:
The part of a Name before its first colon and space, as in "kanban" for
"kanban: group cards", in any case. A Name without one has no Group name.
_Avoid_: Prefix, project, tag

**Group**:
Two or more Cards in the same List, other than Done, that share a Group
name and a Priority. Cards with one Group name but different Priorities
make separate Groups. They sit together, where the highest-ranked of them would sit, in
their List's usual order, outlined as one.
_Avoid_: Cluster, stack, project

**List**:
A column of Cards. Four Lists have special meaning by name: Backlog, To-Do,
WIP and Done.
_Avoid_: Column, lane

**Card editor**:
The big window where a Card is named, given a Priority (and a Schedule
and maybe a Checklist, when Recurring) or deleted, on any screen; Cards never edit in place.
Enter, Tab (wherever the focus is in it), Esc, a click or tap outside it, or
Back saves and closes it.
_Avoid_: Popup, modal, dialog

**Play deck**:
The WIP List shown full screen one Card at a time, in the List's usual
order, swiped through so its work is taken one piece at a time. Swiping
sideways moves between Cards, swiping up offers to move the Card to Done, and
swiping down offers to close the deck. It opens from the play button beside
the WIP List's title, starting on the List's top Card, and closes by itself
when WIP empties. On a Card with a Checklist, swiping up opens its Step card
instead, and the Card has no DONE. Reopening the app on a device where the
deck was left open returns to it: on the same Step card, or else on the Card
at the same place in WIP, or the last Card if WIP got shorter.
_Avoid_: Focus, play mode, swipe view

**Step card**:
The Play deck's view of one Step of a Card's Checklist, which takes the
Card's place on screen. Swiping up ticks the Step and shows the next;
swiping down goes back a Step, unticking it, or from the first Step back to
the Card.
_Avoid_: Checklist view, checklist page

**Step list**:
The Play deck's view of a Card's whole Checklist, opened beside its Step
card, where the Checklist can be edited, one Step per line, without leaving
the deck. Changing the Checklist starts it over from its first Step.
_Avoid_: Checklist panel, routine view, preview

**Play link**:
A web address that names a Card, with underscores for the spaces in its
Name, matched to the whole Name in any case. Opening it moves that Card to
WIP from whichever List it's in (WIP first, then To-Do, Backlog and Done
when several share the Name) and opens the Play deck on it, at its first
Step when it has a Checklist. A Name that matches no Card opens the board as
usual, with a message saying so.
_Avoid_: Playmode URL, deep link

**Arrival**:
The moment a Card entered the List it's in now. It decides the Card's place
among Cards of the same Priority.

### Priority

**Priority**:
How a Card ranks in its List. Every Card has exactly one: Recurring,
Critical, Medium or Low (Low by default).
_Avoid_: Severity, label

**Recurring**:
The Priority of a Card that comes back on a schedule. It ranks above all
others.

**Schedule**:
When a Recurring Card comes back: every N days, weeks or months from a start
date, or daily on its Schedule days from a start date, tied to the calendar
rather than to when the Card was finished.
_Avoid_: Recurrence, interval

**Schedule days**:
The days of the week, Monday to Sunday, on which a daily Schedule brings its
Card back. There is always at least one. On the other days the Card waits in
Backlog with its next Due date.
_Avoid_: Weekdays, active days

**Due date**:
The day a Card waiting in Backlog moves on to To-Do. A Recurring Card's is
its next Schedule date; a Critical Card may be given one, once, to wait for a
day still to come. It's shown on the Card while the Card waits in Backlog: a
Recurring Card's in purple, a Critical Card's in red. From 28 days out it's
only a faint outline, filling in and growing stronger a little each day until
it's full 3 days before. A Critical Card loses its Due date if it leaves
Backlog early or stops being Critical.

**Late**:
A Recurring Card that wasn't in Done by the end of its Due date. It's still
Recurring; Late is its state, not a Priority anyone picks.
_Avoid_: Critical Late, overdue

**Checklist**:
The ordered Steps a Recurring Card may carry, taken one at a time in the
Play deck. Only Recurring Cards have one; a Card that stops being Recurring
loses it. The board never shows it; the Card editor and the Play deck's Step list do.
_Avoid_: Subtasks, todo list

**Step**:
One line of a Checklist. Ticking the last Step finishes the Card: it goes to
Done.
_Avoid_: Item, subtask, task

**Temp Step**:
A Step that starts with the word TEMP, in all caps, for a one-off change to a
routine. It is removed when the day ends with its Card in Done; in any other
List it stays.
_Avoid_: Temp line, one-off step

**Critical**:
The Priority of a Card that needs to get into WIP as soon as possible.
_Avoid_: Highest, urgent

### Timers

**WIP timer**:
How long a Card has been in WIP this visit.

**Critical timer**:
How long a Critical Card has been waiting to get into WIP, or how long a
Late Card has been late, shown in red. A Critical Card with a Due date has
none until that day begins, and then counts from its start.
_Avoid_: Urgency timer

### Progress

**XP**:
What a Card earns when it enters Done: 5,000 for a Recurring Card (Late or
not), 2,500 for any other. It's fixed at that moment, so changing the Card's
Priority afterwards doesn't change it, and time in WIP earns nothing.
_Avoid_: Points, score
