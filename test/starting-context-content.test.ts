import { describe, expect, it } from 'vitest';
import { lines, readContent, readSkill } from './helpers.js';

const agent = (role: string) => readContent(`agents/${role}.md`);
const procedure = readContent('prompts/reviewer.md');
const section = (text: string, heading: string) => text.split(`\n## ${heading}`)[1]!.split('\n## ')[0]!;
const SHORT_LINE_REPLY = /(repl(y|ies)|answer|final message)[^\n]*\b(short|one) line\b/i;

describe('helper agents start from the starting context', () => {
  it('the tester takes its criteria and decisions from its starting context', () => {
    expect(section(agent('tester'), 'Input')).toContain('lw.mjs" context tester');
    expect(agent('tester')).not.toContain('Read its acceptance criteria');
  });

  it('the implementer takes its input from its starting context, not the whole task file', () => {
    expect(section(agent('implementer'), 'Input')).toContain('lw.mjs" context implementer');
    expect(agent('implementer')).not.toContain('Read the task file fresh');
  });

  it('the implementer saves its own report and replies with a short line', () => {
    expect(agent('implementer')).toContain('lw.mjs" save report');
    expect(agent('implementer')).toMatch(SHORT_LINE_REPLY);
  });

  it.each(['blind', 'change', 'second'])('the reviewer starts the %s pass from its starting context', (pass) => {
    expect(procedure).toContain(`lw.mjs" context reviewer --pass ${pass}`);
  });

  it('the reviewer no longer takes the whole task file as its input', () => {
    expect(section(procedure, 'Inputs')).not.toContain('- the task file (the caller gives you its absolute path)');
  });

  it('the reviewer saves its own verdict and replies with a short line', () => {
    expect(procedure).toContain('lw.mjs" save findings');
    expect(procedure).toMatch(SHORT_LINE_REPLY);
    expect(agent('reviewer')).not.toContain('Your final message is the JSON verdict object and nothing else.');
    expect(agent('reviewer')).not.toContain('the read-only `lw.mjs` commands');
  });

  it('a Codex run is told not to save the findings that codex-review saves itself', () => {
    expect(lines(procedure, /codex/i, /\bsav(e|es|ed)\b/i, /\b(not|never|itself)\b/i)).not.toEqual([]);
  });
});

describe('stage skills start from the starting context', () => {
  it.each(['flow', 'plan', 'test', 'build', 'review', 'done'])('%s reads it for the main thread', (name) => {
    expect(readSkill(name)).toContain('lw.mjs" context main');
  });

  it.each(['test', 'build', 'review'])('%s setup does not read the task file header', (name) => {
    const setup = section(readSkill(name), 'Setup');
    expect(setup).toContain('lw.mjs" context main');
    expect(setup).not.toContain('Read the task file header');
  });

  it('flow and plan resume a task without reading the whole task file', () => {
    expect(section(readSkill('flow'), 'Resume')).not.toContain('read `<lw>/<task>`');
    expect(section(readSkill('plan'), 'Setup')).not.toContain('read `<lw>/<task>`');
  });

  it('build prints the saved report and asks again when the implementer did not save one', () => {
    const build = readSkill('build');
    expect(build).toContain('lw.mjs" saved report');
    expect(lines(build, /saved? report/i, /\bagain\b/i)).not.toEqual([]);
    expect(build).not.toContain('Keep the implementer report verbatim in this conversation');
  });

  it('review prints the saved findings and asks again when a reviewer did not save them', () => {
    const review = readSkill('review');
    expect(review).toContain('lw.mjs" saved findings');
    expect(lines(review, /saved? findings/i, /\bagain\b/i)).not.toEqual([]);
  });

  it('review takes the earlier findings and the report from disk, not from the conversation', () => {
    const review = readSkill('review');
    expect(review).not.toContain('still in this conversation word for word');
    expect(review).not.toContain('with the report verbatim');
  });
});
