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

## Keep readings on the playback frame

Use one exact frame for the visible scene, timeline cursor, chart marker and current
measurement. Keep stage rates and valve states visible during playback. The measurement
view follows one selected series, and pausing brings back the other instantaneous readings.
A deliberately enabled clock-angle instrument also follows the same frame. The ruler uses a
stable digit slot, and exact seek and observation recording still use rational time.

Displaying every coordinate at animation speed made the digits change with each frame and
could move nearby controls. Giving only the numbers a slower clock separated them from visible
events, including a valve closing. The selected readout still changes at high speeds. The class
can slow, step, or pause the scene for close reading without changing the stated problem.

## Read the worked solution one step at a time

Give the current proof step space in the main workspace and keep its evidence available.
Open it directly from the condition and offer an overview for comparing or jumping between
steps. The notebook continues to hold the class's own work. An automatic response reports an
unsupported or indeterminate question in the same path.

A full solution in the side inspector was convenient to scan on a desk but narrowed the
explanation and its visual evidence when projected. A separate presentation-only entry added
a step before the first explanation. Focused reading uses the workspace width and gives up
immediate access to every paragraph. The overview restores that access on demand.

## Store classroom appearance on the device

Keep light or dark and the reading size under the same device-wide view control. Start in light
mode for shared rooms and projectors. The chosen size adapts the workbench, diagram labels and
controls. Projection maps the same model quantities to the available dimensions. Lesson documents, account
saves, and public copies carry teaching data only.

Attaching these settings to a lesson would reproduce the author's view on another device.
It would also override a recipient's reading choices when they open an existing task. Device
preferences remain predictable across tasks. A teacher who moves to a different browser may
need to choose the local view again.
