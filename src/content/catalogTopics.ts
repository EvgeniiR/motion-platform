import { exerciseById } from './exercises';
import { tr } from '../i18n/messages';
import { additionalCaseById } from './taskbook/additionalCases';
import { fipiExamples } from './taskbook/fipi';
import { problemById } from './taskbook/rows';

export const mathTopics = [
  { id: 'math:opposite', get label() { return tr('Встречное движение', 'Towards each other') } },
  { id: 'math:pursuit', get label() { return tr('Движение вдогонку', 'Catching up and overtaking') } },
  { id: 'math:average', get label() { return tr('Средняя скорость', 'Average speed') } },
  { id: 'math:route', get label() { return tr('Расстояние и время в пути', 'Distance and travel time') },
    get shortLabel() { return tr('Путь и время', 'Distance and time') } },
  { id: 'math:gap', get label() { return tr('Расстояние между участниками', 'Distance between travellers') },
    get shortLabel() { return tr('Расстояние между ними', 'Distance apart') } },
  { id: 'math:stages', get label() { return tr('Движение и работа по этапам', 'Motion and work in stages') },
    get shortLabel() { return tr('По этапам', 'In stages') } },
  { id: 'math:cycle', get label() { return tr('Движение по окружности', 'Circular motion') } },
  { id: 'math:current', get label() { return tr('По течению и против течения', 'Downstream and upstream') },
    get shortLabel() { return tr('Речное течение', 'River current') } },
  { id: 'math:comparison', get label() { return tr('Работа по отдельности и вместе', 'Working alone and together') },
    get shortLabel() { return tr('По отдельности и вместе', 'Alone and together') } },
  { id: 'math:rates', get label() { return tr('Производительность и расход воды', 'Work and flow rates') },
    get shortLabel() { return tr('Темп и расход', 'Work and flow rates') } },
  { id: 'math:inference', get label() { return tr('Измерения и обратные задачи', 'Measurements and inverse problems') },
    get shortLabel() { return tr('Обратные задачи', 'Inverse problems') } },
  { id: 'math:passage', get label() { return tr('Проезд и обгон с учётом длины', 'Passing and overtaking with lengths') },
    get shortLabel() { return tr('Проезд и обгон', 'Passing and overtaking') } },
] as const;

export type MathTopicId = (typeof mathTopics)[number]['id'];

export function shortMathTopicLabel(topic: (typeof mathTopics)[number]): string {
  return 'shortLabel' in topic ? topic.shortLabel : topic.label;
}

// Each assignment names an instructional concept in the authored lesson.
const topicsByLesson: Readonly<Partial<Record<string, readonly MathTopicId[]>>> = {
  'fipi-mr2026-basic-20.3': ['math:opposite', 'math:inference'],
  'cyclist-pursuit': ['math:pursuit', 'math:stages'],
  'tank-compared-inlets': ['math:comparison', 'math:rates', 'math:inference'],
  'work-compared-machinists': ['math:comparison', 'math:rates', 'math:inference'],
  'tank-valves': ['math:rates', 'math:stages'],
  'shared-order': ['math:rates', 'math:stages'],
  'river-turn': ['math:current', 'math:stages'],
  'lake-crossing': ['math:inference'],
  'track-lap': ['math:pursuit', 'math:cycle'],
  'ring-repeated-meetings': ['math:opposite', 'math:cycle'],
  'clock-hands': ['math:cycle'],
  'clock-right-angle': ['math:cycle'],
  'train-bridge': ['math:passage'],
  'train-length-observation': ['math:passage', 'math:inference'],
  'inverse-shared-order': ['math:rates', 'math:inference'],
  'road-meeting-stop': ['math:opposite', 'math:stages'],
  'river-raft-meeting': ['math:opposite', 'math:current'],
  'lake-return-stop': ['math:stages'],
  'tank-fill-and-drain': ['math:rates', 'math:stages'],
  'road-graph-cyclist': ['math:route', 'math:stages', 'math:inference'],
  'road-second-checkpoint': ['math:route', 'math:stages'],
  'river-current-from-return': ['math:current', 'math:stages', 'math:inference', 'math:route'],
  'river-boat-from-raft': ['math:current', 'math:inference', 'math:route'],
  'river-pier-return': ['math:route', 'math:current', 'math:stages'],
  'lake-paddling-distance': ['math:route', 'math:stages'],
  'road-walking-gap': ['math:gap'],
  'river-raft-gap': ['math:gap', 'math:opposite', 'math:current'],
  'train-pole-slowdown': ['math:passage', 'math:stages'],
};

const sourceFamilies = new Map(fipiExamples.map(example => [example.id, example.practiceFamily]));

const topicsByFamily: Record<string, readonly MathTopicId[]> = {
  'road-average-time': ['math:average', 'math:stages'],
  'road-average-distance': ['math:average', 'math:route'],
  'road-delayed-catch': ['math:pursuit', 'math:stages'],
  'road-opposite-delay': ['math:opposite', 'math:stages'],
  'road-time-gap': ['math:route', 'math:inference'],
  'road-recover-delay': ['math:stages', 'math:inference'],
  'road-equal-arrival': ['math:route', 'math:stages', 'math:inference'],
  'rail-passage': ['math:passage', 'math:inference'],
  'rail-two-crossings': ['math:passage', 'math:inference'],
  'rail-train-crossing': ['math:passage', 'math:inference'],
  'river-leg-times': ['math:current', 'math:inference'],
  'river-time-difference': ['math:current', 'math:inference'],
  'river-return-dwell': ['math:current', 'math:route', 'math:stages'],
  'river-raft-return': ['math:current', 'math:route', 'math:inference'],
  'river-opposite': ['math:current', 'math:opposite'],
  'ring-opposite': ['math:cycle', 'math:opposite'],
  'ring-pursuit': ['math:cycle', 'math:pursuit'],
  'ring-observed-overtakes': ['math:cycle', 'math:pursuit', 'math:inference'],
  'work-solo-to-together': ['math:rates', 'math:comparison'],
  'work-together-difference': ['math:rates', 'math:comparison', 'math:inference'],
  'work-stagger': ['math:rates', 'math:stages'],
  'work-rate-compare': ['math:rates', 'math:inference'],
  'tank-fill-drain': ['math:rates', 'math:stages'],
  'work-inverse-rate': ['math:rates', 'math:inference'],
  'tank-inverse-rate': ['math:rates', 'math:inference'],
  'work-combined': ['math:rates', 'math:comparison'],
  'work-pairs': ['math:rates', 'math:comparison', 'math:inference'],
};

export function mathTopicsFor(lessonId: string) {
  const family = problemById.get(lessonId)?.family ?? sourceFamilies.get(lessonId);
  const ids = exerciseById.get(lessonId)?.topics ?? additionalCaseById.get(lessonId)?.topics ?? topicsByLesson[lessonId] ?? (family ? topicsByFamily[family] : undefined) ?? [];
  return mathTopics.filter(topic => ids.includes(topic.id));
}
