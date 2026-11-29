import { afterEach, expect, it, vi } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { catalog } from '../content/catalog';
import type { LessonDocument } from '../library/storage';
import { createCloudClient, isAccountChange } from './client';

afterEach(() => setAppLocale('ru'));

const alice = { uid: '11111111-0000-4000-8000-000000000000', email: 'alice@example.test' };
const bob = { uid: '22222222-0000-4000-8000-000000000000', email: 'bob@example.test' };
const lessonId = '33333333-0000-4000-8000-000000000000';
const lesson: LessonDocument = { version: 2, lesson: catalog[0], notes: [] };
const updatedAt = '2026-11-28T16:00:00.000Z';
const saved = { revision: 2, updatedAt, document: lesson };

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status });
}

it('uses same-origin discovery and leaves absent or unrecognized APIs disabled', async () => {
  const send = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(json({ privateLibrary: true }))
    .mockResolvedValueOnce(json({ privateLibrary: true, scopedLogout: true }))
    .mockResolvedValueOnce(json({ privateLibrary: false }))
    .mockResolvedValueOnce(new Response('<html>', { status: 200 }))
    .mockResolvedValueOnce(new Response(null, { status: 404 }));
  const client = createCloudClient(send);
  await expect(client.discover()).resolves.toEqual({ scopedLogout: false });
  await expect(client.discover()).resolves.toEqual({ scopedLogout: true });
  for (let index = 0; index < 3; index += 1) await expect(client.discover()).resolves.toBeNull();
  expect(send).toHaveBeenCalledTimes(5);
  expect(send).toHaveBeenCalledWith('/motion/api/capabilities', expect.objectContaining({
    credentials: 'same-origin', cache: 'no-store', redirect: 'error',
  }));
});

it('distinguishes no session, a malformed session, and a confirmed shared login', async () => {
  const send = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(json({ error: { code: 'unauthenticated' } }, 401))
    .mockResolvedValueOnce(json({ uid: alice.uid }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(json({ ...alice, emailVerified: true, providers: ['google'] }));
  const client = createCloudClient(send);
  await expect(client.account()).resolves.toBeNull();
  await expect(client.account()).rejects.toMatchObject({ code: 'invalid-response' });
  const attempt = await client.loginWithPassword(alice.email, 'fixture-password', false);
  await expect(client.verifyAuthSession(attempt)).resolves.toEqual({ ...alice, emailVerified: true });
  expect(send.mock.calls.map(([path]) => path)).toEqual([
    '/api/auth/me', '/api/auth/me', '/api/auth/login', '/api/auth/me',
  ]);
  expect(send.mock.calls[2][1]).toMatchObject({
    method: 'POST', credentials: 'same-origin', body: JSON.stringify({ email: alice.email, password: 'fixture-password' }),
  });
});

it('scopes paginated private reads and parses only API missing-document responses as empty', async () => {
  const page = { lessons: [{ id: lessonId, title: 'Урок', revision: 2, updatedAt }], nextCursor: null };
  const send = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(json({ error: { code: 'not-found' } }, 404))
    .mockResolvedValueOnce(json(page))
    .mockResolvedValueOnce(json(saved))
    .mockResolvedValueOnce(new Response('<html>', { status: 404 }));
  const client = createCloudClient(send);
  await expect(client.getDraft(alice)).resolves.toBeNull();
  await expect(client.listLessons(alice, lessonId)).resolves.toEqual(page);
  await expect(client.getLesson(alice, lessonId)).resolves.toMatchObject({ revision: 2, document: { version: 2 } });
  await expect(client.getDraft(alice)).rejects.toMatchObject({ code: 'request-failed' });
  expect(send.mock.calls.map(([path]) => path)).toEqual([
    '/motion/api/draft', '/motion/api/lessons?after=' + lessonId,
    '/motion/api/lessons/' + lessonId, '/motion/api/draft',
  ]);
  for (const [, options] of send.mock.calls) {
    expect(options?.headers).toMatchObject({ 'X-Expected-Account': alice.uid });
  }
});

it('keeps the same creation identity and payload on an uncertain write retry', async () => {
  const send = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(json(alice))
    .mockRejectedValueOnce(new Error('connection dropped'))
    .mockResolvedValueOnce(json(alice))
    .mockResolvedValueOnce(json(saved));
  const client = createCloudClient(send);
  const attempt = { kind: 'lesson' as const, id: lessonId, revision: null, document: lesson };
  await expect(client.mutate(alice, attempt)).rejects.toMatchObject({ code: 'offline' });
  await expect(client.mutate(alice, attempt)).resolves.toBeUndefined();
  for (const index of [1, 3]) {
    const [path, options] = send.mock.calls[index];
    expect(path).toBe('/motion/api/lessons/' + lessonId);
    expect(options).toMatchObject({
      method: 'PUT', body: JSON.stringify({ document: lesson }),
      headers: { 'X-Expected-Account': alice.uid, 'If-None-Match': '*' },
    });
  }
});

it('writes only the reviewed revision and treats a conflict separately from an account switch', async () => {
  const send = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(json(alice))
    .mockResolvedValueOnce(json({ error: { code: 'conflict' }, current: { revision: 3 } }, 409))
    .mockResolvedValueOnce(json(alice))
    .mockResolvedValueOnce(json({ revision: 3, updatedAt }));
  const client = createCloudClient(send);
  const failure: unknown = await client.mutate(alice, { kind: 'draft', revision: 2, document: lesson })
    .catch(error => error);
  expect(failure).toMatchObject({ code: 'conflict', status: 409 });
  expect(isAccountChange(failure)).toBe(false);
  await expect(client.mutate(alice, { kind: 'delete', id: lessonId, revision: 2 })).resolves.toBeUndefined();
  expect(send.mock.calls[1][1]).toMatchObject({ method: 'PUT', headers: { 'If-Match': '"2"' } });
  expect(send.mock.calls[3][1]).toMatchObject({ method: 'DELETE', headers: { 'If-Match': '"2"' } });
});

it('blocks an already changed account before sending the authored document', async () => {
  const send = vi.fn<typeof fetch>().mockResolvedValueOnce(json(bob));
  const client = createCloudClient(send);
  const failure: unknown = await client.mutate(alice, { kind: 'draft', revision: null, document: lesson })
    .catch(error => error);
  expect(failure).toMatchObject({ code: 'account-changed' });
  expect(isAccountChange(failure)).toBe(true);
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0][0]).toBe('/api/auth/me');
});

it('detects the server account guard when a cookie changes during the write', async () => {
  const send = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(json(alice))
    .mockResolvedValueOnce(json({ error: { code: 'account-mismatch' } }, 409));
  const client = createCloudClient(send);
  const failure: unknown = await client.mutate(alice, { kind: 'draft', revision: null, document: lesson })
    .catch(error => error);
  expect(isAccountChange(failure)).toBe(true);
  expect(send.mock.calls[1][1]?.headers).toMatchObject({ 'X-Expected-Account': alice.uid });
});

it('asks the scoped backend to sign out in one request and rejects a switched account', async () => {
  const send = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(json({ error: { code: 'account-mismatch' } }, 409))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  const client = createCloudClient(send);
  const failure: unknown = await client.signOut(alice).catch(error => error);
  expect(isAccountChange(failure)).toBe(true);
  await expect(client.signOut(bob)).resolves.toBeUndefined();
  expect(send.mock.calls.map(([path, options]) => [path, options?.method, options?.headers])).toEqual([
    ['/motion/api/logout', 'POST', { Accept: 'application/json', 'Accept-Language': 'ru', 'X-Expected-Account': alice.uid }],
    ['/motion/api/logout', 'POST', { Accept: 'application/json', 'Accept-Language': 'ru', 'X-Expected-Account': bob.uid }],
  ]);
});

it('discovers the host email and password contract independently of lesson storage', async () => {
  const send = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(json({ error: { code: 'unknown-provider' } }, 400))
    .mockResolvedValueOnce(json({
      emailReturnSubjects: ['stereometry', 'motion'],
      providers: ['google', 'unknown', 'yandex'],
      authAccountResponse: true,
      passwordAccountScope: true,
    }));
  const client = createCloudClient(send);
  await expect(client.discoverAuth()).resolves.toBeNull();
  await expect(client.discoverAuth()).resolves.toEqual({
    motionEmail: true, authAccountResponse: true, passwordAccountScope: true, providers: ['google', 'yandex'],
  });
  expect(send.mock.calls.map(([path]) => path)).toEqual(['/api/auth/capabilities', '/api/auth/capabilities']);
});

it('requests Motion letters in the interface language without treating their neutral 204 as a session', async () => {
  const send = vi.fn<typeof fetch>().mockImplementation(async () => new Response(null, { status: 204 }));
  const client = createCloudClient(send);
  setAppLocale('en');
  await client.register(alice.email, 'fixture-password');
  await client.sendRecoveryLink(alice.email);
  setAppLocale('ru');
  await client.sendRecoveryLink(alice.email);
  expect(send.mock.calls.map(([path, request]) => [path, JSON.parse(String(request?.body))])).toEqual([
    ['/api/auth/register', { subject: 'motion', email: alice.email, password: 'fixture-password' }],
    ['/api/auth/send-link', { subject: 'motion', email: alice.email }],
    ['/api/auth/send-link', { subject: 'motion', email: alice.email }],
  ]);
  expect(send.mock.calls.map(([, request]) => new Headers(request?.headers).get('Accept-Language')))
    .toEqual(['en', 'en', 'ru']);
});

it('does not accept a stale or absent session after a password login succeeds', async () => {
  const send = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(null, { status: 204, headers: { 'X-Auth-Account': alice.uid } }))
    .mockResolvedValueOnce(json(bob))
    .mockResolvedValueOnce(json({ error: { code: 'unauthenticated' } }, 401))
    .mockResolvedValueOnce(json(alice));
  const client = createCloudClient(send);
  const identity = await client.loginWithPassword(alice.email, 'fixture-password', true);
  await expect(client.verifyAuthSession(identity)).rejects.toMatchObject({ code: 'login-unverified' });
  await expect(client.verifyAuthSession(identity)).rejects.toMatchObject({ code: 'login-unverified' });
  await expect(client.verifyAuthSession(identity)).resolves.toEqual(alice);
  expect(send.mock.calls.map(([path]) => path)).toEqual([
    '/api/auth/login', '/api/auth/me', '/api/auth/me', '/api/auth/me',
  ]);
});

it('checks callback identity with a retry of /me instead of reusing a consumed token', async () => {
  const send = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(null, { status: 204, headers: { 'X-Auth-Account': alice.uid } }))
    .mockRejectedValueOnce(new TypeError('Network unavailable'))
    .mockResolvedValueOnce(json(alice));
  const client = createCloudClient(send);
  const expected = await client.confirmEmail('fixture-token', true);
  await expect(client.verifyAuthSession(expected)).rejects.toMatchObject({ code: 'session-check-failed' });
  await expect(client.verifyAuthSession(expected)).resolves.toEqual(alice);
  expect(send.mock.calls.map(([path]) => path)).toEqual([
    '/api/auth/confirm', '/api/auth/me', '/api/auth/me',
  ]);
  expect(send.mock.calls[0][1]).toMatchObject({
    method: 'POST', referrerPolicy: 'no-referrer', body: JSON.stringify({ token: 'fixture-token' }),
  });
});

it('scopes password setting for a provider account without including an old password', async () => {
  const changedAccount = { ...alice, hasPassword: true, emailVerified: false };
  const send = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(null, { status: 204, headers: { 'X-Auth-Account': alice.uid } }))
    .mockResolvedValueOnce(json(changedAccount));
  const client = createCloudClient(send);
  const expected = await client.changePassword(alice, undefined, 'fixture-password', true);
  expect(send.mock.calls[0]).toEqual(['/api/auth/password', expect.objectContaining({
    method: 'POST',
    headers: expect.objectContaining({ 'X-Expected-Account': alice.uid }),
    body: JSON.stringify({ next: 'fixture-password' }),
  })]);
  await expect(client.verifyAuthSession(expected)).resolves.toEqual(changedAccount);
});

it('sends and reads canonical event documents with their complete private notebook', async () => {
  const document: LessonDocument = {
    ...lesson,
    lesson: catalog.find(item => item.id === 'river-current-from-return')!,
    notes: [{ id: 'private-step', text: 'My private note', at: '2/3' }],
  };
  const eventRecord = { ...saved, document: { ...document, version: 4 } };
  const send = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(json(alice))
    .mockResolvedValueOnce(json(eventRecord))
    .mockResolvedValueOnce(json(alice))
    .mockResolvedValueOnce(json(eventRecord))
    .mockResolvedValueOnce(json(eventRecord))
    .mockResolvedValueOnce(json(eventRecord));
  const client = createCloudClient(send);
  await client.mutate(alice, { kind: 'draft', document, revision: 1 });
  await client.mutate(alice, { kind: 'lesson', id: lessonId, document, revision: 1 });
  for (const index of [1, 3]) {
    const options = send.mock.calls[index][1]!;
    expect(JSON.parse(String(options.body))).toEqual({ document: eventRecord.document });
  }
  await expect(client.getDraft(alice)).resolves.toEqual(eventRecord);
  await expect(client.getLesson(alice, lessonId)).resolves.toEqual(eventRecord);
});
