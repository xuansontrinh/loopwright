import { describe, expect, it } from 'vitest';
import { lines, readRepoFile, readSkill } from './helpers.js';

const section = (text: string, heading: string) => text.split(`\n## ${heading}`)[1]!.split('\n## ')[0]!;
const workflow = readRepoFile('docs/workflow.md');
const enforcement = readRepoFile('docs/enforcement.md');
const question = [/minor (review )?findings/i, /pick|which/i];
const ordinaryUse = /(normal|ordinary|everyday)[^.\n]{0,20} use/i;

describe('the term minor finding', () => {
  it.each(['GLOSSARY.md', 'content/prompts/glossary.md'])(
    'is defined in %s by its not starting a fix round',
    (file) => {
      expect(lines(readRepoFile(file), /^- \*\*minor finding\*\*[^:]*: \S/, /fix round/)).toHaveLength(1);
    },
  );
});

describe('the question about minor findings', () => {
  it('is on the flow skill Gates list', () => {
    expect(lines(section(readSkill('flow'), 'Gates'), /^- /, ...question)).not.toEqual([]);
  });

  it('is on the workflow doc stop list', () => {
    expect(lines(section(workflow, 'Where loopwright stops and waits for you'), /^- /, ...question)).not.toEqual([]);
  });

  it('is on the dogfood checklist', () => {
    expect(lines(readRepoFile('docs/dogfood-checklist.md'), /^- \[ \]/, ...question)).not.toEqual([]);
  });

  it('has one answer on the benchmarking answer sheet', () => {
    const sheet = section(readRepoFile('docs/benchmarking.md'), 'Answer sheet');
    expect(lines(sheet, /^\| *[^|]*minor (review )?findings[^|]*\| *[^|\s][^|]*\|$/i)).toHaveLength(1);
  });
});

describe('docs on which findings start a fix round', () => {
  it('the README says it in its Review line', () => {
    const line = lines(readRepoFile('README.md'), /^- \*\*Review\*\*/)[0];
    expect(line).toMatch(ordinaryUse);
    expect(line).toMatch(/minor findings?/i);
  });

  it('the workflow doc names what does', () => {
    const review = section(workflow, 'Review, step by step');
    const does = lines(review, /fix round/i, ordinaryUse, /security/i, /lost data|data loss/i, /no test at all/i);
    expect(does).not.toEqual([]);
  });

  it('the workflow doc names what does not', () => {
    const review = section(workflow, 'Review, step by step');
    expect(lines(review, /minor findings?/i, /unlikely/i, /cleanup/i, /weak tests?/i)).not.toEqual([]);
  });

  it('the enforcement doc no longer says a standards violation blocks the pass', () => {
    const standards = section(enforcement, 'Code standards');
    expect(standards).not.toMatch(/violation[^\n]*blocks the pass/i);
    expect(standards).toMatch(/minor/i);
  });

  it('the writer reference lists the two entry types', () => {
    expect(lines(section(enforcement, 'Task file writer'), /`minor`/, /`minor-answer`/)).not.toEqual([]);
  });
});
