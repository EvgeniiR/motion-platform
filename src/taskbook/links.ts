import { lessonLinkUrl, readLessonLink } from '../app/lessonLinks';

export { withoutLessonLink as withoutTaskLink } from '../app/lessonLinks';

export type TaskLink = { kind: 'task' | 'copy'; token: string }

export function parseTaskLink(url: URL): TaskLink | 'invalid' | undefined {
  const link = readLessonLink(url);
  if (!link || link.kind === 'lesson') return undefined;
  if (!isToken(link.value)) return 'invalid';
  return { kind: link.kind, token: link.value };
}

export function isToken(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{32}$/.test(value);
}

export function taskUrl(target: TaskLink, origin: string): string {
  return lessonLinkUrl(target.kind, target.token, origin);
}
