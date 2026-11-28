import { environmentLabels } from '../app/labels';
import { generateStatement } from '../content/catalog';
import { mathTopics, mathTopicsFor, type MathTopicId } from '../content/catalogTopics';
import type { Environment, Lesson } from '../domain/model';

export type ReadyTopic = Environment | MathTopicId | '';

function normalized(value: string): string {
  return value.toLocaleLowerCase('ru-RU').replaceAll('ё', 'е');
}

export function indexReadyTasks(catalog: readonly Lesson[]) {
  return catalog.map(lesson => {
    const topics = mathTopicsFor(lesson.id);
    const text = [lesson.title, environmentLabels[lesson.scene.environment], generateStatement(lesson), ...topics.map(topic => topic.label)];
    return { lesson, text: normalized(text.join(' ')), topics };
  });
}

type ReadyIndex = ReturnType<typeof indexReadyTasks>;

export function offeredMathTopics(index: ReadyIndex) {
  return mathTopics.filter(topic =>
    index.filter(entry => entry.topics.includes(topic)).length >= 2,
  );
}

export function filterReadyTasks(index: ReadyIndex, query: string, topic: ReadyTopic): Lesson[] {
  const terms = normalized(query).trim().split(/\s+/).filter(Boolean);
  return index.filter(({ lesson, text, topics }) =>
    (!topic || lesson.scene.environment === topic || topics.some(item => item.id === topic))
      && terms.every(term => text.includes(term)),
  ).map(({ lesson }) => lesson);
}
