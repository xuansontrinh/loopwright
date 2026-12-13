// Loopwright hook runtime library. Only node:* imports.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  accessSync,
  constants,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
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

const GITLINK = '160000';
const NO_ENTRY = { mode: '000000', oid: '' };

/** Hash of a content manifest: one entry per path whose working-tree state differs from the base commit, each with the
 * path, a kind (file, symlink, missing, dir, other) and a value (mode and git's blob id, or a link target). Submodules
 * and nested repos are flattened into it under their path, compared against the commit the base recorded for them (all
 * their files when it recorded none), so a commit inside one or a gitlink bump with the same content changes nothing. No
 * diff text is hashed, so staging or committing a file never changes the hash. */
export function fingerprint(cwd, baseCommit) {
  const top = gitTopLevel(cwd);
  const entries = [];
  contentManifest(top, baseCommit, '', entries, { top, common: null });
  const h = createHash('sha256');
  for (const e of entries.sort()) h.update(e);
  return h.digest('hex');
}

function contentManifest(dir, base, prefix, out, ctx) {
  const run = (args, input) =>
    execFileSync('git', ['-c', 'core.quotePath=false', ...args], {
      cwd: dir,
      maxBuffer: MAX_BUFFER,
      input,
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
      stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
    }).toString();
  const candidates = new Set();
  const nested = new Set(); // untracked folders git lists with a trailing slash: nested repos
  const baseOf = new Map(); // path -> mode and id the base holds, for paths the index differs on
  const index = new Map(); // path -> mode and id of the index entry
  const droppedFromIndex = new Set(); // base paths the index no longer holds
  // Raw diff output, "<:srcmode dstmode srcid dstid status>\0<path>\0" per path.
  const parseRaw = (raw, onEntry) => {
    const tokens = raw.split('\0');
    for (let i = 0; i + 1 < tokens.length; i += 2) {
      const [srcMode, , srcId, , status] = tokens[i].slice(1).split(' ');
      onEntry(tokens[i + 1], { mode: srcMode, oid: srcId }, status);
    }
  };
  // A submodule's recorded commit can be missing from its objects: compare against its own HEAD then.
  let haveBase = false;
  for (const rev of base ? [base, ...(prefix ? ['HEAD'] : [])] : []) {
    try {
      parseRaw(
        run(['diff-index', '--cached', '--raw', '-z', '--no-renames', '--ignore-submodules=none', rev]),
        (path, entry, status) => {
          baseOf.set(path, entry);
          if (status === 'D') droppedFromIndex.add(path);
          candidates.add(path);
        },
      );
      haveBase = true;
      break;
    } catch (err) {
      if (!prefix) throw err;
    }
  }
  parseRaw(
    run(['diff', '--raw', '-z', '--no-renames', '--no-relative', '--no-ext-diff', '--ignore-submodules=all']),
    (path, entry) => {
      candidates.add(path);
      if (entry.mode !== '000000') index.set(path, entry);
    },
  );
  // Untracked paths and gitlinks come out of one listing. With no base every indexed file is a candidate; otherwise
  // the index lines are not split, only the gitlink ones.
  const listing = '\0' + run(['ls-files', '-z', '-t', '-s', '-c', '-o', '--exclude-standard']);
  const lineAt = (start) => {
    const end = listing.indexOf('\0', start + 1);
    return listing.slice(start + 1, end === -1 ? undefined : end);
  };
  const takeIndexLine = (line) => {
    const rest = line.slice(2);
    const tab = rest.indexOf('\t');
    const [mode, oid] = rest.slice(0, tab).split(' ');
    index.set(rest.slice(tab + 1), { mode, oid });
    candidates.add(rest.slice(tab + 1));
  };
  const takeUntracked = (path) => (path.endsWith('/') ? nested.add(path.slice(0, -1)) : candidates.add(path));
  if (!haveBase) {
    for (const line of listing.split('\0')) {
      if (line[0] === '?') takeUntracked(line.slice(2));
      else if (line) takeIndexLine(line);
    }
  } else {
    for (let at = listing.indexOf('\0? '); at !== -1; at = listing.indexOf('\0? ', at + 1))
      takeUntracked(lineAt(at).slice(2));
    for (let at = listing.indexOf(' 160000 '); at !== -1; at = listing.indexOf(' 160000 ', at + 1)) {
      const lineStart = listing.lastIndexOf('\0', at);
      if (at - lineStart === 2) takeIndexLine(lineAt(lineStart));
    }
  }
  for (const path of nested) candidates.add(path);
  const baseEntry = (path) => (haveBase ? (baseOf.get(path) ?? index.get(path) ?? NO_ENTRY) : NO_ENTRY);

  const put = (path, kind, value = '') => out.push(`${prefix}${path}\0${kind}\0${value}\0`);
  // A path under a symlinked or replaced folder is gone as far as git is concerned: never read through the link.
  const realDirs = new Map();
  const underRealDirs = (path) => {
    for (let i = path.indexOf('/'); i !== -1; i = path.indexOf('/', i + 1)) {
      const folder = path.slice(0, i);
      if (!realDirs.has(folder)) realDirs.set(folder, !!lstatOrNull(join(dir, folder))?.isDirectory());
      if (!realDirs.get(folder)) return false;
    }
    return true;
  };
  // Where core.fileMode or core.symlinks is false the file system cannot tell an exec bit or a link: the base says.
  let limits = null;
  const fileMode = (st, b) => {
    if (!limits) {
      let config = '';
      try {
        config = run(['config', '--type=bool', '--get-regexp', '^core\\.(filemode|symlinks)$']);
      } catch {
        /* neither is set */
      }
      limits = { fileMode: /^core\.filemode false$/m.test(config), symlinks: /^core\.symlinks false$/m.test(config) };
    }
    if (limits.symlinks && b.mode === '120000') return b.mode;
    if (limits.fileMode && (b.mode === '100644' || b.mode === '100755')) return b.mode;
    return st.mode & 0o100 ? '100755' : '100644';
  };
  const toHash = [];
  const subRepos = [];
  const looseFolders = []; // folders of uninitialized submodules: files put into one anyway count
  for (const path of candidates) {
    const b = baseEntry(path);
    const abs = join(dir, path);
    const st = underRealDirs(path) ? lstatOrNull(abs) : null;
    // A base path the index dropped while something git would track again is still there changes the manifest, so
    // `git rm --cached` breaks a passing review and adding the path back restores it.
    if (haveBase && droppedFromIndex.has(path) && st && (!st.isDirectory() || lstatOrNull(join(abs, '.git'))))
      put(path, 'untracked');
    if (!st) {
      if (b.mode !== '000000') put(path, 'missing');
    } else if (st.isSymbolicLink()) {
      const target = readlinkSync(abs);
      if (!(b.mode === '120000' && blobId(Buffer.from(target), b.oid) === b.oid)) put(path, 'symlink', target);
    } else if (st.isFile()) {
      toHash.push([path, b, fileMode(st, b)]);
    } else if (st.isDirectory()) {
      if (b.mode !== '000000' && b.mode !== GITLINK) put(path, 'dir'); // a file or symlink of the base is gone
      const dotGit = lstatOrNull(join(abs, '.git'));
      const gitlink = b.mode === GITLINK || index.get(path)?.mode === GITLINK;
      if (dotGit) {
        if (gitlink || !isLinkedWorktree(abs, dotGit, ctx)) subRepos.push([path, b.mode === GITLINK ? b.oid : null]);
      } else if (gitlink) looseFolders.push(path);
    } else put(path, 'other'); // never opened: a FIFO or device would block the hook
  }
  for (const folder of looseFolders)
    for (const f of readdirSync(join(dir, folder), { recursive: true })) {
      const path = `${folder}/${f.split('\\').join('/')}`;
      const st = lstatOrNull(join(dir, path));
      if (st?.isFile()) toHash.push([path, NO_ENTRY, fileMode(st, NO_ENTRY)]);
      else if (st?.isSymbolicLink()) put(path, 'symlink', readlinkSync(join(dir, path)));
      else if (st && !st.isDirectory()) put(path, 'other');
    }
  // One hash-object for every regular file gives git's own blob ids (clean filters, line endings), so an unchanged
  // file matches the base. --stdin-paths reads one path per line, unquoting a leading '"' and dropping a trailing CR,
  // and dies on a file it cannot open: such paths have their raw bytes hashed instead. A file nobody can read
  // contributes its name only.
  const readable = (path) => {
    try {
      accessSync(join(dir, path), constants.R_OK);
      return true;
    } catch {
      return false;
    }
  };
  const lineSafe = toHash.filter(([path]) => !/\n|\r$|^"/.test(path) && readable(path));
  const ids = lineSafe.length
    ? run(['hash-object', '--stdin-paths'], lineSafe.map(([path]) => path).join('\n') + '\n')
        .trim()
        .split('\n')
    : [];
  const idOf = new Map(lineSafe.map(([path], i) => [path, ids[i]]));
  for (const [path, b, mode] of toHash) {
    let oid = idOf.get(path);
    if (!oid) {
      try {
        oid = blobId(readFileSync(join(dir, path)), b.oid);
      } catch {
        put(path, 'unreadable', mode);
        continue;
      }
    }
    if (!(b.mode === mode && b.oid === oid)) put(path, 'file', `${mode} ${oid}`);
  }
  for (const [path, recorded] of subRepos) contentManifest(join(dir, path), recorded, `${prefix}${path}/`, out, ctx);
}

function lstatOrNull(path) {
  try {
    return lstatSync(path);
  } catch {
    return null;
  }
}

/** Git's blob id of `buf`, a sha256 one when `like` (an id of the same repo) has 64 hex digits. */
function blobId(buf, like) {
  const algorithm = like.length === 64 ? 'sha256' : 'sha1';
  return createHash(algorithm).update(`blob ${buf.length}\0`).update(buf).digest('hex');
}

/** Whether `subDir` is another working tree of the checkout's own repo (a `.git` file, as in .claude/worktrees). Another session's work there is not part of this change. */
function isLinkedWorktree(subDir, dotGit, ctx) {
  if (!dotGit.isFile()) return false;
  const common = (cwd) => resolve(git(cwd, ['rev-parse', '--path-format=absolute', '--git-common-dir']));
  try {
    ctx.common ??= common(ctx.top);
    return common(subDir) === ctx.common;
  } catch {
    return false;
  }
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
