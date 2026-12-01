import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');
const doc = (rel: string) => readFileSync(join(root, rel), 'utf8');
const GLOSSARY_PATH = 'prompts/glossary.md';

describe('glossary pointers', () => {
  const skills = readdirSync(join(root, 'content/skills'));

  it.each(skills)('%s reads the glossary in its Setup', (skill) => {
    const text = doc(`content/skills/${skill}/SKILL.md`);
    const setup = text.split(/^## /m).find((s) => s.startsWith('Setup')) ?? '';
    expect(setup).toContain(GLOSSARY_PATH);
  });

  it('the shared standards point to the glossary', () => {
    expect(doc('content/prompts/standards.md')).toContain('glossary.md');
  });

  it('the message rules have no Glossary section and their same-word rule points to the glossary', () => {
    const rules = doc('content/prompts/user-messages.md');
    expect(rules).not.toMatch(/^#{1,6} .*glossary/im);
    const rule = rules.split('\n').find((l) => /^7\. /.test(l));
    expect(rule).toMatch(/glossary/i);
  });

  it('CLAUDE.md names both glossary files', () => {
    const text = doc('CLAUDE.md');
    expect(text).toContain('GLOSSARY.md');
    expect(text).toContain('content/prompts/glossary.md');
  });

  it('the docs writing guidelines point to the glossary', () => {
    expect(doc('docs/writing-documentation-guidelines.md')).toMatch(/glossary/i);
  });

  it('the install list names the glossary prompt file', () => {
    expect(doc('docs/installation.md')).toContain(GLOSSARY_PATH);
  });
});
