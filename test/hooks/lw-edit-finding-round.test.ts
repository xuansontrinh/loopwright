import { describe, expect, it } from 'vitest';
import { runLw } from './helpers.js';
import { WRITER_BODY, refused, sectionOf, taskText, write, writerTask } from './lw-write-helpers.js';

const LOG = `## 🔁 Review log

- R1: fail — old scope
  - U1 src/old.ts:1: fix — before the change
- Scope change: siblings included
- R1: fail — 2 blocking
  - U1 src/a.ts:1: fix — one
  - U2 src/a.ts:2: fix — two
- R2: fail — 1 blocking
  - U1 src/b.ts:1: fix — three
- R1 S2: fail — 2 blocking
  - U1 src/c.ts:1: fix — four
  - U2 src/c.ts:2: fix — five
  - Sibling src/s.ts:9 — same pattern
- R1 whole: fail — 3 blocking
  - U1 src/d.ts:1: fix — six
  - U2 src/d.ts:2: fix — seven
  - U3 src/d.ts:3: fix — eight
`;

const BODY = WRITER_BODY.replace(/## 🔁 Review log[\s\S]*?(?=\n## ❓)/, LOG);

const log = (text: string) => sectionOf(text, 'Review log')!.split('\n');
const logLines = LOG.split('\n').slice(2, -1);
const without = (...gone: string[]) => logLines.filter((l) => !gone.includes(l));
const insertAfter = (lines: string[], anchor: string, ...added: string[]) => {
  const at = lines.indexOf(anchor);
  return [...lines.slice(0, at + 1), ...added, ...lines.slice(at + 1)];
};

const task = () => writerTask(BODY).repo;

describe('edit U<k> --round', () => {
  it('prints the finding id it ends up with', () => {
    const r = runLw(task(), ['edit', 'U3', '--round', 'R2']);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain('U3');
  });

  it('moves a finding to the end of another round, keeping its number and text and the counts on the round lines', () => {
    const repo = task();
    expect(log(write(repo, ['edit', 'U3', '--round', 'R2']))).toEqual(
      insertAfter(
        without('  - U3 src/d.ts:3: fix — eight'),
        '  - U1 src/b.ts:1: fix — three',
        '  - U3 src/d.ts:3: fix — eight',
      ),
    );
  });

  it('takes the next free number in the target round when its own number is used there', () => {
    const repo = task();
    const r = runLw(repo, ['edit', 'U1', '--round', 'R2']);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain('U2');
    expect(log(taskText(repo))).toEqual(
      insertAfter(
        without('  - U1 src/d.ts:1: fix — six'),
        '  - U1 src/b.ts:1: fix — three',
        '  - U2 src/d.ts:1: fix — six',
      ),
    );
  });

  it('names a round with a scope the way an older line starts', () => {
    const repo = task();
    expect(log(write(repo, ['edit', 'U3', '--round', 'R1 S2']))).toEqual(
      insertAfter(
        without('  - U3 src/d.ts:3: fix — eight'),
        '  - U2 src/c.ts:2: fix — five',
        '  - U3 src/d.ts:3: fix — eight',
      ),
    );
  });

  it('moves the finding of the round named by --from', () => {
    const repo = task();
    expect(log(write(repo, ['edit', 'U2', '--round', 'R2', '--from', 'R1 S2']))).toEqual(
      insertAfter(
        without('  - U2 src/c.ts:2: fix — five'),
        '  - U1 src/b.ts:1: fix — three',
        '  - U2 src/c.ts:2: fix — five',
      ),
    );
  });

  it('counts only rounds after the last scope change when naming a round', () => {
    const repo = task();
    expect(log(write(repo, ['edit', 'U2', '--from', 'R1', '--round', 'R2']))).toEqual(
      insertAfter(
        without('  - U2 src/a.ts:2: fix — two'),
        '  - U1 src/b.ts:1: fix — three',
        '  - U2 src/a.ts:2: fix — two',
      ),
    );
  });

  it('leaves a sibling line where it is', () => {
    const repo = task();
    expect(log(write(repo, ['edit', 'U3', '--round', 'R2']))).toContain('  - Sibling src/s.ts:9 — same pattern');
  });
});

describe('edit U<k> --round refusals', () => {
  it('refuses --from without --round', () => {
    refused(task(), ['edit', 'U1', '--from', 'R2'], /--from needs --round/);
  });

  it('refuses a round that does not exist', () => {
    refused(task(), ['edit', 'U1', '--round', 'R9'], /no round R9/);
  });

  it('refuses a finding missing from its source round', () => {
    refused(task(), ['edit', 'U9', '--round', 'R2'], /U9.*whole R1/);
  });

  it('refuses a target round equal to the source', () => {
    refused(task(), ['edit', 'U1', '--round', 'R1 whole'], /already in whole R1/);
  });

  it.each([
    ['a decision', ['edit', 'D1', '--round', 'R2'], /edit D1 does not take --round/],
    ['an acceptance criterion', ['edit', 'AC1', '--round', 'R2'], /edit AC1 does not take --round/],
    ['a decision with --from', ['edit', 'D1', '--round', 'R2', '--from', 'R1'], /edit D1 does not take --(round|from)/],
    ['an assumption with --from only', ['edit', 'A1', '--from', 'R1'], /edit A1 does not take --from/],
  ])('refuses --round or --from on %s', (_name, args, message) => {
    refused(task(), args, message);
  });
});
