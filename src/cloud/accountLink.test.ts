import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { providerSignInUrl, readAccountLink } from './accountLink';

afterEach(() => setAppLocale('ru'));

const token = 'a'.repeat(43);

it('recognizes the Motion confirmation or reset fragment on the canonical workspace URL', () => {
  expect(readAccountLink(new URL('https://example.test/motion/?lang=en#confirm=' + token)))
    .toEqual({ kind: 'confirm', token });
  expect(readAccountLink(new URL('https://example.test/motion/#reset=' + token)))
    .toEqual({ kind: 'reset', token });
  expect(readAccountLink(new URL('https://example.test/stereometry/#confirm=' + token))).toBeUndefined();
  expect(readAccountLink(new URL('https://example.test/motion/?confirm=' + token))).toBeUndefined();
});

it('treats malformed or ambiguous fragments as invalid callbacks', () => {
  for (const fragment of ['reset=', 'reset=%FF', 'reset=example', 'reset=' + token + '&confirm=' + token,
    'reset=' + token + '&reset=' + token]) {
    const result = readAccountLink(new URL('https://example.test/motion/#' + fragment));
    expect(result?.token).toBeNull();
  }
});

it('adds the English Motion return path while preserving the legacy Russian path', () => {
  expect(providerSignInUrl('google')).toBe('/api/auth/google?next=%2Fmotion%2F');
  setAppLocale('en');
  const request = new URL(providerSignInUrl('yandex'), 'https://example.test');
  expect(request.pathname).toBe('/api/auth/yandex');
  expect(request.searchParams.get('next')).toBe('/motion/?lang=en');
});
