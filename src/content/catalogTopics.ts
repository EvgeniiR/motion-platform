export const mathTopics = [
  { id: 'math:opposite', label: 'Встречное движение' },
  { id: 'math:pursuit', label: 'Догонка и обгон' },
  { id: 'math:route', label: 'Путь, прибытие и возвращение' },
  { id: 'math:gap', label: 'Расстояние между участниками' },
  { id: 'math:stages', label: 'Остановки и смена этапов' },
  { id: 'math:cycle', label: 'Движение по окружности' },
  { id: 'math:current', label: 'По течению и против течения' },
  { id: 'math:comparison', label: 'По отдельности и вместе' },
  { id: 'math:rates', label: 'Производительность и расход' },
  { id: 'math:inference', label: 'Измерения и обратные задачи' },
  { id: 'math:passage', label: 'Длина объекта и полный проезд' },
] as const;

export type MathTopicId = (typeof mathTopics)[number]['id'];

// Each assignment names an instructional concept in the authored lesson.
const topicsByLesson: Readonly<Partial<Record<string, readonly MathTopicId[]>>> = {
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

export function mathTopicsFor(lessonId: string) {
  const ids = topicsByLesson[lessonId] ?? [];
  return mathTopics.filter(topic => ids.includes(topic.id));
}
