import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readContent, readRepoFile, readSkill } from './helpers.js';

const root = join(__dirname, '..');
const GLOSSARY_PATH = 'prompts/glossary.md';

describe('glossary pointers', () => {
  const skills = readdirSync(join(root, 'content/skills'));

  it.each(skills)('%s reads the glossary in its Setup', (skill) => {
    const text = readSkill(skill.replace('loopwright-', ''));
    const setup = text.split(/^## /m).find((s) => s.startsWith('Setup')) ?? '';
    expect(setup).toContain(GLOSSARY_PATH);
  });

  it('the shared standards point to the glossary', () => {
    expect(readContent('prompts/standards.md')).toContain('glossary.md');
  });

  it('the message rules have no Glossary section and their same-word rule points to the glossary', () => {
    const rules = readContent('prompts/user-messages.md');
    expect(rules).not.toMatch(/^#{1,6} .*glossary/im);
    const rule = rules.split('\n').find((l) => /^7\. /.test(l));
    expect(rule).toMatch(/glossary/i);
  });

  it('CLAUDE.md names both glossary files', () => {
    const text = readRepoFile('CLAUDE.md');
    expect(text).toContain('GLOSSARY.md');
    expect(text).toContain('content/prompts/glossary.md');
  });

  it('the docs writing guidelines point to the glossary', () => {
    expect(readRepoFile('docs/writing-documentation-guidelines.md')).toMatch(/glossary/i);
  });

  it('the install list names the glossary prompt file', () => {
    expect(readRepoFile('docs/installation.md')).toContain(GLOSSARY_PATH);
  });
});
