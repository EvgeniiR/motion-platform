interface PracticeWording {
  title?: string
  statementTemplate?: string
}

function problem(statementTemplate: string, title?: string): PracticeWording {
  return {title, statementTemplate}
}

function timedDrive(start: string) {
  return `${start} It spends {minutes0} at {speeds0} and then stops for {stopMinutes}. After the stop it drives for {minutes1} at {speeds1} and for the final {minutes2} at {speeds2}. {question}`
}

function measuredDrive(start: string) {
  return `${start} It covers the first {distances0} at {speeds0} and then stops for {stopMinutes}. After the stop it drives {distances1} at {speeds1} and the final {distances2} at {speeds2}. {question}`
}

const distanceShares = 'It covers {fractions0} of the total distance at {speeds0}, the next {fractions1} at {speeds1}, and the final {fractions2} at {speeds2}. {question}'

function catchUp(travellers: string, origin: string, first: string, second: string) {
  return `${travellers} left ${origin} and followed the same straight road in the same direction at constant speeds. ${first} travelled at {firstSpeed}. ${second} left {delayMinutes} later and caught up with the first {catchAfterMinutes} after setting off. {question}`
}

function delayedMeeting(start: string, traveller: string) {
  return `${start} Their starting points were {distance} apart, and both travelled at constant speeds. The second ${traveller} left {delayMinutes} later at {secondSpeed}. They met {meetAfterMinutes} after the second ${traveller} set off. {question}`
}

const travelTimeGap = ' Both travel at constant speeds. One travels {speedDifference} faster than the other and takes {timeDifferenceHours} less time. {question}'

function recoverDelay(traveller: string, origin: string, destination: string) {
  return `${traveller} was due to cover the remaining {remainingDistance} from ${origin} to ${destination} without stopping, at {usualSpeed}. It left {delayMinutes} late but travelled at a constant speed without stopping and arrived on time. {question}`
}

function equalArrival(travellers: string, destination: string) {
  return `${travellers} set off together from the same point along a straight route and arrived at ${destination} at the same time. The first travelled at a constant speed. The second covered the first {firstSegmentDistance} at {firstSegmentSpeed} and the remaining {secondSegmentDistance} at a speed {secondSpeedAdvantage} higher than the first traveller’s speed. {question}`
}

function trainPassage(path: string, section: string) {
  return `A train travels at a constant speed of {speed} ${path} ${section} that is {lengthObstruction} long. From the moment the front of the train reaches the near end to the moment the rear clears the far end, {seconds} elapse. {question}`
}

function twoRailSections(first: string, second: string) {
  return `A train travels at the same constant speed along two sections of railway. It takes {firstSeconds} to pass ${first}, which is {firstObstruction} long, and {secondSeconds} to pass ${second}, which is {secondObstruction} long. Each time is measured from when the front of the train reaches the start of the section until the rear clears the end. {question}`
}

const trainSpeeds = ' They travel at constant speeds of {firstSpeed} and {secondSpeed}, respectively. The second train is {secondLength} long.'
const trainMeetingTime = ' From the moment the fronts of the trains meet until their rears pass each other, {seconds} elapse. {question}'
const trainPassingTime = ' From the moment the front of the first train reaches the rear of the second until the rear of the first clears the front of the second, {seconds} elapse. {question}'

function riverLegTimes(boat: string) {
  return `The distance along the river between two docks is {distance}. ${boat} covers that distance in {downstreamMinutes} downstream and {upstreamMinutes} upstream. The boat has the same still-water speed in both directions, and the current flows at a constant speed. {question}`
}

function riverTimeDifference(boat: string) {
  return `Two docks on a river are {distance} apart. ${boat} travels between them and back at a constant still-water speed of {boatSpeed}. The current flows at a constant speed. The upstream leg takes {timeDifferenceMinutes} longer than the downstream leg. {question}`
}

function riverReturn(boat: string, dock = 'the downstream dock') {
  return `The distance along the river between two docks is {distance}. ${boat} leaves the upstream dock, stops at ${dock} for {stopMinutes}, and returns to the upstream dock {elapsedMinutes} after setting off. The current flows at a constant speed of {current}. The boat keeps the same still-water speed in both directions. {question}`
}

function driftAndReturn(float: string, boat: string, marker: string) {
  return `${float} is released at the upstream dock and drifts with the current at {current}. After {delayMinutes}, ${boat} leaves the same dock. It reaches the downstream dock, {distance} away, and turns back immediately. By the time it returns, the ${marker} has drifted {raftDistance}. The boat maintains a constant still-water speed. {question}`
}

function riverMeeting(boats: string) {
  return `${boats} set off towards each other at the same time from docks that are {distance} apart along a river. Their still-water speeds are {boatSpeed} for the boat going downstream and {upstreamBoatSpeed} for the one going upstream. The current flows at a constant speed of {current}. {question}`
}

function loopOpposite(participants: string, track: string) {
  return `${participants} start at the same time from the same point on ${track}. Each lap is {lapLength}. They travel in opposite directions at constant speeds of {firstSpeed} and {secondSpeed}, respectively. {question}`
}

function loopPursuit(participants: string, track: string) {
  return `${participants} start at the same time on ${track}. Each lap is {lapLength}. They travel in the same direction at constant speeds. The first travels at {firstSpeed}, and the second at {secondSpeed}. At the start, the second is {gap} ahead of the first along the track in their direction of travel. {question}`
}

function loopOvertakes(participants: string, track: string, role: string) {
  return `${participants} train on ${track}, which is {lapLength} long. The second ${role} starts from the same point {delayMinutes} after the first, who has yet to complete a lap. Both travel in the same direction at constant speeds. The first overtake occurs {firstOvertakeMinutes} after the second starts. The second overtake occurs {nextOvertakeMinutes} later. {question}`
}

const workTogether = ' They start together and keep working at the same rates until the job is finished. {question}'
const twoSoloTimes = ' On their own, the first would need {soloHours0} to finish the job and the second would need {soloHours1}.' + workTogether
const threeSoloTimes = ' On their own, they could finish the job in {soloHours0}, {soloHours1}, and {soloHours2}, respectively.' + workTogether
const workComparison = ' {setup} {fact-togetherHours} {fact-timeDifferenceHours} {question}'

function staggeredWork(job: string) {
  return `${job} The batch contains {target}. The first worker starts alone at a rate of {firstRate}. The second joins {delayHours} later and works at {secondRate}. From then on they both work at their own constant rates until the batch is finished. {question}`
}

function compareOrders(job: string, role: string) {
  return `${job} The first order contains {firstVolume}, and the second contains {secondVolume}. The first ${role} works at a rate {rateDifference} higher than the second. The second order takes {timeDifferenceHours} longer than the first. {question}`
}

function fillTank(tank: string) {
  return `${tank} holds up to {capacity} and initially contains {initialStock} of water. The inlet and drain are opened at the same time. Water flows in at {inlet} and drains out at {outlet}. After {closeMinutes}, the drain is closed and water continues to flow in at the same rate. {question}`
}

function pairTimes(start: string, job: string, role: string) {
  return `${start} Working in pairs, ${role} 1 and 2 take {firstSecondHours} to complete ${job}, 1 and 3 take {firstThirdHours}, and 2 and 3 take {secondThirdHours}. Each works at a constant rate, and their rates add when they work together. Take ${job} as one unit of work. Now all three start at the same time and work together. {question}`
}

/** Editorial display wording. The original English templates remain available for saved variant checks. */
export const practiceEnglishEdits: Readonly<Partial<Record<string, PracticeWording>>> = {
  'ege-road-average-time-01': problem('A mobile library covers its book fair route without stopping. For {fractions0} of the total time, it travels at {speeds0}. For the remaining {fractions1} of the time, it travels at {speeds1}. {question}', 'The mobile library’s route'),
  'ege-road-average-time-02': problem('A minibus travels from the station to the observatory. It drives for {minutes0} at {speeds0}, stops for {stopMinutes}, and then drives for another {minutes1} at {speeds1}. {question}', 'The road to the observatory'),
  'ege-road-average-time-03': problem(timedDrive('An electric van delivers mail from the sorting centre to the post office.')),
  'ege-road-average-time-04': problem(timedDrive('A service vehicle drives from the hangar to the training ground.')),
  'ege-road-average-time-05': problem('A cyclist rides from the base to the outdoor stage. The cyclist rides for {minutes0} at {speeds0}, stops for {stopMinutes}, then rides for {minutes1} at {speeds1} and for the final {minutes2} at {speeds2}. {question}', 'A bike ride to the outdoor stage'),
  'ege-road-average-distance-01': problem('A shuttle bus covers the first {distances0} between two museums at {speeds0} and the next {distances1} at {speeds1}. The bus does not stop. {question}'),
  'ege-road-average-distance-02': problem('A tour bus drives to the quarry without stopping. ' + distanceShares),
  'ege-road-average-distance-03': problem(measuredDrive('An off-road vehicle follows a route through a test site.')),
  'ege-road-average-distance-04': problem(measuredDrive('A maintenance van drives to the pumping station.')),
  'ege-road-average-distance-05': problem('A minibus drives to the bay without stopping. ' + distanceShares, 'The road to the bay'),
  'ege-road-delayed-catch-01': problem('A cyclist set off from the waterfront along a straight road at a constant speed of {firstSpeed}. After {delayMinutes}, an electric scooter rider set off from the same point in the same direction and travelled at a constant speed of {secondSpeed}. {question}', 'A cyclist and a scooter rider'),
  'ege-road-delayed-catch-02': problem(catchUp('Two couriers', 'the sorting centre', 'The first courier', 'The second courier')),
  'ege-road-delayed-catch-03': problem(catchUp('Two buses', 'the same depot', 'The first bus', 'The second bus'), 'Two buses from one depot'),
  'ege-road-delayed-catch-04': problem(catchUp('Two patrols', 'the same checkpoint', 'The first patrol', 'The second patrol'), 'Two patrols on the same road'),
  'ege-road-delayed-catch-05': problem(catchUp('Two cyclists', 'the entrance to a forest track', 'The first cyclist', 'The second cyclist'), 'Cyclists on a forest track'),
  'ege-road-opposite-delay-01': problem('Two tourists cycled towards each other from opposite ends of a route that was {distance} long. The first travelled at a constant speed of {firstSpeed}. The second started {delayMinutes} later and travelled at a constant speed of {secondSpeed}. {question}', 'Two tourists on a cycle route'),
  'ege-road-opposite-delay-02': problem(delayedMeeting('Two technicians set out towards each other from opposite ends of a straight road.', 'technician'), 'Technicians travelling towards each other'),
  'ege-road-opposite-delay-03': problem(delayedMeeting('Two groups of cyclists set out towards each other from opposite ends of a cycle path.', 'group')),
  'ege-road-opposite-delay-04': problem(delayedMeeting('Two buses set out from different depots and travel towards each other on a straight road.', 'bus'), 'Two buses from different depots'),
  'ege-road-opposite-delay-05': problem(delayedMeeting('Two snowmobiles set out towards each other from two bases.', 'snowmobile'), 'Snowmobiles between two bases'),
  'ege-road-time-gap-01': problem('Two cyclists ride the same timed section of a cycling marathon. The section is {distance} long.' + travelTimeGap, 'A timed section of a cycling marathon'),
  'ege-road-time-gap-02': problem('Two off-road vehicles drive along the same road over a mountain pass. The road is {distance} long.' + travelTimeGap, 'The road over the mountain pass'),
  'ege-road-time-gap-03': problem('Two electric vans drive the same test route, which is {distance} long.' + travelTimeGap),
  'ege-road-time-gap-04': problem('On the way to a festival, two buses drive the same stretch of a bypass, which is {distance} long.' + travelTimeGap, 'Buses on the way to a festival'),
  'ege-road-time-gap-05': problem('Two cyclists complete the same race course, which is {distance} long.' + travelTimeGap, 'Two race times'),
  'ege-road-recover-delay-01': problem(recoverDelay('A shuttle bus', 'the resort', 'the train station'), 'A shuttle to the train station'),
  'ege-road-recover-delay-02': problem(recoverDelay('A film equipment van', 'the warehouse', 'the set')),
  'ege-road-recover-delay-03': problem(recoverDelay('A maintenance vehicle', 'the workshop', 'the end of the route')),
  'ege-road-recover-delay-04': problem(recoverDelay('A snow groomer', 'the lower station', 'the upper station'), 'A late start for the snow groomer'),
  'ege-road-recover-delay-05': problem('A racing cyclist is due to ride the final {remainingDistance} from a checkpoint to the finish without stopping at {usualSpeed}. The cyclist leaves the checkpoint {delayMinutes} late but rides without stopping at a constant speed and finishes on schedule. {question}', 'A cyclist makes up for a late start'),
  'ege-road-equal-arrival-01': problem(equalArrival('Two cars', 'the end of a test track'), 'On the test track'),
  'ege-road-equal-arrival-02': problem(equalArrival('Two vans', 'the port gates'), 'Vans at the port gates'),
  'ege-road-equal-arrival-03': problem(equalArrival('Two cyclists', 'the city dock'), 'Cyclists on the waterfront'),
  'ege-road-equal-arrival-04': problem(equalArrival('Two buses', 'the second terminal'), 'Buses between terminals'),
  'ege-road-equal-arrival-05': problem(equalArrival('Two racers', 'the finish line in a nature reserve'), 'Race through the nature reserve'),
  'ege-rail-passage-01': problem('A train passes a signal post at a constant speed of {speed}. The time from when the front reaches the post until the rear passes it is {seconds}. {question}', 'A train passing a signal post'),
  'ege-rail-passage-02': problem(trainPassage('across', 'a viaduct'), 'A train on a viaduct'),
  'ege-rail-passage-03': problem(trainPassage('through', 'a protective railway shelter'), 'A train through a railway shelter'),
  'ege-rail-passage-04': problem(trainPassage('past', 'a freight platform'), 'A train passing a freight platform'),
  'ege-rail-passage-05': problem('A night train travelling at a constant speed of {speed} passes through a tunnel that is {lengthObstruction} long. From the moment the front enters the tunnel to the moment the rear clears the far end, {seconds} elapse. {question}', 'A night train through a tunnel'),
  'ege-rail-two-crossings-01': problem(twoRailSections('the first overpass', 'the second overpass'), 'A train crossing two overpasses'),
  'ege-rail-two-crossings-02': problem(twoRailSections('the shorter tunnel', 'the longer tunnel')),
  'ege-rail-two-crossings-03': problem(twoRailSections('the first measurement zone', 'the second measurement zone'), 'Two measurement zones'),
  'ege-rail-two-crossings-04': problem(twoRailSections('the lower railway shelter', 'the upper railway shelter'), 'A train through two railway shelters'),
  'ege-rail-two-crossings-05': problem(twoRailSections('the first platform', 'the second platform'), 'Two platforms on the night route'),
  'ege-rail-train-crossing-01': problem('A sightseeing train and a service train travel towards each other on parallel tracks.' + trainSpeeds + trainMeetingTime, 'A sightseeing train and a service train'),
  'ege-rail-train-crossing-02': problem('An express train overtakes a mail train travelling in the same direction on a parallel track.' + trainSpeeds + trainPassingTime),
  'ege-rail-train-crossing-03': problem('A commuter train and a freight train travel towards each other on parallel tracks.' + trainSpeeds + trainMeetingTime, 'A commuter train and a freight train'),
  'ege-rail-train-crossing-04': problem('A container train overtakes a freight train travelling in the same direction on a parallel track.' + trainSpeeds + trainPassingTime, 'One freight train overtakes another'),
  'ege-rail-train-crossing-05': problem('A passenger train and a freight train travel towards each other on parallel tracks.' + trainSpeeds + trainMeetingTime, 'A passenger train and a freight train'),
  'ege-river-leg-times-01': problem(riverLegTimes('A crew boat'), 'A crew boat’s river trip'),
  'ege-river-leg-times-02': problem(riverLegTimes('A survey boat')),
  'ege-river-leg-times-03': problem(riverLegTimes('A service boat'), 'A trip to the river monitoring station'),
  'ege-river-leg-times-04': problem(riverLegTimes('A motor barge'), 'A motor barge on the river'),
  'ege-river-leg-times-05': problem(riverLegTimes('A patrol boat')),
  'ege-river-time-difference-01': problem(riverTimeDifference('A motorised pontoon boat')),
  'ege-river-time-difference-02': problem(riverTimeDifference('A sightseeing boat'), 'A sightseeing boat’s round trip'),
  'ege-river-time-difference-03': problem(riverTimeDifference('A ranger boat'), 'Rangers on the river'),
  'ege-river-time-difference-04': problem(riverTimeDifference('A service boat')),
  'ege-river-time-difference-05': problem(riverTimeDifference('A rescue boat'), 'A rescue boat’s round trip'),
  'ege-river-return-dwell-01': problem(riverReturn('A passenger boat', 'the downstream dock by the island'), 'A stop at the island'),
  'ege-river-return-dwell-02': problem(riverReturn('A motorboat delivering first-aid kits')),
  'ege-river-return-dwell-03': problem(riverReturn('A rescue boat'), 'A rescue boat at the fishing camp'),
  'ege-river-return-dwell-04': problem(riverReturn('A motorboat')),
  'ege-river-return-dwell-05': problem(riverReturn('A service ship'), 'A service ship’s trip to the lighthouse'),
  'ege-river-raft-return-01': problem(driftAndReturn('A measuring float', 'a motorboat', 'float')),
  'ege-river-raft-return-02': problem(driftAndReturn('A buoy', 'a patrol boat', 'buoy'), 'A patrol boat and a drifting buoy'),
  'ege-river-raft-return-03': problem(driftAndReturn('A floating beacon', 'a service boat', 'beacon'), 'A floating beacon for the survey team'),
  'ege-river-raft-return-04': problem(driftAndReturn('A research buoy', 'a motorboat', 'buoy'), 'A drifting research buoy'),
  'ege-river-raft-return-05': problem(driftAndReturn('A radio-tagged float', 'a rescue boat', 'float'), 'A radio-tagged float'),
  'ege-river-opposite-01': problem(riverMeeting('Two motorboats')),
  'ege-river-opposite-02': problem(riverMeeting('Two boats on duty'), 'Two boats on duty'),
  'ege-river-opposite-03': problem(riverMeeting('Two mail boats'), 'Two mail boats meet'),
  'ege-river-opposite-04': problem(riverMeeting('Two survey boats')),
  'ege-river-opposite-05': problem(riverMeeting('Two inspection boats'), 'Two inspection boats meet'),
  'ege-ring-opposite-01': problem(loopOpposite('Two runners', 'a circular track at an arena'), 'Two runners on an arena track'),
  'ege-ring-opposite-02': problem(loopOpposite('Two speed skaters', 'a circular track at an ice rink'), 'Two speed skaters on a track'),
  'ege-ring-opposite-03': problem(loopOpposite('Two runners', 'a circular path in a city garden'), 'Runners going in opposite directions'),
  'ege-ring-opposite-04': problem(loopOpposite('Two runners', 'a circular path in a park')),
  'ege-ring-opposite-05': problem(loopOpposite('Two inline skaters', 'a circular skating track')),
  'ege-ring-pursuit-01': problem(loopPursuit('Two runners', 'a stadium track'), 'Overtaking on a stadium track'),
  'ege-ring-pursuit-02': problem(loopPursuit('Two inline skaters', 'a circular path near a fountain')),
  'ege-ring-pursuit-03': problem(loopPursuit('Two cyclists', 'a velodrome track'), 'Overtakes at the velodrome'),
  'ege-ring-pursuit-04': problem(loopPursuit('Two runners', 'a circular path around a pond')),
  'ege-ring-pursuit-05': problem(loopPursuit('Two speed skaters', 'a circular track at an ice rink'), 'Overtakes at the ice rink'),
  'ege-ring-observed-overtakes-01': problem(loopOvertakes('Two inline skaters', 'a closed track', 'skater'), 'Two overtakes on a skating track'),
  'ege-ring-observed-overtakes-02': problem(loopOvertakes('Two cyclists', 'a velodrome track', 'cyclist'), 'A late start at the velodrome'),
  'ege-ring-observed-overtakes-03': problem(loopOvertakes('Two runners', 'a circular path in a park', 'runner'), 'Two overtakes on a park path'),
  'ege-ring-observed-overtakes-04': problem(loopOvertakes('Two speed skaters', 'an oval ice track', 'skater'), 'Two overtakes on the ice'),
  'ege-ring-observed-overtakes-05': problem(loopOvertakes('Two runners', 'a circular track at a sports ground', 'runner'), 'Two runners on a circular track'),
  'ege-work-solo-to-together-01': problem('Two volunteers are clearing leaves from a public square.' + twoSoloTimes),
  'ege-work-solo-to-together-02': problem('Three exhibition designers need to mark out the positions of all the exhibits.' + threeSoloTimes, 'Marking out the exhibition hall'),
  'ege-work-solo-to-together-03': problem('Three technicians need to inspect every greenhouse in a complex.' + threeSoloTimes),
  'ege-work-solo-to-together-04': problem('Three bookbinders need to assemble a full print run of booklets.' + threeSoloTimes),
  'ege-work-solo-to-together-05': problem('Two archivists need to digitise a collection of documents.' + twoSoloTimes, 'Digitising archive documents'),
  'ege-work-together-difference-01': problem('Two crews have been asked to pack a set of display stands.' + workComparison),
  'ege-work-together-difference-02': problem('Two craftspeople have been asked to put together a kit for a fair.' + workComparison, 'A kit for the fair'),
  'ege-work-together-difference-03': problem('Two crews have been asked to check the storage bays in a warehouse.' + workComparison),
  'ege-work-together-difference-04': problem('Two crews have been asked to repair a fence.' + workComparison),
  'ege-work-together-difference-05': problem('Two workshops have been asked to make a set of exhibition frames.' + workComparison),
  'ege-work-stagger-01': problem(staggeredWork('Two workers at a greenhouse are preparing a batch of plant labels.'), 'Labels for seedlings'),
  'ege-work-stagger-02': problem(staggeredWork('In a workshop, two people are assembling a batch of kits.'), 'Assembling kits of parts'),
  'ege-work-stagger-03': problem(staggeredWork('Two workers at an archive are photographing a batch of catalogue cards.')),
  'ege-work-stagger-04': problem(staggeredWork('Two laboratory workers are labelling a batch of samples.')),
  'ege-work-stagger-05': problem(staggeredWork('Two workers are preparing a batch of exhibits.'), 'Preparing exhibits'),
  'ege-work-rate-compare-01': problem(compareOrders('Two printers produce signs, each for a separate order.', 'printer')),
  'ege-work-rate-compare-02': problem(compareOrders('Two production lines pack kits, each for a separate order.', 'line')),
  'ege-work-rate-compare-03': problem(compareOrders('Two crews sort envelopes, each for a separate order.', 'crew')),
  'ege-work-rate-compare-04': problem(compareOrders('Two test benches are used to check sensors, each for a separate order.', 'bench')),
  'ege-work-rate-compare-05': problem(compareOrders('Two craftspeople make cases, each for a separate order.', 'craftsperson')),
  'ege-tank-fill-drain-01': problem(fillTank('A demonstration tank'), 'Filling a demonstration tank'),
  'ege-tank-fill-drain-02': problem(fillTank('A greenhouse irrigation tank')),
  'ege-tank-fill-drain-03': problem(fillTank('A rinsing basin'), 'Filling a rinsing basin'),
  'ege-tank-fill-drain-04': problem(fillTank('A water collection tank'), 'A water collection tank'),
  'ege-tank-fill-drain-05': problem(fillTank('A test tank')),
  'ege-work-pairs-01': problem(pairTimes('Three crews assemble identical sets of supports for pavilions.', 'one set', 'crews'), 'Assembling pavilion supports'),
  'ege-work-pairs-02': problem(pairTimes('Three archivists prepare identical sets of documents.', 'one set', 'archivists'), 'Preparing sets of archive documents'),
  'ege-work-pairs-03': problem(pairTimes('Three installers put up identical sets of display stands.', 'one set', 'installers')),
  'ege-work-pairs-04': problem(pairTimes('Three assemblers inspect identical rows of shelving.', 'one row', 'assemblers'), 'Inspecting shelves'),
  'ege-work-pairs-05': problem(pairTimes('Three workshops produce identical batches of goods.', 'one batch', 'workshops'), 'An order for three workshops'),
}

export const practiceLabelsEnglishEdits: Readonly<Partial<Record<string, string>>> = {
  'Головной велосипедист': 'Cyclist 1',
  'Замыкающий велосипедист': 'Cyclist 2',
}
