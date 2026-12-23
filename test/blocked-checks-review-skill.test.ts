import { describe, expect, it } from 'vitest';
import { lines, readContent, readSkill } from './helpers.js';
import { activeTask, precompact } from './hooks/precompact-helpers.js';

const review = readSkill('review');
const blockedCheck = /blocked check|blockedChecks/i;

describe('review skill and blocked checks', () => {
  it('merges the blocked checks of all passes', () => {
    expect(lines(review, 'Merge all passes', 'blockedChecks')).not.toEqual([]);
  });

  it('runs each blocked check on the host before recording a verdict', () => {
    expect(lines(review, blockedCheck, /\beach\b/i, /\bhost\b/i, /before[^\n]{0,80}verdict/i)).not.toEqual([]);
  });

  it('tells the user the result of a host run', () => {
    expect(lines(review, blockedCheck, /\bhost\b/i, /\b(tell|say|report|show)/i, /result/i)).not.toEqual([]);
  });

  it('turns a check that fails on the host into a blocking finding with the host output as proof', () => {
    expect(lines(review, /\bhost\b/i, /fail/i, /blocking/i, /output/i, /proof/i)).not.toEqual([]);
  });

  it('names every field the verdict schema requires for that finding', () => {
    const fields: string[] = JSON.parse(readContent('schemas/verdict.json')).$defs.Finding.required;
    expect(lines(review, 'It fails on the host', ...fields.map((field) => `\`${field}\``))).toHaveLength(1);
  });

  it('passes a review only after every blocked check succeeded', () => {
    expect(lines(review, blockedCheck, /\bpass/i, /\bevery\b/i, /succe/i)).not.toEqual([]);
  });

  it('asks the user only when a check cannot run', () => {
    expect(lines(review, /\bonly\b/i, /\bask/i, /cannot (be )?run/i)).not.toEqual([]);
  });

  it('names the blocked checks and their results in the round line', () => {
    expect(lines(review, blockedCheck, /notes|round('s)? line/i, /result/i)).not.toEqual([]);
  });

  it('has no separate sandbox sentence for the Claude cross-agent pass', () => {
    expect(review).not.toMatch(/sandbox-caused|permission denied/i);
  });
});

describe('the question about a check that cannot run', () => {
  it('is in the flow skill Gates list', () => {
    const gates = readSkill('flow').split('## Gates')[1]!.split('\n## ')[0]!;
    expect(lines(gates, /blocked check/i, /cannot (be )?run/i)).not.toEqual([]);
  });
});

describe('compaction and blocked checks', () => {
  it('keeps the blocked checks not yet run in the summary', () => {
    const { stdout } = precompact(activeTask('review'));
    expect(lines(stdout, /blocked check/i, /not (yet )?(been )?run/i)).not.toEqual([]);
  });
});
