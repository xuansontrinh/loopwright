import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LW } from './hooks/helpers.js';
import { readRepoFile, readSkill } from './helpers.js';

const enforcement = readRepoFile('docs/enforcement.md');

const lw = (args: string) => new RegExp(String.raw`lw\.mjs" ${args}`);
const name = (words: string) => String.raw`"?${words}"?`;

const WRITER_STEPS: Record<string, RegExp[]> = {
  plan: [
    /lw\.mjs" start --profile[^\n]*<<'/,
    lw('add decision'),
    lw('add assumption'),
    lw('add question'),
    lw('add ac'),
    lw('add slice'),
    lw('add followup'),
    /--tag repro/,
    /--tag regression/,
    /--resolves/,
    lw(`section Goal`),
    lw(`section ${name('Bug report')}`),
    lw(`section ${name('Root cause')}`),
    lw(`section ${name('Notes for Done')}`),
    lw('set tier'),
    lw('set plan confirmed'),
    lw('set status dropped[^\\n]*--file'),
  ],
  test: [
    lw('add decision'),
    lw('add ac'),
    lw('edit [^\\n]*--test'),
    lw('mark S<n> tested'),
    lw('set status stopped'),
    lw(`section ${name('Bug report')}`),
  ],
  build: [lw('add decision'), lw(`section ${name('Root cause')}`)],
  review: [
    lw('add round'),
    lw('add finding'),
    lw('add sibling'),
    lw('add scope-change'),
    lw('add followup'),
    lw('add decision'),
    lw('mark S<n> passed'),
  ],
  done: [
    lw('add decision'),
    lw('add scope-change'),
    lw('set status done'),
    lw('set blocks\\b[^\\n]*(--unset[^\\n]*--file|--file[^\\n]*--unset)'),
  ],
  flow: [lw('set status dropped[^\\n]*--file'), lw('add decision'), lw(`section ${name('Notes for Done')}`)],
  park: [lw('section Goal\\b[^\\n]*--file'), lw('section Evidence\\b[^\\n]*--file')],
};

const WRITER_COMMANDS = ['set', 'add', 'mark', 'edit', 'section'];

describe.each(Object.entries(WRITER_STEPS))('%s skill', (skillName, steps) => {
  const body = readSkill(skillName);

  it.each(steps.map((step) => [step.source.replaceAll('\\', ''), step] as const))(
    'changes the task file with %s',
    (_label, step) => {
      expect(body).toMatch(step);
    },
  );

  it('never tells the agent to edit the task file by hand', () => {
    const instructions = body.replace('fix by hand', '').replace('never edited by hand', '');
    expect(instructions).not.toMatch(/by hand/);
  });

  it('passes user text to the writer on stdin, not inside double quotes', () => {
    if (/lw\.mjs" (?:add|edit|section)\b/.test(body)) expect(body).toContain("<<'");
    expect(body).not.toMatch(/lw\.mjs" (?:add|edit|section)\b[^\n]*"<[^"\n]*>"/);
  });
});

describe('skills that restart a task on a new base commit', () => {
  it.each(['plan', 'build', 'review'])('%s leaves the base commit line to start --force', (skillName) => {
    expect(readSkill(skillName)).not.toMatch(/update `base commit`/);
  });
});

describe('writer commands in the docs and the usage line', () => {
  it.each(WRITER_COMMANDS)('the usage line of lw.mjs lists %s', (command) => {
    const usage = readFileSync(LW, 'utf8')
      .match(/usage: lw\.mjs <([^>]+)>/)![1]!
      .split('|');
    expect(usage).toContain(command);
  });

  it.each(WRITER_COMMANDS)('enforcement doc has a paragraph on %s', (command) => {
    const paragraph = enforcement.split(/\n\s*\n/).find((p) => new RegExp(String.raw`lw\.mjs ${command}\b`).test(p));
    expect(paragraph).toBeDefined();
  });
});
