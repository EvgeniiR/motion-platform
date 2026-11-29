import { tr } from '../i18n/messages';
import { CloudError, createCloudClient, isAccountChange, type Account } from '../cloud/client';
import { decodeTaskSnapshot, type TaskSnapshot } from '../sharing/snapshot';
import { isToken, type TaskLink } from './links';

export type TaskbookTransport = Pick<ReturnType<typeof createCloudClient>, 'motionRequest' | 'scoped' | 'account' | 'verifyAccount'>;
export type TaskbookClient = ReturnType<typeof createTaskbookClient>;

export interface PublicTask {
  token: string;
  title: string;
  byline: string | null;
}

export interface OwnedTask extends PublicTask, TaskLink {
  state: 'active' | 'withdrawn' | 'revoked';
}

export interface TaskDetails {
  snapshot: TaskSnapshot;
  byline: string | null;
}

export interface TaskPage<T> {
  items: T[];
  nextCursor: string | null;
}

function record(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new CloudError('invalid-response');
  return value as Record<string, unknown>;
}

function readByline(value: unknown): string | null {
  if (value === null || typeof value === 'string') return value;
  throw new CloudError('invalid-response');
}

function readReceipt(value: Record<string, unknown>): string {
  const { token, createdAt } = value;
  if (!isToken(token) || typeof createdAt !== 'string' || !Number.isFinite(Date.parse(createdAt))) {
    throw new CloudError('invalid-response');
  }
  return token;
}

function readPublicItem(value: unknown): PublicTask {
  const item = record(value);
  const token = readReceipt(item);
  if (typeof item.title !== 'string') throw new CloudError('invalid-response');
  return { token, title: item.title, byline: readByline(item.byline) };
}

function ownedState(kind: TaskLink['kind'], active: unknown): OwnedTask['state'] {
  if (typeof active !== 'boolean') throw new CloudError('invalid-response');
  if (active) return 'active';
  return kind === 'task' ? 'withdrawn' : 'revoked';
}

function readOwnedItem(value: unknown): OwnedTask {
  const item = record(value);
  if (item.kind !== 'share' && item.kind !== 'publication') {
    throw new CloudError('invalid-response');
  }
  const kind = item.kind === 'share' ? 'copy' : 'task';
  return { ...readPublicItem(item), kind, state: ownedState(kind, item.active) };
}

function readPage<T>(value: unknown, field: string, readItem: (value: unknown) => T): TaskPage<T> {
  const page = record(value);
  const rawItems = page[field];
  if (!Array.isArray(rawItems) || (page.nextCursor !== null && !isToken(page.nextCursor))) {
    throw new CloudError('invalid-response');
  }
  return { items: rawItems.map(readItem), nextCursor: page.nextCursor };
}

function withQuery(path: string, search?: string, after?: string): string {
  const query = new URLSearchParams();
  if (search) query.set('q', search);
  if (after !== undefined) {
    if (!isToken(after)) throw new CloudError('invalid-token');
    query.set('after', after);
  }
  return query.size ? path + '?' + query.toString() : path;
}

function collectionPath(kind: TaskLink['kind']): string {
  return kind === 'task' ? '/publications' : '/shares';
}

function taskPath({ kind, token }: TaskLink): string {
  if (!isToken(token)) throw new CloudError('invalid-token');
  return collectionPath(kind) + '/' + token;
}

export function createTaskbookClient(transport: TaskbookTransport) {
  return {
    account: transport.account,
    async listPublic(text: string, after?: string): Promise<TaskPage<PublicTask>> {
      const raw = await transport.motionRequest(withQuery('/taskbook', text, after), 'GET');
      return readPage(raw, 'tasks', readPublicItem);
    },
    async read(target: TaskLink): Promise<TaskDetails> {
      const item = record(await transport.motionRequest(taskPath(target), 'GET'));
      if (readReceipt(item) !== target.token) throw new CloudError('invalid-response');
      const byline = readByline(item.byline);
      try {
        return { snapshot: decodeTaskSnapshot(item.snapshot), byline };
      } catch (error) {
        throw new CloudError('invalid-document', undefined, error);
      }
    },
    async listOwned(account: Account, after?: string): Promise<TaskPage<OwnedTask>> {
      const raw = await transport.scoped(withQuery('/my-snapshots', undefined, after), account);
      await transport.verifyAccount(account);
      return readPage(raw, 'snapshots', readOwnedItem);
    },
    async create(account: Account, mode: 'share' | 'publish', requestId: string, snapshot: TaskSnapshot, byline?: string): Promise<OwnedTask> {
      const kind = mode === 'share' ? 'copy' : 'task';
      const author = kind === 'task' ? byline : undefined;
      await transport.verifyAccount(account);
      const response = record(await transport.scoped(collectionPath(kind), account, 'POST', {}, { requestId, snapshot, byline: author }));
      await transport.verifyAccount(account);
      return { kind, token: readReceipt(response), title: snapshot.lesson.title, byline: author ?? null, state: ownedState(kind, response.active) };
    },
    async change(account: Account, action: 'revoke' | 'withdraw', task: OwnedTask): Promise<void> {
      if ((action === 'revoke') !== (task.kind === 'copy')) throw new CloudError('invalid-action');
      await transport.verifyAccount(account);
      const response = await transport.scoped(taskPath(task), account, 'DELETE');
      await transport.verifyAccount(account);
      if (response !== undefined) throw new CloudError('invalid-response');
    },
  };
}

export function isUnavailableTaskLink(error: unknown): boolean {
  return error instanceof CloudError && (error.status === 404 || error.status === 410 || error.code === 'invalid-token');
}

export function taskbookError(error: unknown): string {
  if (isAccountChange(error)) return tr('Сеанс аккаунта изменился. Проверьте, в какой аккаунт вы вошли.', 'Your account session changed. Check which account you’re signed in to.');
  if (isUnavailableTaskLink(error)) return tr('Эта ссылка больше недоступна.', 'This link is no longer available.');
  if (error instanceof CloudError) {
    if (error.code === 'invalid-document') return tr('Эту задачу нельзя открыть в данной версии приложения.', 'This problem requires a compatible version of the app.');
    if (error.code === 'invalid-snapshot') return tr('Не удалось прочитать данные копии урока. Проверьте настройки урока и попробуйте ещё раз.', 'Couldn’t read the lesson copy. Check the lesson settings and try again.');
    if (error.code === 'invalid-search') return tr('Введите запрос длиной не больше 200 знаков.', 'Enter a search query of up to 200 characters.');
    if (error.code === 'invalid-title') return tr('Введите название задачи длиной от 1 до 160 знаков.', 'Enter a problem title between 1 and 160 characters.');
    if (error.code === 'invalid-byline') return tr('Имя автора должно содержать не более 100 знаков.', 'The author’s name can contain at most 100 characters.');
    if (error.status === 413) return tr('Копия урока слишком большая, чтобы поделиться ею или опубликовать её.', 'The lesson copy is too large to share or publish.');
    if (error.status === 429) return tr('Слишком много запросов. Попробуйте чуть позже.', 'Too many requests. Try again in a moment.');
    if (error.code === 'request-id-conflict') return tr('В предыдущей попытке отправили другую версию. Закройте предпросмотр и начните заново.', 'A different version was submitted on the previous attempt. Close the preview and start again.');
    if (error.code === 'offline' || (error.status !== undefined && error.status >= 500)) {
      return tr('Не удалось подключиться к задачнику. Попробуйте ещё раз.', 'Couldn’t reach the problem book. Try again.');
    }
  }
  return tr('Не удалось завершить действие. Попробуйте ещё раз.', 'Couldn’t complete the action. Try again.');
}
