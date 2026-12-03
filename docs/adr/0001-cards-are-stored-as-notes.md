# Cards are stored as `notes`

The app calls them Cards everywhere a person or a developer reads (screen,
README, comments, CSS classes, JS names, tests), but the saved board still
keeps Nullboard's `lists[].notes` field. Renaming it would mean migrating every
copy of the data: localStorage, the Firestore board, History snapshots and old
export files. A slip there loses data, while keeping the field name costs only a
one-line comment where it's read and written.
