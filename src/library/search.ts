import { displayBuiltinTitle } from '../content/builtinLocale';
import { catalogDifficultyFor, catalogDifficultyLevels, type CatalogDifficulty } from '../content/catalogDifficulty';
import { generateStatementQuestion } from '../content/statement';
import type { BankSetting } from '../content/taskbookMetadata';
import { appLocale } from '../i18n/locale';
import { mathTopics, mathTopicsFor, shortMathTopicLabel, type MathTopicId } from '../content/catalogTopics';
import { resolveStatement } from '../content/statementBindings';
import type { Lesson } from '../domain/model';
import type { LessonDocument } from './storage';
import { catalogSettingLabel } from './catalogSetting';

export type ReadyTopic = BankSetting | MathTopicId | '';

export interface PracticeMetadata {
  family: string;
  setting?: BankSetting;
  alternativeTitle?: string;
}

export interface ReadyContent {
  documentFor?: (lesson: Lesson) => LessonDocument;
  metadataFor?: (id: string) => PracticeMetadata | undefined;
}

interface ReadyFilters {
  query: string;
  topic?: MathTopicId | '';
  environment?: BankSetting | '';
  difficulty?: CatalogDifficulty | '';
}

export function normalizedSearchText(value: string): string {
  return value.toLocaleLowerCase(appLocale()).replaceAll('ё', 'е');
}

export function searchTerms(value: string): string[] {
  return normalizedSearchText(value).trim().split(/\s+/).filter(Boolean);
}

function excerpt(value: string, maxLength: number): string {
  const text = value.replace(/\s+/gu, ' ');
  if (text.length <= maxLength) return text;
  const boundary = text.lastIndexOf(' ', maxLength);
  return text.slice(0, boundary > 0 ? boundary : maxLength) + '…';
}

function questionExcerpt(question: string, sentences: Intl.Segmenter): string {
  const maxLength = 165;
  if (question.length <= maxLength) return excerpt(question, maxLength);
  const prompt = question.split(/(?<=\.)\s+(?=1\s+[–—]\s)/u, 1)[0];
  const parts = Array.from(sentences.segment(prompt), ({ segment }) => segment.trim());
  return excerpt(parts.reverse().find(part => part.endsWith('?')) ?? prompt, maxLength);
}

export function indexReadyTasks(catalog: readonly Lesson[], { documentFor, metadataFor }: ReadyContent = {}) {
  const sentences = new Intl.Segmenter(appLocale(), { granularity: 'sentence' });
  return catalog.map(lesson => {
    const topics = mathTopicsFor(lesson.id);
    const metadata = metadataFor?.(lesson.id);
    const title = displayBuiltinTitle(lesson.id, lesson.title);
    const setting = metadata?.setting ?? lesson.scene.environment;
    const difficulty = catalogDifficultyFor(lesson.id);
    const level = catalogDifficultyLevels.find(item => item.id === difficulty);
    const statement = resolveStatement(documentFor?.(lesson) ?? { lesson }).text.trim();
    const prompt = generateStatementQuestion(lesson).trim();
    // Highlight the question only if it is already part of the displayed wording.
    const question = prompt && statement.endsWith(prompt) ? prompt : '';
    const condition = question ? statement.slice(0, -question.length).trimEnd() : statement;
    const text = [
      title, catalogSettingLabel(setting), level?.label, statement,
      ...topics.flatMap(topic => [topic.label, shortMathTopicLabel(topic)]),
    ];
    if (metadata) text.push(metadata.family, metadata.alternativeTitle);
    return {
      lesson, title, setting, topics, level,
      text: normalizedSearchText(text.join(' ')),
      condition: excerpt(condition, 165),
      question: questionExcerpt(question, sentences),
    };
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
  return index.filter(({ setting, text, topics, level }) =>
    (!environment || setting === environment)
    && (!topic || topics.some(item => item.id === topic))
    && (!difficulty || level?.id === difficulty)
    && terms.every(term => text.includes(term)),
  );
}

export function filterReadyTasks(index: ReadyIndex, query: string, topic: ReadyTopic): Lesson[] {
  const filters = topic.startsWith('math:') ? { topic: topic as MathTopicId } : { environment: topic as BankSetting | '' };
  return matchReadyTasks(index, { query, ...filters }).map(({ lesson }) => lesson);
}
