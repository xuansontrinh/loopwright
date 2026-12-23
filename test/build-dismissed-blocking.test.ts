import { describe, expect, it } from 'vitest';
import { lines, readSkill } from './helpers.js';

describe('build skill fix round work items', () => {
  it('gives a blocking finding the user dismissed no work item', () => {
    const [step] = lines(readSkill('build'), /one work item per problem/);
    const sentences = step!.split(/(?<=\.) /);
    expect(sentences.filter((s) => /dismiss/i.test(s) && /blocking/i.test(s) && /no work item/.test(s))).toHaveLength(
      1,
    );
  });

  it('still gives a finding answered by going back to Plan or Test no work item', () => {
    expect(lines(readSkill('build'), /going back to Plan or Test gets no work item/)).toHaveLength(1);
  });
});
