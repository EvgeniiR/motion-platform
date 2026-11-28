import { describe, expect, it, vi } from 'vitest';
import { createCloudClient } from '../cloud/client';
import { catalog } from '../content/catalog';
import { createTaskSnapshot } from '../sharing/snapshot';
import { createTaskbookClient, isUnavailableTaskLink, taskbookError } from './client';
import { parseTaskLink, taskUrl, withoutTaskLink } from './links';

const token = 'A'.repeat(32);
const later = 'B'.repeat(32);
const publication = { token, kind: 'task' as const };
const createdAt = '2026-11-28T18:00:00Z';
const owner = { uid: 'owner-id', email: 'private@example.test' };
const other = { uid: 'other-id', email: 'other@example.test' };
const requestId = '47db5fc6-07c3-4811-98ac-04eace9b82f8';
const snapshot = createTaskSnapshot({ version: 2, lesson: catalog[0], notes: [] }, {});

describe('public task links', () => {
  it('keeps the app prefix and rejects ambiguous or malformed links', () => {
    const link = new URL(taskUrl(publication, 'https://mathplatform.example'));
    expect(link.pathname).toBe('/motion/');
    expect(parseTaskLink(link)).toEqual(publication);
    link.searchParams.set('from', 'classroom');
    link.hash = 'tools';
    expect(withoutTaskLink(link)).toBe('/motion/?from=classroom#tools');
    link.searchParams.set('copy', later);
    expect(parseTaskLink(link)).toBe('invalid');
    expect(parseTaskLink(new URL('https://mathplatform.example/motion/?copy=%2F'))).toBe('invalid');
  });

  it('retains the query through pagination and reads guest snapshots without an account header', async () => {
    const send = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({
        tasks: [{ token, title: snapshot.lesson.title, createdAt, byline: null }], nextCursor: later,
      }))
      .mockResolvedValueOnce(Response.json({ token, snapshot, createdAt, byline: null }));
    const client = createTaskbookClient(createCloudClient(send));
    expect((await client.listPublic('круг & вода', later)).nextCursor).toBe(later);
    expect(await client.read(publication)).toEqual({ snapshot, byline: null });
    const url = new URL(String(send.mock.calls[0][0]), 'https://example.test');
    expect(url.pathname).toBe('/motion/api/taskbook');
    expect(url.searchParams.get('q')).toBe('круг & вода');
    expect(url.searchParams.get('after')).toBe(later);
    for (const [, options] of send.mock.calls) {
      expect(options?.method).toBe('GET');
      expect(new Headers(options?.headers).has('X-Expected-Account')).toBe(false);
    }
    expect(send.mock.calls[1][0]).toBe('/motion/api/publications/' + token);
  });

  it('reports a revoked copy as unavailable', async () => {
    const fetchCopy = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({ error: { code: 'not-found' } }, { status: 404 }),
    );
    const client = createTaskbookClient(createCloudClient(fetchCopy));
    await expect(client.read({ kind: 'copy', token }).catch(error => ({
      message: taskbookError(error), unavailable: isUnavailableTaskLink(error),
    }))).resolves.toEqual({ message: 'Эта ссылка больше недоступна.', unavailable: true });
    expect(fetchCopy.mock.calls[0][0]).toBe('/motion/api/shares/' + token);
  });
  it('distinguishes a temporary service failure from an unavailable link', async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 503 }));
    const client = createTaskbookClient(createCloudClient(send));
    await expect(client.read(publication).catch(isUnavailableTaskLink)).resolves.toBe(false);
  });
});

describe('publication ownership', () => {
  it('posts snapshot and requested byline with the scoped account, never a profile name', async () => {
    const send = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(owner))
      .mockResolvedValueOnce(Response.json({ token, createdAt, active: true }))
      .mockResolvedValueOnce(Response.json(owner));
    const client = createTaskbookClient(createCloudClient(send));
    await expect(client.create(owner, 'publish', requestId, snapshot, 'Автор задачника')).resolves.toMatchObject({
      token, state: 'active', byline: 'Автор задачника',
    });
    const [path, options] = send.mock.calls[1];
    expect(path).toBe('/motion/api/publications');
    expect(options?.method).toBe('POST');
    expect(new Headers(options?.headers).get('X-Expected-Account')).toBe(owner.uid);
    expect(JSON.parse(String(options?.body))).toEqual({ requestId, snapshot, byline: 'Автор задачника' });
    expect(String(options?.body)).not.toContain(owner.email);
  });

  it.each([
    ['share', 'copy', 'revoked'],
    ['publish', 'task', 'withdrawn'],
  ] as const)('reconciles an exact %s replay with the current owner state', async (mode, kind, state) => {
    const send = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(owner))
      .mockResolvedValueOnce(Response.json({ token, createdAt, active: false }))
      .mockResolvedValueOnce(Response.json(owner));
    const client = createTaskbookClient(createCloudClient(send));
    await expect(client.create(owner, mode, requestId, snapshot)).resolves.toMatchObject({ token, kind, state });
  });

  it('does not post if the account changed, and discards a previous account’s list after a change', async () => {
    const send = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(other))
      .mockResolvedValueOnce(Response.json({ snapshots: [], nextCursor: null }))
      .mockResolvedValueOnce(Response.json(other));
    const client = createTaskbookClient(createCloudClient(send));
    await expect(client.create(owner, 'share', requestId, snapshot)).rejects.toMatchObject({ code: 'account-changed' });
    await expect(client.listOwned(owner)).rejects.toMatchObject({ code: 'account-changed' });
    expect(send.mock.calls.map(([path, options]) => [path, options?.method])).toEqual([
      ['/api/auth/me', 'GET'], ['/motion/api/my-snapshots', 'GET'], ['/api/auth/me', 'GET'],
    ]);
  });

  it('distinguishes withdrawn public tasks from revoked copies and uses the actual delete route', async () => {
    const send = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({
        snapshots: [
          { kind: 'publication', token, title: 'A', byline: null, createdAt, active: false },
          { kind: 'share', token: later, title: 'B', byline: null, createdAt, active: false },
        ], nextCursor: null,
      }))
      .mockResolvedValueOnce(Response.json(owner))
      .mockResolvedValueOnce(Response.json(owner))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(Response.json(owner));
    const client = createTaskbookClient(createCloudClient(send));
    const { items } = await client.listOwned(owner);
    expect(items.map(item => item.state)).toEqual(['withdrawn', 'revoked']);
    await expect(client.change(owner, 'revoke', items[0])).rejects.toMatchObject({ code: 'invalid-action' });
    await client.change(owner, 'withdraw', items[0]);
    const [path, options] = send.mock.calls[3];
    expect(path).toBe('/motion/api/publications/' + token);
    expect(options?.method).toBe('DELETE');
    expect(new Headers(options?.headers).get('X-Expected-Account')).toBe(owner.uid);
  });
});
