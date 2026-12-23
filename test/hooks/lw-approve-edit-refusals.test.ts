import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { approve, ask, buildingRepo, editBlock, REASON } from './approved-edit-fixtures.js';
import { runLw } from './helpers.js';
import { refusesWith } from './refusal-helpers.js';

const OWN = /loopwright: (usage: )?approve-edit\b/;
const APPROVE = ['approve-edit', 'a.txt', '--reason', REASON];
const run = (repo: string, calls: string[][]) => {
  for (const call of calls) expect(runLw(repo, call).code).toBe(0);
};

describe('approve-edit without the question and answer directly before it', () => {
  it.each([
    ['nothing was asked', []],
    ['the question has no answer yet', [['await-user', 'edit a locked test']]],
    ['there is an answer to no question', [['resume']]],
    ['another command ran after the answer', [['await-user', 'edit a locked test'], ['resume'], ['stage', 'build']]],
  ])('refuses when %s', (_name, calls) => {
    const repo = buildingRepo();
    run(repo, calls);
    refusesWith(repo, APPROVE, OWN);
  });

  it('refuses a second approval on the same answer', () => {
    const repo = buildingRepo();
    approve(repo);
    refusesWith(repo, ['approve-edit', 'b.txt', '--reason', REASON], OWN);
  });
});

describe('approve-edit with wrong input, after the answer', () => {
  it.each([
    ['a path that is not a locked test', ['other.txt', '--reason', REASON], /approve-edit.*other\.txt/],
    ['no path', ['--reason', REASON], OWN],
    ['no reason', ['a.txt'], /approve-edit[\s\S]*--reason/],
    ['a blank reason', ['a.txt', '--reason', '  '], /approve-edit[\s\S]*--reason/],
    ['--reason without a value', ['a.txt', '--reason'], /--reason requires a value/],
    ['an extra word', ['a.txt', 'zzextra', '--reason', REASON], /approve-edit: unused zzextra$/m],
    ['an unknown flag', ['a.txt', '--reason', REASON, '--zzflag'], /approve-edit: unused --zzflag$/m],
  ])('refuses %s and writes nothing', (_name, args, message) => {
    const repo = buildingRepo();
    writeFileSync(join(repo, 'other.txt'), 'x\n');
    ask(repo);
    refusesWith(repo, ['approve-edit', ...args], message);
  });
});

describe('approve-edit outside Build and Review', () => {
  it.each(['plan', 'test', 'done'])('refuses in stage %s', (stage) => {
    const repo = buildingRepo();
    run(repo, [['stage', stage]]);
    ask(repo);
    refusesWith(repo, APPROVE, /approve-edit.*(build|review)/i);
  });
});

describe('an unused approval', () => {
  it.each([
    ['moving to Review', [['stage', 'review']]],
    ['moving to Test', [['stage', 'test']]],
    ['moving to Done', [['stage', 'done']]],
    ['going back to Test', [['await-user', 'go back'], ['resume'], ['reopen', 'test', 'wrong test']]],
  ])('ends with %s', (_name, calls) => {
    const repo = buildingRepo();
    approve(repo);
    run(repo, calls);
    run(repo, [['stage', 'build']]);
    expect(editBlock(repo)).toContain('a.txt is a locked acceptance test');
    refusesWith(repo, ['lock', 'a.txt'], /loopwright: /);
  });

  it('cannot be used in the stage moved to', () => {
    const repo = buildingRepo();
    approve(repo);
    run(repo, [['stage', 'review']]);
    refusesWith(repo, ['lock', 'a.txt'], /loopwright: /);
  });
});
