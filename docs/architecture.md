# Application architecture

## Lesson data and time

`src/domain/model.ts` defines the document's scene, givens and question. Lessons store exact
decimal or rational strings. A scalar can also refer to a named parameter or express arithmetic
over scalars. A parameter flags whether it is given in the problem. It can also carry exact bounds and a
duration role. Durations have a nonnegative domain in their authored time unit. Authored
equalities supplement the scene rules and can constrain a question about a parameter. The model
keeps sample values for live exploration. The solver reads the givens through a separate premise
boundary.
`src/domain/units.ts` converts scalar references with rational factors and keeps the original
parameter values and units in the document. Literals use the enclosing units. Rate conversion
includes the scene's authored period.

`src/domain/simulation.ts` compiles an authored scene into piecewise constant-rate intervals.
It advances all actors to the next simultaneous boundary before applying stage changes. It
exposes exact stage events, knots and random access to frame state in minutes. Signed rates feed
coordinates and accumulation. Magnitudes feed distance travelled. Water rates are relative to
the medium until converted to signed shore rates. Cyclic coordinates stay unwrapped in the
model. A tank's retained volume stays between zero and capacity. Contacts with these bounds
are exact graph knots, and pipe commands can continue to produce overflow or change later.
In finite shared work, the order size is the scene extent. Nonnegative contributions stop
together on first reaching it, and starts at or after completion do not take effect. The
simulation and proof intervals derive the stop from the same level-crossing equation. The
scene, measurement graph and table share the completion frame and its plateau. The graph marker
and exact table row follow the worked-solution events setting. Open shared work continues to accumulate the signed authored rates, and its scene extent does not cap production. A conditional
stage remains inactive when the watched actor never reaches its target. An `afterPrevious`
start measures a nonnegative duration from the preceding stage of the same actor. Both
the simulator and the proof intervals keep this anchor when another actor switches. A
zero duration orders the two events at one instant, with the successor's rate applying
from that instant. A relative first stage is invalid. If its predecessor is never reached,
the successor stays inactive. A river stop uses the existing docked state for zero shore speed.

The editor validates and compiles the changed lesson before installing it in the live workspace.
The environment picker starts a new plan with an editable participant, or a conventional pair of clock hands.
For tanks and work, the initial question asks when a target amount is reached. The plan shows the
participant, stage changes and question alongside a preview derived from the working lesson.
In a new tank or work draft, the target follows the capacity or full order size until the
teacher edits the target.
An existing authored condition previews its own wording and references. A switch above the
preview starts each version at the beginning. The quantities section has views for editing
named quantities and navigating to fields in the scene, including independent literals.
A named quantity opens directly at its source and lists the fields that consume it.
The participant editor summarizes longer stage lists by start rule and rate. A jump to a
stage field opens its containing disclosures. Stage triggers group the condition and its
operands. The preview reports contradictions found by reducing authored equalities.
Compact screens switch between the fields and the condition within the full editor.
A focused quantity keeps its field and the live condition in one view, stacked on compact
screens. The preview and Apply can locate an invalid value at its control, including a trial
measurement on another comparison tab. Question types with missing prerequisites provide a
jump to the settings where the prerequisite can be supplied.
An existing linear route can change among linear settings. Other problem types start
with their own model, units and question through the new lesson picker. Removing a
landmark that controls a stage, route or question requires updating its linked fields.
Replacing a graph segment with a direct rate likewise requires changing the question if
it asks about that segment.
Scene settings keep one lesson draft across sections. Editing a linked field writes the named
parameter in its original unit. The field pairs the editable amount with its unit. Its source
control opens the named quantity's definition, shows other uses and offers changes to the
binding. Changing a source is explicit. Turning a field into a literal resolves its current
value in the field's own unit. Top-level source choices use the domain's unit rules, while
formula operands can carry different dimensions. Independent coordinates stay independent.

The renderer, graph and table query the same compiled model. `src/solver/sceneInference.ts`
prepares the display model from the exact givens. A determined scene renders immediately, even
when the author keeps private sample values for unknowns. When a ring has one common unknown
rotation, the relative frame keeps one actor at zero and shows proved displacements in that
frame. Relative readings can be written in the notebook with their frame named. An absolute
observation still needs explicitly supplied data. In a shared work scene, the same symbolic
stage rates used by the stock solver can determine total production while individual rates
remain free. The workspace offers this one measured series across the common proved prefix
of all feasible branches. The time axis keeps the whole lesson window. Beyond that prefix
the cursor and table have no calculated stock, and the graph ends at its last proved knot.
Independent experiments and tanks retain their own stock semantics. A trial scene remains visibly labeled.
For lessons with pair measurements of three contributors, the current scene, solution graph and
solution table identify the single joint run. The earlier pair measurements supply rate
equations without adding stages to the joint clock.

In an absolute scene with inferred parameters, calculated route marks, graph-defined rates or
independent work experiments, the class initially reads the authored quantities and observations. The
animation and its axes still use the proved trajectory. `src/scene/statedReadings.ts`
selects labels from the original commands, parameters, measured points and graph vertices.
The graph and table show the stated samples until the teacher enables calculated values.
This switches readings for all three views and keeps the current time within the selected window. A worked answer or an
explicit proof cue opens the calculated readings for checking that result. Reading choices
also apply to a moving frame when its relative readings require solving the givens.
The frame stays in motion. Differences already present in the authored commands, such
as a common pace plus a stated advantage, keep their given-source labels. Absolute
samples are never passed off as moving-frame coordinates. The two hulls can show
their initial clearance when subtracting their authored ends yields a named given;
an elapsed-time observation alone supplies no later clearance measurement. Reading choices
belong to the current lesson session and do not change the problem, its private sample
values, the notebook or the solver's premises.

`src/scene/statedEvents.ts` anchors stage times to the stated clock. It propagates known
elapsed measurements and delays from those anchors in either direction, converting units
before adding or subtracting. The timeline, scene readings and linked graph/table use the
same anchored events. At a known contact a stated landmark gives the observed actor's
coordinate. A stated path at that event remains a path of its named actor. Measurements
without a clock anchor keep their event wording. Named route marks set the coordinate
graph's scale without asserting an arrival time or drawing a trajectory. In the stated
view a linear scene uses regular coordinate ticks for disclosed geometry. When a train's
length is unstated, a schematic marker follows its leading end and the coordinate ruler is
hidden. Given lengths, directions and landmarks remain available. Calculated readings
restore the ruler and both projected endpoints. A tank with inferred capacity labels
regular volume levels.

`src/scene/calculatedReadings.ts` identifies route coordinates computed from motion or concealed
answers and route speeds computed from separate givens. The opening scene and coordinate graph omit
those readings while keeping linked quantities, signed given speeds and independently measured points.
Teachers can still edit all landmark definitions.
A measurement graph with a participant selector shows that participant's stated points when the
calculated trajectories are hidden. Zero-only readings use ordinary scale limits.

If an authored playback window ends exactly at an unstated solution event or work target, the opening
view uses the next regular time increment when the extended trajectory can be proved. Its forecast
uses the same time axis. Calculated playback restores the authored window and can show exact proof
moments. The projection leaves the saved lesson and solver premises intact. When a parameter answer
is determined but the scene varies, the scene notice names the inputs that vary across checked examples.

A river participant can represent a separate experiment with its own signed current.
The boat's stage commands remain speeds through the water. The simulator, proof intervals,
event and graph equations read that experiment's current, falling back to the shared river
current for ordinary voyages. The scene switches between named experiments on the same time
axis. Its current and velocity instruments follow the selected experiment. Participants without
local currents share one run. Meeting and separation questions, their starting stage, and
movement-triggered commands require participants in the same run. An elapsed observation
can compare measured times across runs. Two explicit equal current values still represent
distinct experiments. Named route trials can contain several participants. Their motion
triggers and spatial questions use the same trial identity, and the scene shows the selected
trial's participants together. For a comparison of two meetings, the same premise check
that identifies the two runs in the arithmetic proof also identifies their exact endpoints.
The calculated graph, table and prediction comparison end each run at its meeting.
The scene can hold its final illustration as the other run plays. An authored later
measurement preserves the later portion of that run.

For finite ships in still water with no fixed landmarks, a free common velocity can cancel
from the relative trajectory. The scene uses the first vessel's right endpoint as its origin.
Both ends of each hull move together. The clearance bracket joins the nearest endpoints while
the vessels are apart. Absolute speeds remain available only when proved or explicitly tried.

The compiled water frame carries the signed current and each actor's state before departure,
while moored or afloat. The optional velocity comparison derives motion through the water from
the shore velocity and current. A pending departure has no through-water reading. The boat
faces its through-water heading even when the current carries it the other way. Its label
distinguishes that course from shore motion. The fixed current indicator sits above the
scene. Work frames distinguish waiting for the first stage, a paused stage and signed
production so the bench activity changes at the same instant as the numerical rate. Tank frames
expose the retained-volume rate and surplus at the current level, including an exact contact
or valve switch. The valve readings continue to describe the commanded flows.

The playback controls use a clock anchor and query the model at the chosen time, including
when a frame is missed, reversed or sought directly. Time, playback pace and cursor are
session state. A notebook step can explicitly keep its own exact timestamp.

An accumulation lesson can additionally specify a `workComparison`. Two named positive
contributors supply a shared target from the same initial quantity in three independent
experiments. Stable actor IDs bind the first and second contributor. A completion fact
names a solo or joint run and its elapsed time. A difference fact names the longer
solo run. The base actors have no stages. `src/solver/workComparison.ts` derives
rates from the shared remaining amount, converts fact units before comparing times,
and uses the exact polynomial solver for a duration difference. The selected run is
projected to an ordinary constant-rate scene. In the stated view, its clock ends at
the selected run’s stated completion or uses the authored playback duration when that
completion is unknown to the class. Production stops at the target even if the authored
window continues. Calculated readings and proof cues use the proved completion time.
An explicit stock-target answer unit controls the displayed elapsed time in both staged and
comparison lessons. Stock playback and proof cues use minutes. Without an explicit unit, staged
stock targets use minutes and comparisons follow the scene period.
For two measured completion times, the solution graph uses increases over a common elapsed
time to construct the unmeasured line. With only a joint completion time J and a solo-time
gap d, the table and graph use J/t + J/(t+d) for the fraction completed during J, where t
is the shorter solo time. The target fraction is one. Displayed sample times come from J,
and the exact root is verified separately. Staged stock graphs use proved rates and stage
boundaries, including any period a tank remains full or empty.
When only the joint rate is proved, its aggregate curve is available without a split.
Proof moments include the run identifier. Existing staged lessons continue to model
signed flows, staggered starts, and changes in productivity on one clock.

The teacher can select the comparison in a fresh work or tank scene and edit the common
start, target, participants, measured times and requested experiment. Statement references
bind the shared setup and each measurement by identity. The workspace keeps a local
playback cursor for each run. Its scene, graph, table and recorded readings use the same
projected simulation. A notebook bookmark for an experiment includes both the run and the
local time. A proof cue selects that run before seeking its clock. The classroom proof
compares the proved rates and elapsed times in a table and plots their finite stock
trajectories from a shared origin. Unknown rates contribute no line or reading.

Staged stock proofs express durations in the scene rate's period and keep replay cues in
minutes. A table shows the magnitude of the change still needed to reach the target, including
when a tank must empty. A comparison trial normalizes only the amount remaining above the
common starting stock. The table and graph can reveal the calculations behind their rates.

For independent workshop assignments each actor tracks the completed amount of one order.
Each change of team or operator changes that order’s rate on the same clock. The workshop
shows progress separately for each order. When the absolute duration is unknown, a private
trial clock animates the two assignments while the solver can still prove relative durations
and shares. A team comparison can use person-hours when the common output per person-hour
cancels from equal orders.

After the solver verifies a result, workshop arithmetic can explain equal contributions,
identical print runs, team transfers and swapped assignments from their matching equalities
and schedules. The pair-rate method also offers a system of three equations that recovers
each participant's rate. Both presentations use the stated quantities, independently of the
sample values used for animation.

A quantity can require whole values in its own authored unit. A change of display or scene
unit keeps the restriction attached to the original quantity. The solver checks candidate roots
against this premise, and tightens integer intervals to their included whole endpoints.
A linked statement can refer to the integrality premise through its parameter ID. A teacher can
also caption an equality to explain the contributions or times it compares. The proof uses
the current expression under that caption. Integral domains, their statement references and
equality captions use private document version 9 and public snapshot version 7.

## Statement, solver and measurement

`src/content/catalog.ts` supplies built-in lessons. `src/content/statement.ts` generates Russian and English
statements from current facts, stages and questions. The condition, worked solution and
notebook share the same notice for authored wording. The notice is unnecessary when the
stored scene, question and linked condition match the original catalogue record. Notebook
notes and saved class variants do not affect this match. An authored statement can keep literal
prose and references to parameters, actors, landmarks, stages, scene settings, equalities and
the question. `src/content/statementBindings.ts` resolves these references for the board, library
and publication views. Typed nodes retain their IDs through edits. Removed targets show a
repairable placeholder, and hidden quantities render symbolically from their labels. Authors
can return to the generated statement and recover the previous wording within the draft.
The editor keeps writing and link controls side by side on wide screens and switches between
them on compact screens, retaining the insertion point or selection. Authors can inspect a
linked fragment from the text or from the list of links. A selected reference can open its
source in the scene editor. A hidden named quantity can open its designation for editing.
Text and reference edits share one undo and redo history. Source edits stay in the statement
draft until the author applies it, independently of text undo. Generated text is rebuilt
from the edited scene, and authored nodes keep their identities and wording. Applying an
authored condition requires text or references and guides the teacher to any remaining
unavailable link. If applying scene settings would break a link in an existing condition,
the statement editor opens over the scene draft. Applying the repaired text installs both
changes in one operation. Returning to settings keeps the scene draft available for revision.
Older lessons with unavailable links still open for repair.
UI labels live in presentation modules and documents preserve authored words and spacing.

The generated condition selects a story from the disclosed facts when the scene supplies the
required relationships. A pursuit can use a shared unnamed start and omit landmarks unrelated
to the departure rules and question. A tank story presents flows in time order and explains
the tank limits when they can matter to the target. Pair trials use the same recognition of
three declared pair measurements as the worked solution. They present measurements separately
from the joint run. A road average can describe the lengths, durations or shares of successive
legs when the stage rules establish them, including explicit stops. A round trip with a shared
unknown still-water speed can state that fact once when a declared observation anchors the return.
Numbers in these stories use the existing live sources. Unrecognized rules and independent
authored premises retain their exact descriptions. The variant checker also recognizes saved
linked conditions created by earlier statement editions.
Measured encounters state whose departure anchors the elapsed time. Arrival comparisons
distinguish a shared departure from two alternative trips with the same planned clock.
Circular overtake conditions and proofs share recognition of the first pass and the interval
between consecutive passes. Circular finish-gap stories distinguish gaining a lap from finishing
the race and use the same timing premises as the proof. Conventional clock stories identify
which coincidence is counted, including the initial overlap and strict time cutoffs where
applicable. A standard clock equation supplies the timing observation only when its units and
hands match the scene.

Work-rate stories distinguish separate orders, simultaneous work and an initial solo stage.
Two-stage work stories can compare allocations and headcounts when the schedules and order
relations determine both phases.
In river stories, measured times and distances belong to named legs, including the duration of a
stop. The courier story describes two simultaneous arrivals from the paired stage facts. Speed
profile conditions introduce a vehicle whose speed the scene measures and keep the original
graph and quantitative links.

Measured rail passages use the stated contact, clearance and elapsed time after checking that
the stage or equality refers to those events. The scene, timeline, measurement views and proof
cues use seconds for timed rail passages and velocity questions answered in seconds. Work-rate
questions answered in days use days for the classroom clock. Replay, saved times and authoring
inputs use exact minutes. The classroom proof keeps short expressions and attached units together.
Longer equations can wrap between short quotients and terms.

The exam practice catalog lives in `src/content/taskbook/`. Each practice record describes an
original exercise with a teaching level, numeric givens, story and independent answer key.
A family adapter builds ordinary participants, stages, parameters and observations or relations.
The answer key can supply an illustration value for a hidden parameter. The solver proves the
answer from the disclosed premises. Catalog tests compare that result in its requested unit and
repeat the proof with different illustration values. The built-in document composer binds the
story to the same editable parameters, native comparison facts and current question used by the
sandbox. Individual multi-stage problems implement the same contract through `AuthoredCase`:
each supplies its editable lesson, bound statement template, topics, expected answer and difficulty.
The library, direct handout and personal copy use the same document.

Named route trials group participants who travel together. A private local current identifies a
separate river experiment even when two currents have equal speeds. Participants in different
runs share an elapsed-time axis for comparing readings and arrival times. Spatial interactions
belong to participants in the same run. Private and public documents preserve the grouping.

The ready collection includes 109 exercise models in `src/content/exercises` and twelve
previously available models. Each family defines its equations, motion stages and bilingual
statement, with separate editable data for each exercise. Arithmetic expressions compile to
the same scalar trees as the editor. The answer key initializes private illustration values
and tests check the solution against the key. Four special scenes model a circular road map,
a discrete walk, a repeating climb and a speed graph. In the discrete walk, the two trials
show the extreme paths. The condition states the individual jump rule and the number of jumps.
The proof counts distinct endpoints by the number of rightward jumps. On the circular map,
the exercise adapter identifies the declared pairs by matching the stored premises. Generated
text and printed hypotheses use the four bound shortest distances. The scene draws the
inferred layout. Descriptive lesson URLs also resolve
the twelve previously distributed lesson identities.

Direct exercise families can declare a bilingual derivation with named intermediate quantities.
The expressions use the same unit-aware arithmetic as the lesson. After the full solver verifies
the answer, the derivation is evaluated from the current disclosed values. It can follow a
numeric variant or independent copy because recognition checks its equations, question and
process independently of its catalogue document ID. Changes to those premises use the
ordinary solver explanation.

A ready task uses its classroom setting for catalogue display, search and filtering
when that setting differs from the model environment. For example, the yacht and plane problem
is classified under sea and air, while its model still uses the straight route geometry.

Editing generated text preserves its semantic references. Existing authored strings retain their wording.
The generated question keeps its link when it names the pursuit stage or asks for the whole order
at a target of one normalized job. A landmark coordinate whose hidden parameter label repeats
the name of the field is displayed as a question mark. The quantity name is still available
through the parameter's own label reference. Unit inputs show recognized units in the viewer’s language and
preserve the stored spelling until the author edits the input.
Generated stage narration describes a directly referenced undisclosed rate with a descriptive
label as an unknown rate. Formulas, short symbols and explicitly inserted references keep the
authored labels.
On a route, an automatic statement compares successive stated directions to describe a turn or
a change of speed in the same direction. It identifies the direction of later motion even when
an earlier rate is unknown or the participant was at rest. For fixed-time questions about a
water journey with a recognized outward and return leg, the condition explains whether the
traveller stops on reaching the starting point or continues past it. A terminal stop is an
ordinary landmark-triggered stage. The simulator and solver both apply it at the exact return
time, and a distance reading after that stop includes only the two moving legs. Map sightings
use a coordinate axis with an arbitrary zero so a marked coordinate can be negative.

`src/solver/solve.ts` derives answers from the known premises and question. Its event arithmetic
uses exact numbers. `src/observations/equations.ts` and `src/solver/relations.ts` share affine
row reduction. After substituting those results, the inverse solver can reduce an equality with
one remaining unknown to a polynomial of degree at most two and verify exact rational candidates
against the original equalities, denominators and domains. The solver reports uncertain answers,
inconsistencies and unsupported cases explicitly.

The equation setup can explain the unsimplified equality from matching route, river and work
premises before the algebra step. It interprets travel-time differences, stops, equal-length
sections, relative speeds, seasonal speed ratios and shares of a common job using the current
givens and units. Recognition checks the authored expressions and the applicable stage commands
without using illustration values or lesson identity. Recognized positive durations or rates
narrow the admissible interval for an inverse equation before testing its roots. Authored
equality captions remain the step title, and equations without a recognized setup keep the
ordinary derivation. Reopening a checked variant uses the same logic on its current lesson.

For a verified lesson with three steady contributors, the classroom proof can use the
three measured pair rates to find the total by double counting. For two simultaneous
head-on runs with the same endpoints, it can compare their closing speeds and isolate
an additive change from a multiplicative one. Both derivations read the original
disclosed inputs, match the active stage commands and preserve the full equation
derivation. Questions outside those conditions keep their ordinary proof.

For delayed road encounters the arithmetic and graph methods share a reconstruction from
stage commands, landmarks and elapsed measurements. A catch-up duration starts at the named
departure. A speed comes from the distance travelled and that participant's moving time.
For two constant-speed trips the classroom proof interprets the distance-over-speed terms in
the original equality. Stops and late departures reduce the available moving time. Multi-contact
proofs match the observed simultaneous events before comparing the legs or the head starts.
The requested parameter, its physical domain and its exact answer stay attached to the lesson.
For road distance, average-speed and landmark questions, verified route evidence also carries
the stage-rate calculations used to construct the plotted segments and table rows. The reader
shows the level crossing or the endpoint secant calculation in the units requested.

### Full-lap overtakes before the race finishes

For constant circular motion, the worked solution uses the directed gap to the first
meeting and one full relative lap between successive meetings. Opposing speeds add,
and a shared unknown velocity cancels in the difference. The strict cutoff excludes
a meeting at the cutoff itself. With a delayed start and two recorded overtakes,
the lap and the interval between passes give the speed advantage. The first catch
then determines the early starter's lead and speed. These presentations use the
disclosed stages and relations after the solver checks their domains.

In the fixed-lap race, both teams start together. Let `N` be the number of laps,
`T` the winner's race time, `g > 0` the finish-time gap and `t > 0` the first time
one team gains a whole lap. Their rates in laps per unit time are `N/T` and `N/(T+g)`.
Multiplying their difference by `t` gives one lap, so `T(T+g) = Ngt`. Since
`T(T+g)` increases for positive `T`, the overtake occurs by the winner's finish
exactly when `(N-1)g >= t`. Equality puts the overtake at that finish. The lesson
uses the nonnegative final-stage duration `h = T-t` as the unknown in the lap-gain equation.
In expanded form this gives `h² + (2t+g)h + t(t-(N-1)g) = 0`. If the last term
is positive, the polynomial stays positive throughout the duration's domain. The
solver rejects that contradiction before trying to extract an exact rational root.
A valid root also determines the last team's speed and both finish cues.

### Repeated forward and return stages

A road scene can repeat one actor's first two stages until first contact with a named
landmark ahead of the starting coordinate. `scene.repeatRoute` holds the landmark ID
and the duration of the return. The forward command starts at zero. The relative
start of the return gives the forward duration. The actor stops immediately on contact.
The question can ask for the cycle ordinal or the elapsed minutes.

`src/domain/repeatRoute.ts` computes the first peak and the net displacement per
cycle. If the target exceeds that peak and the net displacement is positive, dividing
the excess by the net displacement and rounding up yields the number of complete
cycles before the final forward stroke. The remaining fraction of a stroke supplies
the exact arrival and playback cue. The same trajectory gives position and path at
any selected time, including after arrival. With zero or negative net progress, only
the first peak can reach a target ahead of the start. At large horizons the graph
draws a bounded sample of complete cycles with breaks between samples. Stage
observations refer to the first occurrence of each stage. Private document version
9 and public snapshot version 7 preserve this repeating rule.

### Declared linear motion

On a road, railway, river or lake, a teacher can supply a finite straight segment of a
participant's coordinate or cumulative-path graph. `Stage.graph` owns the two exact
ordinates, quantity, terminal time and, for an increasing path, the sign of the coordinate
change. The stage's existing absolute start supplies the first time coordinate. Times are
minutes and ordinates use the scene's quantity unit. Coordinates may decrease or cross zero.
Path stays nonnegative and nondecreasing. A flat path needs no direction. On railway scenes
the train coordinate locates its geometric right endpoint.

`src/domain/graphSegment.ts` projects each segment onto an ordinary velocity command.
The difference in ordinates is divided by the positive elapsed time and scaled to the scene's
rate period. A signed path segment supplies its explicit direction. Water graphs measure
motion relative to the bank. Subtracting the current produces the command relative to the
water and retains a linked current as a scalar expression. A flat segment can describe
holding position afloat. Mooring remains an explicit stage rule.

Each graphical stage has a successor starting at its exact terminal time. When converting
the last ordinary stage over a finite span, the editor restores that stage's original command
at the right boundary. `src/domain/graphMotion.ts` inspects the selected actor's original
rules, preserves existing stage identities, and commits both slopes adjacent to an edited
vertex together. Event triggers and parameter-supplied rates keep their source. An eligible
literal-time interval with an unknown incoming ordinate opens with an empty value. Entering
that value explicitly adds information to the problem.

Validation checks the projected stage command, consecutive times and absolute joins.
`graphAnchorReadings` projects the first ordinate of each graphical run into an equation for
the solver. An incoming value already fixed by other givens must agree. An unknown incoming
value can be inferred by the existing affine observation solver. For cumulative path, one
unknown signed displacement permits two candidates. `src/solver/pathReadings.ts` derives both
signs and the solver checks the full case, including parameter domains, facts and stage
reachability. Free or unsupported trajectories keep the scene's existing solvability status.
Illustration diagnostics identify a private trial whose incoming position or path misses a
declared vertex.

The generated condition binds the declared endpoints to stable stage IDs. `graphSpeed` asks
for speed magnitude on one named segment. Its solution derives the signed change from the
endpoints and shows the direction of travel. Its scene cue uses an exact interior midpoint,
where the stage's signed velocity is active. The normal right-boundary frame exposes the
next command. Device, file, cloud and public readers use the graph-aware document versions
described under device storage and publishing.

A stage observation in `Lesson.eventFacts` identifies either the elapsed minutes between two
stage starts or an actor's cumulative distance at a named stage start. A pier arrival is a
stage with a landmark-contact trigger. The simulation retains the observed frames even
beyond the presentation horizon. A public snapshot preserves the references and authored
scalar values. Inverse route equations in `src/solver/eventEquations.ts` trace an actor
from a timed departure through its own landmark contacts and docked waits. Each moving leg
contributes the directed displacement divided by its signed shore speed. A positive path
reading from a single constant-rate actor includes only the time since that actor's release.
A positive distance reading at a known drift speed gives time since release. The proof
shifts that time to the traveller's departure and subtracts any stop to obtain time under way.
For an observed difference between two legs, the proof matches the return route and shore
speed before subtracting its travel time. Two measured equal-distance legs in opposite
directions give the half-sum and half-difference of their shore speeds. The water proof also
uses two position readings on one uniform leg, complete vessel clearances, or two identified
current trials when the original premises establish those quantities. For a stop followed by a scheduled departure, the proof subtracts the arrival time from
the given departure time. For a stated stop duration it adds that duration to the arrival time.
Water measurement checks compare the original journey times or drift distance with the named
arrivals on the verified timeline, using the units of the condition. All shorter derivations
retain the exact answer and the table or graph evidence supplied by the verified solution.
Distances, rates and times are normalized before entering the same affine and rational
equation reduction used for authored equalities. Every concrete candidate must also realize
the named events and the stated measurement in the physical scene.

A zero elapsed observation between the arrivals of two participants equates their
arrival times on the shared clock, including staggered departures. When both journeys
have one uniform leg, the water proof verifies each duration from distance and shore
speed and uses one replay cue at the common arrival. The derivation shows the multiplied
equation when two fractional durations have additive departure offsets. If the positive
shore speeds exclude exactly one of two roots, the derivation selects the admissible root
with the equation and checks the surviving journey against the original events. For a linear route,
a relative wait after a proved zero ground speed adds elapsed time at the same position.
This includes stops on roads and railways. Independent comparison trips can use a
common departure origin to compare the durations between their own departure and arrival.
These rules support inverse speed problems without storing an expected answer in the scene.

In the question editor, linear routes offer arrival at a named mark, cumulative path by a
time, separation at a time, and time at a selected separation. Time and separation fields
accept numbers, parameters in the author's units and expressions. When editing the surrounding
generated statement, a linear route question retains a typed question reference. Renaming the
selected mark or changing the time, ordinal or question type then updates the question in place.

An `averageSpeed` question specifies a participant and a positive interval on a linear route.
The interval starts at an authored time and ends at another time or the start of a named stage
of that participant. The proof clips each ground-speed interval to these bounds and divides
the sum of the travelled distances by the full elapsed time in the scene's rate period.
The proof table and graph measure path from the start of the requested interval.
For a single participant whose timed rules and distances each scale with one positive unknown,
`scaledRouteAverage.ts` proves that their ratio is invariant. The derivation uses distance or
time fractions and supplies no absolute event times for the undetermined trajectory.

A meeting question can specify a positive safe-integer ordinal and a target separation. On
rings and clocks the target is the smaller arc. On a linear route it is the absolute difference
of the two model coordinates. Missing fields select the first coincidence. The solver counts times
strictly after the specified elapsed minute. A constant-rate interval includes its right endpoint
and excludes its left endpoint, so a turn at a qualifying instant counts once. Each relative
revolution has one qualifying phase at zero or half a turn and two at other separations.
The solver counts full relative revolutions arithmetically, including beyond the playback window.
If the condition holds continuously, its onset can be the next instant. After that instant, or
after a cutoff inside such a stretch, the matching times have no first successor.
`src/domain/clock.ts` converts a conventional clock time into the initial positions of both
hands. The optional angle instrument measures the smaller angle of the current frame. It shares
the scene's disclosure requirements and leaves the authored question unchanged.

A linear meeting after a stage can request just the common coordinate. Its proof locates the
first isolated contact after the selected stage, using the same exact time, coordinate and
replay cue as the combined time-and-position answer. Compound pursuit lessons bind turn and
overtake landmarks to editable quantities. Elapsed facts compare actual arrivals at each
contact and check their order on the compiled route.

On roads, rails, rivers and lakes, `src/solver/route.ts` answers route questions from the
proved constant-rate intervals. An arrival is a fresh contact with the named landmark, strictly
after the stated cutoff. An actor starting at the landmark must leave and return. A stop or
reversal at the landmark counts once. A measured train arrives when its geometric right
endpoint reaches the landmark. Fixed-time path adds the magnitude of each stage's displacement,
including drift relative to the shore. Separation subtracts the two signed coordinates before
taking an absolute value, so a common unknown speed can cancel. To find the time at a positive
separation, the solver orders crossings of both signed target levels on each interval. The
proof graph plots the requested quantity and inserts a corner at every crossing of zero when
plotting absolute separation. When only the final value is proved, the solver can return the
value without a graph of intermediate readings. Linear meeting proofs compare the signs of
the initial coordinate difference and the relative velocity to identify approach or separation.
They present its speed as a magnitude in either orientation of the axis. The measured velocity
graph and table retain signed rates, as do the water and circular-frame instruments.

`src/solver/routeScheme.ts` projects elementary route proofs onto a spatial line for the
school diagram method. A panel anchors start and end positions, directed travel arrows
and distance brackets to an exact stage. Its derivation uses the change in the gap for
meetings and sums positive lengths or directed displacements for a return. A verified
inverse-encounter construction can also supply two complementary lengths or equal paths.
The timed departure identifies whose journey duration is stated. A delay gives the other
journey duration by addition or subtraction. The requested speed stays unknown until
its distance and travel time have been established. River arrows carry shore speeds and
show how the current modifies a through-water speed.
Each phase carries the computations for its arrows and distance brackets. A shared-origin
pursuit marks the equal path once. For a meeting inside the initial interval, an inverse
speed diagram can partition the whole distance into the two journeys. A stationary solo
phase shows the stop, its duration and its location. The route reader keeps the same spatial
reference across phases and presents any total path or unit conversion below them.
A stage-by-stage encounter diagram labels the proved positions at its arrow endpoints,
including a stationary participant's location. A position the class is asked to find
keeps its question mark. An unproved trajectory supplies no diagram.

`src/solver/evidence.ts` carries the coordinates, rates and units established by each proof.
For straight-route meetings and fixed-time position questions, `src/solver/coordinateEvidence.ts`
reads the same affine intervals as the solver. The rows include the actors' stage changes, the
cutoff and earlier counted meetings. Position readings supplied by the teacher are marked at
their stated times. The solver compares exact rational times and counts a meeting at a stage
boundary once. Periods of continuous coincidence retain their separate interpretation.
A two-participant position graph requires both absolute trajectories to be determined.
A short continuation can show the crossing beyond the answer, bounded by the same proved
interval and the playback horizon. The answer itself is independent of that horizon.
Train evidence carries the landmark levels, the fixed length between the two ends and the
right endpoint's signed velocity through clearance. A graph-speed proof uses the two
authored vertices of the selected segment and the scene's rate period.
The coordinate methods derive their spatial reference from a disclosed landmark at zero
or use the scene axis when there is no named origin. A passage proof constructed relative
to an unknown entry coordinate uses the entry landmark as its zero. The table groups
the coordinate columns under the same axis label used on the graph, with an independent
column for absolute separation where applicable.
`src/app/SolutionMethods.tsx` presents these figures and the proved accumulation curves. For a position
at a given time, the reader uses each relevant segment's proved stage origin and velocity or a pair
of stated position observations. When the graph is based on stage velocities, its construction uses
the signed change per minute to calculate the plotted point at the requested time. For a uniform trip with two position readings,
the numbered proof can carry the same signed change into a following interval of equal length.
The graph continues to show the slope. The workspace computes the solution on request and
clears disclosure when the lesson changes. The statement opens a numbered explanation and its answer.
The numbered explanation can carry a quantity table on a solver step. The proof derives each row from
the same givens, exact interval or symbolic calculation used in that step. The row headings identify
the leg, participant, trial or case. The follow-up explains which quantities supply the calculation
or equation. Tables use the units of the derivation and can carry exact replay cues for established
scene moments. The replay cues from a grouped check can also appear on the timeline. A model row
can remain symbolic while no absolute trajectory is determined. When the givens already determine
the answer, the reader explains that result and identifies the free scene quantities when the proof
has established them.
The reader presents these tables inside the numbered explanation. Wide tables can use the space
under the step number and scroll horizontally if their columns still exceed the available width.
The separate **By time** view
continues to organize proved readings by their time coordinate. Where an equation section gives a
separate derivation, the reader labels it as such. Detailed algebra for the same derivation is labeled
as equation steps.
The worked stock explanation connects changes in inflow and drainage to the next volume
calculation. The time and graph views reuse the same setup table when it establishes the inflow.
For a verified round trip timed by a drifting object, the main steps derive the
voyage duration, factor the quadratic and test the physically admissible speed. The discriminant
calculation is available separately, and the turn and return retain their exact scene cues. For a
round trip with both leg durations given, the shore speed table carries the replay cues for the leg
ends while the numbered proof finds the requested still-water speed or current.
For round trips with a measured stop, the worked solution separates travel from waiting time
and lets the class replay arrival, departure and return. A verified difference between the
two leg durations is explained using the longer leg's time minus the shorter leg's time.
When a table contains calculated readings, its explanation shows the calculation from the givens.
For two observed positions it uses their signed change per minute to extend the table in either
direction. A route with bends uses the turn or stop times from its verified derivation. For
meetings the two methods use the departure and turn calculations, individual signed velocities
and the closing gap. The graph marks any extra point calculated in the explanation to draw
a final segment before reading the intersection. Train tables and graphs share the construction
of both ends from one length and the piecewise velocities, including conversion of the stated
speed into distance per minute.
Selecting an available table or graph and returning to the text keeps the scene time. Each seekable step
carries its exact `ProofMoment` from the solver. A linear separation cue carries the two
participant IDs and their proved distance. At the matching paused frame the route draws a
dimension under the coordinate axis only if the positions agree with that distance. The
endpoints are the same actor coordinates used in the proof, including the right coordinate
of a measured train. A coincidence has no separation bracket. The Diagram solution reader uses the solver's
route construction to draw named points, directed travel and distance brackets on a common
spatial line across phases. Text labels wrap independently of the geometry and retain exact
quantities. When very short intervals need extra room, the reader identifies the drawing as
out of scale. Selecting a phase's scene cue passes its exact proof moment to the shared timeline. An evidence control explicitly moves the
scene to that time. A route table and its graph share the same exact rows of cumulative path,
signed offset from a landmark, or absolute separation. Evidence from distinct admissible
roots is available for unconditional replay only when they agree. For a verified alternative,
the proof step carries exact parameter bindings through the algebraic branch and checks
that follow from them. Workspace resolves the scene again from those bindings and the
disclosed premises. A unique absolute projection enables a temporary case preview. A work
case can seek an individual batch completion when its proved duration, stage start and
simulated production agree. For a later completion the resolver must prove the absolute
trajectory again on the extended interval before playback can offer the jump. A
partially determined case retains its numerical checks, while numerical counterexamples
used to establish ambiguity carry no branch preview. Closing the proof preserves the selected
branch across the scene, graph and table. Returning to the condition or editing the lesson
releases the preview. Conditional observations explicitly recorded in the notebook identify
the selected branch. Authored samples and duration stay intact. The editable notebook and answer-only view
remain available independently of solver status and retain the learner's work. A proved
event can move the cursor to its exact time and mark the corresponding location. When the
event is beyond the lesson horizon, playback temporarily extends the authored scene and
resolves it again from the givens. The extension belongs to the session. When parameters are
hidden, the teacher can explicitly open a sample simulation. Sample values that disagree with
stated facts produce a warning next to the scene.

The train model treats the measured position `x` as the geometric right endpoint of a rigid
segment `[x−length, x]`, independently of travel direction. In the linear scene the locomotive
faces the direction of travel while both projection guides stay at the geometric endpoints. A left-end observation supplies
the second geometric quantity to the graph, table and premise solver. It can determine an
unknown length when the right end is known at that time. `src/solver/trainPassage.ts` chooses
the leading and trailing endpoints from the direction of a complete traversal. Its proof
includes stops and expresses the time from entry contact to exit clearance in seconds. The
endpoint table can seek to the corresponding exact time in minutes used by the simulator.
For timed passes, `src/solver/railPassageProof.ts` matches distance equalities to the actual
train lengths, signed rates and route geometry. It eliminates the shared train length when
comparing two sections and adds both train lengths for full clearance. A timed pass offers
start and clearance cues when the initial geometry places the relevant ends at contact.
For two trains this means the right end of the train with the higher signed velocity touches the left
end of the other segment.
A fixed section uses landmarks for the front at entry and the rear at clearance. Equal-distance rail
trips use their departure times and recorded arrivals to distinguish a delayed start from
a difference in journey duration. These derivations run after the general solver checks the givens.

Road journey proofs use the declared departures, changes of direction and stops to distinguish a
later meeting from a common start, or a return passage from an outward one. When two walkers
start together and one turns back immediately, their paths to the next meeting add to twice the
route length. A stop at the turnaround instead calls for the gap when the return leg begins.
Distance and travel-time equations use each leg's positive speed and the stated bounds to explain
which computed root can answer the question.

## Problem variants

A class set belongs to the current private lesson. The variant sources in `src/variants/`
identify editable numerical givens by their semantic owners. A shared source varies once,
including when a landmark, a scene rule, and a statement reference all depend on it. The engine
rebuilds a candidate lesson, resolves its actual student-facing statement, and uses the ordinary
solver to check its exact answer. Verified catalog conditions retain their edited linked wording.
Verified catalog variants check counts of people, finished pieces and discrete events, including
feasibility when the condition describes a team transfer. Other lessons use explicitly defined
whole-number bounds for counts. Rates and partial progress can be fractional. Catalog variant
titles omit numerical givens so the worksheets, key and opened lessons agree across cards.
The current Russian and English conditions must each expose every changed quantity. Each change
must visibly affect the rendered condition on its own, and all linked references must resolve.
Catalog variants, including teacher-entered rows, preserve the solution branch that supports the
conditions described in the edited text. When a speed-profile exercise declares that the attached
graph supplies its numerical givens, the checked condition includes those exact vertices. The variant
search can redistribute these vertices among the hours, or change which local maximum is highest,
while preserving the graph's ascent, descent and plateau order. The solver verifies that each
card has a unique, different assignment of the four descriptions. Other linked conditions qualify
through exact agreement with the full generated condition in a supported edition and language. The
engine verifies that agreement before and after substitution.
When a proof step supplies a stable method key, the variant check uses that key for the step's
mathematical role and branch. It also compares the proof events and physical regimes.
For fixed-time water journeys with a proved terminal stop at the starting point, every variant
must still reach that stop. A teacher-entered variant can place the reading on either side of
the return. The teacher can explicitly prepare cards from the scene when authored wording cannot be checked.
This uses the generated condition for the checked cards and lessons opened from them while the
source lesson retains its authored wording. The search runs in a browser worker with progress,
cancellation and a bounded candidate budget. It may return fewer cards than requested.
Teacher-entered numbers use the same checks and surface differences in difficulty for the teacher
to consider. Their
form keeps checking and adding in the action bar and returns focus to the new row. A clock's
initial-angle proof uses a stable method key so dial marks and angles compare as the same
calculation. The key still distinguishes overlap, separation, and an excluded cutoff. The list
follows source order, aligns up to three varying values in columns when space permits, and
shows quantities shared by all variants once.

The set stores changed numerical choices, print settings, excluded rows, and a fingerprint of the source.
The dialog rechecks stored rows before offering print or opening a variant. Changes to the source
can leave an older set available for explicit recalculation. Card conditions and answers are derived
for the current check and stay in memory. Private draft, file, device and account saves carry the set.
The public snapshot projection omits it so neither a share link nor the taskbook distributes the
teacher's set or answer key.

The workbench sends the reader's language to each variant worker before it loads its search and
rendering modules. The fingerprint uses the stored lesson fields. The same composer and reference
resolver can use previous wording when checking a saved linked condition. An accepted card resolves
its condition and proof for the current reader.

Opening a variant uses the usual workspace replacement and recovery operation. The new lesson has
its own identity and starts with its solution hidden and an empty notebook. The preceding lesson
and its set remain available through the device library. The same checked cards feed the preview
and native A4 print layout. The card paginator measures the complete student card, including the
response fields. Cards that overflow a four-card grid cell can use a full-width row. Longer cards
continue with their original variant number and put the response fields at the end. The student card
offers an optional schematic. A separate answer key shows exact values and, when requested, marked
approximations.

## Printed conditions and figures

`src/printing/PrintLessonButton.tsx` prints a single source lesson from the workbench or a direct
link. It uses the current title, resolved condition and shared `PrintProblemFigures` renderer.
The browser paginates long text and keeps the final paragraph with the first declared graph when
they fit on one page. The condition and declared graphs can print without a solver answer or
variant set.

`src/printing/PrintProblemFigures.tsx` supplies the same figures to single lessons and student
cards. Declared motion graphs always print, with labeled axes and exact vertex values.
`src/printing/ProblemSchematic.tsx` routes optional teaching diagrams by simulation environment.
The road, water, rail, circular, work and tank renderers use the translated lesson and verified
condition to show the relationships the class needs. A diagram can organize movements around a
stated departure or contact, align independent trials, show a given timed schedule, or display
several disclosed measurements together. It leaves the inferred result and playback-only
quantities out of the figure. A vessel's docked stage does not supply a speed row. A water
diagram distinguishes through-water speed, current and movement relative to the shore.
A stock goal in an authored condition does not establish a physical vessel capacity.

`src/printing/printPremises.ts` checks exact resolved wording and provides the disclosed
references to each renderer. Catalog-specific semantics require a matching catalog condition
and model, or verified provenance from checked variants. This information stays in the
print workflow. It is independent of JSON object key order, decorative artwork and the
playback horizon. For an independently opened automatic variant, the shared print figures can
recover the catalog diagram by reconstructing a unique localized catalog model from visible numerical
substitutions and checking those numbers as a single teacher-entered variant. The check runs when
printing and does not save provenance or read the lesson's private illustrations. An independently
edited linked statement can still list its resolved
givens. When a specialist cannot establish a figure, the shared print path can display
verified recorded measurements or a table of bound givens. An unclear condition can print
by itself with its declared graphs. The same result feeds the source print and the A4 cards.

For automatically generated graph-speed questions, a standalone coordinate paragraph can be
represented by the plot itself. The graph prioritizes exact axis labels at the selected endpoints,
and its accessible description supplies the exact coordinates when the axis labels fit. Closely
spaced or long values have a visible exact list below the plot. Authored conditions and any
stated travel directions stay in the print text. Rail sketches place the stated front or rear
contact at the reference point. When the train length is unknown, a visibly broken silhouette
shows only the end at that point. A return route places its pause at the turnaround before
the return arrow. Event cards name the anchors of given time intervals. Independent travel
sequences retain event order while omitting a shared time scale. Shared tanks show disclosed
levels and a floor outlet, with flow rates and valve times identified separately.

## Scene, transport and views

`src/scene/SceneView.tsx` is the boundary between scene data and the projected artwork. Materials
and foreground objects carry visual meaning for the environment. SVG anchors place actors and
landmarks on measured positions. A route landmark can carry an optional pier, station or sign.
Its illustrated contact post follows the same projected coordinate and live drag preview as
its guide. `src/content/catalogArtwork.ts` assigns the built-in scenes' illustrations by lesson,
participant, landmark and stage identity. Optional artwork is saved with the scene and its shared
copies. The artwork fields leave rates, coordinates and statement verification independent of the
rendered setting. An explicit icon or landmark appearance change replaces the corresponding
catalog artwork. Renaming keeps it. The illustrated participant can change at a compiled stage
transition, as on a yacht trip with a flight back. Measured hulls and trains retain their exact ends.
A rail bridge entrance can locate a timed observation. The linear view marks a stated train-rear
coordinate at its observation time when the displayed trajectory agrees. When both bridge boundaries
are given, their roles define the drawn span and the far end must have a greater coordinate. Other
rail structures use the same projected entry and exit guides and have a separate illustration
when either coordinate is hidden.
The schematic switch keeps the quantities and removes decorative layers.
Work scenes can show equipment or task-specific objects in place of a workshop bench. A fill scene
shows vertical level, and a filtration scene shows the amount cleaned on a horizontal scale.
HTML controls and readings make actions and quantities available through accessibility roles and
keyboard focus. The explicit landmark editor pauses playback and holds the route
projection steady during a drag. Keyboard activation and exact value entry use the same edit
path, preserving the unit and identity of a referenced given. Formula and hidden sources stay
read-only. Each validated action commits one lesson edit to the existing undo path while the
current cursor and notebook remain in place.
Linear route signs keep the stated coordinate or a simple symbol beside the name. For an
undisclosed expression, the sign shows the landmark name and the landmark editor shows the
full stated expression without substituting calculated values.

Circular scenes use one centered track or dial and a shared table below it. A wide
ring viewport places labels in the available side margins, with leaders ending at
the fixed marks and the current riders, with signed speeds next to their names. Narrow or densely marked rings pack their
landmark labels above and below the track and keep participant names and signed speeds
in a separate row. Ground
coordinates wrap on one circular centerline. Actor glyphs occupy equal-width visual
lanes at the measured angle. As travellers approach, their silhouettes gain clearance
across the lanes while staying abreast at an exact encounter. In the schematic view,
participants at the same exact coordinate share one centerline marker bearing their
legend shapes and colors. Their arrows leave that marker in their directions of travel. When all participants meet after departure, the infield
shows their common coordinate. Asphalt and kerbs distinguish a motor circuit from an athletics
track. Complete laps use distance traveled.
The ring marks the positive coordinate direction with a plus sign. Each moving participant
has a curved arrow in its lane, drawn from the sign of its velocity in the displayed frame.
An exact stop clears that arrow. The co-moving view identifies its own origin and omits ground landmarks and lap counts.
At time zero it can identify a rider's departure mark from the authored givens.
This opening label expires as soon as the time cursor moves.
Sampled coordinates display short exact values and small fractions directly. Longer samples
use a decimal approximation with an expandable exact value for touch and keyboard users.
The table reads the supplied frame. The clock labels position from the 12 o'clock mark
with clockwise positive. Its coordinate graph includes full turns and its path graph
measures total rotation from time zero. Formatting does not change simulation or proof inputs.

`src/timeline/Timeline.tsx` owns transport state, range controls and animation time. It
publishes exact time and whether playback is running through the workspace's frame store.
The initial pace and single step use a round decimal interval drawn from the lesson duration.
The ruler and pace use the lesson's display time unit. Short braking questions can use seconds,
and work questions asked in days can use days. Playback, exact events and saved observations
continue to use model minutes.
Buttons and arrow keys on the ruler or graph share the selected step. Explicit pace and step
choices survive a simulation recalculation. Exact event selection and scrubbing use model time.
An active repeat is marked on a separate band aligned with the ruler, with exact endpoints
in its caption. Zoom clips the band at the visible window and caps only true endpoints.
The scene, graph cursor, and active measurements use that frame. During play the scene
keeps stage rates and valve states visible, and a graph or table shows the selected series'
live measurement. Calculated train speeds use distance per second when the scene clock uses seconds.
Fixed table rows and isolated givens stay at their own times. Pausing
restores the other instantaneous readings. `src/timeline/readings.ts` formats live readings
at a precision chosen from the measurement scale and reserves the digit area. Opening the
time readout pauses and focuses the exact seek input. The event picker groups the visible
stage changes by exact time. Its summary follows the cursor, naming a coincidence or the
next group in the playback direction, with the visible boundary group at either end.
The event list identifies stated stage times, simulated stages and landmarks from a solved
question. The timeline groups solver moments by run and exact time. Steps in the numbered solution keep their own scene annotations, including the separation or landmark that the step establishes. Either control can replay an exact moment and extend the timeline beyond the authored end. A givens-only scene omits proof landmarks.

`src/timeline/Views.tsx` draws piecewise lines from the simulation's interval knots. Both
measurement views can seek the timeline and record an observation with its exact current
time and value. The graph labels its cursor above the plotting area with the same selected
minute as the timeline. In a proved co-moving ring frame, the position chart repeats the stationary
participant's level at integer multiples of the circumference. Tapping a visible crossing seeks
the exact linear-segment intersection. Dense ranges show a labeled stride between guides.
The table and paused cursor also show the corresponding wrapped coordinate when it differs.

`src/domain/velocityScene.ts` identifies a velocity ordinate by its units in a linear scene.
Its measurements retain the declared speed vertices and use the interval slope for acceleration.
Distance integrates the magnitude of the velocity in the length unit of the speed numerator,
converting elapsed minutes through the unit registry. The renderer draws the resulting
quadratic pieces, splitting at each sign change. The table and recorded observations query
the same readings. The speed scale replaces route geometry, and the raw graph stages and
observations retain their original document representation. The question editor offers speed
profile matching, distance at a time, average speed over an interval, parameter equations and
custom questions for these scenes. A graph-area solution uses stated vertices and stated or
proved endpoints. It sums the magnitudes of the areas over the requested interval and divides by
elapsed time for average speed. The graph reader shades each interval from its signed velocity
to the time axis. Selecting an interval shows its endpoint speeds, duration and distance and
provides a cue for replay. The table and the shaded figure use the same interval calculations.
Both questions use their existing document representation. Each matched hour
in the speed profile solution cites the relevant segment within that hour or a point where the
graph reaches its overall maximum.

Teachers can enter, edit and remove stated coordinates, train left endpoints,
distances or stock values through `src/observations/ObservationEditor.tsx`.
For an odometer reading or a cumulative-path graph vertex, one uniform leg with an
unknown affine displacement can be traversed in either direction. The solver subtracts
the path on the other known legs from the measured total. A positive remainder gives two
signed displacements, and a zero remainder gives one. It checks every resulting parameter
value against the original readings, relations, domains and stage events. River paths use
velocity relative to the bank. The stored illustration does not select the sign.

`src/observations/equations.ts` feeds supported givens into the solver's affine equations.

The normal graph and table open `src/graphAuthoring/GraphStageEditor.tsx` for the selected
participant. It queries the authored lesson for editable stage spans and links to protected
source rules in scene settings. Labeled touch handles and exact input cells edit the same
local list of vertices. Apply submits one lesson edit to the existing undo stack.
The statement, handout and publication preview render the declared segments, including
their endpoints and units, even when other motion in the scene is undetermined.
The generated condition lists shared vertices once per contiguous run on one axis.
A graph reference can bound that run by the first stage and the stage starting at its
terminal vertex. Inserting a vertex keeps both endpoints linked. A graph reference
without the terminal boundary continues to describe its single authored stage.

`src/app/App.tsx` connects document edits, workspace views, transport, solution and library.
`src/app/Workspace.tsx` publishes exact frame changes to the active scene and measurement view.
On boards, the scene keeps the left column while the problem, measurements, notebook and worked solution share the right column. A phone keeps the scene above the ordinary lesson views. An explicitly expanded tool or scene retains the mounted editor, selected quantity and exact cursor. Wide tables scroll inside their labeled region. Returning from the worked solution restores focus to the action that opened it.
The statement editor and device storage consume document updates. Applying changes in either
the statement editor or scene settings records the preceding lesson and its authored statement
together for one-step undo. Restoring these fields preserves later notebook and variant edits.
`src/notebook/` implements student-authored text, formulas, tables and graphs. Steps can keep a
fixed time or name a stage with its recorded time. The editor checks new bookmarks against the
available timeline. Presentation preserves old times that fall outside a shortened timeline and
explains why replay is unavailable. The editor can restore the most recently deleted step at its
former index with its attachments and all subsequent edits to other steps. The classroom presentation renders the same
steps as reading material with their formulas, tables, graphs and replay buttons. The notebook
offers an all-steps view and a guided view that renders only the selected step. The workspace
holds the current authored step ID for the lesson so scene focus preserves it. Steps without
a frame reference say so in the guided view. Moving between authored steps leaves the current
scene time and experiment in place. Starting a guided presentation selects the first step in
the current authored order. Editors stay mounted
during presentation. Returning from the worked solution hides its answer in
the notebook and restores focus to the notebook entry. Stage edits preserve the old attachment and
offer to update it to the new event time. The bookmark resolves the current participant name
and stage number from their IDs, with the recorded label as a fallback for removed stages. Authored table column names wrap in their editable
fields while the table retains its own horizontal scroll area. Student plots use the shared
exact chart scale. A prediction takes its axes and calibration from the selected measurement and
the visible givens. It stores exact editable points and scale limits in the private notebook.
A drawing gesture updates the document once on release and defers cancellation and undo to the
point editor. Comparison reads the exact knots of a proved scene after an explicit request. Its disclosure
belongs to the notebook session, so editing and classroom presentation share it. The comparison
line is transient and has no effect on the scene, prediction or initial scales. The available plot width determines which numeric labels fit. The plot
keeps all grid lines and the stored coordinates of its points.

Recording a measurement in the graph or table attaches its source view, quantity, participant,
exact time and recorded value to the pupil's notebook step. The private attachment keeps the
unit, reference frame and selected work experiment. Reviewing it opens that view for the same
quantity and compares the recorded value with the current lesson at the original time. Missing
participants and underdetermined scenes keep the recorded value visible. Only an explicitly
given value can be used when the full trajectory is unavailable. The original authored text
and ordinary time or stage bookmarks remain editable independently. Public task snapshots omit
the measurement attachment even when the author includes the step's text.

## Lesson library

`src/library/Library.tsx` owns the single library dialog and its primary navigation. The
taskbook includes ready lessons and teacher publications.
Ready tasks are indexed in the browser by title, statement, environment and curated mathematical
topics. A lesson can appear under several topics. `src/library/search.ts` uses the full localized
statement for search and supplies the cards with excerpts from that same statement. It highlights
the question when the displayed wording ends with the configured question. The card uses the
statement as its excerpt when there is no matching question. Selecting a card shows the full
condition and any figures before installing an editable lesson.
`src/content/catalogDifficulty.ts` assigns each ready task one level based on the reasoning
needed for its stated question. The level name appears on the card and in the preview and filter.
The guide describes the three levels. Text search, mathematical topic, setting and difficulty
can be combined. Search uses localized display text and filter values use stable identifiers.
Saved device and teacher-published versions use their own preview metadata. Teachers' tasks
use the public catalogue on an enabled host. Personal tasks switch between device saves and
the account panel, and the publications section manages the signed-in teacher's links and listings.
Built-in previews project Russian and English wording from the catalog. The catalog projects a
saved field when its identity and text match the canonical field. Linked catalog sentences can
reorder their references, so the match covers the whole authored template. Device opens and
downloads retain the stored lesson. A new public copy uses the wording shown in its review,
including any localized catalog fields and the teacher's authored text.
The result count and filters stay above the scrollable ready list. On short, narrow screens
they scroll with the results so the cards have room to display. On wider screens the preview
opens alongside a compact result column showing the title, topic and difficulty.
The preview statement and figures scroll independently of the open and link actions. On narrow
screens the preview takes the result area. In a phone-width view with enlarged text, the source
tabs are available on the results screen to leave space for the condition and actions. The shortest
phone views also move the section tabs to the results screen while previewing a ready task.
Returning from a preview restores focus to the selected card. The ready list keeps its filters
when reopened in the same workspace session.
Opening a lesson from the library moves focus to its heading after the draft is installed. The account action in
the workbench opens the account panel inside the same library. `src/library/LessonHandout.tsx`
renders a focused, read-only preview for direct built-in, publication and copy URLs.

## Classroom display

A free-form question opens the student notebook from the statement. With existing steps,
the class can open its reading view directly. Both notebook views display the teacher's
wording and resolve live statement references. If an authored condition omits the configured
free-form question, the notebook also displays that question with its source identified.

The workspace presents a proved scene beside the ordered solution when the reading size and
screen width allow. Opening the numbered solution preserves the current frame. Each timed step offers its exact moment, including its work run. An explicit cue can also bring the scene
into view. A declared graph can occupy the same stage as the animated scene. Its projection
reads the authored segments, retains the question or authored condition, and draws the shared
time cursor. Each projected figure maps pointer positions through its own time axis and snaps near
stated vertices and drawn ticks. Arrow keys use the transport's current manual or automatic step.
The time settings retain the independent lesson-wide ruler, zoom, repeat and exact seek for
frames outside a figure's domain. Graph projection and solution presentation are temporary workspace views.

The **Вид** control is available from the workbench and solution reader. Theme and reading size
are independent device choices under `mathplatform.motion.display`. The first paint uses the same
validated choices as the runtime store. A blocked store still allows in-tab changes. Other tabs
on the same origin receive preference updates. Opening lessons and snapshots uses the viewer's
display settings without involving the lesson or account formats.

Reading sizes set root type and control metrics and separate visual label metrics. Scene and graph
renderers reserve label space and choose tick density using the latter. Rendering and pointer
conversion continue to use the same exact coordinates. Light is the initial palette for classroom
projection. `src/app/palette.css` supplies interface and graph tokens. Schematic materials have
individual theme colors for paper, axes, lanes, water and waterline. The course, coordinate guides
and tank boundary use opaque strokes. Schematic actors match the legend silhouettes, and flow
arrows have an opaque field over the water texture. Illustrations retain local daylight ink. `src/scene/seriesColor.ts`
adjusts the rendered color range while retaining the authored actor color.

## Interface language

The browser entry point resolves the interface language before importing the workbench, including
its built-in catalog and static labels. A valid `lang=ru` or `lang=en` query takes precedence,
followed by an explicit Motion preference in local or session storage. The HTML head uses the
same explicit choice to set the page title and `lang` before the entry point loads. Any Russian browser
language selects Russian. For other browsers the last successful country lookup supplies an
immediate choice. A shared-host build then refreshes that result after page load for the next
visit. On a first visit the browser waits up to 1.5 seconds for `/api/locale`. A country code
from any of the fifteen former Soviet republics selects Russian. Other countries select English.
An unavailable country result falls back to English and leaves the detection cache untouched.
Standalone and offline sessions skip the request.

`src/i18n/messages.ts` selects each interface message and interpolates its numbered arguments.
**View → Language** stores the explicit choice separately from automatic detection, including when
the selected language is already displayed. A language change reopens the page to rebuild the
catalog and generated explanations. A blocked preference store uses the URL. Before reloading,
the workbench checks pending edits and compares the visible draft with device storage
without accepting writes from another tab as its editing baseline. A tab-local guest handoff also
covers a write between this check and the reload. If the shared draft changed, the guest workbench
restores the visible draft through conflict recovery. An account draft that already differs requires
a separate save before switching. A pending handoff for an unchanged account draft lives under the
verified account generation. After reload it becomes a device copy only if the shared draft changed.
Shared sign-out removes the staged account copy along with the other local account lessons. Device
language applies to the HTML language and page title. Authored lesson text, participant names, notebook
entries and document formats retain their stored values.
A catalog trial can have a translated caption in the scene and editor. Selecting an existing
trial uses its stored group identifier. Typing a trial name stores the entered name directly.

## Device storage

`src/library/storage.ts` validates versioned documents at the storage boundary. The draft and
named snapshots have app-specific keys under `mathplatform.motion.`. Writes keep existing
snapshots and detect a draft changed by another tab. The library previews a saved or built-in
lesson before the teacher chooses to open it. The `lesson` URL selector opens the original
catalog statement in a handout and works with device storage alone. Ambiguous selectors show one
unavailable-link notice. A built-in link contains only the catalog ID.
Opening a lesson from a library or a direct link, or applying a new lesson, uses the same device
replacement operation. It preserves the preceding authored draft as a named device copy, reusing
an equivalent copy if one already exists. The current workspace changes after the replacement
draft is saved. Version 2 documents include structured notebook steps and optional plain authored
wording. Version 3 requires typed statement nodes. The reader upgrades version 1 text steps on
load. Version 4 carries event facts or typed references to them. Version 5 carries graph givens,
independent work comparisons, their typed references, or notebook bookmarks scoped to a work run.
Version 6 is required when an authored graph reference stores both the starting stage and
the first stage after the graph group. Private version 7 carries a saved set of problem variants. Version 8 carries average-speed questions, stock targets with an explicitly selected answer unit, and the neutral route marker glyph for mixed-mode journeys. Version 9 preserves independent accumulation,
participant-specific river currents, named route trials, repeated road routes, whole-number
domains, named equality premises and coordinate-only encounter answers. `src/domain/lessonFeatures.ts` identifies this
model for both the private writer and public snapshot projection.
Private writers choose the earliest compatible version, including when a reference or bookmark
survives removal of its target. Playback and automatic solution disclosure are kept in memory.
An automatic road or river encounter can describe the route in departure order, using the
stated positions, onset times and velocities. The direction of river travel comes from velocity
relative to the bank. A heading against the current can still result in downstream travel.
Independent trials, hidden data and unsupported stage sequences keep their precise general
description. Linked statements can select a grammatical form for an actor or landmark name,
or an opening clause for a stage trigger. Rendering uses the original typed field at every
reading. A teacher's own names retain their spelling and case. These node forms require
private document version 11 and public snapshot version 8.
Daily work and flow use a scene rate period of one day. The simulation clock and event times
remain in minutes. Authoring and playback convert daily time fields at the boundary, using
1 day = 1,440 minutes. Daily rates, completion measurements and answers can use their own units.
Private version 14 and public version 11 carry the new period and work time units. A common card
instruction or a day-based private pupil prediction also requires private version 14.

Finite shared work uses private document version 13 and public snapshot version 10.
Hourly speed-profile matching uses private document version 12 and public snapshot version 9. The solver checks the declared graph segments and matches four distinct descriptions to the second through fifth hours.


Private version 10 carries a pupil prediction's source and calibrated axes, or a structured
observation anchor. Public projection excludes prediction steps and keeps
only the authored text of structured observations.

A failed write to the guest draft keeps the latest edits in memory and offers a file download
and a retry. Retrying saves the current document through the same conflict checks as ordinary
editing. While the draft is at risk, navigation away from the page requests a browser warning.

If another tab has saved a different device draft, subsequent edits stay in the current tab's
session storage and survive its reload. The conflict stays visible while the teacher works.
Saving a device copy adds an independent named lesson, reusing an equivalent version on retry.
Downloading uses the current tab's editable document. After either action, the teacher can
open the shared device draft without overwriting it. When tab storage cannot keep the latest
edits, the page requests a native unload confirmation until a named copy is saved or the
teacher explicitly opens the shared draft. Account workspaces use their own persistence.

When Motion cannot read or compile the browser draft, the workspace opens the first ready
lesson and offers a download of the untouched text. Continuing saves that text under a separate
device backup key before replacing the active draft with the open lesson. Recovery checks that
the draft still matches the original, using a cross-tab lock where supported. Ordinary saves
leave an unreadable draft in place. A failed write leaves the original active, and a retry reuses an
existing exact backup. The library offers downloads of these backups under
**Мои задачи → На устройстве**. Valid JSON downloads as a raw JSON document and malformed text
as a text file. A compatible Motion version can read a raw lesson document through the usual
file import.

### Saved problem variants

`src/variants/model.ts` owns the retained variant numbers, their origin, excluded
rows, print settings, the common card instruction and card order. The instruction is
teacher-authored text. It appears on student cards and participates in print pagination.
The model identifies the authored scene, givens, question and condition by serializing their
current structure deterministically. Editing the card instruction preserves the mathematical
basis and answer key. Editing the private
illustration for an unknown, notebook, playback horizon or version title keeps the basis.
A mismatched basis keeps the saved set available as stale until the teacher rebuilds it.
The basis records an explicit choice to prepare cards from the generated scene condition.
Opening a row from that set uses the generated condition in the new lesson. The source lesson
keeps its authored condition. When the catalog wording becomes available for a scene-based set,
the workbench retains the cards and their settings if every saved row passes the wording check.
A set with incompatible rows remains usable and offers an explicit rebuild with the lesson wording.

The device, file and account boundaries use the same decoder. Saved rows carry changed
numerical sources. The statement, illustration and answer key come from a fresh check
against the current lesson and each row's changes. Repeated cards keep the number of their corresponding key
entry. Opening a checked variant creates an independent lesson with an empty notebook.
Public snapshots project the original lesson and explicitly selected notes.

## Personal lesson files

`src/library/lessonFile.ts` wraps a full editable lesson document in a UTF-8 JSON
`motion-lesson-file` envelope at version 1. The file keeps the authored title, literal and linked
givens with their original units, trial values, scene stages, statement nodes, notebook
entries with their bookmarks, and any saved variant set. The normal lesson decoder also
accepts earlier Motion documents.
Browser display preferences and transport state live separately on each device. The file
envelope stays at version 1, while the enclosed lesson uses the same private version as other
storage.

Saving a lesson offers a download of the current work. Personal library previews can download a
previously saved version. **Мои задачи → На устройстве** previews a selected file and adds it as
an independent saved version after confirmation. The file reader bounds the input to 4 MiB and
validates the document and scene before presenting it. An equivalent saved version is reused.
Installation writes only a named lesson record under a cross-tab lock where supported. The current
draft stays in place through preview, cancellation, installation, and a failed write. The import
and download run in the browser without an account or connection once Motion is loaded.

## Private account library

`src/cloud/CloudLibrary.tsx` discovers storage and account capabilities independently.
The workspace and library share the latest verified session. The library revalidates the session
before showing private records. Each private request names the account the tab expects.
Opening a verified account record puts its editor draft, automatic archives and device copies in
a browser workspace scoped to that account. The guest draft and legacy unclassified files use
the original device keys. Account-local documents become visible after session verification.
A shared-device sign-out invalidates the old workspace generation before deleting its keys.
Storage events also close the old editor and private cache in other open tabs. A personal-device
sign-out keeps that workspace for the next verified session. Browser history restoration
rechecks the account before showing a cached private view.

`src/cloud/AccountAccess.tsx` owns the account form transitions. It confirms authentication with
the shared account service before returning to the intended account area.
`src/cloud/accountLink.ts` removes callback fragments at entry. The live form holds the token
only until it has been consumed or discarded. The tab can keep a short-lived destination
and pending version name for a sign-in round trip. The save entry opens a workspace account
panel and returns to the save review with the original name and destination. Only confirmation
in the save dialog writes the lesson to the verified account.

Explicit writes preserve the current document's authored wording and notebook. A conflict
keeps the attempted document available to save as its own lesson or local copy. These pending
operations are scoped to the account in the active tab.

`server/index.ts` mounts Motion routes in the shared Fastify host. The host owns session
verification. Motion validates document payloads with the same decoder as device storage,
keeps the per-account draft and named lessons under separate keys in the `motion` PostgreSQL
schema, and uses conditional revisions for writes and deletes. Duplicate writes can be retried
with the original document and revision. See the [API contract](api.md) and the
[private library guide](account-library.md).

## Usage analytics

The hosted client sends fixed usage events to the shared host's analytics service using a
Motion-specific browser token kept in local storage. Visits and edit activity are sampled per
page and UTC day. Opening a successful automatic walkthrough, starting playback and creating a
share link count on confirmed actions. The shared Stereometry operator dashboard reports totals
and distinct browsers for both subjects. See the [shared endpoint](api.md#usage-analytics).

## Publication snapshots

`src/sharing/snapshot.ts` projects the device document into a versioned public snapshot.
The projection keeps lesson content and optional authored notes, drops playback anchors and the
device lesson ID, and uses explicit public illustration values for hidden parameters. The
server validates the same public shape independently. Snapshot version 1 carries optional plain
wording. Version 2 carries typed statement nodes and opens as a version 3 document. Version 3
carries event facts or typed references to them and opens as a version 4 document. Snapshot
version 4 carries graph givens, independent work comparisons, or their typed references and
opens as a version 5 document. Snapshot version 5 covers grouped authored graph references and
optional route artwork. Public version 6 carries average-speed questions, explicit stock-target answer units, and the neutral route marker glyph. Public version 7 preserves the extended teaching features of private version 9.
A recipient's private document uses the version required by its content.
Public version selection uses the projected notebook, whose entries carry no work-run playback
anchors. Earlier snapshots retain their shape and original
tokens.
`src/sharing/PublishPreview.tsx` displays
the snapshot before the teacher creates a link or publication. It resolves the scene from the
sanitized snapshot using the same premises as the recipient workspace. The author can open
the public trial separately. In the river trial the scene expands the same panel for
through-water speed, current and shore speed. The author confirmation lists only the explicit
substitutions from the sanitized snapshot. The workspace diagnostic flags illustrated movement
that disagrees with a given.

`src/taskbook/` browses the public catalogue, previews snapshots, and manages the current
account's links and listings. Opening a direct link or selecting a task card leaves the
device draft in place. Accepting a copy saves the previous draft to the device library.
The imported document starts with a fresh ID. Publication edits and removal never rewrite
that document.

The server stores immutable snapshots under the `motion` schema. Link revocation and listing
removal change how people discover the saved snapshot. Publication removal leaves its direct
lookup available. The public read routes return only the public record. Owner mutations use
the shared session, account scope and origin check.

## Verification

`npm run check` covers type checking, frontend and Fastify/PostgreSQL tests, the build and
Playwright scenarios. The browser
suite checks the chase against independent arithmetic. At 60 minutes the riders are at 12 and
9 km when M is 6 km. Changing M to 9 km moves the second start from minute 30 to minute 45
and its position at minute 60 to 4.5 km. The meeting moves from minute 90 and 18 km to
minute 135 and 27 km. It also checks that six hours of joint work yield a solo time of 10
hours under the original equality and 15 hours when the two workers complete only 7/10 of the
order in those six hours.

Run `npm run test:server` for Fastify and PostgreSQL checks. Set `MOTION_E2E_CLOUD=1` when
running browser checks to enable a local browser fixture with the real Motion routes and an
embedded PostgreSQL database. The fixture supplies the shared account identity. Set
`MOTION_E2E_PORT` when a classroom preview already uses port 4174.

For a local profile of the production build, run `npm run build` and start `npm run preview`.
Use a separate terminal for the profile tests.

```sh
mkdir -p /tmp/motion-qa
MOTION_PROFILE=1 MOTION_QA_DIR=/tmp/motion-qa npm run test:e2e -- playback-performance.spec.ts --workers 1
```

The profile plays a road scene with eight actors, twenty landmarks and the graph open. It samples
browser animation-frame intervals for at least 30 seconds after a two-second warm-up. The touch
sample measures the browser pointer timestamp through the next paint opportunity after a tap
switches illustration mode. The reports describe the browser and viewport. Measurements on a
physical whiteboard require its actual display and input hardware.

### Separate accumulation experiments

An optional `Scene.independentStocks` gives each actor its own quantity on a common elapsed-time axis.
For a tank experiment each inlet starts with an empty vessel, opens at time zero, and closes upon
delivering its specified volume. The terminal distance trigger owns the measured capacity. The scene
extent is the sum of the capacities. Each actor's position is its own vessel's water content. The
plate, graph, table and observations use these per-actor quantities. An aggregate stock target or
stock observation belongs to a shared tank. Separate trials can be compared using exact expressions
such as `V₁/q₁ − V₂/q₂ = Δt` with both rates positive. Simultaneous pumping into one tank continues
to use the summed stock and its existing capacity bounds. Private document 9 and public snapshot 7
preserve this distinction and the coordinate-only result of an encounter question.

## Offline application releases

The production entry registers `/motion/sw.js` with scope `/motion/`. The Vite
plugin in `scripts/offlineRelease.ts` emits a SHA-256 integrity manifest for the
entry documents and every runtime file under `assets/`, including the separate
variant calculation worker. The generated worker pins that manifest by digest.
Its install transaction fetches the plain public files without credentials and
commits them together to a scope- and release-specific Cache Storage cache.
An interrupted or mixed deployment leaves the previous installed release available.

On a controlled navigation the active worker selects a complete release from Cache
Storage and injects a startup monitor into its entry document. A waiting worker publishes
its build only after the complete install succeeds, so the active worker can serve it
before the browser activates it. The monitor gives the window's update check up to
1.5 seconds before mounting the app. If a newer build becomes available in that interval,
the monitor replaces the startup navigation with that build. A slower check can finish
in the background for the next opening.

The app confirms its first React commit. If a startup script fails or no confirmation
arrives within eight seconds, the monitor makes one recovery navigation to a previous
complete build, preferring a confirmed startup. The worker defers automatic retries
of the failed build for five minutes. The original lesson, account, copy or task address
is restored before app code runs. Browser storage owns drafts and device saves, and
one-time account returns are consumed after the app mounts.

Open documents keep their running code and obtain any remaining assets by immutable URL.
The browser activates a waiting worker after the controlled tabs close. Cleanup then
retains a previous complete build for recovery. The initial upgrade from the original
cache-only worker takes over without waiting and keeps the old tabs' assets.
The worker only stores public build
files and release bookkeeping. Private API requests and unrelated paths go to the network.
