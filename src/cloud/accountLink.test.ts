import { expect, it } from 'vitest';
import { readAccountLink } from './accountLink';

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
