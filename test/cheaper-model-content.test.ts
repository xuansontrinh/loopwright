import { describe, expect, it } from 'vitest';
import { readRepoFile, readSkill } from './helpers.js';

const doc = (name: string) => readRepoFile(`docs/${name}`);
const planConfirm = readSkill('plan').split('## 7. Confirm')[1]!.split('## Fix tasks')[0]!;
const flowOffer = readSkill('flow').split('## Fresh session offer')[1]!.split('## Gates')[0]!;
// https://code.claude.com/docs/en/cli-reference
const COMMAND = 'claude --model sonnet "/loopwright-flow"';

describe('cheaper model for the main thread after Plan', () => {
  it('is offered where a fresh session is taken, in both skills', () => {
    for (const s of [planConfirm, flowOffer]) {
      expect(s).toContain(COMMAND);
      expect(s).toMatch(/cheaper model/);
      expect(s).toMatch(/subagents keep their configured models/);
      expect(s).toMatch(/`inherit`[^\n]*session model/);
      expect(s).toContain('`/clear`, then `/loopwright-flow`');
    }
  });

  it('is explained in the workflow docs and checked in the dogfood list', () => {
    const fresh = doc('workflow.md').split('## Taking a fresh session at a safe point')[1]!.split('\n## ')[0]!;
    expect(fresh).toContain(COMMAND);
    expect(fresh).toMatch(/`inherit`/);
    expect(fresh).toMatch(/`\/model`/);
    expect(doc('dogfood-checklist.md')).toContain(COMMAND);
  });
});
