import { describe, expect, it } from 'vitest';
import { lines, readRepoFile } from './helpers.js';

const diagram = readRepoFile('docs/workflow.md')
  .split('## Review, step by step')[1]!
  .split('```mermaid')[1]!
  .split('```')[0]!;

describe('review diagram', () => {
  it('shows the main thread checking the blocking findings before a fix round', () => {
    expect(lines(diagram, /check/i, /blocking finding/i)).not.toEqual([]);
  });

  it('shows a go-back-to-Plan branch', () => {
    expect(lines(diagram, /--/, /back to Plan/i)).not.toEqual([]);
  });

  it('keeps the fix round the diagram already shows', () => {
    expect(lines(diagram, /Build fix round/)).toHaveLength(1);
  });
});
