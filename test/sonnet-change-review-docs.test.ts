import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const doc = readFileSync(join(__dirname, '..', 'docs', 'benchmarking.md'), 'utf8');
const section = doc.slice(doc.indexOf('### Replay of past reviews'));
const sonnet = section.slice(
  section.indexOf('**Change review on Sonnet.**'),
  section.indexOf('**Tried and dropped.**'),
);

describe('benchmarking doc: change review on Sonnet', () => {
  it('compares Sonnet and Opus per state with cost and verdict', () => {
    expect(sonnet).toContain('| State after its fix | Sonnet | Opus |');
    for (const state of [
      'Usage report and benchmark doc',
      'Per-worktree layout',
      'Pulled locked tests',
      'Shared code standards',
      'Scout effort flag',
    ]) {
      expect(sonnet).toContain(`| ${state} |`);
    }
    expect(sonnet).toContain('$0.17, fail | $0.48, fail');
  });

  it('gives catch counts, the xhigh result and the conclusion', () => {
    expect(sonnet).toContain('| 0/3 | 3/3 |');
    expect(sonnet).toContain('| 3/3 | 0/3 blocking |');
    expect(sonnet).toContain('$0.49 to $0.56');
    expect(sonnet).toContain("stay on the reviewer's configured model");
  });

  it('says how the Opus runs behind the catch counts were made', () => {
    expect(sonnet).toContain('two of the three Opus runs are the 2026-11-27 change-review replays');
    expect(sonnet).toContain('used an older copy of the procedure');
  });

  it('names the Sonnet runs in the method and their limits', () => {
    expect(section).not.toContain('All replays ran the real `loopwright-reviewer` subagent on Opus 5.5.');
    expect(section).toContain('except the Sonnet runs');
    expect(section).toContain('one run per model on four states');
  });
});
