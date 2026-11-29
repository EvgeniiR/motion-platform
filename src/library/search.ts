import { displayBuiltinTitle } from '../content/builtinLocale';
import { difficultyLabel, type BankSetting } from '../content/taskbookMetadata';
import { appLocale } from '../i18n/locale';
import { mathTopics, mathTopicsFor, type MathTopicId } from '../content/catalogTopics';
import { resolveStatement } from '../content/statementBindings';
import type { Lesson } from '../domain/model';
import type { LessonDocument } from './storage';
import { catalogSettingLabel } from './catalogSetting';

export type ReadyTopic = BankSetting | MathTopicId | '';
export type PracticeDifficulty = 'Базовый' | 'Профильный' | 'Сложный';

export interface PracticeMetadata {
  family: string;
  setting?: BankSetting;
  source: { url: string; label: string };
  attribution: string;
  origin: 'authored' | 'source-model';
  difficulty?: PracticeDifficulty;
}

export interface ReadyContent {
  documentFor?: (lesson: Lesson) => LessonDocument;
  metadataFor?: (id: string) => PracticeMetadata | undefined;
}

interface ReadyFilters {
  query: string;
  topic?: MathTopicId | '';
  environment?: BankSetting | '';
  difficulty?: PracticeDifficulty | '';
}

export function normalizedSearchText(value: string): string {
  return value.toLocaleLowerCase(appLocale()).replaceAll('ё', 'е');
}

export function searchTerms(value: string): string[] {
  return normalizedSearchText(value).trim().split(/\s+/).filter(Boolean);
}

export function indexReadyTasks(catalog: readonly Lesson[], { documentFor, metadataFor }: ReadyContent = {}) {
  return catalog.map(lesson => {
    const topics = mathTopicsFor(lesson.id);
    const metadata = metadataFor?.(lesson.id);
    const title = displayBuiltinTitle(lesson.id, lesson.title);
    const setting = metadata?.setting ?? lesson.scene.environment;
    const text = [
      title, catalogSettingLabel(setting),
      resolveStatement(documentFor?.(lesson) ?? { lesson }).text,
      ...topics.map(topic => topic.label),
    ];
    if (metadata) text.push(
      metadata.attribution, metadata.family, metadata.difficulty ? difficultyLabel(metadata.difficulty) : '', metadata.source.label,
    );
    return { lesson, title, setting, text: normalizedSearchText(text.join(' ')), topics, metadata };
  });
}

type ReadyIndex = ReturnType<typeof indexReadyTasks>;

export function offeredMathTopics(index: ReadyIndex) {
  const counts = new Map<MathTopicId, number>();
  for (const entry of index) {
    for (const { id } of entry.topics) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return mathTopics.filter(topic => (counts.get(topic.id) ?? 0) >= 2);
}

export function matchReadyTasks(index: ReadyIndex, { query, topic, environment, difficulty }: ReadyFilters): ReadyIndex {
  const terms = searchTerms(query);
  return index.filter(({ setting, text, topics, metadata }) =>
    (!environment || setting === environment)
    && (!topic || topics.some(item => item.id === topic))
    && (!difficulty || metadata?.difficulty === difficulty)
    && terms.every(term => text.includes(term)),
  );
}

export function filterReadyTasks(index: ReadyIndex, query: string, topic: ReadyTopic): Lesson[] {
  const filters = topic.startsWith('math:') ? { topic: topic as MathTopicId } : { environment: topic as BankSetting | '' };
  return matchReadyTasks(index, { query, ...filters }).map(({ lesson }) => lesson);
}
