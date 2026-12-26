// Loopwright hook runtime library. Only node:* imports.
import { execFileSync, spawnSync } from 'node:child_process';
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
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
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
  replaced: '❌',
  progress: { finished: '✅', failed: '❌', running: '▶️', paused: '⏸️', back: '↩️' },
};

/** Regex source for a leading icon (and its space) before a settings key, heading name or tag; the line may have none. */
export const ICON_PREFIX = '(?:[^\\x00-\\x7F]\\S*[ \\t]+)?';

/** The first word after `key:` on a settings line, with or without a leading icon; undefined when there is no such line. */
export const settingValue = (text, key) => new RegExp(`^${ICON_PREFIX}${key}:[ \\t]*(\\S+)`, 'm').exec(text)?.[1];

/** Hooks sit in `<loopwright home>/hooks`, the prompts beside them. */
export const promptFile = (name) => fileURLToPath(new URL(`../prompts/${name}.md`, import.meta.url));
export const USER_MESSAGES_RULES = promptFile('user-messages');

export const LW_PATH = fileURLToPath(new URL('./lw.mjs', import.meta.url));
export const LW_COMMAND = `node "${LW_PATH}"`;

/** The `await-user` reason the Review skill gives while Codex runs: a wait for a background task, not for the user. */
export const CODEX_REVIEW_WAIT = 'codex review running';
export const CODEX_REVIEW_WAIT_NOTE =
  'A background Codex review (lw.mjs codex-review) is running: no user answer is pending. Resume when its completion notice arrives (run lw.mjs resume).';

export const GOAL_INTAKE_WAIT = 'handing a new goal to a new worktree';
/** Waits a new session does not go on waiting in: an intake asks about another goal, and the new session settles the offer. */
const PASSING_WAITS = ['fresh session offer', 'switching to a fresh session', GOAL_INTAKE_WAIT];

export const OVERRIDE_WAIT = 'override';
export const REMOTE_WAIT = 'remote operation';

/** The waits that interruptions set aside, oldest first. An older version saved one object, empty when nothing was open. */
export const setAsideWaits = (state) => [state.setAside ?? []].flat().filter((w) => w.awaitingUser);

/**
 * The wait this task really has, also during an interruption, and the waits of the interruptions after it (`during`).
 * `answered`: the user's answer is saved, only `resume` has not run yet.
 */
export function openWait(state) {
  const waits = [...setAsideWaits(state), state].filter((w) => w.awaitingUser);
  const at = waits.findIndex((w) => !PASSING_WAITS.includes(w.awaitingUser));
  if (at === -1) return { during: [] };
  const { awaitingUser, question, answered } = waits[at];
  return { awaitingUser, question, answered, during: waits.slice(at + 1) };
}

export const MAX_BUFFER = 1024 * 1024 * 1024;

const versionOf = (slug) => (/\d+(?:\.\d+)*/.exec(slug)?.[0] ?? '0').split('.').map(Number);
const newerFirst = (a, b) => {
  const [x, y] = [versionOf(a.slug), versionOf(b.slug)];
  for (let i = 0; i < Math.max(x.length, y.length); i++)
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (y[i] ?? 0) - (x[i] ?? 0);
  return 0;
};

/**
 * The entry of `codex debug models` (`listed`, entries with a string slug) that `configured` names: a model slug
 * listed exactly (hidden or not), else the newest visible model of a family. A name without a digit is a family
 * (`astra` matches gpt-6.3-astra, not gpt-6.3-astral); a slug not listed falls back to the family named by its last
 * digit-free dash part (gpt-6.9-sol: sol). Undefined when nothing matches.
 */
export function pickCodexModel(listed, configured) {
  const exact = listed.find((m) => m.slug === configured);
  if (exact) return exact;
  const family = /\d/.test(configured)
    ? configured
        .split('-')
        .filter((p) => !/\d/.test(p))
        .at(-1)
    : configured;
  if (!family) return undefined;
  return listed.filter((m) => m.visibility !== 'hide' && m.slug.split('-').includes(family)).sort(newerFirst)[0];
}

/** Whether `models.pi` names one model, used as written, and not a family or `inherit`. */
export const isPiModelName = (configured) => /[\d/]/.test(configured);

/**
 * The newest model of `family` that pi lists (`listed`, from `listPiModels`), of `provider` when several offer it. Only
 * a name of the family and a version counts (gpt-6.3-astra, claude-opus-5-6), never a variant (gpt-6.3-astra-healthcare,
 * claude-opus-4-5-20251101). Undefined when nothing matches.
 */
export function pickPiModel(listed, family, provider) {
  return listed
    .map((model) => {
      const parts = model.id.split('/').at(-1).split('-');
      const isVersion = (part) => /^\d{1,2}(\.\d+)*$/.test(part);
      return {
        ...model,
        words: parts.filter((part) => !isVersion(part)),
        slug: parts.filter(isVersion).join('.'),
      };
    })
    .filter(({ words }) => words.length <= 2 && words.at(-1) === family)
    .sort((a, b) => newerFirst(a, b) || (b.provider === provider) - (a.provider === provider))[0];
}

// Only git's own line ending is cut: whitespace at either end may belong to a path.
export function git(cwd, args, env) {
  const options = { cwd, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', env: { ...process.env, ...env } };
  return execFileSync('git', args, options).replace(/\r?\n$/, '');
}

// Starting git is slow on Windows, and one command looks up the same folder several times.
const topLevels = new Map();

export function gitTopLevel(cwd) {
  // Git prints forward slashes on Windows; resolve() gives the platform form.
  if (!topLevels.has(cwd)) topLevels.set(cwd, resolve(git(cwd, ['rev-parse', '--show-toplevel'])));
  return topLevels.get(cwd);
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

/** A folder per task, so that switching to another task and back finds the texts as they were left. */
export const savedFile = (dir, task, kind) => join(dir, 'saved', basename(task, '.md'), `${kind}.json`);

export function readSaved(dir, task, kind) {
  const file = savedFile(dir, task, kind);
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined;
}

export function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

const GITLINK = '160000';
const NO_ENTRY = { mode: '000000', oid: '' };

/** The content manifest, sorted: one entry per path whose working-tree state differs from the base commit, each
 * "path NUL kind NUL value NUL" with a kind (file, symlink, missing, dir, other) and a value (mode and git's blob id,
 * or a link target). Submodules and nested repos are flattened into it under their path, compared against the commit
 * the base recorded for them (all their files when it recorded none), so a commit inside one or a gitlink bump with
 * the same content changes nothing. No diff text is used, so staging or committing a file never changes it. */
export function contentEntries(cwd, baseCommit) {
  const top = gitTopLevel(cwd);
  const entries = [];
  contentManifest(top, baseCommit, '', entries, { top, common: null });
  return entries.sort();
}

/** Hash of the content manifest (`contentEntries`). */
export function fingerprint(cwd, baseCommit) {
  const h = createHash('sha256');
  for (const e of contentEntries(cwd, baseCommit)) h.update(e);
  return h.digest('hex');
}

/** The paths of the checkout at `dir` that may differ from `base`: base against index, index against working tree,
 * untracked paths and gitlinks. With no base (or none that is a commit) every indexed path is a candidate. `orHead`
 * lets a base commit missing from the repo fall back to its own HEAD: a submodule's recorded commit can be absent. */
function gatherChanges(dir, base, orHead) {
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
  const rev = base && orHead ? firstCommit(dir, [base, 'HEAD']) : base;
  const haveBase = !!rev;
  if (rev)
    parseRaw(
      run(['diff-index', '--cached', '--raw', '-z', '--no-renames', '--ignore-submodules=none', rev]),
      (path, entry, status) => {
        baseOf.set(path, entry);
        if (status === 'D') droppedFromIndex.add(path);
        candidates.add(path);
      },
    );
  parseRaw(
    run([
      'diff',
      '--raw',
      '--no-abbrev',
      '-z',
      '--no-renames',
      '--no-relative',
      '--no-ext-diff',
      '--ignore-submodules=all',
    ]),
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
  return { run, candidates, baseOf, index, droppedFromIndex, haveBase };
}

/** Lstat of a path of the checkout at `dir`; null when it is gone or sits under a symlinked or replaced folder: git
 * treats it as gone, and nothing is read through the link. */
function checkoutStat(dir) {
  const realDirs = new Map();
  const underRealDirs = (path) => {
    for (let i = path.indexOf('/'); i !== -1; i = path.indexOf('/', i + 1)) {
      const folder = path.slice(0, i);
      if (!realDirs.has(folder)) realDirs.set(folder, !!lstatOrNull(join(dir, folder))?.isDirectory());
      if (!realDirs.get(folder)) return false;
    }
    return true;
  };
  return (path) => (underRealDirs(path) ? lstatOrNull(join(dir, path)) : null);
}

/** What the folder `abs` is to its parent repo: 'repo' (a submodule or nested repo, hashed on its own), 'worktree' (a
 * linked worktree of the parent's own repo, never part of its change), 'loose' (a gitlink whose folder has no repo: an
 * uninitialized submodule, whose stray files still count) or null. */
function subRepoKind(abs, gitlink, ctx) {
  const dotGit = lstatOrNull(join(abs, '.git'));
  if (!dotGit) return gitlink ? 'loose' : null;
  return gitlink || !isLinkedWorktree(abs, dotGit, ctx) ? 'repo' : 'worktree';
}

function contentManifest(dir, base, prefix, out, ctx) {
  const { run, candidates, baseOf, index, droppedFromIndex, haveBase } = gatherChanges(dir, base, !!prefix);
  const baseEntry = (path) => (haveBase ? (baseOf.get(path) ?? index.get(path) ?? NO_ENTRY) : NO_ENTRY);

  const put = (path, kind, value = '') => out.push(`${prefix}${path}\0${kind}\0${value}\0`);
  const statOf = checkoutStat(dir);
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
    const st = statOf(path);
    // A base path the index dropped while something git would track again is still there changes the manifest, so
    // `git rm --cached` breaks a passing review and adding the path back restores it.
    if (
      haveBase &&
      droppedFromIndex.has(path) &&
      st &&
      (!st.isDirectory() || b.mode === GITLINK || lstatOrNull(join(abs, '.git')))
    )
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
      const kind = subRepoKind(abs, index.get(path)?.mode === GITLINK, ctx);
      if (kind === 'repo') subRepos.push([path, b.mode === GITLINK ? b.oid : null]);
      else if (kind === 'loose') looseFolders.push(path);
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

/** Folders as GIT_ALTERNATE_OBJECT_DIRECTORIES: a path list split at ':' (';' on Windows) unless an entry is double-quoted. */
export const alternateObjects = (...folders) => folders.map((f) => JSON.stringify(f)).join(delimiter);

/** Tree ids for the repo at `cwd`, one per entry of `revs`: the working tree as it is now for `null`, a commit's tree
 * for a commit id. Each tree holds every submodule and nested repo as its own files under its path (for a commit: the
 * commit each submodule recorded, or its HEAD when that is missing; a nested repo has no content there), so a diff of
 * two trees shows file changes inside them. The working tree is the files in the user's index (force-added ignored
 * files too) plus untracked files that are not ignored, the same set the fingerprint covers. Built in temporary
 * indexes seeded from copies of the user's, so the user's indexes and working trees are never written.
 * With `objects` (a writable folder), new objects go there and the repositories' own are only read, for a caller whose
 * sandbox keeps `.git/objects` read-only. `alternates` is what a git command that reads the trees needs as
 * GIT_ALTERNATE_OBJECT_DIRECTORIES: a submodule's unchanged blobs stay in its own object store. */
export function flatTrees(cwd, revs, objects) {
  const top = gitTopLevel(cwd);
  const ctx = { top, common: null, target: objects ?? objectsDir(top), dirs: new Set() };
  const trees = revs.map((rev) => flatTree(top, rev, ctx));
  return { trees, alternates: alternateObjects(ctx.target, ...ctx.dirs) };
}

// A linked worktree keeps its objects in the common git dir; git prints the path relative to `dir`.
const objectsDir = (dir) => resolve(dir, git(dir, ['rev-parse', '--git-path', 'objects']));

/** The first of `revs` that is a commit in the repo at `dir`, as a commit id; null when none is. */
function firstCommit(dir, revs) {
  for (const rev of revs.filter(Boolean)) {
    try {
      return git(dir, ['rev-parse', '--verify', '-q', `${rev}^{commit}`]);
    } catch {
      /* not a commit here: try the next */
    }
  }
  return null;
}

/** The folders of the working tree at `dir` that hold a repo or sit as a gitlink: [path, is a gitlink, subRepoKind]. */
function workTreeFolders(dir, ctx) {
  const statOf = checkoutStat(dir);
  const { candidates, index } = gatherChanges(dir, null, false);
  const found = [];
  for (const path of candidates) {
    if (!statOf(path)?.isDirectory()) continue;
    const gitlink = index.get(path)?.mode === GITLINK;
    found.push([path, gitlink, subRepoKind(join(dir, path), gitlink, ctx)]);
  }
  return found;
}

/** The folders `git add -A` in the checkout of `cwd` must skip: untracked nested repos and linked worktrees of this
 * repo, as `{ path, kind }` with kind 'repo' or 'worktree'. Registered submodules and gitlinks the index holds stay. */
export function foldersLeftOut(cwd) {
  const top = gitTopLevel(cwd);
  const ctx = { top, common: null, target: null, dirs: new Set() };
  return workTreeFolders(top, ctx)
    .filter(([, gitlink, kind]) => !gitlink && (kind === 'repo' || kind === 'worktree'))
    .map(([path, , kind]) => ({ path, kind }));
}

function flatTree(dir, rev, ctx) {
  const own = objectsDir(dir);
  if (own !== ctx.target) ctx.dirs.add(own);
  const tmp = mkdtempSync(join(tmpdir(), 'lw-index-'));
  const index = join(tmp, 'index');
  const run = (args) =>
    execFileSync('git', args, {
      cwd: dir,
      encoding: 'utf8',
      maxBuffer: MAX_BUFFER,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        GIT_OBJECT_DIRECTORY: ctx.target,
        GIT_ALTERNATE_OBJECT_DIRECTORIES: alternateObjects(...ctx.dirs),
        GIT_INDEX_FILE: index,
      },
    }).trim();
  try {
    if (rev) run(['read-tree', rev]);
    else {
      const userIndex = resolve(dir, git(dir, ['rev-parse', '--git-path', 'index']));
      if (existsSync(userIndex)) {
        copyFileSync(userIndex, index);
        // Keep the source mtime: git trusts an entry's stat data unless the entry is as new as the index file
        // (racy check), so a fresh mtime on the copy would hide a same-size edit made just after the entry was written.
        const st = statSync(userIndex);
        utimesSync(index, st.atime, st.mtime);
      } else if (firstCommit(dir, ['HEAD'])) run(['read-tree', 'HEAD']);
    }

    // Sub-repos: found the way the fingerprint finds them. In a commit's tree they are its gitlinks; in the working
    // tree, any path that is a folder with a repo in it, whatever the index holds there.
    const statOf = checkoutStat(dir);
    const probes = []; // [path, is a gitlink, commit the tree records or null, kind]
    if (rev)
      for (const line of run(['ls-files', '-z', '-s']).split('\0'))
        if (line.startsWith(`${GITLINK} `)) {
          const path = line.slice(line.indexOf('\t') + 1);
          if (statOf(path)?.isDirectory())
            probes.push([path, true, line.split(' ')[1], subRepoKind(join(dir, path), true, ctx)]);
        }
    if (!rev) for (const [path, gitlink, kind] of workTreeFolders(dir, ctx)) probes.push([path, gitlink, null, kind]);
    const subRepos = [];
    const dropped = []; // index entries that go: each sub-repo's
    const loose = []; // gitlinks of uninitialized submodule folders that hold files: the files count instead
    const outside = []; // paths `add` must skip: sub-repos, and linked worktrees of this repo
    for (const [path, , recorded, kind] of probes) {
      if (kind === 'repo') {
        subRepos.push([path, recorded]);
        dropped.push(path);
      }
      if (kind === 'repo' || kind === 'worktree') outside.push(path);
      else if (kind === 'loose' && !rev && readdirSync(join(dir, path)).length) loose.push(path);
    }
    if (loose.length) run(['update-index', '--force-remove', '--', ...loose]);
    if (!rev) run(['add', '-A', '--', '.', ...outside.map((p) => `:(exclude,literal)${p}`)]);
    if (dropped.length) run(['update-index', '--force-remove', '--', ...dropped]);
    for (const [path, recorded] of subRepos) {
      const subDir = join(dir, path);
      const subRev = rev ? firstCommit(subDir, [recorded, 'HEAD']) : null;
      if (!rev || subRev) run(['read-tree', `--prefix=${path}/`, flatTree(subDir, subRev, ctx)]);
    }
    return run(['write-tree']);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** Hooks call this first: LOOPWRIGHT_HOOKS=off (e.g. the Codex review) disables them silently. */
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

const onClaude = () => {
  const i = process.argv.indexOf('--tool');
  return i !== -1 && process.argv[i + 1] === 'claude';
};

const ROLES = ['implementer', 'tester', 'reviewer', 'scout'];

/**
 * The loopwright role a hook's session was started as, else undefined: any other value or agent name, such as a user's
 * own main agent, is a main session. A launcher names the role in LOOPWRIGHT_ROLE; Claude Code puts the --agent name
 * (`claude -p --agent loopwright-implementer`) in every hook's `agent_type`:
 * https://code.claude.com/docs/en/hooks (Common input fields).
 */
export function sessionRole(input) {
  if (ROLES.includes(process.env.LOOPWRIGHT_ROLE)) return process.env.LOOPWRIGHT_ROLE;
  return onClaude() ? ROLES.find((role) => input.agent_type === `loopwright-${role}`) : undefined;
}

/**
 * The `lw.mjs context` arguments for a hook's session; none for the scout, which has no starting context. The hook
 * cannot tell which pass a reviewer runs, so it gets the one that shows no other role's texts.
 */
export function contextArgs(input) {
  const role = sessionRole(input) ?? 'main';
  if (role === 'scout') return undefined;
  return ['context', role, ...(role === 'reviewer' ? ['--pass', 'blind'] : [])];
}

// Claude Code blocks through JSON on stdout, which it shows without the hook's command path
// (https://code.claude.com/docs/en/hooks.md: PreToolUse permissionDecision, Stop decision control).
// Codex and Junie block via stderr reason + exit 2; Codex ignores exit 2 with empty stderr, so the reason is never empty.
export function deny(event, reason) {
  const text = String(reason ?? '').trim() || 'loopwright: blocked';
  if (onClaude()) {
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

/** The file of the command `name` on PATH (with PATHEXT's extensions on Windows), or null. */
function findCli(name) {
  const exts = process.platform === 'win32' ? (process.env.PATHEXT ?? '.EXE;.CMD').split(';') : [''];
  for (const dir of (process.env.PATH ?? '').split(delimiter))
    for (const ext of exts) if (existsSync(join(dir, `${name}${ext}`))) return join(dir, `${name}${ext}`);
  return null;
}

/**
 * [command, args, options] that start `name` (codex or pi); throws with code ENOENT when it is not installed. An npm
 * install exposes it on Windows as a .cmd file, which Node starts only through a shell:
 * https://nodejs.org/api/child_process.html#spawning-bat-and-cmd-files-on-windows
 * cmd.exe expands %name% even inside double quotes, so such an argument is refused there instead of quoted.
 */
export function cliCommand(name, args) {
  if (process.platform !== 'win32') return [name, args, {}];
  const file = findCli(name);
  if (!file) throw Object.assign(new Error(`${name} not found on PATH`), { code: 'ENOENT' });
  if (!/\.(cmd|bat)$/i.test(file)) return [file, args, {}];
  const percent = args.find((a) => a.includes('%'));
  if (percent) throw new Error(`an argument for ${name}.cmd holds %, which cmd.exe would expand: ${percent}`);
  return [`"${file}" ${args.map((a) => `"${a.replaceAll('"', '\\"')}"`).join(' ')}`, [], { shell: true }];
}

/** The entries with a string slug that `codex debug models` lists, as `{ models }`, or `{ why }` it failed. */
export function listCodexModels(cwd) {
  const { stdout, why } = cliOutput(cwd, 'codex', ['debug', 'models']);
  if (why) return { why };
  let models;
  try {
    models = JSON.parse(stdout ?? '').models;
  } catch {
    models = undefined;
  }
  if (!Array.isArray(models)) return { why: 'codex debug models did not print a model list' };
  return { models: models.filter((m) => typeof m?.slug === 'string') };
}

/** The models `pi --list-models` lists, as `{ models }` with the `provider` and `id` of each, or `{ why }` it failed. */
export function listPiModels(cwd) {
  const { stdout, why } = cliOutput(cwd, 'pi', ['--list-models']);
  if (why) return { why };
  // A table of text columns, or a sentence when there are no models:
  // https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/cli.md (--list-models)
  const [header, ...models] = [...stdout.matchAll(/^(\S+) +(\S+)/gm)].map(([, provider, id]) => ({ provider, id }));
  if (header?.provider !== 'provider' || header.id !== 'model')
    return { why: 'pi --list-models did not print a model list' };
  return { models };
}

/** What a short call of `name` prints, as `{ stdout }`, or `{ why }` it failed. */
function cliOutput(cwd, name, args) {
  const r = cliSync(cwd, name, args);
  const call = [name, ...args].join(' ');
  if (r.error?.code === 'ENOENT') return { why: `${name} not found on PATH` };
  if (r.error) return { why: `${call} failed: ${r.error.message}` };
  if (r.status !== 0) return { why: `${call} failed (exit ${r.status ?? r.signal})` };
  return { stdout: r.stdout };
}

/** A short call of codex or pi; `codex debug models` prints over 1 MB, past Node's default maxBuffer. */
export function cliSync(cwd, name, args) {
  try {
    const [command, argv, shell] = cliCommand(name, args);
    return spawnSync(command, argv, { ...shell, cwd, encoding: 'utf8', timeout: 30_000, maxBuffer: MAX_BUFFER });
  } catch (error) {
    return { error };
  }
}
