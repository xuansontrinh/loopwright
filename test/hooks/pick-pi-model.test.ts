import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';

const { pickPiModel } = await import(pathToFileURL(resolve(__dirname, '../../content/hooks/lib.mjs')).href);

it.each([
  ['a dated copy of a version', 'opus', ['claude-opus-4-5-20251101', 'claude-opus-4-5'], 'claude-opus-4-5'],
  ['a version named before the family', 'sonnet', ['claude-3-7-sonnet', 'claude-3-5-sonnet'], 'claude-3-7-sonnet'],
  ['a family that is the whole name', 'grok', ['grok-4', 'grok-4.1', 'grok-5-fast'], 'grok-4.1'],
  ['a family of which only a dated copy is listed', 'opus', ['claude-opus-4-20250514'], undefined],
])('the newest pi model of a family with %s', (_case, family, ids, expected) => {
  const listed = ids.map((id) => ({ provider: 'p', id }));
  expect(pickPiModel(listed, family, 'p')?.id).toBe(expected);
});
