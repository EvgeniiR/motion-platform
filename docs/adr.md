# Architecture decisions

## Shared sign-in and navigation, subject-specific libraries

A teacher will use one Math Platform account and a common, configurable top bar in motion and
stereometry. Each application will open its own library and supply the actions, labels and save
status for its current lesson. Motion will use a separate schema in the existing PostgreSQL
database for its lesson data.

A second account would make teachers register again to teach another subject. Sharing the
existing lesson tables would give the teacher one active draft across both subjects. The
stereometry library also selects tasks by figure and geometry method. A separate document
format and library let motion describe routes, events and work rates and preserve one draft in
each subject.

Both applications depend on the availability and compatibility of the shared sign-in service.
Changes to sign-in return paths and to the common top bar need verification with both clients.
