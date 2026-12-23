import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { approve, buildingRepo, editBlock } from './approved-edit-fixtures.js';
import { runLw } from './helpers.js';

describe.each(['claude', 'codex', 'junie'])('guard-locked-tests after an approved edit (%s)', (tool) => {
  it('lets edits of the approved file through and still blocks another locked test', () => {
    const repo = buildingRepo();
    approve(repo);
    expect(editBlock(repo, ['a.txt'], tool)).toBeNull();
    expect(editBlock(repo, ['a.txt'], tool)).toBeNull();
    expect(editBlock(repo, ['b.txt'], tool)).toContain('b.txt is a locked acceptance test');
  });
});

describe('an approved edit', () => {
  it('does not open a second locked test edited by the same patch', () => {
    const repo = buildingRepo();
    approve(repo);
    expect(editBlock(repo, ['a.txt', 'b.txt'], 'codex')).toContain('b.txt is a locked acceptance test');
  });

  it('covers the file however its path was written', () => {
    const repo = buildingRepo();
    approve(repo, join(repo, 'a.txt'));
    expect(editBlock(repo)).toBeNull();
  });

  it('can be given in Review', () => {
    const repo = buildingRepo();
    runLw(repo, ['stage', 'review']);
    approve(repo);
  });
});
