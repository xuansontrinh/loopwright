import { describe, expect, it } from 'vitest';
import { lines, readContent, readSkill } from './helpers.js';

const implementer = readContent('agents/implementer.md');
const build = readSkill('build');

describe('implementer and a blocked check', () => {
  it('applies the shared rule without copying it', () => {
    expect(lines(implementer, /blocked/i, /standards/i)).not.toEqual([]);
    expect(implementer).not.toMatch(/outside the project'?s? code/i);
  });

  it('changes no code for it', () => {
    expect(
      lines(
        implementer,
        /blocked/i,
        /(change|edit)s? no code|no code (change|edit)|\b(not|never) (change|edit)[^.\n]{0,30}code/i,
      ),
    ).not.toEqual([]);
  });

  it('reports it as blocked in the checks run', () => {
    expect(lines(implementer, /^Checks run:/, /blocked/i)).not.toEqual([]);
  });
});

describe('Build skill and a blocked check', () => {
  it('runs it on the host before Review', () => {
    expect(lines(build, /blocked/i, /\bhost\b/i, /before[^\n]{0,40}review/i)).not.toEqual([]);
  });

  it('sends a failure on the host back to the implementer', () => {
    expect(lines(build, /\bhost\b/i, /fail/i, /implementer/i)).not.toEqual([]);
  });
});
