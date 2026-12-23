import { describe, expect, it } from 'vitest';
import { lines, readContent } from './helpers.js';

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

  it('makes a violation inside a locked test file a minor finding', () => {
    expect(reviewer()).toMatch(/violation[^\n]*minor finding[^\n]*inside a locked test file/i);
  });

  it('leaves saving the verdict to the caller when a schema is forced on the output', () => {
    expect(reviewer()).toMatch(/do not save[^\n]*--json-schema[^\n]*--output-schema[^\n]*caller saves/i);
  });
});

describe('what a blocking finding must name', () => {
  const reviewer = readContent('prompts/reviewer.md');
  const blocking = reviewer.split('- **Blocking** — ')[1]!.split('- **Undecided** — ')[0]!;

  it.each([
    ['the ordinary steps that lead to it', [/\*\*Scenario:\*\*/, /steps/, /normal, documented use/]],
    ['the harm those steps end in', [/\*\*Harm:\*\*/, /wrong result/, /not enough/]],
    ['a fix that belongs in the change', [/\*\*Fix:\*\*/, /belongs in this change/]],
  ])('includes %s', (_name, needles) => {
    expect(blocking).toMatch(/all three of these hold/);
    expect(lines(blocking, ...needles)).toHaveLength(1);
  });

  it('is judged by the ordinary case of a broken requirement, not by a rare case its wording covers', () => {
    expect(
      lines(blocking, /broken requirement/, /blocks when its ordinary case fails/, /rare case.*is minor/),
    ).toHaveLength(1);
  });

  it('needs no scenario for an untested criterion, a security hole, a locked test or a failing check', () => {
    const exempt = blocking.split('These block without a scenario:')[1];
    for (const kind of [/no test at all/, /security hole, or lost data/, /locked test/, /failing check/])
      expect(exempt).toMatch(kind);
  });

  it('goes in the scenario field, which the sample verdict fills in', () => {
    expect(lines(reviewer, /^- `scenario` — the ordinary steps/)).toHaveLength(1);
    const sample = JSON.parse(/```\n(\{"pass".*\})\n```/.exec(reviewer)![1]!);
    expect(sample.blocking[0].scenario).toMatch(/\S/);
  });
});

describe('minor findings the caller lists as picked', () => {
  const reviewer = readContent('prompts/reviewer.md');

  it('are each checked against the code in a blind pass and a change review, also where nothing changed', () => {
    const [rule] = lines(reviewer, 'Applies when the caller lists "Picked minor findings:"');
    expect(rule).toMatch(/in a blind pass and in a change review/);
    expect(rule).toMatch(/Check every one against the current code, also where[^.]*shows no change/);
    expect(rule).toMatch(/Missing or only partly fixed → report it as Blocking/);
  });

  it('block without a scenario when the fix is missing or partial', () => {
    const exempt = reviewer.split('These block without a scenario:')[1]!.split('- **Undecided** — ')[0]!;
    expect(lines(exempt, /minor finding the user picked/, /missing or only partial/)).toHaveLength(1);
  });

  it('are part of what a blind pass may read', () => {
    const inputs = reviewer.split('Blind pass (default): work only from')[1]!.split('\n\n')[0]!;
    expect(lines(inputs, 'picked minor findings')).toHaveLength(1);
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
