import { describe, it } from 'vitest';
import { contextTask, expectParts } from './context-fixtures.js';
import { lw } from './lw-save-helpers.js';
import { refusesWith } from './refusal-helpers.js';
import { flatTask } from './work-items-fixtures.js';

const show = (repo: string, ...ids: string[]) => lw(repo, ['show', ...ids]);

describe('show prints the named item in full', () => {
  it.each([
    ['a decision with its rejected options', 'D2', ['unlabeled-choice', 'rejected-option-text'], ['cache-choice']],
    ['a replacing decision with its label', 'D3', ['second-cache-choice', 'replaces: D1'], ['unlabeled-choice']],
    ['a replaced decision', 'D1', ['first-cache-choice'], ['unlabeled-choice']],
    ["another slice's decision", 'D6', ['third-slice-choice', 'slice: S3'], ['second-slice-choice']],
    ['an assumption', 'A1', ['assumed-fact', 'evidence-text'], ['unlabeled-choice']],
    ['a criterion', 'AC2', ['second-slice-behavior', 'src/two.ts', 'test/two.test.ts'], ['also-second-behavior']],
    ['a slice', 'S2', ['second — AC2, AC3', 'second-done-item', 'second-open-item'], ['third-open-item']],
    ['a finished work item', 'W1', ['first-done-item'], ['second-done-item']],
    [
      'a review round',
      'R1',
      ['round-one-summary', 'first-finding-reason', 'second-finding-reason', 'sibling-reason'],
      ['round-two-summary'],
    ],
    ['a finding', 'U2', ['src/b.ts:7', 'second-finding-reason'], ['first-finding-reason', 'sibling-reason']],
  ])('%s', (_name, id, present, absent) => {
    const out = show(contextTask('build').repo, id);
    expectParts(out, [id, ...present], absent);
  });

  it('prints every item named in one call', () => {
    expectParts(show(contextTask('build').repo, 'D4', 'AC4', 'W3'), [
      'first-slice-choice',
      'third-slice-behavior',
      'src/four.ts',
      'second-open-item',
    ]);
  });

  it('prints every round and finding that shares the id', () => {
    const { repo } = contextTask('review');
    lw(repo, ['add', 'round', '--scope', 'S2'], 'fail — 1 blocking — later-round-summary\n');
    lw(repo, ['add', 'finding'], 'src/two.ts:1: fix — later-finding-reason\n');
    expectParts(show(repo, 'R1'), ['round-one-summary', 'later-round-summary']);
    expectParts(show(repo, 'U1'), ['first-finding-reason', 'later-finding-reason']);
  });

  it('prints a work item of a task without slices', () => {
    const { repo } = flatTask(['- W1 ⬜ flat-open-item', '- W2 ⬜ other-item']);
    expectParts(show(repo, 'W1'), ['flat-open-item'], ['other-item']);
  });
});

describe('show refuses an unknown id by name', () => {
  it.each(['D99', 'A9', 'AC9', 'S9', 'W9', 'R9', 'U9', 'zzextra', '--all'])('%s', (id) => {
    refusesWith(contextTask('build').repo, ['show', id], new RegExp(id));
  });

  it('refuses the whole call when one of several ids is unknown', () => {
    refusesWith(contextTask('build').repo, ['show', 'D2', 'D77'], /D77/);
  });

  it('asks for an id when none is given', () => {
    refusesWith(contextTask('build').repo, ['show'], /show/);
  });
});
