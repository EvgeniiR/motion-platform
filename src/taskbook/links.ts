export type TaskLink = { kind: 'task' | 'copy'; token: string }

export function parseTaskLink(url: URL): TaskLink | 'invalid' | undefined {
  const task = url.searchParams.getAll('task');
  const copy = url.searchParams.getAll('copy');
  if (!task.length && !copy.length) return undefined;
  if (task.length + copy.length !== 1) return 'invalid';
  const token = task[0] ?? copy[0];
  if (!isToken(token)) return 'invalid';
  return { kind: task.length ? 'task' : 'copy', token };
}

export function isToken(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{32}$/.test(value);
}

export function taskUrl(target: TaskLink, origin: string): string {
  const url = new URL(import.meta.env.BASE_URL, origin);
  url.searchParams.set(target.kind, target.token);
  return url.href;
}

export function withoutTaskLink(url: URL): string {
  const remaining = new URL(url);
  remaining.searchParams.delete('task');
  remaining.searchParams.delete('copy');
  return remaining.pathname + remaining.search + remaining.hash;
}
