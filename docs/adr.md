# Architecture decisions

## Shared sign-in and navigation, subject-specific libraries

A teacher will use one Math Platform account and a common, configurable top bar in motion and
stereometry. Each application will open its own library and supply the actions, labels and save
status for its current lesson. Motion will use a separate schema in the existing PostgreSQL
database for its lesson data.

Motion implements its subject actions locally. Extracting a shared header requires both
applications to adopt a common interface.

A second account would make teachers register again to teach another subject. Sharing the
existing lesson tables would give the teacher one active draft across both subjects. The
stereometry library also selects tasks by figure and geometry method. A separate document
format and library let motion describe routes, events and work rates and preserve one draft in
each subject.

Both applications depend on the availability and compatibility of the shared sign-in service.
Changes to sign-in return paths and to the common top bar need verification with both clients.

## SVG and HTML for classroom scenes

Use SVG for measured graphics and HTML for classroom controls, labels and tables. Keep
decorative artwork separate from foreground geometry and provide a schematic view. Project both
views from the same exact frame data. Keep scenery, axes and trajectory paths stable as the
current actors and cursor advance.

SVG gives objects explicit coordinates and keeps scalable drawing and selection in the DOM.
Canvas would be an option for scenery if artwork paint becomes expensive. Moving every
foreground object into it would require separate hit targets, accessible readings, and size and
resolution handling. This application pays the cost of SVG nodes, rendering and label layout in
exchange for using one responsive coordinate system and browser-native interactions.

A warmed 30-second sample on a Linux PC with an Intel Core Ultra 7 255H and headless Chrome 155
returned a 16.7 ms p95 frame interval at 1440 × 900 with eight road actors, twenty landmarks and
an open graph. This supports retaining SVG for the current workload. Classroom hardware still
needs its own measurement. The profiling command is in the [application architecture](architecture.md).

## Preserve publication links after removing the listing

Removing a task from the taskbook hides it from browsing and search and keeps its original
publication link active. A teacher can pull a task from discovery while existing lesson plans,
messages and classroom handouts continue to point to the same version. A separately created
unlisted copy link can be revoked. Recipients' accepted copies belong to their devices.

Disabling the publication link as part of removal would interrupt access for classes already
using the task. Keeping the immutable snapshot means a removed publication remains accessible
to anyone who has its link. The teacher preview and the removal confirmation disclose that
behavior before the author acts.
