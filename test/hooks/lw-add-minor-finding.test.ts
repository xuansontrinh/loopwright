import { describe, expect, it } from 'vitest';
import { lines } from '../helpers.js';
import { runLw } from './helpers.js';
import { refused, sectionOf, taskText, write, writerTask } from './lw-write-helpers.js';

const FINDING = 'src/b.ts:5 — an empty name is shown twice';
const ANSWER = 'fix the empty name, leave the rest';

const reviewLog = (text: string) => sectionOf(text, 'Review log')!.split('\n');

describe('add minor', () => {
  it('records each finding as minor under the latest review round and leaves earlier rounds alone', () => {
    const { repo } = writerTask();
    const before = reviewLog(write(repo, ['add', 'round', '--scope', 'S2'], 'pass — 0 blocking\n'));
    write(repo, ['add', 'minor'], `${FINDING}\n`);
    const after = reviewLog(write(repo, ['add', 'minor'], 'src/c.ts:9 — `$&` is copied\n'));
    expect(after.slice(0, before.length)).toEqual(before);
    expect(after.slice(before.length)).toEqual([
      expect.stringMatching(/^ {2}- .*minor.*src\/b\.ts:5 — an empty name is shown twice$/i),
      expect.stringMatching(/^ {2}- .*minor.*src\/c\.ts:9 — `\$&` is copied$/i),
    ]);
  });

  it('refuses a review log with no round', () => {
    const { repo } = writerTask('## 🔁 Review log\n\n- Scope change: siblings included\n');
    refused(repo, ['add', 'minor'], /add minor: no review round/, `${FINDING}\n`);
  });
});

describe('add minor-answer', () => {
  it('records in the review log that the user answered the list', () => {
    const { repo } = writerTask();
    const log = sectionOf(write(repo, ['add', 'minor-answer'], `${ANSWER}\n`), 'Review log')!;
    expect(lines(log, /minor/i, /answer/i, ANSWER)).toHaveLength(1);
  });

  it('keeps the first answer when it is called again', () => {
    const { repo } = writerTask();
    const before = write(repo, ['add', 'minor-answer'], `${ANSWER}\n`);
    runLw(repo, ['add', 'minor-answer'], 'fix nothing\n');
    expect(taskText(repo)).toBe(before);
  });
});

describe.each(['minor', 'minor-answer'])('add %s refuses', (type) => {
  it('an empty text', () => {
    const { repo } = writerTask();
    refused(repo, ['add', type], new RegExp(`add ${type} needs its text on stdin`), '\n');
  });

  it('a flag it does not take', () => {
    const { repo } = writerTask();
    refused(repo, ['add', type, '--scope', 'S2'], new RegExp(`add ${type} does not take --scope`), 'x\n');
  });

  it('an extra word, naming it', () => {
    const { repo } = writerTask();
    refused(repo, ['add', type, 'zzextra'], /zzextra/, 'x\n');
    write(repo, ['add', type], 'x\n');
  });
});
