interface PracticeTranslation {
  title: string
  statementTemplate: string
}

const journeyPause = ' It stopped for {stopMinutes} between the first and second legs.'

function timedJourney(origin: string, destination: string, traveller: string) {
  return `On the way from ${origin} to ${destination}, ${traveller} travelled for {minutes0} at {speeds0}, then for {minutes1} at {speeds1}, and finally for {minutes2} at {speeds2}.${journeyPause} {question}`
}

function measuredJourney(route: string, traveller: string) {
  return `On the road ${route}, ${traveller} travelled {distances0} at {speeds0}, then {distances1} at {speeds1}, and finally {distances2} at {speeds2}.${journeyPause} {question}`
}

const distanceShares = 'The first leg makes up {fractions0} of the total distance and is travelled at {speeds0}. The second makes up {fractions1} and is travelled at {speeds1}. The third makes up {fractions2} and is travelled at {speeds2}. {question}'

function catchUp(departure: string, first: string, second: string) {
  return `${departure} They followed the same straight road in the same direction. ${first} travelled at {firstSpeed}. ${second} left {delayMinutes} later and caught up {catchAfterMinutes} after setting off. {question}`
}

function delayedMeeting(departure: string, second: string) {
  return `${departure} Their starting points are {distance} apart, and each travelled at a constant speed. ${second} left {delayMinutes} after the first and travelled at {secondSpeed}. They met {meetAfterMinutes} after the second departure. {question}`
}

const travelTimeGap = ' Each travelled at a constant speed. One travelled at a speed {speedDifference} higher than the other and took {timeDifferenceHours} less time. {question}'

function recoverDelay(traveller: string, origin: string) {
  return `${traveller} was scheduled to cover the remaining {remainingDistance} at {usualSpeed} without stopping. It left ${origin} {delayMinutes} late but arrived on schedule. {question}`
}

function equalArrival(travellers: string, destination: string) {
  return `${travellers} set off at the same time along the same straight route and reached ${destination} together. The first travelled at a constant speed. The second travelled the first {firstSegmentDistance} at {firstSegmentSpeed} and the next {secondSegmentDistance} at a speed {secondSpeedAdvantage} higher than the first traveller’s speed. {question}`
}

function trainPassage(section: string) {
  return `A train travelling at a constant speed of {speed} passes ${section}, which is {lengthObstruction} long. From the moment the front of the train enters the section to the moment the rear clears the far end, {seconds} elapse. {question}`
}

function twoTrainPassages(first: string, second: string) {
  return `On a stretch of railway, ${first} is {firstObstruction} long and ${second} is {secondObstruction} long. The train maintains the same constant speed. It takes {firstSeconds} to pass the first section completely and {secondSeconds} to pass the second. For each section, the time is measured from when the front enters to when the rear clears the far end. {question}`
}

const trainSpeeds = 'The first train travels at {firstSpeed}, and the second travels at {secondSpeed}. The second train is {secondLength} long.'

function trainsMeeting(trains: string) {
  return `${trains} travel towards each other on parallel tracks. ${trainSpeeds} From the moment their fronts meet to the moment their last cars clear each other, {seconds} elapse. {question}`
}

function trainOvertake(trains: string) {
  return `${trains} travel in the same direction on parallel tracks. ${trainSpeeds} From the moment the front of the first train catches the rear of the second to the moment the rear of the first clears the front of the second, {seconds} elapse. {question}`
}

function riverLegTimes(boat: string) {
  return `Two docks are {distance} apart along a river. ${boat} covers this stretch in {downstreamMinutes} downstream and {upstreamMinutes} upstream. The boat has the same still-water speed on both legs, and the current is uniform. {question}`
}

function riverTimeDifference(boat: string) {
  return `Two docks are {distance} apart along a river. ${boat} travels between them and back at a constant still-water speed of {boatSpeed}. The upstream leg takes {timeDifferenceMinutes} longer than the downstream leg. {question}`
}

function riverReturnWithStop(boat: string) {
  return `Two docks are {distance} apart along a river. ${boat} leaves the upstream dock, stops at the downstream dock for {stopMinutes}, and arrives back {elapsedMinutes} after setting off. The current flows at {current}. The boat maintains a constant speed relative to the water while underway. {question}`
}

function driftingMarker(marker: string, boat: string) {
  return `${marker} is released from the upstream dock and drifts with the current at {current}. After {delayMinutes}, ${boat} leaves from the same dock. The downstream dock is {distance} away. The vessel turns around there immediately and heads back. By the time it returns, the marker is {raftDistance} from the starting point. The vessel maintains a constant speed relative to the water while underway. {question}`
}

function riverMeeting(boats: string) {
  return `${boats} set off from two docks at the same time and head towards each other. The docks are {distance} apart. The boat heading downstream has a still-water speed of {boatSpeed}, and the boat heading upstream has a still-water speed of {upstreamBoatSpeed}. The current flows at {current}. {question}`
}

function oppositeOnLoop(participants: string, track: string) {
  return `${participants} set off at the same time from the same point on ${track}, which is {lapLength} long. They travel in opposite directions at constant speeds of {firstSpeed} and {secondSpeed}, respectively. {question}`
}

function pursuitOnLoop(participants: string, track: string) {
  return `${participants} set off at the same time on ${track}, which is {lapLength} long. They travel in the same direction at constant speeds of {firstSpeed} and {secondSpeed}, respectively. At the start, the slower participant is {gap} ahead of the faster one, measured along the track in the direction of travel. {question}`
}

const observedOvertakes = 'The second starts from the same point {delayMinutes} later, by which time the first has yet to complete a lap. Both travel in the same direction at constant speeds. The second first catches up with the first {firstOvertakeMinutes} after setting off. The next overtake occurs {nextOvertakeMinutes} after that. {question}'

const workTogether = ' Their work rates are constant and add together. They start at the same time and work together until the job is complete. {question}'
const twoSoloTimes = ' Working alone, they would take {soloHours0} and {soloHours1}, respectively, to finish the entire job.' + workTogether
const threeSoloTimes = ' Working alone, they would take {soloHours0}, {soloHours1}, and {soloHours2}, respectively, to finish the entire job.' + workTogether
const workComparisonFacts = ' {setup} {fact-togetherHours} {fact-timeDifferenceHours} {question}'

function staggeredWork(items: string) {
  return `The first worker starts on a batch of ${items} totalling {target}, at a rate of {firstRate}. After {delayHours}, a second worker joins in at a rate of {secondRate}. From then on they work in parallel without interfering with each other. {question}`
}

function compareOrders(first: string, second: string, job: string) {
  return `${first} and ${second} have separate orders ${job}. The first order contains {firstVolume}, and the second contains {secondVolume}. The first works at a rate {rateDifference} higher than the second. The second order takes {timeDifferenceHours} longer to complete. {question}`
}

function closeDrain(tank: string) {
  return `${tank} with a capacity of {capacity} needs to be filled. It initially contains {initialStock} of water. The inlet, which supplies {inlet}, and the drain, which discharges {outlet}, are opened at the same time. After {closeMinutes}, the drain is closed and the inlet stays open. {question}`
}

function pairTimes(job: string, participants: string) {
  return `To complete ${job}, ${participants} 1 and 2 took {firstSecondHours}, ${participants} 1 and 3 took {firstThirdHours}, and ${participants} 2 and 3 took {secondThirdHours}. Their work rates are constant and add together when they work as a team. This time all three start together and keep working until the job is complete. {question}`
}

export const practiceEnglish: Readonly<Record<string, PracticeTranslation>> = {
  'ege-road-average-time-01': {
    title: 'Delivering books',
    statementTemplate: 'A mobile library drives the book fair route in two legs without stopping. The first leg takes {fractions0} of the total time and is driven at {speeds0}. The second takes {fractions1} of the total time and is driven at {speeds1}. {question}',
  },
  'ege-road-average-time-02': {
    title: 'Road to the observatory',
    statementTemplate: 'On the way from the station to the observatory, a minibus travelled for {minutes0} at {speeds0}, then for {minutes1} at {speeds1}.' + journeyPause + ' {question}',
  },
  'ege-road-average-time-03': {
    title: 'The postal route',
    statementTemplate: timedJourney('the sorting centre', 'the postal depot', 'an electric van'),
  },
  'ege-road-average-time-04': {
    title: 'Leaving the airfield',
    statementTemplate: timedJourney('the hangar', 'the training ground', 'a service vehicle'),
  },
  'ege-road-average-time-05': {
    title: 'A change in road surface',
    statementTemplate: timedJourney('the base', 'the outdoor stage', 'a cyclist'),
  },
  'ege-road-average-distance-01': {
    title: 'Shuttle between museums',
    statementTemplate: 'Between the museums, a city shuttle travelled {distances0} at {speeds0} and then {distances1} at {speeds1}. {question}',
  },
  'ege-road-average-distance-02': {
    title: 'A trip to the quarry',
    statementTemplate: 'A tour bus drives along a mining road in three legs without stopping. ' + distanceShares,
  },
  'ege-road-average-distance-03': {
    title: 'Off-road vehicle test drive',
    statementTemplate: measuredJourney('through the test ground', 'an off-road vehicle'),
  },
  'ege-road-average-distance-04': {
    title: 'A trip to the pumping station',
    statementTemplate: measuredJourney('to the pumping station', 'a maintenance van'),
  },
  'ege-road-average-distance-05': {
    title: 'Approaching the bay',
    statementTemplate: 'A minibus takes a three-leg route to the bay without stopping. ' + distanceShares,
  },
  'ege-road-delayed-catch-01': {
    title: 'Along the canal',
    statementTemplate: 'A cyclist and an electric scooter rider set out from the same place on the waterfront and follow a straight road in the same direction. The cyclist travels at {firstSpeed}. The scooter rider leaves {delayMinutes} later and travels at {secondSpeed}. {question}',
  },
  'ege-road-delayed-catch-02': {
    title: 'Couriers on the highway',
    statementTemplate: catchUp('Two couriers set out from the sorting centre.', 'The first courier', 'The second courier'),
  },
  'ege-road-delayed-catch-03': {
    title: 'Buses on the road',
    statementTemplate: catchUp('Two buses set out from the depot.', 'The first bus', 'The second bus'),
  },
  'ege-road-delayed-catch-04': {
    title: 'Patrols on the road',
    statementTemplate: catchUp('Two patrols set out from a checkpoint.', 'The first patrol', 'The second patrol'),
  },
  'ege-road-delayed-catch-05': {
    title: 'Cyclists on the forest track',
    statementTemplate: catchUp('A lead cyclist and a rear cyclist set out from the entrance to a forest track.', 'The lead cyclist', 'The rear cyclist'),
  },
  'ege-road-opposite-delay-01': {
    title: 'The bike rental station',
    statementTemplate: 'Two tourists cycle towards each other from opposite entrances to a bike route. Their starting points are {distance} apart, and each travels at a constant speed. The second leaves {delayMinutes} after the first and cycles at {secondSpeed}. The first cycles at {firstSpeed}. {question}',
  },
  'ege-road-opposite-delay-02': {
    title: 'Comparing equipment',
    statementTemplate: delayedMeeting('Two technicians set off towards each other from opposite ends of a straight road.', 'The second technician'),
  },
  'ege-road-opposite-delay-03': {
    title: 'Meeting on the cycle path',
    statementTemplate: delayedMeeting('Two groups of cyclists set off towards each other from opposite ends of a cycle path.', 'The second group'),
  },
  'ege-road-opposite-delay-04': {
    title: 'Departures from two depots',
    statementTemplate: delayedMeeting('Two buses set off towards each other from two depots on the same straight road.', 'The second bus'),
  },
  'ege-road-opposite-delay-05': {
    title: 'Between two bases',
    statementTemplate: delayedMeeting('Two snowmobiles set off towards each other from two bases.', 'The second snowmobile'),
  },
  'ege-road-time-gap-01': {
    title: 'The team standings',
    statementTemplate: 'Two cyclists completed a timed section of a cycling marathon that was {distance} long.' + travelTimeGap,
  },
  'ege-road-time-gap-02': {
    title: 'The gravel road over the pass',
    statementTemplate: 'Two off-road vehicles completed a route over a mountain pass that was {distance} long.' + travelTimeGap,
  },
  'ege-road-time-gap-03': {
    title: 'Testing electric vans',
    statementTemplate: 'Two electric vans completed a route of {distance} on a test track.' + travelTimeGap,
  },
  'ege-road-time-gap-04': {
    title: 'Deliveries to the festival',
    statementTemplate: 'Two buses completed the same section of a bypass, covering {distance}.' + travelTimeGap,
  },
  'ege-road-time-gap-05': {
    title: 'Race to the finish arch',
    statementTemplate: 'Two racing cyclists completed a race course that was {distance} long.' + travelTimeGap,
  },
  'ege-road-recover-delay-01': {
    title: 'From the resort to the railway station',
    statementTemplate: recoverDelay('A shuttle', 'the pick-up area by the resort'),
  },
  'ege-road-recover-delay-02': {
    title: 'Delivering film equipment',
    statementTemplate: recoverDelay('A van', 'the warehouse'),
  },
  'ege-road-recover-delay-03': {
    title: 'A morning maintenance run',
    statementTemplate: recoverDelay('A maintenance vehicle', 'the workshop'),
  },
  'ege-road-recover-delay-04': {
    title: 'A snow groomer in a hurry',
    statementTemplate: recoverDelay('A snow groomer', 'the lower station'),
  },
  'ege-road-recover-delay-05': {
    title: 'A ride at dusk',
    statementTemplate: 'A racing cyclist was scheduled to cover the remaining {remainingDistance} at {usualSpeed} without stopping. The cyclist left the checkpoint {delayMinutes} late but arrived on schedule. {question}',
  },
  'ege-road-equal-arrival-01': {
    title: 'Testing two road surfaces',
    statementTemplate: equalArrival('Two cars', 'the exit from the test circuit'),
  },
  'ege-road-equal-arrival-02': {
    title: 'Approaching the port',
    statementTemplate: equalArrival('Two vans', 'the port gates'),
  },
  'ege-road-equal-arrival-03': {
    title: 'A ride along the waterfront',
    statementTemplate: equalArrival('Two cyclists', 'the town dock'),
  },
  'ege-road-equal-arrival-04': {
    title: 'Between the terminals',
    statementTemplate: equalArrival('Two buses', 'the second terminal'),
  },
  'ege-road-equal-arrival-05': {
    title: 'A route through the nature reserve',
    statementTemplate: equalArrival('Two racers', 'the finish line in the nature reserve'),
  },
  'ege-rail-passage-01': {
    title: 'A signal mast by the track',
    statementTemplate: 'A train travelling at a constant speed of {speed} passes a point on the track marked by a signal mast. From the moment the front passes the mast to the moment the rear passes it, {seconds} elapse. {question}',
  },
  'ege-rail-passage-02': {
    title: 'Down to the viaduct',
    statementTemplate: trainPassage('a section of viaduct'),
  },
  'ege-rail-passage-03': {
    title: 'A maintenance train in a shelter',
    statementTemplate: trainPassage('a section of covered track'),
  },
  'ege-rail-passage-04': {
    title: 'Along the freight platform',
    statementTemplate: trainPassage('a section alongside a freight platform'),
  },
  'ege-rail-passage-05': {
    title: 'Night train in a tunnel',
    statementTemplate: trainPassage('a section of tunnel'),
  },
  'ege-rail-two-crossings-01': {
    title: 'Bridges on the branch line',
    statementTemplate: twoTrainPassages('the first bridge', 'the second bridge'),
  },
  'ege-rail-two-crossings-02': {
    title: 'Two tunnels on the line',
    statementTemplate: twoTrainPassages('the short tunnel', 'the long tunnel'),
  },
  'ege-rail-two-crossings-03': {
    title: 'Two test drums',
    statementTemplate: twoTrainPassages('the first measurement zone', 'the second measurement zone'),
  },
  'ege-rail-two-crossings-04': {
    title: 'Through two railway shelters',
    statementTemplate: twoTrainPassages('the lower track shelter', 'the upper track shelter'),
  },
  'ege-rail-two-crossings-05': {
    title: 'Platforms on the night route',
    statementTemplate: twoTrainPassages('the first platform', 'the second platform'),
  },
  'ege-rail-train-crossing-01': {
    title: 'A maintenance train and a sightseeing train',
    statementTemplate: trainsMeeting('A sightseeing train and a maintenance train'),
  },
  'ege-rail-train-crossing-02': {
    title: 'Overtaking the mail train',
    statementTemplate: trainOvertake('An express train and a mail train'),
  },
  'ege-rail-train-crossing-03': {
    title: 'Meeting at the junction',
    statementTemplate: trainsMeeting('A commuter train and a freight train'),
  },
  'ege-rail-train-crossing-04': {
    title: 'Two freight trains',
    statementTemplate: trainOvertake('A container train and a freight train'),
  },
  'ege-rail-train-crossing-05': {
    title: 'Meeting before the station',
    statementTemplate: trainsMeeting('A passenger train and a goods train'),
  },
  'ege-river-leg-times-01': {
    title: 'Ferrying the shift crew',
    statementTemplate: riverLegTimes('A crew boat'),
  },
  'ege-river-leg-times-02': {
    title: 'Surveying the riverbank',
    statementTemplate: riverLegTimes('A survey boat'),
  },
  'ege-river-leg-times-03': {
    title: 'On the way to the river monitoring station',
    statementTemplate: riverLegTimes('A service boat'),
  },
  'ege-river-leg-times-04': {
    title: 'A supply run',
    statementTemplate: riverLegTimes('A motorised barge'),
  },
  'ege-river-leg-times-05': {
    title: 'Inspecting the docks',
    statementTemplate: riverLegTimes('A patrol boat'),
  },
  'ege-river-time-difference-01': {
    title: 'A pontoon in the channel',
    statementTemplate: riverTimeDifference('A motorised pontoon'),
  },
  'ege-river-time-difference-02': {
    title: 'A trip to the observation tower',
    statementTemplate: riverTimeDifference('A sightseeing boat'),
  },
  'ege-river-time-difference-03': {
    title: 'A trip to the nature reserve',
    statementTemplate: riverTimeDifference('The rangers’ boat'),
  },
  'ege-river-time-difference-04': {
    title: 'Servicing the channel buoys',
    statementTemplate: riverTimeDifference('A workboat'),
  },
  'ege-river-time-difference-05': {
    title: 'Between the floating barriers',
    statementTemplate: riverTimeDifference('A rescue boat'),
  },
  'ege-river-return-dwell-01': {
    title: 'A stop by the island',
    statementTemplate: riverReturnWithStop('A transport boat'),
  },
  'ege-river-return-dwell-02': {
    title: 'Delivering first-aid kits',
    statementTemplate: riverReturnWithStop('A motorboat on duty'),
  },
  'ege-river-return-dwell-03': {
    title: 'On duty at the fishing camp',
    statementTemplate: riverReturnWithStop('A rescue boat'),
  },
  'ege-river-return-dwell-04': {
    title: 'A trip to the field camp',
    statementTemplate: riverReturnWithStop('A motorboat'),
  },
  'ege-river-return-dwell-05': {
    title: 'The evening shift at the lighthouse',
    statementTemplate: riverReturnWithStop('A service vessel'),
  },
  'ege-river-raft-return-01': {
    title: 'Tracking a drifting float',
    statementTemplate: driftingMarker('A measuring float', 'a motorboat'),
  },
  'ege-river-raft-return-02': {
    title: 'Testing a drifting buoy',
    statementTemplate: driftingMarker('A drifting buoy', 'a patrol boat'),
  },
  'ege-river-raft-return-03': {
    title: 'A marker for the hydrologists',
    statementTemplate: driftingMarker('A floating beacon', 'a service boat'),
  },
  'ege-river-raft-return-04': {
    title: 'A floating marker',
    statementTemplate: driftingMarker('A research buoy', 'a vessel'),
  },
  'ege-river-raft-return-05': {
    title: 'Taking a river measurement',
    statementTemplate: driftingMarker('A radio-tagged float', 'a rescue boat'),
  },
  'ege-river-opposite-01': {
    title: 'Two boats meet',
    statementTemplate: riverMeeting('Two motorboats'),
  },
  'ege-river-opposite-02': {
    title: 'On duty at the crossing',
    statementTemplate: riverMeeting('Two boats on duty'),
  },
  'ege-river-opposite-03': {
    title: 'The river mail run',
    statementTemplate: riverMeeting('Two mail boats'),
  },
  'ege-river-opposite-04': {
    title: 'The survey teams meet',
    statementTemplate: riverMeeting('Two survey boats'),
  },
  'ege-river-opposite-05': {
    title: 'Checking the route',
    statementTemplate: riverMeeting('Two inspection boats'),
  },
  'ege-ring-opposite-01': {
    title: 'Meeting on the arena track',
    statementTemplate: oppositeOnLoop('Two runners', 'a circular track at an arena'),
  },
  'ege-ring-opposite-02': {
    title: 'Speed skating practice',
    statementTemplate: oppositeOnLoop('Two speed skaters', 'a loop at an ice rink'),
  },
  'ege-ring-opposite-03': {
    title: 'Relay in the city garden',
    statementTemplate: oppositeOnLoop('Two participants', 'a loop in a city garden'),
  },
  'ege-ring-opposite-04': {
    title: 'An evening run in the park',
    statementTemplate: oppositeOnLoop('Two runners', 'a loop in a park'),
  },
  'ege-ring-opposite-05': {
    title: 'Inline skaters on a loop',
    statementTemplate: oppositeOnLoop('Two inline skaters', 'a circular skating track'),
  },
  'ege-ring-pursuit-01': {
    title: 'Catching up at the stadium',
    statementTemplate: pursuitOnLoop('Two runners', 'a loop at a stadium'),
  },
  'ege-ring-pursuit-02': {
    title: 'Overtaking by the fountain',
    statementTemplate: pursuitOnLoop('Two inline skaters', 'a loop in a park'),
  },
  'ege-ring-pursuit-03': {
    title: 'A lap of the velodrome',
    statementTemplate: pursuitOnLoop('Two cyclists', 'a velodrome track'),
  },
  'ege-ring-pursuit-04': {
    title: 'A run around the pond',
    statementTemplate: pursuitOnLoop('Two runners', 'a loop around a pond'),
  },
  'ege-ring-pursuit-05': {
    title: 'Practice on the ice',
    statementTemplate: pursuitOnLoop('Two speed skaters', 'a loop at an ice rink'),
  },
  'ege-ring-observed-overtakes-01': {
    title: 'Two inline skaters in training',
    statementTemplate: 'Two inline skaters train on a loop measuring {lapLength} at a closed training facility. ' + observedOvertakes,
  },
  'ege-ring-observed-overtakes-02': {
    title: 'Staggered start at the velodrome',
    statementTemplate: 'Two cyclists train on a velodrome track with a lap length of {lapLength}. ' + observedOvertakes,
  },
  'ege-ring-observed-overtakes-03': {
    title: 'Catching up on the park loop',
    statementTemplate: 'Two runners train on a loop in a park with a lap length of {lapLength}. ' + observedOvertakes,
  },
  'ege-ring-observed-overtakes-04': {
    title: 'Winter training',
    statementTemplate: 'Two speed skaters train on an ice oval with a lap length of {lapLength}. ' + observedOvertakes,
  },
  'ege-ring-observed-overtakes-05': {
    title: 'A lap at the sports ground',
    statementTemplate: 'Two runners train on a loop at a sports ground with a lap length of {lapLength}. ' + observedOvertakes,
  },
  'ege-work-solo-to-together-01': {
    title: 'Clearing leaves',
    statementTemplate: 'Two volunteers need to clear the leaves from the entire site.' + twoSoloTimes,
  },
  'ege-work-solo-to-together-02': {
    title: 'Laying out an exhibition',
    statementTemplate: 'Three exhibition designers need to mark out the entire display.' + threeSoloTimes,
  },
  'ege-work-solo-to-together-03': {
    title: 'Inspecting the greenhouses',
    statementTemplate: 'Three technicians need to inspect the entire greenhouse complex.' + threeSoloTimes,
  },
  'ege-work-solo-to-together-04': {
    title: 'Assembling booklets',
    statementTemplate: 'Three bookbinders need to assemble an entire print run of booklets.' + threeSoloTimes,
  },
  'ege-work-solo-to-together-05': {
    title: 'Digitising a collection',
    statementTemplate: 'Two archivists need to digitise a complete set of documents.' + twoSoloTimes,
  },
  'ege-work-together-difference-01': {
    title: 'Packing display stands',
    statementTemplate: 'Two crews are packing a set of display stands.' + workComparisonFacts,
  },
  'ege-work-together-difference-02': {
    title: 'An order for the fair',
    statementTemplate: 'Two craftspeople are assembling an order for a fair.' + workComparisonFacts,
  },
  'ege-work-together-difference-03': {
    title: 'A warehouse stocktake',
    statementTemplate: 'Two teams are checking the storage bays in a warehouse.' + workComparisonFacts,
  },
  'ege-work-together-difference-04': {
    title: 'Repairing a fence',
    statementTemplate: 'Two crews are repairing a fence.' + workComparisonFacts,
  },
  'ege-work-together-difference-05': {
    title: 'Building exhibition frames',
    statementTemplate: 'Two workshops are making a set of exhibition frames.' + workComparisonFacts,
  },
  'ege-work-stagger-01': {
    title: 'Plant labels for seedlings',
    statementTemplate: 'Plant labels are being prepared in a greenhouse. ' + staggeredWork('labels'),
  },
  'ege-work-stagger-02': {
    title: 'Kits for the workshop',
    statementTemplate: 'Kits of parts are being prepared in a workshop. ' + staggeredWork('kits'),
  },
  'ege-work-stagger-03': {
    title: 'Photographing catalogue cards',
    statementTemplate: 'Catalogue cards are being processed in an archive. ' + staggeredWork('cards'),
  },
  'ege-work-stagger-04': {
    title: 'Labelling samples',
    statementTemplate: 'Samples are being processed in a laboratory. ' + staggeredWork('samples'),
  },
  'ege-work-stagger-05': {
    title: 'An order for the exhibitions department',
    statementTemplate: 'Exhibits are being prepared in the exhibitions department. ' + staggeredWork('exhibits'),
  },
  'ege-work-rate-compare-01': {
    title: 'Printing signs',
    statementTemplate: compareOrders('The first printer', 'the second printer', 'to print signs'),
  },
  'ege-work-rate-compare-02': {
    title: 'Packing kits',
    statementTemplate: compareOrders('The first production line', 'the second production line', 'to pack kits'),
  },
  'ege-work-rate-compare-03': {
    title: 'Sorting envelopes',
    statementTemplate: compareOrders('The first crew', 'the second crew', 'to sort envelopes'),
  },
  'ege-work-rate-compare-04': {
    title: 'Testing sensors',
    statementTemplate: compareOrders('The first test bench', 'the second test bench', 'to test sensors'),
  },
  'ege-work-rate-compare-05': {
    title: 'Making cases',
    statementTemplate: compareOrders('The first workstation', 'the second workstation', 'to make cases'),
  },
  'ege-tank-fill-drain-01': {
    title: 'Preparing the demonstration tank',
    statementTemplate: closeDrain('A demonstration tank'),
  },
  'ege-tank-fill-drain-02': {
    title: 'Water for the greenhouse',
    statementTemplate: closeDrain('An irrigation tank'),
  },
  'ege-tank-fill-drain-03': {
    title: 'Rinsing the basin',
    statementTemplate: closeDrain('A rinsing basin'),
  },
  'ege-tank-fill-drain-04': {
    title: 'Collecting rainwater',
    statementTemplate: closeDrain('A collection tank'),
  },
  'ege-tank-fill-drain-05': {
    title: 'A tank at the test station',
    statementTemplate: closeDrain('A test tank'),
  },
  'ege-work-pairs-01': {
    title: 'Work at the pavilion',
    statementTemplate: 'Three crews can assemble sets of supports for pavilions. ' + pairTimes('one set', 'crews'),
  },
  'ege-work-pairs-02': {
    title: 'Filing the annual archive',
    statementTemplate: 'Three archivists can prepare three identical sets of documents. ' + pairTimes('one set', 'archivists'),
  },
  'ege-work-pairs-03': {
    title: 'Putting up display stands',
    statementTemplate: 'Three installers can put up identical sets of display stands. ' + pairTimes('one set', 'installers'),
  },
  'ege-work-pairs-04': {
    title: 'Preparing a row of shelving',
    statementTemplate: 'Three assemblers can inspect identical rows of shelving. ' + pairTimes('one row', 'assemblers'),
  },
  'ege-work-pairs-05': {
    title: 'The workshop competition',
    statementTemplate: 'Three workshops can produce identical batches of products. ' + pairTimes('one batch', 'workshops'),
  },
}

export const practiceLabelsEnglish: Readonly<Record<string, string>> = {
  'Библиобус': 'Mobile library',
  'Микроавтобус': 'Minibus',
  'Электрофургон': 'Electric van',
  'Сервисный автомобиль': 'Service vehicle',
  'Велосипедист': 'Cyclist',
  'Городской шаттл': 'City shuttle',
  'Туристический автобус': 'Tour bus',
  'Внедорожник': 'Off-road vehicle',
  'Ремонтный фургон': 'Maintenance van',
  'Электросамокат': 'Electric scooter rider',
  'Первый курьер': 'First courier',
  'Второй курьер': 'Second courier',
  'Первый автобус': 'First bus',
  'Второй автобус': 'Second bus',
  'Первый патруль': 'First patrol',
  'Второй патруль': 'Second patrol',
  'Головной велосипедист': 'Lead cyclist',
  'Замыкающий велосипедист': 'Rear cyclist',
  'Первый турист': 'First tourist',
  'Второй турист': 'Second tourist',
  'Первый техник': 'First technician',
  'Второй техник': 'Second technician',
  'Первая велогруппа': 'First group of cyclists',
  'Вторая велогруппа': 'Second group of cyclists',
  'Первый снегоход': 'First snowmobile',
  'Второй снегоход': 'Second snowmobile',
  'Медленный велосипедист': 'Slower cyclist',
  'Быстрый велосипедист': 'Faster cyclist',
  'Медленный внедорожник': 'Slower off-road vehicle',
  'Быстрый внедорожник': 'Faster off-road vehicle',
  'Медленный фургон': 'Slower van',
  'Быстрый фургон': 'Faster van',
  'Медленный автобус': 'Slower bus',
  'Быстрый автобус': 'Faster bus',
  'Медленный гонщик': 'Slower racing cyclist',
  'Быстрый гонщик': 'Faster racing cyclist',
  'Шаттл': 'Shuttle',
  'Фургон': 'Van',
  'Автомобиль техслужбы': 'Maintenance vehicle',
  'Снегоукладчик': 'Snow groomer',
  'Велогонщик': 'Racing cyclist',
  'Шаттл по расписанию': 'Shuttle (scheduled)',
  'Шаттл фактически': 'Shuttle (actual)',
  'Фургон по расписанию': 'Van (scheduled)',
  'Фургон фактически': 'Van (actual)',
  'Автомобиль техслужбы по расписанию': 'Maintenance vehicle (scheduled)',
  'Автомобиль техслужбы фактически': 'Maintenance vehicle (actual)',
  'Снегоукладчик по расписанию': 'Snow groomer (scheduled)',
  'Снегоукладчик фактически': 'Snow groomer (actual)',
  'Велогонщик по расписанию': 'Racing cyclist (scheduled)',
  'Велогонщик фактически': 'Racing cyclist (actual)',
  'Первый автомобиль': 'First car',
  'Второй автомобиль': 'Second car',
  'Первый фургон': 'First van',
  'Второй фургон': 'Second van',
  'Первый велосипедист': 'First cyclist',
  'Второй велосипедист': 'Second cyclist',
  'Первый гонщик': 'First racer',
  'Второй гонщик': 'Second racer',
  'Первый бегун': 'First runner',
  'Второй бегун': 'Second runner',
  'Первый конькобежец': 'First speed skater',
  'Второй конькобежец': 'Second speed skater',
  'Первый участник': 'First participant',
  'Второй участник': 'Second participant',
  'Первый роллер': 'First inline skater',
  'Второй роллер': 'Second inline skater',
}

export const familyEnglish: Readonly<Record<string, string>> = {
  'road-average-time': 'Average speed from leg times',
  'road-average-distance': 'Average speed from leg distances',
  'road-delayed-catch': 'Catching up after a late start',
  'road-opposite-delay': 'Meeting with staggered starts',
  'road-time-gap': 'Comparing travel times on the same route',
  'road-recover-delay': 'Making up for a delay',
  'road-equal-arrival': 'Matching travel times with different speeds',
  'rail-passage': 'A train passing a fixed object',
  'rail-two-crossings': 'Timing a train across two sections',
  'rail-train-crossing': 'Two trains passing each other',
  'river-leg-times': 'Boat and current speeds from two travel times',
  'river-time-difference': 'Current speed from a travel-time difference',
  'river-return-dwell': 'A river round trip with a stop',
  'river-raft-return': 'A boat’s return and a drifting marker',
  'river-opposite': 'Boats meeting on a river',
  'ring-opposite': 'Repeated meetings in opposite directions on a loop',
  'ring-pursuit': 'Overtaking on a loop with a head start',
  'ring-observed-overtakes': 'Timing two successive overtakes',
  'work-solo-to-together': 'Joint work from individual times',
  'work-together-difference': 'Individual times from joint time and the time gap',
  'work-stagger': 'Working together after a staggered start',
  'work-rate-compare': 'Comparing work rates for different job sizes',
  'tank-fill-drain': 'Filling a tank with a drain that closes',
  'work-pairs': 'Work rates from three pairings',
}
