import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  addSubmodule,
  allDistinct,
  allowFile,
  commitAll,
  fingerprintsAfterEdits,
  fp,
  parentWithSubmodule,
} from './fingerprint-submodule-helpers.js';
import { git, makeBareRepo, nestedRepo } from './helpers.js';

/** A bare repo and its base commit. */
const repoWithBase = () => {
  const parent = makeBareRepo();
  return { parent, base: git(parent, ['rev-parse', 'HEAD']) };
};

/** A parent repo whose base commit records a commit that its submodule `sub` does not have. */
const parentRecordingMissingCommit = () => {
  const { parent } = parentWithSubmodule();
  git(parent, ['update-index', '--cacheinfo', `160000,${'a'.repeat(40)},sub`]);
  git(parent, ['commit', '-q', '-m', 'record a commit sub does not have']);
  return { parent, base: git(parent, ['rev-parse', 'HEAD']) };
};

describe('fingerprint of a submodule whose recorded commit is missing', () => {
  it('compares against the submodule HEAD, so each edit inside it still changes the fingerprint', () => {
    const { parent, base } = parentRecordingMissingCommit();
    allDistinct(fingerprintsAfterEdits(parent, base, 'sub/a.txt', ['two\n', 'three\n']));
  });

  it('counts a commit made inside it as part of its base again', () => {
    const { parent, base } = parentRecordingMissingCommit();
    const [clean, edited] = fingerprintsAfterEdits(parent, base, 'sub/a.txt', ['two\n']);
    commitAll(join(parent, 'sub'), 'commit inside the submodule');
    expect(edited).not.toBe(clean);
    expect(fp(parent, base)).toBe(clean);
  });
});

/** Deletes the tracked `a.txt`, then lets `replace` put something else at that path; the fingerprint must differ from both the clean and the deleted state. */
const expectReplacementChangesFingerprint = (replace: (path: string) => void) => {
  const { parent, base } = repoWithBase();
  const clean = fp(parent, base);
  rmSync(join(parent, 'a.txt'));
  const deleted = fp(parent, base);
  replace(join(parent, 'a.txt'));
  expect(fp(parent, base)).not.toBe(clean);
  expect(fp(parent, base)).not.toBe(deleted);
};

describe('fingerprint after a tracked file is replaced by something that is not a regular file', () => {
  it('changes when it becomes an empty folder', () => {
    expectReplacementChangesFingerprint((path) => mkdirSync(path));
  });

  it.skipIf(process.platform === 'win32')('changes when it becomes a FIFO, without opening it', () => {
    expectReplacementChangesFingerprint((path) => execFileSync('mkfifo', [path]));
  });
});

describe('fingerprint of paths git cannot read the plain way', () => {
  it.skipIf(process.platform === 'win32')('never reads a tracked file through a folder replaced by a link', () => {
    const parent = makeBareRepo();
    mkdirSync(join(parent, 'dir'));
    writeFileSync(join(parent, 'dir', 'x.txt'), 'x\n');
    commitAll(parent, 'add dir/x.txt');
    const base = git(parent, ['rev-parse', 'HEAD']);
    const target = mkdtempSync(join(tmpdir(), 'link-target-'));
    writeFileSync(join(target, 'x.txt'), 'x\n');
    rmSync(join(parent, 'dir'), { recursive: true });
    symlinkSync(target, join(parent, 'dir'));
    const before = fp(parent, base);
    writeFileSync(join(target, 'x.txt'), 'changed\n');
    expect(fp(parent, base)).toBe(before);
  });

  it.skipIf(process.platform === 'win32')('hashes the content of an untracked file whose name holds a newline', () => {
    const { parent, base } = repoWithBase();
    allDistinct(fingerprintsAfterEdits(parent, base, 'two\nlines.txt', ['one\n', 'two\n']));
  });
});

const stageAfter = (change: (sub: string) => void) => {
  const source = makeBareRepo();
  writeFileSync(join(source, 'b.txt'), 'b\n');
  commitAll(source, 'add b');
  const { parent, base } = repoWithBase();
  addSubmodule(parent, source, 'newsub');
  const sub = join(parent, 'newsub');
  change(sub);
  const before = fp(parent, base);
  git(sub, ['add', '-A']);
  expect(fp(parent, base)).toBe(before);
  git(sub, ['commit', '-q', '-m', 'commit inside the submodule']);
  expect(fp(parent, base)).toBe(before);
};

describe('fingerprint after a deletion inside a submodule added after the base', () => {
  it('keeps the fingerprint when the deletion is staged and committed inside it', () => {
    stageAfter((sub) => rmSync(join(sub, 'b.txt')));
  });

  it('keeps the fingerprint when a rename is staged and committed inside it', () => {
    stageAfter((sub) => renameSync(join(sub, 'b.txt'), join(sub, 'c.txt')));
  });
});

describe('fingerprint after a submodule present at the base is removed', () => {
  it('changes when its folder is deleted', () => {
    const { parent, base } = parentWithSubmodule();
    const clean = fp(parent, base);
    rmSync(join(parent, 'sub'), { recursive: true, force: true });
    expect(fp(parent, base)).not.toBe(clean);
  });

  it('changes when it is untracked with git rm --cached, deleted and committed', () => {
    const { parent, base } = parentWithSubmodule();
    const clean = fp(parent, base);
    git(parent, ['rm', '-q', '--cached', 'sub']);
    rmSync(join(parent, 'sub'), { recursive: true, force: true });
    commitAll(parent, 'drop sub');
    expect(fp(parent, base)).not.toBe(clean);
  });
});

describe('fingerprint after a tracked file is untracked with git rm --cached and kept on disk', () => {
  it('changes when it is untracked and is restored when it is added back', () => {
    const { parent, base } = repoWithBase();
    const clean = fp(parent, base);
    git(parent, ['rm', '-q', '--cached', 'a.txt']);
    expect(fp(parent, base)).not.toBe(clean);
    git(parent, ['add', 'a.txt']);
    expect(fp(parent, base)).toBe(clean);
  });
});

describe('fingerprint after a submodule present at the base is untracked with its folder kept', () => {
  it('changes when git rm --cached is staged and when it is committed', () => {
    const { parent, base } = parentWithSubmodule();
    const clean = fp(parent, base);
    git(parent, ['rm', '-q', '--cached', 'sub']);
    const staged = fp(parent, base);
    expect(staged).not.toBe(clean);
    git(parent, ['commit', '-q', '-m', 'drop sub']);
    expect(fp(parent, base)).toBe(staged);
  });
});

describe('fingerprint after an uninitialized submodule present at the base is untracked', () => {
  const freshClone = () => {
    const { parent } = parentWithSubmodule();
    const clone = join(mkdtempSync(join(tmpdir(), 'clone-')), 'clone');
    git(parent, ['clone', '-q', parent, clone]);
    return { clone, base: git(clone, ['rev-parse', 'HEAD']) };
  };

  it('changes when git rm --cached is staged and is restored when it is reset', () => {
    const { clone, base } = freshClone();
    const clean = fp(clone, base);
    git(clone, ['rm', '-q', '--cached', 'sub']);
    expect(fp(clone, base)).not.toBe(clean);
    git(clone, ['reset', '-q', 'sub']);
    expect(fp(clone, base)).toBe(clean);
  });

  it('changes when the folder holds only a git-ignored file', () => {
    const { clone, base } = freshClone();
    writeFileSync(join(clone, '.gitignore'), '*.log\n');
    git(clone, ['add', '.gitignore']);
    const clean = fp(clone, base);
    writeFileSync(join(clone, 'sub', 'x.log'), 'log\n');
    git(clone, ['rm', '-q', '--cached', 'sub']);
    expect(fp(clone, base)).not.toBe(clean);
  });
});

describe('fingerprint after a file is touched without a content change', () => {
  it('stays the same while git does not refresh the index itself', () => {
    const { parent, base } = repoWithBase();
    git(parent, ['config', 'diff.autoRefreshIndex', 'false']);
    const clean = fp(parent, base);
    const later = new Date(Date.now() + 60_000);
    utimesSync(join(parent, 'a.txt'), later, later);
    expect(fp(parent, base)).toBe(clean);
  });
});

describe('fingerprint of an initialized submodule inside a submodule', () => {
  it('follows each edit inside it and ignores a commit made inside it', () => {
    const middle = makeBareRepo();
    addSubmodule(middle, makeBareRepo(), 'inner');
    commitAll(middle, 'add inner');
    const { parent, base } = parentWithSubmodule(middle);
    allowFile(join(parent, 'sub'), ['submodule', 'update', '-q', '--init']);
    const seen = fingerprintsAfterEdits(parent, base, 'sub/inner/a.txt', ['two\n', 'three\n']);
    allDistinct(seen);
    commitAll(join(parent, 'sub', 'inner'), 'commit inside the inner submodule');
    expect(fp(parent, base)).toBe(seen[2]);
  });
});

describe('fingerprint of a former submodule that is now a plain tracked folder', () => {
  it('honors the .gitignore inside it and still follows its tracked files', () => {
    const { parent, base } = parentWithSubmodule();
    const sub = join(parent, 'sub');
    git(parent, ['rm', '-q', '--cached', 'sub']);
    rmSync(join(sub, '.git'));
    writeFileSync(join(sub, '.gitignore'), 'build/\n');
    commitAll(parent, 'make sub a plain folder');
    mkdirSync(join(sub, 'build'));
    const [clean, ignored] = fingerprintsAfterEdits(parent, base, 'sub/build/out', ['one\n']);
    expect(ignored).toBe(clean);
    writeFileSync(join(sub, 'build', 'out'), 'two\n');
    expect(fp(parent, base)).toBe(clean);
    allDistinct(fingerprintsAfterEdits(parent, base, 'sub/a.txt', ['two\n', 'three\n']));
  });
});

describe('fingerprint after staging a folder where a tracked file was inside a submodule added after the base', () => {
  it('keeps the fingerprint when a file became a folder', () => {
    stageAfter((sub) => {
      rmSync(join(sub, 'b.txt'));
      mkdirSync(join(sub, 'b.txt'));
      writeFileSync(join(sub, 'b.txt', 'x'), 'x\n');
    });
  });

  it('keeps the fingerprint when a repo inside it is staged as a gitlink', () => {
    stageAfter((sub) => {
      nestedRepo(join(sub, 'inner'), 'c.txt');
    });
  });
});

describe('fingerprint after a deletion inside a nested repo', () => {
  it('keeps the fingerprint when the deletion is staged inside it', () => {
    const { parent, base } = repoWithBase();
    const nested = join(parent, 'nested');
    nestedRepo(nested, 'b.txt');
    rmSync(join(nested, 'b.txt'));
    const before = fp(parent, base);
    git(nested, ['add', '-A']);
    expect(fp(parent, base)).toBe(before);
  });
});

describe('fingerprint with a linked worktree of the same repo inside the checkout', () => {
  it('ignores edits inside it but still hashes a real nested repo next to it', () => {
    const { parent, base } = repoWithBase();
    const linked = join(parent, 'wt');
    git(parent, ['worktree', 'add', '-q', '-b', 'other', linked]);
    writeFileSync(join(linked, 'a.txt'), 'one\n');
    const before = fp(parent, base);
    writeFileSync(join(linked, 'a.txt'), 'two\n');
    expect(fp(parent, base)).toBe(before);

    nestedRepo(join(parent, 'nested'), 'b.txt');
    allDistinct(fingerprintsAfterEdits(parent, base, 'nested/b.txt', ['one\n', 'two\n']));
  });
});

/** Replaces the folder `name` with a file, edits the file twice, and checks every fingerprint differs and staging keeps the last one. Returns it. */
const replaceWithFile = (parent: string, base: string, name: string) => {
  rmSync(join(parent, name), { recursive: true, force: true });
  const seen = fingerprintsAfterEdits(parent, base, name, ['file\n', 'file2\n']);
  allDistinct(seen);
  git(parent, ['add', '-A']);
  expect(fp(parent, base)).toBe(seen[2]);
  return seen[2];
};

describe('fingerprint after a submodule is replaced by a regular file', () => {
  it('follows the file content and ignores staging, for a submodule present at the base', () => {
    const { parent, base } = parentWithSubmodule();
    const last = replaceWithFile(parent, base, 'sub');
    git(parent, ['commit', '-q', '-m', 'replace sub with a file']);
    expect(fp(parent, base)).toBe(last);
  });

  it('follows the file content and ignores staging, for a submodule added after the base', () => {
    const source = makeBareRepo();
    const { parent, base } = repoWithBase();
    addSubmodule(parent, source, 'newsub');
    replaceWithFile(parent, base, 'newsub');
  });
});

describe('fingerprint after a tracked file is replaced by a nested repo at the same path', () => {
  it('follows the repo content, and ignores a commit inside it and staging it in the parent', () => {
    const parent = makeBareRepo();
    writeFileSync(join(parent, 'a.txt'), 'a\n');
    commitAll(parent, 'add a.txt');
    const base = git(parent, ['rev-parse', 'HEAD']);
    rmSync(join(parent, 'a.txt'));
    const nested = join(parent, 'a.txt');
    nestedRepo(nested, 'c.txt');
    const [, , edited] = fingerprintsAfterEdits(parent, base, 'a.txt/c.txt', ['c2\n', 'c3\n']);
    commitAll(nested, 'commit inside the nested repo');
    expect(fp(parent, base)).toBe(edited);
    writeFileSync(join(nested, 'd.txt'), 'd\n');
    const withNew = fp(parent, base);
    expect(withNew).not.toBe(edited);
    git(parent, ['add', '-A']);
    expect(fp(parent, base)).toBe(withNew);
  });
});
