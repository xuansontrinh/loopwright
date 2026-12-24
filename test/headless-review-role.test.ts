import { describe, expect, it } from 'vitest';
import { lines, readRepoFile, readSkill } from './helpers.js';

describe('headless Claude cross-agent review', () => {
  it('starts as a reviewer session with the hooks on', () => {
    const [command] = lines(readSkill('review'), 'claude -p', '--json-schema');
    expect(command).toMatch(/`LOOPWRIGHT_ROLE=reviewer claude -p /);
    expect(readSkill('review')).not.toContain('LOOPWRIGHT_HOOKS=off');
  });

  it('is described that way in the enforcement docs', () => {
    const sentences = readRepoFile('docs/enforcement.md').split(/(?<=\.)\s+/);
    const onReview = sentences.filter((s) => /cross-agent review/i.test(s) && /`claude -p`|LOOPWRIGHT_/.test(s));
    expect(onReview.join('\n')).toContain('LOOPWRIGHT_ROLE=reviewer');
    expect(onReview.filter((s) => !s.includes('LOOPWRIGHT_ROLE=reviewer'))).toEqual([]);
  });
});
