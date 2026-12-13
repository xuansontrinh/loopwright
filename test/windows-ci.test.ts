import { describe, expect, it } from 'vitest';
import { readRepoFile } from './helpers.js';

describe('Windows CI and portable tests', () => {
  it('.gitattributes forces LF', () => {
    expect(readRepoFile('.gitattributes')).toMatch(/^\*\s+text=auto\s+eol=lf\s*$/m);
  });

  it('ci.yml has an os matrix including windows-latest', () => {
    const ci = readRepoFile('.github/workflows/ci.yml');
    expect(ci).toContain('windows-latest');
    expect(ci).toMatch(/runs-on:\s*\$\{\{\s*matrix\.os\s*\}\}/);
  });

  it('ci.yml has no continue-on-error, so the Windows job is required', () => {
    const ci = readRepoFile('.github/workflows/ci.yml');
    expect(ci).not.toMatch(/continue-on-error/);
  });

  it('test helpers use fileURLToPath, not URL.pathname', () => {
    const s = readRepoFile('test/helpers.ts');
    expect(s).toContain('fileURLToPath');
    expect(s).not.toMatch(/new URL\([^)]*\)\.pathname/);
  });

  it('mkfifo test is skipped on win32', () => {
    const s = readRepoFile('test/hooks/lw.test.ts');
    const i = s.indexOf('mkfifo');
    expect(i).toBeGreaterThan(-1);
    const before = s.slice(Math.max(0, s.lastIndexOf('\n  it', i) - 200), i);
    expect(before).toMatch(/win32/);
  });

  it.each(['test/hooks/enforcement.test.ts', 'test/hooks/junie-enforcement.test.ts'])(
    '%s escapes payload paths via JSON.stringify, not raw string replace',
    (f) => {
      expect(readRepoFile(f)).not.toContain(".split('/REPO').join(repo)");
    },
  );
});
