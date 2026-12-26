import { expect, it } from 'vitest';
import { lines, readRepoFile } from './helpers.js';

it.each([
  ['the enforcement reference', 'docs/enforcement.md', 'pi does not trust the project:', /nothing can warn you/],
  ['the dogfood checklist', 'docs/dogfood-checklist.md', 'pi --no-approve', /no warning appears/],
])('%s promises no warning in a project pi does not trust', (_page, file, topic, noWarning) => {
  const [line = '', ...others] = lines(readRepoFile(file), topic);
  expect(others).toEqual([]);
  expect(line).toMatch(/the workflow does not start/);
  expect(line).toMatch(noWarning);
  expect(line).toMatch(/loads neither (loopwright's|the) skills nor (its|the) protections/);
});
