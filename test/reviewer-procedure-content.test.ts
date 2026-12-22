import { describe, expect, it } from 'vitest';
import { readContent } from './helpers.js';

const linesMatching = (text: string, re: RegExp) => text.split('\n').filter((l) => re.test(l));

describe('reviewer procedure and duplicated code', () => {
  const reviewer = () => readContent('prompts/reviewer.md');

  it('lists duplicated code with both locations as proof as a candidate', () => {
    expect(reviewer()).toContain('duplicated code (proof: both locations)');
  });

  it('does not report a candidate that a task decision explicitly keeps', () => {
    const line = linesMatching(reviewer(), /decision/i).find((l) => /explicitly keeps?/i.test(l));
    expect(line).toMatch(/not report/i);
  });

  it('has no rule that drops duplication inside a locked test file', () => {
    const dropping = linesMatching(reviewer(), /duplicat/i).filter(
      (l) => /locked test/i.test(l) && /(not|never) report/i.test(l),
    );
    expect(dropping).toEqual([]);
  });

  it('leaves a violation inside a locked test file Undecided', () => {
    expect(reviewer()).toMatch(/violation inside a locked test file[^\n]*Undecided/i);
  });

  it('leaves saving the verdict to the caller when a schema is forced on the output', () => {
    expect(reviewer()).toMatch(/do not save[^\n]*--json-schema[^\n]*--output-schema[^\n]*caller saves/i);
  });
});

describe('reviewer agent', () => {
  const agent = () => readContent('agents/reviewer.md');

  it('follows the reviewer procedure directly and replies as its output section says', () => {
    expect(agent()).toContain('Read `{{LW_HOME}}/prompts/reviewer.md` and follow it exactly');
    expect(agent()).not.toMatch(/caller names|named procedure/i);
    expect(agent()).toContain('Save your verdict and reply as the procedure\'s "Output" says.');
  });

  it('still modifies no file', () => {
    expect(agent()).toMatch(/do not modify any file/i);
  });
});
