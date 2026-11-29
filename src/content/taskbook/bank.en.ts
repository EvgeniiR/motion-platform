export const fipiEnglish: Readonly<Record<string, {title: string; statementTemplate: string}>> = {
  'fipi-mr2026-basic-20.1': {
    title: 'Across the sea and back by air',
    statementTemplate: 'A traveller crossed the sea by yacht at an average speed of {firstSpeed}. For the equally long return trip, the traveller flew in a sports plane at {secondSpeed}. {question}',
  },
  'fipi-mr2026-basic-20.2': {
    title: 'Three equal sections of road',
    statementTemplate: 'A car route is divided into three equal sections. The car travels at {firstSpeed}, {secondSpeed} and {thirdSpeed} on those sections, in that order. {question}',
  },
  'fipi-mr2026-basic-20.3': {
    title: 'From the meeting point to town B',
    statementTemplate: 'Towns A and B are connected by a road {distance} long. A car leaves each town at the same time and drives towards the other. They meet after {elapsed}. The meeting point is {fromB} from town B. {question}',
  },
  'fipi-mr2026-basic-20.4': {
    title: 'Where do the cars from A and B meet?',
    statementTemplate: 'Towns A and B are {distance} apart along a road. The first car leaves A and drives towards B at {firstSpeed}. The second car leaves B {delay} later and drives towards A at {secondSpeed}. {question}',
  },
  'fipi-mr2026-profile-10.1': {
    title: 'Two workers and two identical orders',
    statementTemplate: 'Two workers each complete an order of {amount} on their own. Worker 1 works at a rate {difference} higher than Worker 2’s and finishes {gap} earlier. {question}',
  },
  'fipi-mr2026-profile-10.2': {
    title: 'Same arrival time at different speeds',
    statementTemplate: 'Two cars leave A together and reach B at the same time. Car 1 keeps a constant speed above {lower}. For the first {fraction} of the total distance, Car 2 goes {difference} slower than Car 1. It then travels at {lastSpeed}. {question}',
  },
  'fipi-mr2026-profile-10.3': {
    title: 'A cyclist’s return trip with a stop',
    statementTemplate: 'On the first day, a cyclist travels {distance} from A to B at a constant speed. On the next day, the cyclist returns along the same road. While moving on the return trip, the cyclist is {extra} faster. Including a stop of {stop}, the return trip takes just as long as the first trip. The clock for each trip starts at departure. {question}',
  },
  'fipi-mr2026-profile-10.4': {
    title: 'Two filling trials with one tank',
    statementTemplate: 'An empty tank has a capacity of {amount}. In each trial, a different pipe fills the tank on its own. Pipe 1’s flow rate is {difference} lower than Pipe 2’s, so Pipe 1 takes {gap} longer to fill the tank. The scene shows the trial with Pipe 1. {question}',
  },
  'fipi-mr2026-profile-10.5': {
    title: 'Speed of the cyclist who wins',
    statementTemplate: 'Two cyclists start at the same time and ride the same {distance} course. Cyclist 1 rides {speedDifference} faster than Cyclist 2. Their finish times are {timeDifferenceHours} apart. {question}',
  },
  'fipi-mr2026-profile-10.6': {
    title: 'The ship returns to its dock',
    statementTemplate: 'A ship with a still-water speed of {boatSpeed} travels {distance} downstream. It stops at the downstream dock for {stop}, then heads upstream to where it started. The time from departure to return is {total}. {question}',
  },
  'fipi-mr2026-profile-10.8': {
    title: 'A yacht follows a raft',
    statementTemplate: 'A raft leaves the upstream dock and drifts with the current, which flows at {current}. A yacht follows {delay} later. It travels {distance} to the downstream dock and immediately turns back. When the yacht returns, the raft is {raftDistance} from the upstream dock. {question}',
  },
  'fipi-mr2025-profile-10.1': {
    title: 'How long does Yulia need to weed the garden bed?',
    statementTemplate: 'Yulia and Ulya weed the same garden bed in separate trials. {fact-joint} {fact-solo} {question}',
  },
}
