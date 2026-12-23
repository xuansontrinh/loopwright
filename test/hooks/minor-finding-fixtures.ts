import { validVerdict } from './fake-codex.js';
import { finding, lw, verdictWith } from './lw-save-helpers.js';

export const minorFinding = (location: string, tag: string) => ({
  location,
  expectation: `expects-${tag}`,
  proof: `proof-${tag}`,
});

type Minor = ReturnType<typeof minorFinding>;

export const passingWith = (minor: Minor[]) => ({ ...validVerdict, minor });

export const failingWith = (blocking: ReturnType<typeof finding>[], minor: Minor[]) => ({
  ...verdictWith(blocking),
  minor,
});

export const saveVerdict = (repo: string, verdict: object) => lw(repo, ['save', 'findings'], JSON.stringify(verdict));
