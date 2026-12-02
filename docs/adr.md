# Architecture decisions

## Select the offline release when opening Motion

Check for a complete update before mounting the app and give that check a short deadline.
Use the browser's normal service worker installation and activation lifecycle. An active
worker can already serve the verified files staged by a waiting worker. Each open document
uses immutable asset URLs, and the worker keeps a previous complete release for startup
recovery.

Activating the new worker immediately and reloading every tab could interrupt a lesson.
Waiting for every tab to close before serving the new build can leave a classroom computer
on an older release for days. Selecting the build at startup lets an open lesson continue
and makes updates automatic for new openings. This uses more cache storage while older
tabs are open and requires concurrent app versions to handle saved lesson formats safely.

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

The shared authentication service uses fixed subject identifiers when it builds email links
and returns from a provider. Older email callers keep the stereometry destination by default.
Motion renders its account forms on the same origin as its lessons and the shared session.
A neutral account application would own these forms in one place and require a new deployable
entry point with a validated return contract. Subject-specific forms keep the teacher in the
lesson workflow and require both clients to verify their transitions when the shared contract
changes.

## Open a lesson link in a handout

Show the requested statement, its source and the open action before installing any lesson.
The open and return actions stay in reach as longer statements scroll. A recipient can return
to their own draft or deliberately open a copy.

Opening links inside the catalogue reused its tabs and preview, but competing navigation made
the action hard to reach on phones. The separate view preserves the library for browsing and
uses the same statement and snapshot reader. The catalogue remains available from the workbench.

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

## Keep the graph vertices as the teacher's stated condition

A graphical motion stage stores its exact endpoint ordinates and final time. Its absolute
stage start supplies the first time coordinate. The stage's velocity field is a projection
that the document validator checks against those data. Graphical givens therefore use the
same physical stage machinery as existing routes, while the generated statement preserves
the values the class receives.

Reconstructing vertices entirely from native velocities would save the ordinate fields.
It would also change a later stated vertex whenever a teacher changed an earlier ordinary
speed. An unknown preceding leg could leave a graphic condition without an ordinate, even
when that ordinate is the given that determines the earlier leg. The explicit anchor lets the
solver write the corresponding equation. A school proof can consequently derive a velocity
from endpoints without printing that velocity in the condition.

This choice requires validating the stored projection and preserving its provenance at every
document boundary. Explicit finite ends and an ordinary successor identify which rule governs
motion past the final vertex. Event-based starts retain their stage identity and timing rule.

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

## Open one numbered worked solution

**Разобрать задачу** opens the explanation and answer together. Teachers can replay an exact
moment or check a possible case from its step. Other supported methods share the same reader
and can expand to the full board. A single-step automatic presentation hid earlier equations
and required repeated navigation to compare them. A long derivation can require scrolling.
The notebook retains its separate authored step-by-step presentation for classroom discussion.

## Put the model table in the step that uses it

Use a table inside a numbered step when several quantities need to be compared or combined.
The solver supplies exact values or expressions and the explanation that connects them to the
calculation. A time-indexed evidence table remains a separate view for reading and replaying the
scene. Putting both kinds into the same tab would give rows with different meanings and separate
the model from its derivation. The inline table can lengthen the numbered solution, so simple
calculations and answers taken directly from a diagram or graph can use their shorter derivations.

## Label the coordinates that a route stage uses

Use the same signed coordinate scale across the encounter's stage diagrams, graph and table.
Name the disclosed zero landmark in the axis label. Show the positions of each participant at
the ends of the stage under their ticks. The table groups those positions by the shared axis
and gives absolute separation its own column.

Drawing a full route ruler in every stage would make the reference points visible but would
compete with short arrows, stops and distance calculations. Endpoint labels keep the drawing
focused on the current stage. A reader may need to look at the shared axis label when its
origin lies outside the part of the route drawn in a panel.

## Store classroom appearance on the device

Keep light or dark and the reading size under the same device-wide view control. Start in light
mode for shared rooms and projectors. The chosen size adapts the workbench, diagram labels and
controls. Projection maps the same model quantities to the available dimensions. Lesson documents, account
saves, and public copies carry teaching data only.

Attaching these settings to a lesson would reproduce the author's view on another device.
It would also override a recipient's reading choices when they open an existing task. Device
preferences remain predictable across tasks. A teacher who moves to a different browser may
need to choose the local view again.


## Version premises that change the answer

A private lesson with event facts or a statement reference to an event fact uses document version
4. Its public share or publication uses snapshot version 3. A file keeps the private document
version inside its existing envelope. Lessons without event semantics keep their earlier
statement-based version.

The earlier private reader accepts extra lesson properties. Adding event facts to that shape
would let it show a solution without applying all the givens. The public reader checks the
projected shape, so it would reject extra fields. An explicit version makes the public format
check consistent for both new givens and linked wording, and keeps earlier snapshots valid
without rewriting their published data.

The new versions require a compatible client and API when used with an account. Keeping the old
versions for ordinary lessons limits that requirement to lessons that use the new semantics.


## Keep later teaching semantics in a separate wire version

Graph givens and independent work comparisons use private document version 5 and public snapshot
version 4. The shared codec chooses the earliest compatible version from the teaching data,
including linked references that still need repair. Public version selection happens after
projecting the lesson notebook, so a work-run bookmark carried only in a private file or draft
does not raise the version of a publication.

An independent work comparison has a valid still scene before the comparison is applied. Earlier
readers can accept that scene while missing the separate starts and stated completion times.
Reusing the event-fact version would also leave those readers unable to distinguish a graph given
from a regular set of rate stages. Reserving a later version limits these differences to upgraded
clients while keeping stored event and ordinary publications stable.

## Version the finite shared order rule

A finite work scene uses its extent as the size of one order and stops every contributor
at the exact first completion. Keep the plateau on the shared playback clock so the scene,
graph and table can show completed quantities at any later selected time. Inferring this
rule from a target question or applying it to every work scene would change continuous
production comparisons and saved signed processes. The author explicitly selects the
finite model, and its documents require private version 13 and public version 10.

## Keep problem variant choices in the private lesson

Persist changed numerical source values, their origin, excluded rows, print choices and an exact
identity of the authored problem. Rebuild the statements and check the answers when the
teacher opens or prints a set. Creating a stand-alone lesson from a checked row gives it
a fresh document ID and an empty notebook. The public projection still describes the
original lesson. It keeps the existing snapshot versions and share addresses.

Saving complete student sheets and a rendered key would reproduce the original output
exactly. It would also preserve old calculation errors and make numerical edits depend
on a second copy of the scene and condition. Storing choices means a change to the
authored basis prompts the teacher to rebuild the set and a solver improvement can
change a subsequently printed result. Private document version 7 prevents older editors
from silently discarding the saved choices.

Verify editorial catalog wording against its known model and linked template. Exact agreement
with generated prose alone would reject the edited catalog conditions even though they describe
verified models. Allow substitutions only for givens visible in both supported languages, with
the existing candidate and answer checks. This limits which numbers can vary and keeps the
condition students already read in the lesson.

For a speed-profile question whose stated givens are the attached graph, trust the exact displayed
vertices as part of the condition. Requiring changed prose would reject valid variants, and reversing
one change at a time could break the time order of an otherwise valid polyline. Verify each changed
value against its displayed vertex, preserve the graph's slope pattern, and recheck the unique
assignment of interval descriptions with the ordinary solver.

## Show periodic reference levels on the co-moving ring graph

A continuous unwrapped coordinate preserves a signed slope through full laps and reversals.
On the ring, coordinates one circumference apart denote the same point. Draw repeated
levels for the participant who defines the co-moving origin so crossings can be read
directly. Wrapping trajectories into one lap would introduce discontinuities at that
origin. The continuous plot needs an extra guide key and may omit intermediate guide
lines over a very large range. Exact measurements retain every lap.

## Store daily work on the existing minute clock

Work and tank scenes can express rates per day and show days to the class. The simulation,
stage times, recorded observations and replay still use exact minutes. Converting at input
and display lets a teacher change the unit of a question while keeping an existing bookmark
at the same instant. Changing the stored clock for the entire lesson would also require
rescaling historical attachments and linked references.

A pupil draws a prediction in the displayed coordinate system. A day-based prediction therefore
stores its time unit with its points and bounds. Existing predictions use minutes. Recording the
unit explicitly lets a saved prediction retain its scale after the teacher changes the scene,
and keeps the meaning of its coordinates independent of the editable axis caption.
