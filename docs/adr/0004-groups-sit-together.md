# Groups sit together

Amends 0002 and 0003 for Lists other than Done. Two or more Cards in one List
that share a Group name and a Priority form a Group, and the Group sits as one
run of Cards where the highest-ranked of them would sit in the List's usual
order (0002's, or 0003's in Backlog). The rest of the Group follows straight
under it, in that same usual order, so Late, the Due date in Backlog, then
Arrival, still decide who comes first inside the Group. Cards that share a
Group name but not a Priority form separate Groups, one per Priority, with
nothing linking them, even when they sit next to each other.

We group because related work, such as several Cards for one project, is
easier to read and pick from when it sits together. We group only within one
Priority so that a Group never pulls a Card out of its Priority: a Low Card
stays among the Low Cards, with its Low siblings, rather than climbing up
with a Critical sibling.

Late is a state, not a Priority, so a Late Card groups with the other
Recurring Cards that share its Group name and pulls them to the top with it.
We kept this rather than grouping Late Cards apart because Recurring Cards
are rarely given a Group name and a separate rule for them is not worth its
cost.

This ADR first grouped across Priorities, keeping the List's usual order
inside the Group so a Critical Card was never buried under its Low siblings.
That pulled Low Cards up above Medium and Critical Cards outside the Group,
which made the List harder to read by Priority, so we narrowed Groups to one
Priority.

Done is left out: it sorts by Arrival alone so it reads as the day in order,
and grouping would break that.

## Consequences

A Group can still move a Card above others of its own Priority. Where
Priorities interleave, it can also move a Card above some of another's: a
Late Card's Group sits above every other Card, and in Backlog a dated
Critical Group sits at its earliest Due date, pulling later-dated or undated
Critical Cards above Recurring Cards due sooner. A Low or Medium Card never
climbs out of its Priority. A Card that changes its Name, its Priority or its List joins or leaves
a Group at once. A Card whose Group name no other Card of its Priority in its
List shares sorts as before.
