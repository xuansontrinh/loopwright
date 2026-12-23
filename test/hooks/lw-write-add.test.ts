import { describe, expect, it } from 'vitest';
import { TAG_ICONS, refused, sectionOf, write, writerTask } from './lw-write-helpers.js';
import { label } from './origin-label-fixtures.js';

const FROM = label('Planner', 'after R1');

const added = (args: string[], input: string, section: string) => {
  const { repo } = writerTask();
  return sectionOf(write(repo, ['add', ...args], input), section)!;
};

describe('add decision', () => {
  it('appends the next number after the highest one, with icon, tag and rejected sub-lines', () => {
    expect(
      added(
        ['decision', '--tag', 'asked'],
        'Pick the writer\nrejected: hand edit, slips\nrejected: hook\n',
        'Decisions',
      ),
    ).toBe(
      [
        `- D1 ${TAG_ICONS.asked} [asked] first`,
        '  - rejected: x, because y',
        `- D4 ${TAG_ICONS['batch-confirmed']} [batch-confirmed] fourth`,
        `- D5 ${TAG_ICONS.asked} [asked] ${FROM} Pick the writer`,
        '  - rejected: hand edit, slips',
        '  - rejected: hook',
      ].join('\n'),
    );
  });

  it.each(['asked', 'batch-confirmed', 'overridden'])('accepts the %s tag with its icon', (tag) => {
    const section = added(['decision', '--tag', tag], 'text\n', 'Decisions');
    expect(section.split('\n').at(-1)).toBe(`- D5 ${TAG_ICONS[tag]} [${tag}] ${FROM} text`);
  });

  it('keeps backticks and dollar signs as written', () => {
    const section = added(['decision', '--tag', 'asked'], 'use `$&` and $1 and $$ as is\n', 'Decisions');
    expect(section.split('\n').at(-1)).toBe(`- D5 ${TAG_ICONS.asked} [asked] ${FROM} use \`$&\` and $1 and $$ as is`);
  });
});

describe('add assumption', () => {
  it.each(['confirmed', 'batch-confirmed', 'overridden'])('appends the next number with the %s tag', (tag) => {
    const section = added(['assumption', '--tag', tag], 'a fact — evidence\n', 'Assumptions');
    expect(section).toBe(
      [
        `- A1 ${TAG_ICONS.confirmed} [confirmed] fact — evidence`,
        `- A2 ${TAG_ICONS[tag]} [${tag}] ${FROM} a fact — evidence`,
      ].join('\n'),
    );
  });
});

describe('add question and --resolves', () => {
  it('appends an open question as pending', () => {
    expect(added(['question'], 'Which store?\n', 'Open questions')).toBe(
      ['- Which cache? — pending', '- Other thing? — pending', `- ${FROM} Which store? — pending`].join('\n'),
    );
  });

  it.each([
    ['decision', ['--tag', 'asked']],
    ['assumption', ['--tag', 'confirmed']],
  ])('a %s with --resolves removes the open question it answers', (type, tag) => {
    const { repo } = writerTask();
    const text = write(repo, ['add', type!, ...tag!, '--resolves', 'Which cache?'], 'the answer\n');
    expect(sectionOf(text, 'Open questions')).toBe('- Other thing? — pending');
    expect(text).toContain('the answer');
  });
});

describe('add ac', () => {
  it('appends the next number with interface and test sub-lines', () => {
    expect(
      added(
        ['ac', '--interface', 'src/w.ts', '--test', 'test/w.test.ts'],
        'writer adds criteria\n',
        'Acceptance criteria',
      )
        .split('\n')
        .slice(-3),
    ).toEqual([`- AC3 ${FROM} writer adds criteria`, '  - interface: src/w.ts', '  - test: test/w.test.ts']);
  });

  it.each(['repro', 'regression'])('puts the %s tag after the number', (tag) => {
    const section = added(
      ['ac', '--tag', tag, '--interface', 'src/w.ts'],
      'input → actual x, expected y\n',
      'Acceptance criteria',
    );
    expect(section.split('\n').slice(-2)).toEqual([
      `- AC3 [${tag}] ${FROM} input → actual x, expected y`,
      '  - interface: src/w.ts',
    ]);
  });
});

describe('add slice', () => {
  it('appends the next number as todo with its icon', () => {
    expect(added(['slice'], 'Writer — AC3\n', 'Slices').split('\n').at(-1)).toBe(
      `- S3 ${TAG_ICONS.todo} [todo] ${FROM} Writer — AC3`,
    );
  });
});

describe('add to the review log', () => {
  const log = (args: string[], input: string) => added(args, input, 'Review log').split('\n');

  it('round appends the next number', () => {
    expect(log(['round'], 'pass — 0 blocking, 0 undecided, 0 dropped\n').at(-1)).toBe(
      '- R2: pass — 0 blocking, 0 undecided, 0 dropped',
    );
  });

  it.each(['S2', 'whole'])('round --scope %s starts the numbering again at one for that scope', (scope) => {
    expect(log(['round', '--scope', scope], 'fail — 1 blocking\n').at(-1)).toBe(`- ${scope} R1: fail — 1 blocking`);
  });

  it('a second round in the same scope is numbered two', () => {
    const { repo } = writerTask();
    write(repo, ['add', 'round', '--scope', 'S2'], 'fail — 1 blocking\n');
    const lines = sectionOf(write(repo, ['add', 'round', '--scope', 'S2'], 'pass — 0 blocking\n'), 'Review log')!.split(
      '\n',
    );
    expect(lines.slice(-2)).toEqual(['- S2 R1: fail — 1 blocking', '- S2 R2: pass — 0 blocking']);
  });

  it('rounds of other scopes do not count toward a scope number', () => {
    const { repo } = writerTask();
    write(repo, ['add', 'round', '--scope', 'S2'], 'fail — 1 blocking\n');
    const lines = sectionOf(
      write(repo, ['add', 'round', '--scope', 'whole'], 'pass — 0 blocking\n'),
      'Review log',
    )!.split('\n');
    expect(lines.slice(-2)).toEqual(['- S2 R1: fail — 1 blocking', '- whole R1: pass — 0 blocking']);
  });

  it.each([
    ['the task scope', [] as string[], '- R3: pass — 0 blocking'],
    ['a named scope', ['--scope', 'S2'], '- S2 R2: pass — 0 blocking'],
  ])('a round for %s after a scope-change line keeps counting up', (_name, scopeArgs, expected) => {
    const { repo } = writerTask();
    write(repo, ['add', 'round', ...scopeArgs], 'fail — 1 blocking\n');
    write(repo, ['add', 'scope-change'], 'siblings included\n');
    const lines = sectionOf(write(repo, ['add', 'round', ...scopeArgs], 'pass — 0 blocking\n'), 'Review log')!.split(
      '\n',
    );
    expect(lines.slice(-2)).toEqual(['- Scope change: siblings included', expected]);
  });

  it('finding continues the numbering under the latest round', () => {
    expect(log(['finding'], 'src/b.ts:5: fix — real bug\n')).toEqual(
      expect.arrayContaining(['  - U1 src/a.ts:3: dismissed — fine', '  - U2 src/b.ts:5: fix — real bug']),
    );
  });

  it('finding starts again at one under a new round', () => {
    const { repo } = writerTask();
    write(repo, ['add', 'round'], 'fail — 1 blocking\n');
    const lines = sectionOf(write(repo, ['add', 'finding'], 'src/b.ts:5: fix — real bug\n'), 'Review log')!.split('\n');
    expect(lines.slice(-2)).toEqual(['- R2: fail — 1 blocking', '  - U1 src/b.ts:5: fix — real bug']);
  });

  it('sibling goes under the latest round line', () => {
    expect(log(['sibling'], 'src/d.ts:4 — same pattern\n').slice(-2)).toEqual([
      '  - Sibling src/c.ts:9 — same pattern',
      '  - Sibling src/d.ts:4 — same pattern',
    ]);
  });

  it('minor goes under the latest round line, not under a later answer', () => {
    const { repo } = writerTask();
    write(repo, ['add', 'minor-answer'], 'fix none\n');
    const text = write(repo, ['add', 'minor'], 'src/d.ts:4 — same pattern\n');
    expect(sectionOf(text, 'Review log')!.split('\n').slice(-2)).toEqual([
      '  - Minor src/d.ts:4 — same pattern',
      '- Minor findings answered: fix none',
    ]);
  });

  it('minor-answer keeps each picked finding as a line under it, before the next round', () => {
    const { repo } = writerTask();
    write(repo, ['add', 'minor-answer'], 'fix 2\nsrc/a.ts:3 — one; proof\nsrc/b.ts:5 — two; proof\n');
    const text = write(repo, ['add', 'round'], 'pass — 0 blocking\n');
    expect(sectionOf(text, 'Review log')!.split('\n').slice(-4)).toEqual([
      '- Minor findings answered: fix 2',
      '  - src/a.ts:3 — one; proof',
      '  - src/b.ts:5 — two; proof',
      '- R2: pass — 0 blocking',
    ]);
  });

  it('a second minor-answer is refused, also when the first is the only line of the log', () => {
    const { repo } = writerTask('## 🔁 Review log\n');
    write(repo, ['add', 'minor-answer'], 'fix none\n');
    refused(repo, ['add', 'minor-answer'], /add minor-answer: the task file already holds one/, 'fix all\n');
  });

  it('scope-change appends a line', () => {
    expect(log(['scope-change'], 'siblings included\n').at(-1)).toBe('- Scope change: siblings included');
  });
});

describe('add followup', () => {
  it('creates the Follow-ups section when it is missing and writes the line under it', () => {
    const { repo } = writerTask();
    const text = write(repo, ['add', 'followup'], 'Cache the thing — tasks/x.md\n');
    expect(text).toMatch(/^## 📌 Follow-ups$/m);
    expect(sectionOf(text, 'Follow-ups')).toBe(`- ${FROM} Cache the thing — tasks/x.md`);
  });

  it('appends under an existing Follow-ups section', () => {
    const { repo } = writerTask();
    write(repo, ['add', 'followup'], 'one\n');
    expect(sectionOf(write(repo, ['add', 'followup'], 'two\n'), 'Follow-ups')).toBe(`- ${FROM} one\n- ${FROM} two`);
  });
});

describe('add refusals', () => {
  it('refuses an unknown type with its own message', () => {
    const { repo } = writerTask();
    refused(repo, ['add', 'bogus'], /unknown entry type.*bogus/, 'x\n');
  });

  it.each([
    ['decision', ['--tag', 'asked', '--interface', 'src/x.ts'], '--interface'],
    ['slice', ['--tag', 'asked'], '--tag'],
    ['question', ['--test', 'test/x.test.ts'], '--test'],
  ])('refuses a %s with a flag it does not take', (type, flags, flagName) => {
    const { repo } = writerTask();
    refused(repo, ['add', type!, ...flags!], new RegExp(`does not take ${flagName}`), 'x\n');
  });
});
