# Backlog sorts waiting Cards by Due date

Amends 0002 for Backlog only. There, Cards with a Due date are waiting for a
day, and the day is what matters, not when they arrived. Backlog orders itself:
Late; then Critical Cards with a Due date and Recurring Cards together, earliest
Due date first, a Critical Card above a Recurring Card due the same day, and
a Recurring Card without a Due date after all of them; then Critical without a
Due date, Medium and Low, first in, first out by Arrival.
Every other List keeps 0002's order.

A dated Critical Card ranks with Recurring here although Recurring ranks above
Critical everywhere else. It's a one-time thing that must not be missed among
the Recurring Cards that come back every week, so it wins a shared day.

This ADR first kept the two groups apart, all dated Critical Cards above all
Recurring Cards, so the red tags stayed together at the top. We merged them
into one date-ordered run because what's due soonest matters more than keeping
the colours grouped: a Critical Card due next month shouldn't sit above a
Recurring Card due tomorrow.

## Consequences

Red and purple Due dates interleave in Backlog. Arrival still breaks ties
between Cards of the same Priority due the same day. A Card leaving Backlog
drops back to 0002's order in its new List.
