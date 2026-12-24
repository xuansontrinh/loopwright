import { describe, expect, it } from 'vitest';
import { lines } from '../helpers.js';
import { context, expectParts } from './context-fixtures.js';
import { lw } from './lw-save-helpers.js';
import { sectionOf, writerTask } from './lw-write-helpers.js';
import { bothLayouts, decide, newTask, show } from './task-folder-fixtures.js';

const STAGES = ['plan', 'test', 'build', 'review'] as const;

const REVIEWER = [['reviewer'], ['reviewer', '--pass', 'change'], ['reviewer', '--pass', 'second']];

describe('the starting context from a folder is the one from a single file, without the reasons', () => {
  it.each([
    ['plan', false, [['main']]],
    ['test', false, [['main'], ['tester']]],
    ['build', false, [['main'], ['implementer']]],
    ['review', false, [['main'], ...REVIEWER]],
    ['build', true, [['main'], ['implementer']]],
    ['review', true, [['main'], ...REVIEWER]],
  ] as [(typeof STAGES)[number], boolean, string[][]][])(
    'in %s (every slice passed: %s) for %j',
    (stage, passed, roles) => {
      const repos = bothLayouts({ passed });
      for (const repo of repos)
        for (const step of STAGES.slice(1, STAGES.indexOf(stage) + 1)) lw(repo, ['stage', step]);
      for (const role of roles) {
        const [folder, oneFile] = repos.map((repo) => context(repo, ...role).replaceAll(repo, 'REPO'));
        expect(folder).toBe(oneFile);
        expectParts(folder!, ['kept-choice', 'new-choice', 'plain-choice'], ['- reason:', '-reason', '- rejected:']);
      }
      for (const repo of repos) expect(show(repo, 'D2')).toContain('  - reason: kept-reason');
    },
  );
});

describe('the left-out part of the starting context names the decisions with a reason to look up', () => {
  it.each([
    ['with a folder', newTask],
    ['in one file', () => writerTask('## 🎯 Goal\n\nShip.\n').repo],
  ])('in a task %s', (_layout, start) => {
    const repo = start();
    decide(repo, 'explained-choice\nreason: it is faster\n');
    decide(repo, 'plain-choice\n');
    decide(repo, 'weighed-choice\nrejected: x, because y\n');
    for (const role of ['main', 'tester', 'implementer', 'reviewer']) {
      const left = sectionOf(context(repo, role), 'Left out') ?? '';
      const named = ['D1', 'D2', 'D3'].filter((id) => lines(left, new RegExp(`\\b${id}\\b`)).length);
      expect(named, `named for ${role}`).toEqual(['D1', 'D3']);
    }
  });
});
