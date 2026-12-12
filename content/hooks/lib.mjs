// Loopwright hook runtime library. Only node:* imports.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Mirror of PROFILES in src/core/profiles.ts (a test pins them equal). */
export const PROFILES = {
  lean: { scout: 'low', tester: 'low', implementer: 'low', reviewer: 'medium' },
  balanced: { scout: 'medium', tester: 'medium', implementer: 'medium', reviewer: 'high' },
  thorough: { scout: 'high', tester: 'high', implementer: 'high', reviewer: 'high' },
  deep: { scout: 'xhigh', tester: 'xhigh', implementer: 'xhigh', reviewer: 'xhigh' },
};

/**
 * Icons in the task file: settings keys, section headings, tags, and progress marks. The plan skill's template uses
 * the same ones (a test pins them equal); `lw.mjs` repairs a missing or wrong icon on the lines it knows.
 * Some carry a variation selector (U+FE0F): compare exact code points.
 */
export const TASK_FILE_ICONS = {
  settings: {
    kind: '🏷️',
    status: '🚦',
    stage: '📍',
    plan: '📋',
    tier: '📐',
    profile: '🎚️',
    'two-pass': '👀',
    'fix-round cap': '🔧',
    checks: '🔬',
    worktree: '🌿',
    'base commit': '⚓',
    'found while': '🔗',
    blocks: '⛔',
  },
  headings: {
    Goal: '🎯',
    Decisions: '⚖️',
    Assumptions: '🔎',
    'Acceptance criteria': '🧪',
    'Work items': '🛠️',
    Slices: '🧩',
    'Review log': '🔁',
    'Open questions': '❓',
    'Notes for Done': '🗒️',
    'Follow-ups': '📌',
    'Bug report': '🐞',
    'Root cause': '🌱',
    Evidence: '📎',
  },
  tags: {
    asked: '🙋',
    'batch-confirmed': '☑️',
    overridden: '✏️',
    confirmed: '☑️',
    todo: '⬜',
    tested: '🧪',
    passed: '✅',
  },
  progress: { finished: '✅', failed: '❌', running: '▶️', paused: '⏸️', back: '↩️' },
};

/** Regex source for a leading icon (and its space) before a settings key, heading name or tag; the line may have none. */
export const ICON_PREFIX = '(?:[^\\x00-\\x7F]\\S*[ \\t]+)?';

/** The first word after `key:` on a settings line, with or without a leading icon; undefined when there is no such line. */
export const settingValue = (text, key) => new RegExp(`^${ICON_PREFIX}${key}:[ \\t]*(\\S+)`, 'm').exec(text)?.[1];

/** Hooks sit in `<loopwright home>/hooks`, the prompts beside them. */
export const USER_MESSAGES_RULES = fileURLToPath(new URL('../prompts/user-messages.md', import.meta.url));

/** The `await-user` reason the Review skill gives while Codex runs: a wait for a background task, not for the user. */
export const CODEX_REVIEW_WAIT = 'codex review running';
export const CODEX_REVIEW_WAIT_NOTE =
  'A background Codex review (lw.mjs codex-review) is running: no user answer is pending. Resume when its completion notice arrives (run lw.mjs resume).';

export const MAX_BUFFER = 1024 * 1024 * 1024;

function git(cwd, args) {
  return execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' }).trim();
}

export function gitTopLevel(cwd) {
  // Git prints forward slashes on Windows; resolve() gives the platform form.
  return resolve(git(cwd, ['rev-parse', '--show-toplevel']));
}

export function mainWorktreeRoot(cwd) {
  const common = git(cwd, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  if (basename(common) === '.git') return resolve(dirname(common));
  return gitTopLevel(cwd);
}

/** This worktree's .loopwright path (tasks and state live per worktree; whether or not it exists); null outside git. */
export function loopwrightPath(cwd) {
  try {
    return join(gitTopLevel(cwd), '.loopwright');
  } catch {
    return null;
  }
}

/** The main checkout's .loopwright path, where config.json and manifest.json live once; null outside git. */
export function mainLoopwrightPath(cwd) {
  try {
    return join(mainWorktreeRoot(cwd), '.loopwright');
  } catch {
    return null;
  }
}

/** This worktree's .loopwright directory if it exists; null outside git or if absent. */
export function loopwrightDir(cwd) {
  const dir = loopwrightPath(cwd);
  return dir && existsSync(dir) ? dir : null;
}

export function worktreeId(cwd) {
  return createHash('sha256').update(gitTopLevel(cwd)).digest('hex').slice(0, 12);
}

export function statePath(dir, id) {
  return join(dir, 'state', `${id}.json`);
}

export function readState(dir, id) {
  const path = statePath(dir, id);
  let raw;
  try {
    raw = readFileSync(path, 'utf8');
  } catch {
    return null;
  }
  try {
    return JSON.parse(raw);
  } catch {
    process.stderr.write(`loopwright: ignoring corrupt state file ${path}\n`);
    return null;
  }
}

/** Write `text` to `path` through a temp file and a rename, so a reader never sees half a file. */
export function writeFileAtomic(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, text);
  // Windows: rename fails with EPERM/EBUSY/EACCES while another process briefly holds the target.
  for (let attempt = 0; ; attempt++) {
    try {
      renameSync(tmp, path);
      return;
    } catch (err) {
      if (attempt >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(err?.code)) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20 * (attempt + 1));
    }
  }
}

export const writeState = (dir, id, state) =>
  writeFileAtomic(statePath(dir, id), JSON.stringify(state, null, 2) + '\n');

export function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

export function fingerprint(cwd, baseCommit) {
  const h = createHash('sha256');
  const top = gitTopLevel(cwd);
  const run = (args) =>
    execFileSync('git', ['-c', 'core.quotePath=false', ...args], {
      cwd: top,
      maxBuffer: MAX_BUFFER,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  const diff = (...extra) =>
    run([
      'diff',
      ...extra,
      '--no-color',
      '--no-ext-diff',
      '--no-textconv',
      '--no-renames',
      '--no-relative',
      '--src-prefix=a/',
      '--dst-prefix=b/',
      baseCommit,
    ]);
  // Files new since the base are hashed by content like untracked ones, so adding them to the index or committing
  // them never changes the fingerprint.
  h.update(diff('--binary', '--full-index', '--diff-filter=a'));
  const added = diff('--name-only', '-z', '--diff-filter=A').toString().split('\0');
  const others = run(['ls-files', '--others', '--exclude-standard', '-z']).toString().split('\0');
  const files = [...new Set([...added, ...others])].filter(Boolean).sort();
  for (const f of files) {
    h.update(f + '\0');
    try {
      // Never follow or open anything but a regular file: a FIFO or device would block the hook.
      const p = join(top, f);
      const st = lstatSync(p);
      if (st.isFile()) h.update(readFileSync(p));
      else if (st.isSymbolicLink()) h.update('symlink\0' + readlinkSync(p));
    } catch {
      /* unreadable or vanished: path alone contributes */
    }
  }
  return h.digest('hex');
}

/** A folder as one entry of GIT_ALTERNATE_OBJECT_DIRECTORIES, a path list split at ':' (';' on Windows) unless an entry is double-quoted. */
export const alternateObjects = (folder) => JSON.stringify(folder);

/** Tree id of the working tree as it is now: the files in the user's index (force-added ignored files too) plus
 * untracked files that are not ignored, the same set the fingerprint covers. Built in a temporary index seeded from a
 * copy of the user's index (or HEAD when there is none), so the user's index and working tree are never written.
 * With `objects` (a writable folder), new objects go there and the repository's own are only read, for a caller whose
 * sandbox keeps `.git/objects` read-only; the tree id is then valid only with `objects` as an alternate. */
export function workingTree(cwd, objects) {
  const top = gitTopLevel(cwd);
  // A linked worktree's index lives under .git/worktrees/<name>/; git prints the path relative to `top`.
  const userIndex = resolve(top, git(top, ['rev-parse', '--git-path', 'index']));
  const tmp = mkdtempSync(join(tmpdir(), 'lw-index-'));
  const index = join(tmp, 'index');
  const objectEnv = objects
    ? {
        GIT_OBJECT_DIRECTORY: objects,
        GIT_ALTERNATE_OBJECT_DIRECTORIES: alternateObjects(
          resolve(top, git(top, ['rev-parse', '--git-path', 'objects'])),
        ),
      }
    : {};
  const run = (args) =>
    execFileSync('git', args, {
      cwd: top,
      encoding: 'utf8',
      maxBuffer: MAX_BUFFER,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, ...objectEnv, GIT_INDEX_FILE: index },
    }).trim();
  try {
    if (existsSync(userIndex)) {
      copyFileSync(userIndex, index);
      // Keep the source mtime: git trusts an entry's stat data unless the entry is as new as the index file
      // (racy check), so a fresh mtime on the copy would hide a same-size edit made just after the entry was written.
      const st = statSync(userIndex);
      utimesSync(index, st.atime, st.mtime);
    } else run(['read-tree', 'HEAD']);
    run(['add', '-A']);
    return run(['write-tree']);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** Hooks call this first: LOOPWRIGHT_HOOKS=off (e.g. a headless cross-agent reviewer) disables them silently. */
export function exitIfHooksOff() {
  if (process.env.LOOPWRIGHT_HOOKS === 'off') process.exit(0);
}

export async function readStdinJson() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  const text = Buffer.concat(chunks).toString('utf8').trim();
  return text ? JSON.parse(text) : {};
}

export function allow() {
  process.exit(0);
}

// Claude Code blocks through JSON on stdout, which it shows without the hook's command path
// (https://code.claude.com/docs/en/hooks.md: PreToolUse permissionDecision, Stop decision control).
// Codex and Junie block via stderr reason + exit 2; Codex ignores exit 2 with empty stderr, so the reason is never empty.
export function deny(event, reason) {
  const text = String(reason ?? '').trim() || 'loopwright: blocked';
  const i = process.argv.indexOf('--tool');
  if (i !== -1 && process.argv[i + 1] === 'claude') {
    process.stdout.write(
      JSON.stringify(
        event === 'Stop'
          ? { decision: 'block', reason: text }
          : {
              hookSpecificOutput: { hookEventName: event, permissionDecision: 'deny', permissionDecisionReason: text },
            },
      ) + '\n',
    );
    process.exit(0);
  }
  process.stderr.write(text + '\n');
  process.exit(2);
}

export function failOpen(err) {
  const msg = err instanceof Error ? err.message : String(err);
  process.stderr.write(`loopwright hook error: ${msg}\n`);
  process.exit(0);
}

/** Native realpath expands Windows 8.3 short names (RUNNER~1) the way git reports them; JS realpath keeps them. Falls back so a native throw cannot fail the guard open. */
export function realpathResolve(path, impl = realpathSync.native) {
  try {
    return impl(path);
  } catch {
    return realpathSync(path);
  }
}

/** realpath of the nearest existing ancestor, with the not-yet-existing tail re-appended. */
export function realpathLoose(abs) {
  const tail = [];
  let cur = abs;
  for (;;) {
    try {
      return join(realpathResolve(cur), ...tail.reverse());
    } catch {
      const parent = dirname(cur);
      if (parent === cur) return abs;
      tail.push(basename(cur));
      cur = parent;
    }
  }
}

/** Worktree-top-relative POSIX path of p (relative to cwd if not absolute), symlinks resolved. May start with '..' if outside. */
export function repoRelative(cwd, p, platform = process.platform) {
  const top = realpathResolve(gitTopLevel(cwd));
  const abs = realpathLoose(isAbsolute(p) ? resolve(p) : resolve(cwd, p));
  const rel = relative(top, abs).split(sep).join('/');
  // Windows paths are case-insensitive: fold so Test/T.test.ts matches a locked test/t.test.ts.
  return platform === 'win32' ? rel.toLowerCase() : rel;
}
