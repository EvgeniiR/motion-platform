import { environmentLabels } from '../app/labels';
import { generateStatement } from '../content/catalog';
import type { Environment, Lesson } from '../domain/model';

function normalized(value: string): string {
  return value.toLocaleLowerCase('ru-RU').replaceAll('ё', 'е');
}

export function indexReadyTasks(catalog: readonly Lesson[]) {
  return catalog.map(lesson => ({
    lesson,
    text: normalized([lesson.title, environmentLabels[lesson.scene.environment], generateStatement(lesson)].join(' ')),
  }));
}

export function filterReadyTasks(index: ReturnType<typeof indexReadyTasks>, query: string, topic: Environment | ''): Lesson[] {
  const terms = normalized(query).trim().split(/\s+/).filter(Boolean);
  return index.filter(({ lesson, text }) =>
    (!topic || lesson.scene.environment === topic) && terms.every(term => text.includes(term)),
  ).map(({ lesson }) => lesson);
}
