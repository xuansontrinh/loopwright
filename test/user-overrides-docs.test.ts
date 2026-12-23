import { describe, expect, it } from 'vitest';
import { lines, readRepoFile } from './helpers.js';

const OVERRIDE = /overr|insist/i;
const section = (file: string, heading: string) => readRepoFile(file).split(`\n## ${heading}`)[1]!.split('\n## ')[0]!;

describe('README.md', () => {
  it('says a rule gives way to the user after a warning', () => {
    expect(lines(readRepoFile('README.md'), /warn/i, /overr|insist|refus|\brules?\b/i)).not.toEqual([]);
  });
});

describe('docs/workflow.md', () => {
  it('describes the override after one warning', () => {
    expect(lines(readRepoFile('docs/workflow.md'), OVERRIDE, /warn/i)).not.toEqual([]);
  });

  it('says a fix can go on without a repro test when the user insists', () => {
    const fix = section('docs/workflow.md', 'Fixing a bug');
    expect(lines(fix, /repro/i, OVERRIDE)).not.toEqual([]);
    expect(lines(fix, /there is no option to continue/i)).toEqual([]);
  });

  it('lists the warning and yes among the places it stops', () => {
    const stops = section('docs/workflow.md', 'Where loopwright stops and waits for you');
    expect(lines(stops, /^- /, OVERRIDE, /warn/i)).not.toEqual([]);
  });
});

describe('docs/enforcement.md', () => {
  const text = () => readRepoFile('docs/enforcement.md');

  it('describes --skip-hooks', () => {
    expect(text()).toContain('--skip-hooks');
  });

  it('says approve-edit checks the order of the question and answer, not the yes itself', () => {
    const about = text()
      .split(/\n\n+/)
      .filter((p) => p.includes('approve-edit'))
      .join('\n');
    expect(about).toMatch(/\border\b|await-user/i);
    expect(about).toMatch(/\b(not|cannot)\b[^.\n]{0,60}\b(yes|answer)\b|\b(yes|answer)\b[^.\n]{0,40}\b(not|cannot)\b/i);
  });

  it('no longer says a changed lock cannot be accepted without naming the approved edit', () => {
    expect(lines(text(), /cannot be accepted/i).filter((l) => !/approv|unless/i.test(l))).toEqual([]);
  });
});

describe('docs/installation.md', () => {
  it('lists the file with the override instructions', () => {
    expect(readRepoFile('docs/installation.md')).toContain('prompts/user-overrides.md');
  });
});

describe('docs/dogfood-checklist.md', () => {
  const items = () => lines(readRepoFile('docs/dogfood-checklist.md'), /^- \[ \]/).join('\n');

  it('checks the override after one warning', () => {
    expect(lines(items(), OVERRIDE, /warn/i)).not.toEqual([]);
  });

  it('no longer expects Build never to start without a repro test', () => {
    expect(lines(items(), /Build never starts/i).filter((l) => !/unless|except|insist|overr/i.test(l))).toEqual([]);
  });
});
