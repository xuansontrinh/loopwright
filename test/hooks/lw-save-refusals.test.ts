import { describe, expect, it } from 'vitest';
import { runLw } from './helpers.js';
import {
  contextFailure,
  filesHolding,
  finding,
  lw,
  nextRound,
  saveFindings,
  savingTask,
  verdictWith,
} from './lw-save-helpers.js';

const good = verdictWith([finding('src/a.ts:3', 'alpha')]);
const bad = finding('src/b.ts:7', 'bravo');
const { approach: _approach, ...withoutApproach } = verdictWith([bad]);
const { proof: _proof, ...withoutProof } = bad;
const { scenario: _scenario, ...withoutScenario } = bad;

function refusedSave(repo: string, kind: string, input: string, reason: RegExp) {
  const r = runLw(repo, ['save', kind], input);
  expect(r.code, r.stdout).toBe(1);
  expect(r.stderr).toMatch(reason);
}

describe('save findings refuses a review result that does not fit the verdict schema', () => {
  it.each([
    ['a missing field', JSON.stringify(withoutApproach)],
    ['a field of the wrong type', JSON.stringify({ ...verdictWith([bad]), pass: 'no' })],
    ['an unknown field', JSON.stringify({ ...verdictWith([bad]), summary: 'fine' })],
    ['a finding without its proof', JSON.stringify({ ...verdictWith([]), blocking: [withoutProof] })],
    ['a blocking finding without its scenario', JSON.stringify({ ...verdictWith([]), blocking: [withoutScenario] })],
    ['an undecided finding without its scenario', JSON.stringify({ ...verdictWith([]), undecided: [withoutScenario] })],
    ['a value outside the allowed ones', JSON.stringify(verdictWith([{ ...bad, impact: 'low' }]))],
    ['text that is not JSON', 'proof-bravo: it looks wrong\n'],
    ['JSON wrapped in a code fence', `\`\`\`json\n${JSON.stringify(verdictWith([bad]))}\n\`\`\`\n`],
  ])('says why and keeps the earlier copy when given %s', (_name, input) => {
    const { repo } = savingTask();
    saveFindings(repo, good.blocking);
    const before = lw(repo, ['saved', 'findings']);
    refusedSave(repo, 'findings', input, /schema|JSON|not a (verdict|review result)/i);
    expect(lw(repo, ['saved', 'findings'])).toBe(before);
    expect(filesHolding(repo, 'proof-bravo')).toEqual([]);
  });

  it('keeps the findings of the earlier round when the next round gives a bad result', () => {
    const { repo } = savingTask();
    saveFindings(repo, good.blocking);
    const before = lw(repo, ['saved', 'findings']);
    nextRound(repo);
    refusedSave(repo, 'findings', JSON.stringify(withoutApproach), /schema|not a (verdict|review result)/i);
    expect(lw(repo, ['saved', 'findings'])).toBe(before);
  });
});

describe('save findings and a reviewer that could not load its starting context', () => {
  it.each([
    undefined,
    '`node "C:\\lw\\hooks\\lw.mjs" context reviewer --pass change`',
    'node /lw/hooks/lw.mjs context reviewer --pass blind (denied)',
    'lw.mjs context reviewer',
  ])('refuses its result with the reason and keeps the other findings of the round (%s)', (location) => {
    const { repo } = savingTask();
    saveFindings(repo, good.blocking);
    const before = lw(repo, ['saved', 'findings']);
    refusedSave(repo, 'findings', JSON.stringify(contextFailure(location)), /starting context: proof-denied/);
    expect(lw(repo, ['saved', 'findings'])).toBe(before);
  });

  it.each([
    ['a finding about the line of code that holds the command', [finding('a.md:3: lw.mjs context reviewer', 'bravo')]],
    ['the command next to another finding', [...contextFailure().blocking, bad]],
  ])('saves %s', (_name, blocking) => {
    const { repo } = savingTask();
    saveFindings(repo, blocking);
    expect(lw(repo, ['saved', 'findings'])).toContain('proof-bravo');
  });
});

describe('save note refuses more than 1,500 characters', () => {
  it.each([
    ['plain', 'x'],
    ['multi-byte', 'é'],
  ])('accepts exactly 1,500 %s characters', (_name, char) => {
    const { repo } = savingTask();
    const note = char.repeat(1500);
    lw(repo, ['save', 'note'], `${note}\n`);
    expect(lw(repo, ['saved', 'note'])).toContain(note);
  });

  it('says the limit and keeps the earlier note when given 1,501 characters', () => {
    const { repo } = savingTask();
    lw(repo, ['save', 'note'], 'short note\n');
    const before = lw(repo, ['saved', 'note']);
    refusedSave(repo, 'note', `${'x'.repeat(1501)}\n`, /1,?500/);
    expect(lw(repo, ['saved', 'note'])).toBe(before);
    expect(filesHolding(repo, 'x'.repeat(1501))).toEqual([]);
  });
});
