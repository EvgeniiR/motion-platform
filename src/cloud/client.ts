import { decodeLessonDocument, type LessonDocument } from '../library/storage';

const motionApi = '/motion/api';
const authApi = '/api/auth';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface CloudCapabilities {
  scopedLogout: boolean;
  taskbook?: true;
}

export interface Account {
  uid: string;
  email: string;
}

interface Revision {
  revision: number;
  updatedAt: string;
}

export interface RemoteLesson extends Revision {
  document: LessonDocument;
}

export interface LessonSummary extends Revision {
  id: string;
  title: string;
}

export interface LessonPage {
  lessons: LessonSummary[];
  nextCursor: string | null;
}

export type CloudMutation =
  | { kind: 'draft'; revision: number | null; document: LessonDocument }
  | { kind: 'lesson'; id: string; revision: number | null; document: LessonDocument }
  | { kind: 'delete'; id: string; revision: number };

export class CloudError extends Error {
  constructor(readonly code: string, readonly status?: number, cause?: unknown) {
    super(code, { cause });
    this.name = 'CloudError';
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new CloudError('invalid-response');
  }
  return value as Record<string, unknown>;
}

function readRevision(value: Record<string, unknown>): Revision {
  const { revision, updatedAt } = value;
  if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1
    || typeof updatedAt !== 'string' || !Number.isFinite(Date.parse(updatedAt))) {
    throw new CloudError('invalid-response');
  }
  return { revision, updatedAt };
}

function readLesson(value: unknown): RemoteLesson {
  const record = asRecord(value);
  const revision = readRevision(record);
  try {
    return { ...revision, document: decodeLessonDocument(record.document) };
  } catch (error) {
    throw new CloudError('invalid-document', undefined, error);
  }
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && uuid.test(value);
}

function lessonPath(id: string): string {
  if (!isId(id)) throw new CloudError('invalid-id');
  return '/lessons/' + id;
}

function readSummary(value: unknown): LessonSummary {
  const record = asRecord(value);
  if (!isId(record.id) || typeof record.title !== 'string') throw new CloudError('invalid-response');
  return { id: record.id, title: record.title, ...readRevision(record) };
}

export function createCloudClient(send: typeof fetch = globalThis.fetch.bind(globalThis)) {
  async function request(
    path: string,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    headers: Record<string, string> = {},
    body?: unknown,
  ): Promise<unknown> {
    let response: Response;
    try {
      response = await send(path, {
        method,
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        headers: body === undefined
          ? { Accept: 'application/json', ...headers }
          : { Accept: 'application/json', 'Content-Type': 'application/json', ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      throw new CloudError('offline', undefined, error);
    }
    if (response.status === 204) return undefined;
    const payload: unknown = await response.json().catch(() => null);
    if (response.ok) return payload;
    const code = (payload as { error?: { code?: unknown } } | null)?.error?.code;
    throw new CloudError(typeof code === 'string' ? code : 'request-failed', response.status);
  }

  async function account(): Promise<Account | null> {
    try {
      const { uid, email } = asRecord(await request(authApi + '/me', 'GET'));
      if (typeof uid !== 'string' || !uid || typeof email !== 'string' || !email) {
        throw new CloudError('invalid-response');
      }
      return { uid, email };
    } catch (error) {
      if (error instanceof CloudError && error.status === 401) return null;
      throw error;
    }
  }

  async function verifyAccount(expected: Account): Promise<void> {
    const actual = await account();
    if (actual?.uid !== expected.uid) throw new CloudError('account-changed');
  }

  function motionRequest(path: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    headers: Record<string, string> = {}, body?: unknown): Promise<unknown> {
    return request(motionApi + path, method, headers, body);
  }

  function scoped(path: string, account: Account, method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET',
    headers: Record<string, string> = {}, body?: unknown): Promise<unknown> {
    return motionRequest(path, method, { ...headers, 'X-Expected-Account': account.uid }, body);
  }

  async function read(path: string, account: Account): Promise<RemoteLesson | null> {
    try {
      return readLesson(await scoped(path, account));
    } catch (error) {
      if (error instanceof CloudError && error.status === 404 && error.code === 'not-found') return null;
      throw error;
    }
  }

  return {
    async discover(): Promise<CloudCapabilities | null> {
      try {
        const capabilities = asRecord(await request(motionApi + '/capabilities', 'GET'));
        if (capabilities.privateLibrary === true) return {
          scopedLogout: capabilities.scopedLogout === true,
          ...(capabilities.taskbook === true && capabilities.snapshots === true ? { taskbook: true as const } : {}),
        };
      } catch {
        // The build keeps its device library if the optional host is absent.
      }
      return null;
    },
    account,
    motionRequest,
    scoped,
    verifyAccount,
    async signIn(email: string, password: string): Promise<Account> {
      await request(authApi + '/login', 'POST', {}, { email, password });
      const user = await account();
      if (!user) throw new CloudError('login-unverified');
      return user;
    },
    async signOut(account: Account): Promise<void> {
      if (await scoped('/logout', account, 'POST') !== undefined) throw new CloudError('invalid-response');
    },
    getDraft: (account: Account) => read('/draft', account),
    getLesson: (account: Account, id: string) => read(lessonPath(id), account),
    async listLessons(account: Account, after?: string): Promise<LessonPage> {
      if (after !== undefined && !isId(after)) throw new CloudError('invalid-id');
      const path = after ? '/lessons?after=' + after : '/lessons';
      const { lessons, nextCursor } = asRecord(await scoped(path, account));
      if (!Array.isArray(lessons) || (nextCursor !== null && !isId(nextCursor))) {
        throw new CloudError('invalid-response');
      }
      return { lessons: lessons.map(readSummary), nextCursor };
    },
    async mutate(account: Account, mutation: CloudMutation): Promise<void> {
      await verifyAccount(account);
      const path = mutation.kind === 'draft' ? '/draft' : lessonPath(mutation.id);
      const headers: Record<string, string> = mutation.revision === null
        ? { 'If-None-Match': '*' }
        : { 'If-Match': '"' + mutation.revision + '"' };
      if (mutation.kind === 'delete') {
        readRevision(asRecord(await scoped(path, account, 'DELETE', headers)));
      } else {
        readLesson(await scoped(path, account, 'PUT', headers, { document: mutation.document }));
      }
    },
  };
}

export function isAccountChange(error: unknown): boolean {
  return error instanceof CloudError
    && (error.status === 401 || error.code === 'account-mismatch' || error.code === 'account-changed');
}
