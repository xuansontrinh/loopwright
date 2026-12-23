import { describe, expect, it } from 'vitest';
import { expectParts } from './context-fixtures.js';
import { runLw } from './helpers.js';
import { filesHolding, lw, savingTask } from './lw-save-helpers.js';
import { minorFinding, passingWith, saveVerdict } from './minor-finding-fixtures.js';

const kept = minorFinding('src/a.ts:3', 'kept');
const refused = minorFinding('src/b.ts:7', 'refused');
const { minor: _minor, ...withoutList } = passingWith([]);
const { location: _location, ...withoutLocation } = refused;
const { expectation: _expectation, ...withoutExpectation } = refused;
const { proof: _proof, ...withoutProof } = refused;

describe('save findings and the minor list of a verdict', () => {
  it('accepts a passing verdict that has minor findings', () => {
    const { repo } = savingTask();
    saveVerdict(repo, passingWith([kept, minorFinding('src/c.ts:9', 'second')]));
    expectParts(lw(repo, ['saved', 'findings']), [...Object.values(kept), 'src/c.ts:9', 'proof-second']);
  });

  it('accepts an empty minor list', () => {
    const { repo } = savingTask();
    expect(saveVerdict(repo, passingWith([]))).toContain('saved findings');
  });

  it.each([
    ['no minor list', withoutList],
    ['a minor list that is not a list', { ...withoutList, minor: refused }],
    ['a minor finding without its location', { ...withoutList, minor: [withoutLocation] }],
    ['a minor finding without its expectation', { ...withoutList, minor: [withoutExpectation] }],
    ['a minor finding without its proof', { ...withoutList, minor: [withoutProof] }],
    ['a minor finding whose proof is not text', { ...withoutList, minor: [{ ...refused, proof: 7 }] }],
    ['a minor finding with an unknown field', { ...withoutList, minor: [{ ...refused, severity: 'low' }] }],
    ['one malformed minor finding after a good one', { ...withoutList, minor: [kept, withoutProof] }],
  ])('refuses a verdict with %s and keeps the earlier copy', (_name, verdict) => {
    const { repo } = savingTask();
    saveVerdict(repo, passingWith([kept]));
    const before = lw(repo, ['saved', 'findings']);
    const r = runLw(repo, ['save', 'findings'], JSON.stringify(verdict));
    expect(r.code, r.stdout).toBe(1);
    expect(r.stderr).toMatch(/save findings: .*verdict schema/);
    expect(lw(repo, ['saved', 'findings'])).toBe(before);
    expect(filesHolding(repo, '-refused')).toEqual([]);
  });
});
