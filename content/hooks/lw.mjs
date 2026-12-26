#!/usr/bin/env node
// Loopwright state tool. Usage: node lw.mjs <cmd> [args]
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  mkdirSync,
  rmdirSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { isatty } from 'node:tty';
import { fileURLToPath } from 'node:url';
import {
  CODEX_REVIEW_WAIT,
  GOAL_INTAKE_WAIT,
  ICON_PREFIX,
  OVERRIDE_WAIT,
  PROFILES,
  REMOTE_WAIT,
  TASK_FILE_ICONS,
  contentEntries,
  fingerprint,
  flatTrees,
  foldersLeftOut,
  git,
  gitTopLevel,
  loopwrightDir,
  loopwrightPath,
  mainLoopwrightPath,
  mainWorktreeRoot,
  openWait,
  cliCommand,
  cliSync,
  listCodexModels,
  listPiModels,
  isPiModelName,
  pickCodexModel,
  pickPiModel,
  readSaved,
  readState,
  realpathLoose,
  repoRelative,
  savedFile,
  setAsideWaits,
  settingValue,
  sha256File,
  statePath,
  worktreeId,
  writeFileAtomic,
  writeState,
} from './lib.mjs';
import {
  CLOSED,
  ENTRY_NAMES,
  FINISHED_ITEM,
  REPLACEABLE,
  REPLACED,
  SECTION_NAMES,
  SETTING_KEYS,
  LOG_PART_NAMES,
  MINOR_FIXES_LINE,
  WHOLE_BRANCH_LINE,
  WORK_ICON,
  addEntry,
  answeredGoBack,
  editEntry,
  fenced,
  fillTask,
  fixesMinors,
  header,
  markEntry,
  setSetting,
  skeleton,
  ID_SECTIONS,
  entriesOf,
  logGoBack,
  logLines,
  logScope,
  mapSections,
  nextRoundNumber,
  openScopeChange,
  refuseTypedLabel,
  pickedMinors,
  scopeRounds,
  SCOPE_CHANGE,
  sectionsText,
  sliceEntries,
  sliceMarks,
  unquoted,
  writeSection,
  WHOLE_BRANCH,
} from './task-file.mjs';
import { finishedPieces, folderOf, howPassed, readTaskText, rewriteTask } from './task-folder.mjs';
import { CAP_WAITS, answersText, findingsOf, findingsText, savedTitle, startingContext } from './context.mjs';

const STAGES = ['plan', 'test', 'build', 'review', 'done'];
const BRIEF_STAGES = { tester: 'test', implementer: 'build', reviewer: 'review' };
const REVIEW_PASSES = ['blind', 'change', 'second'];
const SAVED_KINDS = ['report', 'findings', 'note', 'answers'];
/** The words `save` takes, in the order of `SAVED_KINDS`: it adds one answer at a time. */
const SAVE_WORDS = ['report', 'findings', 'note', 'answer'];
const APPROVAL_STAGES = ['build', 'review'];
const NOTE_LIMIT = 1500;
const VERDICT_SCHEMA = fileURLToPath(new URL('../schemas/verdict.json', import.meta.url));
const cwd = process.cwd();

function fail(msg) {
  process.stderr.write(msg + '\n');
  process.exit(1);
}
const note = (state, event, detail, extra) => {
  (state.history ??= []).push({ event, detail, ...extra, at: new Date().toISOString() });
};
const out = (v) => process.stdout.write(JSON.stringify(v, null, 2) + '\n');
const warn = (msg) => process.stderr.write(`${msg}\n`);
/** The state as the commands print it: the history grows with the task, so only `status --history` prints it. */
const outState = (state) => out({ ...state, history: undefined });

/** Refuses words a command would otherwise ignore, so a mistyped call does not look like it worked. */
function refuseUnused(command, words) {
  if (words.length) fail(`loopwright: ${command}: unused ${words.join(' ')}`);
}

function flag(args, name) {
  const i = args.indexOf(name);
  if (i === -1) return undefined;
  const v = args[i + 1];
  if (v === undefined) fail(`loopwright: ${name} requires a value`);
  args.splice(i, 2);
  return v;
}

/** Config a fresh install starts from: the user's, else the shipped default. */
const seedConfig = () => {
  const user = join(homedir(), '.config', 'loopwright', 'config.json');
  return existsSync(user) ? user : fileURLToPath(new URL('./default-config.json', import.meta.url));
};

const defaultConfig = () =>
  JSON.parse(readFileSync(fileURLToPath(new URL('./default-config.json', import.meta.url)), 'utf8'));

/** Create <worktree>/.loopwright/ (global installs, fresh clones, new worktrees). Only the main checkout holds config.json. */
function scaffold(dir, withConfig) {
  mkdirSync(join(dir, 'tasks'), { recursive: true });
  mkdirSync(join(dir, 'state'), { recursive: true });
  const ignore = join(dir, '.gitignore');
  if (!existsSync(ignore)) writeFileSync(ignore, '*\n');
  const cfg = join(dir, 'config.json');
  if (withConfig && !existsSync(cfg)) copyFileSync(seedConfig(), cfg);
}

/** Stdin as LF text; empty when there is none. isatty, not process.stdin.isTTY: touching process.stdin makes a piped fd 0 non-blocking, so a slow writer fails readFileSync with EAGAIN. */
const readInput = () => (isatty(0) ? '' : readFileSync(0, 'utf8')).replace(/\r\n/g, '\n');
const inputLines = () =>
  readInput()
    .split('\n')
    .map((l) => l.trimEnd())
    .filter(Boolean);

/** The task file a writer command edits: the `--file <path under .loopwright>` (a stub, another task), else the active task. */
function writerTarget(cmd, args) {
  const named = flag(args, '--file');
  const dir = loopwrightPath(cwd);
  const task = named ?? (dir && readState(dir, worktreeId(cwd))?.task);
  if (!task) fail(`loopwright: ${cmd} needs an active task or --file`);
  const file = resolve(dir, task);
  if (!existsSync(file)) fail(`loopwright: ${cmd}: ${task} not found`);
  return file;
}

const isMainCheckout = () => gitTopLevel(cwd) === mainWorktreeRoot(cwd);

function ctx(create = false) {
  const dir = loopwrightPath(cwd);
  if (!dir) fail('loopwright: no .loopwright directory found (not inside a git repository)');
  if (!existsSync(dir) && !create)
    fail('loopwright: no active task (no .loopwright directory yet; lw.mjs start creates it)');
  if (create) scaffold(dir, isMainCheckout()); // idempotent: seeds a config.json missing from an existing main .loopwright/
  return { dir, id: worktreeId(cwd) };
}

function requireState() {
  const { dir, id } = ctx();
  const state = readState(dir, id);
  if (!state) fail('loopwright: no active task (run lw.mjs start <task-file>)');
  return { dir, id, state };
}

/**
 * Effort for a role: a `--profile` name, else the task header's `profile:` (`pending` means not chosen yet), else the manifest's recorded profile, else balanced.
 * An unknown profile goes to `badProfile`, which fails by default; if it returns, there is no effort.
 */
function effortFor(role, badProfile = fail, flagged) {
  if (!Object.hasOwn(PROFILES.balanced, role))
    fail(`loopwright: usage: effort <${Object.keys(PROFILES.balanced).join('|')}>`);
  // Works before `start` (Plan's scout spawn): no task or repo state just means no header.
  let name = flagged;
  try {
    const dir = !name && loopwrightDir(cwd);
    const state = dir && readState(dir, worktreeId(cwd));
    if (state?.task && existsSync(join(dir, state.task))) {
      name = settingValue(readFileSync(join(dir, state.task), 'utf8').split(/^## /m)[0], 'profile');
      if (name === 'pending') name = undefined;
    }
  } catch {
    // Unreadable task or state: fall through to the manifest profile.
  }
  // Main checkout's manifest first (it exists once), then the global one (global installs record it under ~/.config/loopwright).
  const main = mainLoopwrightPath(cwd);
  for (const m of [main && join(main, 'manifest.json'), join(homedir(), '.config', 'loopwright', 'manifest.json')]) {
    if (name || !m || !existsSync(m)) continue;
    try {
      name = JSON.parse(readFileSync(m, 'utf8')).options?.profile;
    } catch {
      // Unreadable manifest: try the next one.
    }
  }
  name ??= 'balanced';
  if (!Object.hasOwn(PROFILES, name)) {
    badProfile(`loopwright: unknown profile '${name}' (allowed: ${Object.keys(PROFILES).join(', ')})`);
    return undefined;
  }
  return PROFILES[name][role];
}

// Facts about the Codex CLI used below: https://developers.openai.com/codex/cli/reference (`codex exec` flags --sandbox,
// --output-schema, -o, -m, -c; `codex doctor --json`; `codex debug models`) and
// https://developers.openai.com/codex/config-reference (model_reasoning_effort, shell_environment_policy.exclude,
// sandbox_workspace_write.network_access).
const IS_WINDOWS = process.platform === 'win32';

/** Why Codex cannot be the reviewer right now, or null when `codex doctor` shows credentials and the provider fine. */
function codexNotReady() {
  const r = cliSync(cwd, 'codex', ['doctor', '--json']);
  if (r.error?.code === 'ENOENT') return 'codex not found on PATH';
  if (r.error?.code === 'ETIMEDOUT') return 'codex doctor timed out after 30 seconds';
  if (r.error) return `codex doctor failed: ${r.error.message}`;
  if (r.status !== 0) return `codex doctor failed (exit ${r.status ?? r.signal})`;
  let checks;
  try {
    checks = JSON.parse(r.stdout).checks;
  } catch {
    return 'codex doctor output is not valid JSON';
  }
  // codex-cli 0.173.0 keys the checks by id; a list of {id, status} is read too.
  const status = (id) => (Array.isArray(checks) ? checks.find((c) => c?.id === id) : checks?.[id])?.status;
  if (status('auth.credentials') !== 'ok') return 'codex auth credentials are not ok';
  if (status('network.provider_reachability') !== 'ok') return 'codex provider is not reachable';
  return null;
}

const CODEX_EFFORTS = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'];
/**
 * The Codex model and reasoning effort for the reviewer, or `why` it cannot review: the configured model when
 * `codex debug models` lists it, else the newest listed model of its family (a family name such as `astra` picks the newest); the profile's effort, else the nearest lower one the
 * model supports. `inherit` keeps Codex's own model and checks nothing.
 */
function codexSettings(configured, profileEffort) {
  const wanted = profileEffort === 'max' ? 'xhigh' : profileEffort;
  if (configured === 'inherit') return { effort: wanted };
  const { models: listed, why } = listCodexModels(cwd);
  if (why) return { why };
  const chosen = pickCodexModel(listed, configured);
  if (!chosen) return { why: `codex lists no model for ${configured}` };
  const levels = (Array.isArray(chosen.supported_reasoning_levels) ? chosen.supported_reasoning_levels : [])
    .map((l) => CODEX_EFFORTS.indexOf(l?.effort))
    .filter((i) => i !== -1)
    .sort((a, b) => a - b);
  const at = CODEX_EFFORTS.indexOf(wanted);
  const effort =
    !levels.length || levels.includes(at) ? wanted : CODEX_EFFORTS[levels.findLast((i) => i < at) ?? levels[0]];
  return { model: chosen.slug, effort };
}

/** The model a helper starts with in a pi session, or `why` it takes the main session's model. */
function piHelperModel(role) {
  const configured = configOrDefault('model').models?.pi?.[role] ?? defaultConfig().models.pi[role];
  if (configured === 'inherit') return { why: `models.pi.${role} is inherit` };
  if (isPiModelName(configured)) return { model: configured };
  const { models, why } = listPiModels(cwd);
  if (why) return { why };
  // https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/environment-variables.md (Shell Tool Session Environment)
  const newest = pickPiModel(models, configured, process.env.PI_PROVIDER);
  return newest ? { model: `${newest.provider}/${newest.id}` } : { why: `pi lists no ${configured} model` };
}

/** Which CLI writes the review: Codex when `crossAgentReview` is codex and it is ready, else Claude with the reason. */
function pickReviewer(cfg, profileEffort) {
  const why = (cfg.crossAgentReview ?? 'codex') === 'codex' ? codexNotReady() : 'crossAgentReview is not codex';
  if (why) return { cli: 'claude', reason: why };
  const model = cfg.models?.crossAgentReviewer?.codex ?? defaultConfig().models.crossAgentReviewer.codex;
  const settings = codexSettings(model, profileEffort);
  return settings.why ? { cli: 'claude', reason: settings.why } : { cli: 'codex', reason: 'ready', ...settings };
}

const fitsVerdict = (v) => fits(v, JSON.parse(readFileSync(VERDICT_SCHEMA, 'utf8')));

/** Whether `v` fits `schema`, for the part of JSON Schema schemas/verdict.json uses (type, enum, required, additionalProperties, items, $ref). */
function fits(v, schema, root = schema) {
  if (schema.$ref)
    return fits(
      v,
      schema.$ref
        .split('/')
        .slice(1)
        .reduce((s, k) => s[k], root),
      root,
    );
  if (schema.enum && !schema.enum.includes(v)) return false;
  if (schema.type === 'array') return Array.isArray(v) && v.every((x) => fits(x, schema.items, root));
  if (schema.type === 'integer') return Number.isInteger(v);
  if (schema.type !== 'object') return typeof v === schema.type;
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const known = schema.properties ?? {};
  return (
    (schema.required ?? []).every((k) => Object.hasOwn(v, k)) &&
    Object.entries(v).every(([k, x]) =>
      Object.hasOwn(known, k) ? fits(x, known[k], root) : schema.additionalProperties !== false,
    )
  );
}

// A TOML array of strings, comments allowed between its items.
const TOML_LIST = String.raw`\[((?:\s|,|#[^\n]*|"(?:[^"\\]|\\.)*"|'[^']*')*)\]`;

/**
 * The shell_environment_policy.exclude patterns the Codex config files in `files` write: `-c` replaces the whole list,
 * so they are carried over. Read in the three TOML forms a user writes: under its table header, as a dotted key, inline.
 */
function configExcludes(files) {
  return files.flatMap((file) => {
    if (!existsSync(file)) return [];
    const text = readFileSync(file, 'utf8');
    const table = text.split(/^\[shell_environment_policy\][ \t]*(?:#.*)?$/m)[1]?.split(/^\[/m)[0] ?? '';
    const sp = String.raw`^[ \t]*shell_environment_policy[ \t]*`;
    return [
      [table, String.raw`^[ \t]*exclude[ \t]*=[ \t]*`],
      [text, String.raw`${sp}\.[ \t]*exclude[ \t]*=[ \t]*`],
      [text, String.raw`${sp}=[ \t]*\{[^}\n]*?\bexclude[ \t]*=[ \t]*`],
    ].flatMap(([from, key]) => {
      const list = new RegExp(key + TOML_LIST, 'm').exec(from)?.[1] ?? '';
      return [...list.matchAll(/#[^\n]*|"((?:[^"\\]|\\.)*)"|'([^']*)'/g)].flatMap((m) => m[1] ?? m[2] ?? []);
    });
  });
}

/** Stop a detached run with the processes it started: one signal to the process group, taskkill /T on Windows. */
function killTree(pid) {
  try {
    if (IS_WINDOWS) spawnSync('taskkill', ['/pid', String(pid), '/T', '/F']);
    else process.kill(-pid, 'SIGKILL');
  } catch {
    // already gone
  }
}

/** Run a command (a shell line when `options.shell` is set), killing its process tree after `timeout` ms. Resolves with the end state, never rejects. `input` is fed on stdin; without it stdin is closed. */
function runKilled(command, argv, options, timeout, input) {
  return new Promise((done) => {
    const child = spawn(command, argv, {
      ...options,
      stdio: [input === undefined ? 'ignore' : 'pipe', 'ignore', 'pipe'],
      detached: !IS_WINDOWS,
    });
    let stderr = '';
    let timedOut = false;
    // Only the tail explains a failure; keeping all of it would cap a verbose run.
    child.stderr.on('data', (d) => (stderr = (stderr + d).slice(-500)));
    if (input !== undefined) child.stdin.end(input);
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child.pid);
    }, timeout);
    child.on('error', (error) => {
      clearTimeout(timer);
      done({ error });
    });
    child.on('close', (status, signal) => {
      clearTimeout(timer);
      done({ status, signal, stderr, timedOut });
    });
  });
}

/** The state fields Codex must leave alone, as named in the error. */
const WATCHED_STATE = ['stage', 'baseCommit', 'lockedTests', 'verdict'];

/**
 * What Codex must not change while it reviews: the files of the review fingerprint's per-file list (changed from the
 * base by content, files inside submodules and nested repos included), this task's file and the files of its folder,
 * and the watched state fields. The state's wait and stop-gate fields change while the main thread waits, so they are
 * not watched.
 */
function reviewWatch(top, { dir, id, state }, verdictFile) {
  const files = new Map();
  const taskFile = join(dir, state.task);
  const folder = folderOf(taskFile);
  // Files this run and the state tool write themselves, or watched below, in case the repository tracks them.
  const inRepo = (f) => relative(top, f).split(sep).join('/');
  const own = [verdictFile, taskFile].map(inRepo);
  const ownFolders = [join(dir, 'state'), folder].map((f) => `${inRepo(f)}/`);
  for (const entry of contentEntries(top, state.baseCommit)) {
    const p = entry.slice(0, entry.indexOf('\0'));
    if (own.includes(p) || ownFolders.some((f) => p.startsWith(f))) continue;
    files.set(p, (files.get(p) ?? '') + entry);
  }
  const inFolder = existsSync(folder) ? readdirSync(folder, { recursive: true }).map((name) => join(folder, name)) : [];
  const now = readState(dir, id);
  return {
    files,
    task: new Map(
      [taskFile, ...inFolder]
        .filter((f) => statSync(f, { throwIfNoEntry: false })?.isFile())
        .map((f) => [`.loopwright/${relative(dir, f).split(sep).join('/')}`, readFileSync(f, 'utf8')]),
    ),
    state: Object.fromEntries(WATCHED_STATE.map((k) => [k, JSON.stringify(now?.[k])])),
  };
}

/** Where `after` differs from `before`, named for the error; empty when Codex changed nothing. */
function reviewChanges(before, after) {
  const changed = (key) =>
    [...new Set([...before[key].keys(), ...after[key].keys()])]
      .sort()
      .filter((p) => before[key].get(p) !== after[key].get(p));
  return [
    ...changed('files'),
    ...changed('task').map((p) => `${p} (task file)`),
    ...WATCHED_STATE.filter((k) => before.state[k] !== after.state[k]).map((k) => `state ${k}`),
  ];
}

/** The whole Codex review in the worktree: `codex exec`, then the verdict as one result, never a thrown error. */
async function codexReview(prompt, active) {
  const { dir } = active;
  const verdictFile = join(dir, 'codex-review.json');
  const timeout = Number(process.env.LOOPWRIGHT_CODEX_TIMEOUT_MS) || 20 * 60_000;
  const top = gitTopLevel(cwd);
  try {
    const reviewer = pickReviewer(configOrDefault('codex-review'), effortFor('reviewer', warn));
    if (reviewer.cli !== 'codex') return { error: `codex cannot review: ${reviewer.reason}` };
    rmSync(verdictFile, { force: true });
    // The user's config and the repository's both carry exclusions; Codex takes the nearer list, so keep both.
    const excludes = configExcludes([
      join(process.env.CODEX_HOME ?? join(homedir(), '.codex'), 'config.toml'),
      join(top, '.codex/config.toml'),
    ]);
    const before = reviewWatch(top, active, verdictFile);
    const [command, argv, shell] = cliCommand('codex', [
      'exec',
      '--sandbox',
      'workspace-write',
      // The sandbox's network block also breaks the pipes Node uses to read a child process's output.
      '-c',
      'sandbox_workspace_write.network_access=true',
      '--output-schema',
      VERDICT_SCHEMA,
      '-o',
      verdictFile,
      ...(reviewer.model ? ['-m', reviewer.model] : []),
      ...(reviewer.effort ? ['-c', `model_reasoning_effort=${reviewer.effort}`] : []),
      // Codex's own hooks see LOOPWRIGHT_HOOKS=off; the commands it runs must not, or hook tests under it pass silently.
      '-c',
      `shell_environment_policy.exclude=${JSON.stringify([...new Set([...excludes, 'LOOPWRIGHT_HOOKS'])])}`,
      // cmd.exe cannot carry a multi-line prompt, so on Windows it goes on stdin ("-").
      IS_WINDOWS ? '-' : prompt,
    ]);
    const run = await runKilled(
      command,
      argv,
      { ...shell, cwd: top, env: { ...process.env, LOOPWRIGHT_HOOKS: 'off' } },
      timeout,
      IS_WINDOWS ? prompt : undefined,
    );
    const changed = reviewChanges(before, reviewWatch(top, active, verdictFile));
    // A failed or timed-out run can have edited files too; the user is told either way.
    const edits = changed.length ? `codex changed files during the review: ${changed.join(', ')}` : '';
    const failed = (message) => ({ error: edits ? `${message}; ${edits}` : message });
    if (run.timedOut) return failed(`codex timed out after ${Math.round(timeout / 60_000)} minutes`);
    if (run.error) return failed(`codex could not run: ${run.error.message}`);
    if (run.status !== 0) return failed(`codex exited ${run.status ?? run.signal}: ${run.stderr.trim()}`);
    if (edits) return { error: edits };
    let verdict;
    try {
      verdict = JSON.parse(readFileSync(verdictFile, 'utf8'));
    } catch (err) {
      return { error: `codex wrote no valid verdict (${err.message})` };
    }
    if (!fitsVerdict(verdict)) return { error: 'codex wrote JSON that is not a verdict' };
    return { verdict };
  } catch (err) {
    return { error: `codex review could not start: ${err.message}` };
  } finally {
    rmSync(verdictFile, { force: true });
  }
}

function tryRewrite(taskPath, what, change) {
  try {
    rewriteTask(taskPath, change);
    return null;
  } catch (err) {
    if (!err.code) return err.message;
    return err.code === 'ENOENT' ? 'task file missing' : `cannot write ${what} (${err.code})`;
  }
}

/**
 * Set `key: value` in the task file header (the text before the first `## `). The body is never touched,
 * and the file's line endings are kept. Returns null when written, else why not (nothing is written then).
 */
function setHeader(taskPath, key, value) {
  return tryRewrite(taskPath, `"${key}:"`, (t) => {
    if (!new RegExp(`^${ICON_PREFIX}${key}:`, 'm').test(header(t))) throw new Error(`no "${key}:" line`);
    return setSetting(t, key, value);
  });
}

/** A missed header write is a warning, never a failure: state is already saved. Returns whether every write landed. */
function headerResult(misses) {
  const missed = [...new Set(misses.filter(Boolean))];
  if (missed.length) process.stderr.write(`loopwright: task file header not updated (${missed.join('; ')})\n`);
  return missed.length === 0;
}

const PROGRESS_OPEN = '<!-- loopwright progress: written by the state tool, edits are overwritten -->';
const PROGRESS_CLOSE = '<!-- /loopwright progress -->';
// Markers only count at a line start, so a decision that quotes them in running text is never taken for the block.
const PROGRESS_BLOCK = /^<!-- loopwright progress[^\r\n]*-->[\s\S]*?^<!-- \/loopwright progress -->/m;

/**
 * The slices the last go-back recorded, which hold until a passing verdict after it and every one of them marked
 * passed (a stale verdict is reviewed again before the marks); undefined when none holds.
 */
function reopenedSlices(history, marks) {
  const back = history.findLastIndex((e) => e.event === 'reopen');
  const recorded = history[back]?.slice;
  const released =
    history.slice(back).some((e) => e.event === 'verdict' && e.detail.startsWith('pass')) &&
    recorded?.split(',').every((id) => marks.get(id) === 'passed');
  return released ? undefined : recorded;
}

/**
 * The slice a stage works on, the one pick the state tool alone makes: the slices a go-back recorded; else Test takes
 * the first todo, Build and Review the first tested, none left open → the whole branch.
 */
function currentSlice(text, history, stage) {
  const slices = sliceEntries(text);
  if (!['test', 'build', 'review'].includes(stage) || !slices.length) return undefined;
  const reopened = reopenedSlices(history, sliceMarks(slices));
  if (reopened) return reopened;
  const open =
    slices.find((m) => m[2] === (stage === 'test' ? 'todo' : 'tested')) ?? slices.find((m) => m[2] !== 'passed');
  return open ? open[1] : WHOLE_BRANCH;
}

/** The history of the current task. A forced restart of the same task keeps it; only a start of another task begins an empty one. */
function taskHistory(state) {
  const all = state.history ?? [];
  const starts = all.flatMap((e, i) => (e.event === 'start' ? [{ i, task: e.task ?? e.detail }] : []));
  let first = starts.length - 1;
  while (first > 0 && starts[first].task === starts[first - 1].task) first--;
  return all.slice(first < 0 ? 0 : starts[first].i + 1);
}

/**
 * The go-back still open, else null. A reopen counts until the next Build or Review: Review sends a pulled test back
 * to Test and goes on to pass without a Build, and that reopen must not scope the next slice's Test.
 */
function openReopen(state) {
  const mine = taskHistory(state);
  const lastScoped = mine.findLastIndex((e) => e.event === 'stage' && (e.detail === 'build' || e.detail === 'review'));
  const reopen = mine.findLast((e, i) => e.event === 'reopen' && i > lastScoped);
  return reopen ? { target: reopen.detail, reason: reopen.reason } : null;
}

/** The slice to record on a stage or verdict event; none when the task has no Slices list. */
const sliceFor = (dir, state, stage) =>
  existsSync(join(dir, state.task))
    ? currentSlice(readTaskText(join(dir, state.task)), taskHistory(state), stage)
    : undefined;

const andList = (items) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items.join(''));
const slicesText = (numbers) => `slice${numbers.length > 1 ? 's' : ''} ${andList(numbers)}`;
const sliceName = (label) =>
  /^S\d+(,S\d+)*$/.test(label) ? slicesText(label.split(',').map((id) => id.slice(1))) : label;
const capital = (s) => s[0].toUpperCase() + s.slice(1);

/** Trail steps from the history since the task started. The last one stands for the current stage. */
function trailSteps(history, state, finished) {
  const steps = [];
  for (const e of history) {
    const last = steps.at(-1);
    if (e.event === 'reopen') steps.push({ stage: e.detail, back: true, slice: e.slice, event: e });
    else if (e.event === 'verdict' && last?.stage === 'review') last.pass = e.detail.startsWith('pass');
    else if (e.event === 'stage' && e.detail !== 'plan') {
      const same = last?.stage === e.detail && last.pass === undefined && (last.back || last.slice === e.slice);
      if (!same) steps.push({ stage: e.detail, slice: e.slice, event: e });
    }
  }
  const want = finished ? 'done' : state.stage;
  if (want !== 'plan' && steps.at(-1)?.stage !== want) steps.push({ stage: want });
  return steps;
}

const MINOR_FIXES = 'minor fixes';

/**
 * The events that fix the picked minor findings: from the final pass they were asked at to the first go-back after the
 * pass of their review. Undefined when none was picked, or when one of these events is a go-back that named slices,
 * so its steps stay on the slice lines. Read from the history and the Review log: a history event for the answer would
 * make the go-back after it count as not chosen by the user.
 */
function minorFixesEvents(history, text) {
  const picked = pickedMinors(text);
  if (!picked) return undefined;
  const { closing } = picked;
  const sliced = sliceEntries(text).length > 0;
  const finalPass = (e) =>
    e.event === 'verdict' && e.detail.startsWith('pass') && e.slice === (sliced ? WHOLE_BRANCH : undefined);
  const closed = closing ? history.findIndex((e) => finalPass(e) && e.detail === `pass round ${closing.n}`) : -1;
  const from = history.findLastIndex((e, i) => finalPass(e) && (closed === -1 || i < closed));
  if (from === -1) return undefined;
  const back = closed === -1 ? -1 : history.findIndex((e, i) => i > closed && e.event === 'reopen');
  const events = history.slice(from, back === -1 ? history.length : back);
  return events.some((e) => e.event === 'reopen' && e.slice) ? undefined : new Set(events);
}

/**
 * The fix round `slice` is in, 0 when its latest round did not fail: its failed rounds in the Review log after the last
 * scope-change line. Read from the log alone, so a result recorded without a round line shows none.
 */
function fixRoundOf(text, slice) {
  const log = sectionsText(text, ['Review log']).split('\n');
  const scope = logScope(slice);
  const after = scopeRounds(log.slice(log.findLastIndex((l) => l.startsWith(SCOPE_CHANGE)) + 1), scope);
  const failed = after.filter((r) => r.text.startsWith('fail'));
  return failed.at(-1) === after.at(-1) ? failed.length : 0;
}

/**
 * The stage a new session goes on with: the recorded one, moved on past work that disk shows is finished, so a session
 * that ended between two stages does not repeat one. `picked`: Review still has to send on picked minor findings.
 * `goBack` and `doneGoBack`: Review or Done still has to run the go-back the user chose; `goBackPlan` and `goBackTest`:
 * the one recorded as the answer to an undecided finding.
 */
function nextStage(dir, state, text) {
  const history = taskHistory(state);
  const marks = sliceMarks(sliceEntries(text));
  if (state.stage === 'test') {
    // Going back to Test leaves the marks alone, so they do not show whether its tests are finished.
    if (openReopen(state)?.target === 'test') return 'test';
    const scope = currentSlice(text, history, 'build')?.split(',');
    return scope?.every((id) => marks.get(id) === 'tested') ? 'build' : 'test';
  }
  if (state.stage === 'build') {
    const report = readSaved(dir, state.task, 'report');
    if (!report) return 'build';
    const mark = savedMark(dir, state);
    const redone = (e) => e.event === 'reopen' || (e.event === 'stage' && e.detail === 'build');
    const current = report.slice === mark.slice && report.round === mark.round;
    return current && !history.some((e) => redone(e) && e.at > report.at) ? 'review' : 'build';
  }
  const log = sectionsText(text, ['Review log']).split('\n');
  const openGoBack = openScopeChange(log) !== -1;
  if (state.stage === 'done') return openGoBack ? 'doneGoBack' : 'done';
  if (state.stage === 'review') {
    const last = history.findLast((e) => ['stage', 'verdict', 'reopen'].includes(e.event));
    if (last?.event !== 'verdict') return 'review';
    // Only after a verdict: a later event means the go-back ran, also where an older version did not mark its line.
    if (openGoBack) return 'goBack';
    const answered = answeredGoBack(log);
    if (answered) return `goBack${answered}`;
    if (last.detail.startsWith('fail')) return 'build';
    if (state.verdict?.fingerprint !== fingerprint(cwd, state.baseCommit)) return 'review';
    if (!marks.size || last.slice === WHOLE_BRANCH) {
      const picked = pickedMinors(text);
      return picked && !picked.closing ? 'picked' : 'done';
    }
    if (!last.slice?.split(',').every((id) => marks.get(id) === 'passed')) return 'review';
    const left = [...marks.values()];
    return left.includes('tested') ? 'build' : left.includes('todo') ? 'test' : 'review';
  }
  return state.stage;
}

/** Whether an entry of `type` just added to `text` is the user's choice of a next step that `nextStage` names. */
const isChoice = (type, text) =>
  ['scope-change', 'minor-answer'].includes(type) ||
  (type === 'finding' && !!answeredGoBack(sectionsText(text, ['Review log']).split('\n')));

/** The last review result or go-back, whichever came later: a go-back ends the fix round that a failed review began. */
const lastOutcome = (state) => taskHistory(state).findLast((e) => e.event === 'verdict' || e.event === 'reopen');

/** Whether Build of `slice` fixes what its last review found; undefined otherwise, so `brief` leaves it out. */
function inFixRound(state, slice) {
  const last = lastOutcome(state);
  return (last?.detail.startsWith('fail') && last.slice === slice) || undefined;
}

/** Reviewers save before `add round` assigns the round's id, so the mark takes the id the scope gets next. */
function savedMark(dir, state) {
  const file = join(dir, state.task);
  const text = existsSync(file) ? readTaskText(file) : '';
  const slice = sliceFor(dir, state, state.stage);
  const log = sectionsText(text, ['Review log']).split('\n');
  return { slice, round: nextRoundNumber(log, logScope(slice)) };
}

const writeSaved = (dir, task, kind, saved) =>
  writeFileAtomic(savedFile(dir, task, kind), JSON.stringify(saved, null, 2) + '\n');

/** The wait an answer given now belongs to: a goal intake is never answered itself, but the question it set aside is. */
const askedWait = (state) => (state.awaitingUser === GOAL_INTAKE_WAIT ? setAsideWaits(state).at(-1) : state);

/**
 * Marks the open wait as answered, so a new session acts on the answer instead of waiting for it. The mark is no history
 * event: one between `await-user` and `resume` would make a go-back count as not chosen by the user.
 */
function markAnswered(dir, state) {
  const wait = askedWait(state);
  if (!wait?.awaitingUser || CAP_WAITS.includes(wait.awaitingUser)) return;
  wait.answered = true;
  writeState(dir, worktreeId(cwd), state);
}

function saveAnswer({ dir, state }, text) {
  const { answers = [] } = readSaved(dir, state.task, 'answers') ?? {};
  writeSaved(dir, state.task, 'answers', { answers: [...answers, { wait: askedWait(state)?.awaitingUser, text }] });
  markAnswered(dir, state);
}

/** A saved answer is only for a session that ends before the step it answers has run. */
const dropAnswers = (dir, state) => rmSync(savedFile(dir, state.task, 'answers'), { force: true });

/** The yes to a remote operation ends with its wait, however that ends, so the operation is never carried out twice. */
function dropRemoteYes(dir, state) {
  const { answers = [] } = readSaved(dir, state.task, 'answers') ?? {};
  const kept = answers.filter((a) => a.wait !== REMOTE_WAIT);
  if (!kept.length) dropAnswers(dir, state);
  else if (kept.length < answers.length) writeSaved(dir, state.task, 'answers', { answers: kept });
}

/** Each reviewer pass of a round saves on its own, so a later pass must not drop the findings of an earlier one. */
function saveText({ dir, state }, kind, value) {
  const mark = savedMark(dir, state);
  if (kind !== 'findings')
    return writeSaved(dir, state.task, kind, { ...mark, at: new Date().toISOString(), text: value });
  const old = readSaved(dir, state.task, kind);
  const results = old && old.slice === mark.slice && old.round === mark.round ? old.results : [];
  writeSaved(dir, state.task, kind, { ...mark, results: [...results, value] });
}

/** Why the reviewer had no starting context, from the one finding that says so when it may only answer with a verdict. */
function contextFailure({ pass, blocking }) {
  const [only, ...more] = blocking;
  const named = /^`?(?:node\s.*|\S*)lw\.mjs["']? context reviewer\b/.test(only?.location ?? '');
  return !pass && named && !more.length ? only.proof : undefined;
}

function parseVerdict(text) {
  let verdict;
  try {
    verdict = JSON.parse(text);
  } catch (err) {
    fail(`loopwright: save findings: the input is not JSON (${err.message})`);
  }
  if (!fitsVerdict(verdict))
    fail('loopwright: save findings: the input does not fit the verdict schema (schemas/verdict.json)');
  const failure = contextFailure(verdict);
  if (failure !== undefined)
    fail(`loopwright: save findings: no verdict, the reviewer could not load its starting context: ${failure}`);
  return verdict;
}

/**
 * Marks the saved finding that a `<location>: dismissed` line of the active task's review log names. Passes that
 * report one finding twice are marked together; a location with different findings is left alone, not guessed.
 */
function markDismissed(file, line) {
  const location = /^(.*?): dismissed\b/.exec(line.trim())?.[1];
  const dir = loopwrightPath(cwd);
  const state = dir && readState(dir, worktreeId(cwd));
  if (location === undefined || !state || resolve(dir, state.task) !== file) return;
  const saved = readSaved(dir, state.task, 'findings');
  const hits = (saved?.results ?? []).flatMap(findingsOf).filter((f) => f.location === location);
  const count = new Set(hits.map((f) => f.expectation)).size;
  if (count !== 1)
    return warn(
      count
        ? `loopwright: ${count} saved findings are at '${location}'; none is marked as dismissed`
        : `loopwright: no saved finding is at '${location}'; nothing is marked as dismissed`,
    );
  for (const f of hits) f.dismissed = true;
  writeSaved(dir, state.task, 'findings', saved);
}

/** The progress block lines: a Now line, then the step trail. Facts come from what the tool recorded in the history. */
function progressLines(state, text) {
  const { finished: done, failed, running, paused, back } = TASK_FILE_ICONS.progress;
  const { awaitingUser: wait = state.awaitingUser } = openWait(state);
  // A background Codex review waits on a completion notice, not on the user.
  const userWait = wait && wait !== CODEX_REVIEW_WAIT;
  const head = text.split(/^## /m)[0];
  const history = taskHistory(state);
  const finished = history.at(-1)?.event === 'done';
  const steps = trailSteps(history, state, finished);
  const mark = (s, isLast) => {
    if (s.pass === false) return failed;
    if (!isLast || finished) return done;
    return s.pass ? done : userWait ? paused : running;
  };
  const shown = steps.map(
    (s, i) => `${s.back ? `${back} ` : ''}${capital(s.stage)} ${mark(s, i === steps.length - 1)}`,
  );
  const fixes = minorFixesEvents(history, text);
  const trail = [];
  let label;
  let tailLabel;
  steps.forEach((s, i) => {
    label = s.slice ?? label;
    tailLabel = fixes?.has(s.event) && (!label || label === WHOLE_BRANCH) ? MINOR_FIXES : label;
    let line = trail.find((t) => t.label === tailLabel);
    if (!line) trail.push((line = { label: tailLabel, steps: [] }));
    line.steps.push(shown[i]);
  });
  const planMark = steps.length ? done : userWait ? paused : running;
  // A task without slices keeps the steps outside the minor fixes on the Plan line.
  const main = trail.some((t) => t.label && t.label !== MINOR_FIXES) ? undefined : trail.find((t) => !t.label);
  const lines = [
    [`Plan ${planMark}`, ...(main?.steps ?? [])].join(' → '),
    ...trail
      .filter((t) => t !== main)
      .map(
        (t) =>
          `${t.label ? `${TASK_FILE_ICONS.headings.Slices} **${sliceName(t.label)}:** ` : ''}${t.steps.join(' → ')}`,
      ),
  ];

  const slices = sliceEntries(text);
  const tail = steps.at(-1);
  // After a passing review the Now line keeps naming that slice until the next Test starts.
  const current = finished ? undefined : currentSlice(text, history, state.stage);
  const passed =
    current !== WHOLE_BRANCH && tail?.stage === 'review' && tail.pass && state.stage === 'review'
      ? tail.slice
      : undefined;
  const live = finished ? undefined : (passed ?? current);
  const ids = live && live !== WHOLE_BRANCH ? live.split(',') : [];
  const at = ids.map((id) => slices.findIndex((m) => m[1] === id));
  const title = at.length === 1 && at[0] !== -1 ? ` (${slices[at[0]][3].replace(/ — [^—]*$/, '')})` : '';
  const fixing = state.stage !== 'done' && tailLabel === MINOR_FIXES;
  const where = fixing
    ? `, ${MINOR_FIXES}`
    : live === WHOLE_BRANCH
      ? `, ${WHOLE_BRANCH}`
      : !at.length || at.includes(-1)
        ? ''
        : `, ${slicesText(at.map((i) => i + 1))} of ${slices.length}${title}`;
  const verdicts = history.filter((e) => e.event === 'verdict');
  const fixRound = fixRoundOf(text, live);
  const cap = Number(settingValue(head, 'fix-round cap')) || 0;
  // During the minor fixes of a large task, what passed before is the whole branch.
  const prev =
    fixing && slices.length
      ? WHOLE_BRANCH
      : verdicts.findLast((e) => e.slice && e.slice !== live && e.detail.startsWith('pass'))?.slice;
  const work = sectionsText(text, ID_SECTIONS.W);
  const blockUnder = (line) => new RegExp(`^${line}(?:\\n {2}.*)*`, 'm').exec(work)?.[0] ?? '';
  const scope = ids.length
    ? ids.map((id) => blockUnder(`- ${id} .*`)).join('\n')
    : fixesMinors(text)
      ? blockUnder(MINOR_FIXES_LINE)
      : slices.length
        ? blockUnder(WHOLE_BRANCH_LINE)
        : work.replace(blockUnder(MINOR_FIXES_LINE), '');
  const items = scope.match(new RegExp(`^ *- W\\d+ (?!${REPLACED})`, 'gm'))?.length;
  const doneItems = scope.match(new RegExp(`^ *- W\\d+ ${TASK_FILE_ICONS.tags.passed}`, 'gm'))?.length ?? 0;
  const facts = [
    state.stage === 'build' && fixRound ? `fix round ${fixRound}${cap ? ` of ${cap}` : ''}` : null,
    state.stage === 'build' && items
      ? `${doneItems} of ${items} work items done${slices.length && live !== WHOLE_BRANCH ? ' in this slice' : ''}`
      : null,
    userWait ? `waiting for you (${wait})` : wait || null,
    prev ? `${sliceName(prev)} ${howPassed(text, prev)}` : null,
  ].filter(Boolean);
  const now = finished
    ? `**All stages finished** ${done}`
    : `**Now: ${capital(state.stage)}${where}**${facts.map((f) => ` · ${f}`).join('')} ${userWait ? paused : running}`;
  return [now, '', ...lines.map((l) => `${l}  `)];
}

/** Settings lines, known headings and tagged lines with a missing or wrong icon get the one from TASK_FILE_ICONS. Text is never reflowed. */
function repairIcons(text) {
  const { settings, headings, tags } = TASK_FILE_ICONS;
  const at = text.search(/^## /m);
  const split = at === -1 ? text.length : at;
  const headed =
    text
      .slice(0, split)
      .replace(new RegExp(`^${ICON_PREFIX}([a-z][a-z -]*):`, 'gm'), (all, key) =>
        Object.hasOwn(settings, key) ? `${settings[key]} ${key}:` : all,
      ) +
    text
      .slice(split)
      .replace(new RegExp(`^## ${ICON_PREFIX}(.+?)(?=[ \\t]*$)`, 'gm'), (all, name) =>
        Object.hasOwn(headings, name) ? `## ${headings[name]} ${name}` : all,
      );
  const tagged = ['D', 'A', 'S'].reduce(
    (acc, letter) =>
      mapSections(acc, ID_SECTIONS[letter], (body) =>
        body.replace(
          new RegExp(`^(- ${letter}\\d+) (?!${REPLACED})${ICON_PREFIX}\\[([a-z-]+)\\]`, 'gm'),
          (all, id, tag) => (Object.hasOwn(tags, tag) ? `${id} ${tags[tag]} [${tag}]` : all),
        ),
      ),
    headed,
  );
  return mapSections(tagged, ID_SECTIONS.W, (body) =>
    body.replace(new RegExp(`^( *- W\\d+) (?!${WORK_ICON}|${REPLACED})`, 'gm'), (_, id) => `${id} ${tags.todo} `),
  );
}

/** The task text with its progress block rewritten (inserted under the title when missing), and icons repaired in a file with the fenced settings block. */
function withProgress(text, state) {
  const block = [PROGRESS_OPEN, ...progressLines(state, text), PROGRESS_CLOSE].join('\n');
  const afterTitle = /^# [^\n]*\n+/.exec(text)?.[0].length ?? 0;
  const next = PROGRESS_BLOCK.test(text)
    ? text.replace(PROGRESS_BLOCK, () => block)
    : `${text.slice(0, afterTitle)}${block}\n\n${text.slice(afterTitle)}`;
  return fenced(next) ? repairIcons(next) : next;
}

/** The pieces of work whose review has passed, for a task file's next text: what leaves its main file. */
const finishedIn = (state) => (text) => {
  const history = taskHistory(state);
  const last = history.findLast((e) => ['stage', 'verdict', 'reopen'].includes(e.event));
  return finishedPieces(text, {
    reopened: reopenedSlices(history, sliceMarks(sliceEntries(text)))?.split(','),
    inReview: state.stage === 'review' && last?.event !== 'verdict',
  });
};

/** Write the progress block into the task file. A failure is a warning only: state is already saved. */
function refreshTaskFile(taskPath, state, reviewPassed) {
  try {
    rewriteTask(taskPath, (t) => withProgress(t, state), finishedIn(state), reviewPassed);
  } catch (err) {
    // A missing file is already reported by the header write.
    if (err.code !== 'ENOENT')
      process.stderr.write(`loopwright: task file progress list not updated (${err.code ?? err.message})\n`);
  }
}

/** The state of the active task when `file` is its task file, else null. */
function activeState(file) {
  const dir = loopwrightPath(cwd);
  const state = dir && readState(dir, worktreeId(cwd));
  return state?.task && resolve(dir, state.task) === file ? state : null;
}

/** A writer command's edit; the active task's progress block is rewritten in the same write, any other file keeps its block. `marksPassed`: it marks a slice as passed. */
function editTask(file, change, marksPassed) {
  const state = activeState(file);
  if (!state) return rewriteTask(file, change);
  const reviewPassed = marksPassed && lastOutcome(state)?.detail.startsWith('pass');
  rewriteTask(file, (t) => withProgress(change(t), state), finishedIn(state), reviewPassed);
}

const buildBegan = (state) => taskHistory(state).some((e) => e.event === 'stage' && e.detail === 'build');

/** Refuses, on a return to Plan, to overwrite an entry a Build may have worked from. */
function refuseOverwrite(cmd, file, id) {
  const state = activeState(file);
  const type = REPLACEABLE[/^[A-Z]+/.exec(id)[0]];
  if (type && state?.stage === 'plan' && buildBegan(state) && !state.newEntries?.includes(id))
    fail(
      `loopwright: ${cmd}: Build has begun, so ${id} stays readable as it was; add its new version with add ${type} --replaces ${id}`,
    );
}

/** Remembers an entry added after a Build, whose text can change until the next Build starts. */
function rememberNew(file, id) {
  const state = activeState(file);
  if (!state || state.stage === 'build' || !buildBegan(state)) return;
  state.newEntries = [...(state.newEntries ?? []), id];
  writeState(loopwrightPath(cwd), worktreeId(cwd), state);
}

/** The main checkout's config.json, else the seed config. */
const readConfig = () => {
  const main = mainLoopwrightPath(cwd);
  const file = main && join(main, 'config.json');
  return JSON.parse(readFileSync(file && existsSync(file) ? file : seedConfig(), 'utf8'));
};

/** config.json, or the shipped default with a warning on stderr when it is unreadable: a stage's setup goes on without it. */
function configOrDefault(command) {
  try {
    return readConfig();
  } catch (err) {
    warn(`loopwright: config.json unreadable (${err.message}); ${command} uses the default config`);
    return defaultConfig();
  }
}

const gitOut = (args, env) => git(cwd, args, env);

/** A path as a task file writes it: a JSON string when it would not survive on one line as it is. */
const linePath = (path) => (/[\r\n]|^ | $/.test(path) ? JSON.stringify(path) : path);

/** The worktree a task header names: `worktree: <path> (branch <name>)`, the path as `linePath` writes it. */
function namedWorktree(header) {
  const m = new RegExp(
    `^${ICON_PREFIX}worktree:[ \\t]*(?:("(?:[^"\\\\]|\\\\.)*")|(.+?))(?:[ \\t]+\\(branch[ \\t]+(.*?)\\))?[ \\t]*$`,
    'm',
  ).exec(header);
  return m ? { path: resolve(m[1] ? JSON.parse(m[1]) : m[2]), branch: m[3] ?? null } : null;
}

/** Task file fields: status/stage from the header (before the first `## `), title from `# `, goal from `## Goal`. */
function readTask(root, rel) {
  const text = readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n');
  const head = header(text);
  return {
    title: /^# (.*)$/m.exec(head)?.[1].trim() ?? null,
    status: settingValue(head, 'status') ?? null,
    stage: settingValue(head, 'stage') ?? null,
    named: namedWorktree(head),
    goal: unquoted(sectionsText(text, ['Goal']).trim()),
  };
}

/** `git worktree list`: the main checkout first, then linked worktrees. A missing folder is still listed. */
// A path may hold line breaks and blank lines, so it ends at the line git always writes after it, not at the first break.
const listWorktrees = () =>
  Array.from(
    gitOut(['worktree', 'list', '--porcelain']).matchAll(
      /^worktree ([\s\S]*?)\r?\n(?:bare|HEAD [0-9a-f]+)$((?:\r?\n.+)*)/gm,
    ),
    ([, path, rest]) => ({ path: resolve(path), branch: /^branch refs\/heads\/(.+)$/m.exec(rest)?.[1] ?? null }),
  );

/** A move copies; the source stays, marked so no listing offers it again. */
function markMoved(file, to) {
  const status = new RegExp(`^(${ICON_PREFIX})status:.*$`, 'm');
  writeFileAtomic(
    file,
    readFileSync(file, 'utf8').replace(status, (_, icon) => `${icon}status: moved\nmoved to: ${linePath(to)}`),
  );
}

const p2 = (n) => String(n).padStart(2, '0');

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
};

/**
 * File name (no extension) for a new task file or stub: local date and time, then the title with spaces and path
 * characters dashed. A title's own `.md` ending is left out, or the task folder's name would look like a file's.
 */
const stubBase = (title) => {
  const d = new Date();
  return `${today()}-${p2(d.getHours())}-${p2(d.getMinutes())}-${title
    .replace(/(?:\.md)+$/i, '')
    .replace(/\s+/g, '-')
    .replace(/[\\/:*?"<>|]/g, '-')}`;
};

/** Write `tasks/<base>.md`, adding `-2`, `-3`... on a name collision; returns the path relative to `dir`. */
function writeUnique(dir, base, text) {
  for (let n = 1; ; n++) {
    const rel = `tasks/${base}${n === 1 ? '' : `-${n}`}.md`;
    try {
      writeFileSync(join(dir, rel), text, { flag: 'wx' });
      return rel;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
    }
  }
}

/** A proposed stub in park's format, settings in a yaml fence with their icons; `goal` is empty for a stub parked mid-task. */
function stubText(title, kind, goal = '', links = {}) {
  const { settings, headings } = TASK_FILE_ICONS;
  const lines = Object.entries({ kind, status: 'proposed', stage: 'plan', plan: 'draft', ...links }).map(
    ([key, value]) => `${settings[key]} ${key}: ${value}`,
  );
  const stub = `# ${title}\n\n\`\`\`yaml\n${lines.join('\n')}\n\`\`\`\n\n## ${headings.Goal} Goal\n\n## ${headings.Evidence} Evidence\n`;
  return goal.trim() ? writeSection(stub, 'Goal', goal) : stub;
}

/** The branch name a title suggests: lower-case words joined by dashes. */
const titleSlug = (title) =>
  title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '') || 'task';

const refExists = (ref) => {
  try {
    gitOut(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]);
    return true;
  } catch {
    return false;
  }
};

/** Run gh with a time limit; null when it is missing, fails or times out, so GitHub never blocks a commit. */
function ghJson(path) {
  const r = spawnSync('gh', ['api', path], { cwd, encoding: 'utf8', timeout: 10_000 });
  if (r.status !== 0) return null;
  try {
    return JSON.parse(r.stdout);
  } catch {
    return null;
  }
}

// https://docs.github.com/en/rest/repos/rules#get-rules-for-a-branch: rule types that stop direct changes to a branch.
const PUSH_RESTRICTING_RULES = [
  'pull_request',
  'update',
  'required_status_checks',
  'required_deployments',
  'merge_queue',
];

/** Why committing on the current branch is refused, or null when it is a working branch. */
function blockedBranchReason(branch) {
  if (branch === 'HEAD') return 'a detached HEAD is not a working branch';
  if (branch === 'main' || branch === 'master') return `loopwright does not commit on ${branch} by default`;
  let remoteDefault = null;
  try {
    remoteDefault = gitOut(['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']).replace(/^origin\//, '');
  } catch {
    // No remote or no origin/HEAD: only the built-in names and the config list apply.
  }
  if (branch === remoteDefault) return `${branch} is the default branch`;
  if ((readConfig().protectedBranches ?? []).includes(branch))
    return `${branch} is in protectedBranches in config.json`;
  let url = '';
  try {
    url = gitOut(['remote', 'get-url', 'origin']);
  } catch {
    return null;
  }
  const repo = /github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?\/?$/.exec(url)?.[1];
  if (!repo) return null;
  const ref = encodeURIComponent(branch);
  // `protected` is also true for a ruleset of any rule type; `protection.enabled` is false when only rulesets protect it.
  const info = ghJson(`repos/${repo}/branches/${ref}`);
  if (
    (info?.protected === true && info.protection?.enabled !== false) ||
    ghJson(`repos/${repo}/rules/branches/${ref}`)?.some((rule) => PUSH_RESTRICTING_RULES.includes(rule.type))
  )
    return `${branch} is protected on GitHub`;
  return null;
}

/** Fails with the reason when the current branch is blocked for commits; call before anything touches git's index. */
function requireWorkingBranch() {
  const branch = gitOut(['rev-parse', '--abbrev-ref', 'HEAD']);
  const reason = blockedBranchReason(branch);
  if (!reason) return;
  const dir = loopwrightDir(cwd);
  const state = dir && readState(dir, worktreeId(cwd));
  const title = state?.task ? readTask(dir, state.task).title : null;
  fail(
    `loopwright: commit refused: ${reason}. Create a working branch with lw.mjs branch (suggested name: ${titleSlug(title ?? '')}), or skip the commit.`,
  );
}

/**
 * Re-locks and restarts that the history flags for the user's attention, and the ones an `accept-locks` or an
 * approved edit took out.
 * Re-locking an existing lock after a build could launder an implementer's edit, and so could unlocking it; first-time locks in later slices are legitimate.
 * A reopen covers re-locks until the next Build starts, but only when the history reads
 * await-user, resume, reopen with nothing between (the pair the skills run around the user's answer
 * to going back); any other reopen is ignored. A faked triple is not detected.
 * An acceptance covers only what was flagged when it ran: a later re-lock or forced restart flags again.
 */
function lockFlags(history = []) {
  const lockedAfterBuild = [];
  const relockedAfterReopen = [];
  const accepted = [];
  const seen = new Map();
  const latest = new Map();
  let reopenReason = null;
  let prev = null;
  let prev2 = null;
  let built = false;
  let forcedRestartAfterBuild = false;
  const unaccept = (match) => {
    const i = accepted.findIndex(match);
    if (i !== -1) accepted.splice(i, 1);
  };
  for (const e of history) {
    const sanctioned = prev2 === 'await-user' && prev === 'resume';
    prev2 = prev;
    prev = e.event;
    if (e.event === 'stage' && e.detail === 'build') {
      for (const p of seen.keys()) seen.set(p, true);
      reopenReason = null;
      built = true;
    }
    if (e.event === 'reopen' && sanctioned) reopenReason = e.reason ?? '';
    if (built && e.event === 'start' && e.detail === '--force') {
      forcedRestartAfterBuild = true;
      unaccept((a) => a.restart);
    }
    if (e.event === 'accept-locks') {
      if (e.detail === '--restart') {
        forcedRestartAfterBuild = false;
        accepted.push({ restart: true, reason: e.reason });
      } else {
        const i = lockedAfterBuild.indexOf(e.detail);
        if (i !== -1) lockedAfterBuild.splice(i, 1);
        accepted.push({ path: e.detail, reason: e.reason });
      }
    }
    if (e.event !== 'lock' && e.event !== 'unlock') continue;
    latest.set(e.detail, e.event);
    if (e.approved) {
      unaccept((a) => a.path === e.detail);
      accepted.push({ path: e.detail, reason: e.approved });
      // Marked as locked before a Build, so a later re-lock of the file without an approval is flagged.
      seen.set(e.detail, true);
      continue;
    }
    if (seen.get(e.detail) === true) {
      if (reopenReason !== null) {
        if (!relockedAfterReopen.some((r) => r.path === e.detail))
          relockedAfterReopen.push({ path: e.detail, reason: reopenReason });
      } else {
        unaccept((a) => a.path === e.detail);
        if (!lockedAfterBuild.includes(e.detail)) lockedAfterBuild.push(e.detail);
      }
    }
    if (e.event === 'unlock') seen.delete(e.detail);
    else seen.set(e.detail, false);
  }
  const flagged = [...lockedAfterBuild, ...relockedAfterReopen.map((r) => r.path)];
  const lastLockEvent = flagged.length ? Object.fromEntries(flagged.map((p) => [p, latest.get(p)])) : undefined;
  return { lockedAfterBuild, relockedAfterReopen, forcedRestartAfterBuild, accepted, lastLockEvent };
}

/** Ends the open wait and every one set aside, so a stale question never comes back. */
function clearWaits(state) {
  delete state.awaitingUser;
  delete state.question;
  delete state.answered;
  delete state.setAside;
}

/** An approved edit of a locked test ends when the task moves to another stage. */
function moveStage(state, name) {
  if (name !== state.stage) for (const l of state.lockedTests ?? []) delete l.approved;
  state.stage = name;
}

/** Outside stage test, only files with an approved edit are locked or unlocked. */
const approvedEdit = (state, paths) =>
  APPROVAL_STAGES.includes(state.stage) &&
  paths.every((p) => state.lockedTests.some((l) => l.path === p && l.approved));

const isAncestor = (a, b) => {
  try {
    gitOut(['merge-base', '--is-ancestor', a, b]);
    return true;
  } catch {
    return false;
  }
};

/**
 * Locked tests out of step with their lock that the pulled commits from..to touched: the ones on the upstream
 * branch, never the task's local-only commits or the ones the state tool made. A repo without an upstream branch
 * counts every other commit.
 */
function pulledLockedTests(state, from, to) {
  const top = gitTopLevel(cwd);
  const stale = (state.lockedTests ?? []).filter((l) => {
    const abs = resolve(top, l.path);
    return existsSync(abs) && sha256File(abs) !== l.sha256;
  });
  if (!stale.length) return undefined;
  try {
    // Lock paths are lower-cased on win32 (repoRelative), git prints the tracked case.
    const fold = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
    const lines = (args) => gitOut(args).split('\n').filter(Boolean);
    const upstream = ['@{u}', 'origin/HEAD'].find(refExists);
    const made = new Set(state.madeCommits);
    let commits = lines(['rev-list', `${from}..${to}`]).filter((c) => !made.has(c));
    if (upstream) {
      const onUpstream = new Set(lines(['rev-list', `${from}..${upstream}`]));
      commits = commits.filter((c) => onUpstream.has(c));
    }
    const names = (args) =>
      gitOut(['-c', 'core.quotePath=false', ...args])
        .split('\0')
        .filter(Boolean)
        .map(fold);
    // `--cc` lists a merge commit's own edits (conflict resolutions) only, never what its second parent brings in:
    // the commits that merge brought are listed on their own. `-m` would list every file the mainline changed since
    // the merged branch forked, from before the base too. A file the pulled commits changed and then reverted is
    // dropped by the net diff from..to.
    const touched = new Set(
      commits.length ? names(['log', '--cc', '--no-walk', '--name-only', '--format=', '-z', ...commits]) : [],
    );
    const net = new Set(names(['diff', '--name-only', '-z', from, to]));
    return stale.filter((l) => touched.has(fold(l.path)) && net.has(fold(l.path))).map((l) => l.path);
  } catch (err) {
    process.stderr.write(`loopwright: cannot diff the previous base (${err.message.split('\n')[0]}); no pulledLocks\n`);
    return undefined;
  }
}

/** The answered HEAD when it sits on the way from the base to `to`: those commits stay in the review. */
const keptHead = (state, to) =>
  state.answeredHead && isAncestor(state.baseCommit, state.answeredHead) && isAncestor(state.answeredHead, to)
    ? state.answeredHead
    : undefined;

/**
 * HEAD past the base with at least one commit already on the upstream branch (else origin/HEAD) that the state tool
 * did not make, and not yet answered. Once answered, only the commits made since that answer are checked, and
 * `keptEarlier` says the answered commits stay in the review. `localOnly` lists the short shas of the task's own
 * work (commits that exist only locally or that the state tool made, so the branch holds both kinds); a merge
 * commit holds no work of its own and never counts.
 */
function movedHead(state) {
  try {
    const to = gitOut(['rev-parse', 'HEAD']);
    if (to === state.baseCommit || to === state.answeredHead) return undefined;
    const upstream = ['@{u}', 'origin/HEAD'].find(refExists);
    if (!upstream) return undefined;
    const kept = keptHead(state, to);
    const keptEarlier = Boolean(kept);
    const range = `${kept ?? state.baseCommit}..`;
    const lines = (args) => gitOut(args).split('\n').filter(Boolean);
    const onUpstream = new Set(lines(['rev-list', `${range}${upstream}`]));
    const made = new Set(state.madeCommits);
    const pulled = (c) => onUpstream.has(c) && !made.has(c);
    const commits = lines(['log', '--format=%H %s', `${range}HEAD`]);
    if (!commits.some((c) => pulled(c.split(' ')[0]))) return undefined;
    const localOnly = lines(['rev-list', '--no-merges', `${range}HEAD`])
      .filter((c) => !pulled(c))
      .map((c) => c.slice(0, 7));
    return {
      from: state.baseCommit,
      to,
      commits,
      ...(keptEarlier && { keptEarlier }),
      ...(localOnly.length && { localOnly }),
    };
  } catch {
    return undefined;
  }
}

/** How many commits the task already has since its base, so a later pull is known to sit on top of them. */
function ownCommits(state) {
  try {
    return Number(gitOut(['rev-list', '--count', `${state.baseCommit}..HEAD`])) || undefined;
  } catch {
    return undefined;
  }
}

/** The verdict's snapshot of the reviewed code, while its git tree still exists and the review now in scope is the one it came from; else undefined. */
function usableSnapshot(dir, state) {
  const tree = state?.reviewed?.tree;
  if (typeof tree !== 'string' || !/^[0-9a-f]{40,64}$/.test(tree)) return undefined;
  if (state.reviewed.scope !== sliceFor(dir, state, 'review')) return undefined;
  try {
    gitOut(['cat-file', '-e', `${tree}^{tree}`]);
    return state.reviewed;
  } catch {
    return undefined;
  }
}

const [cmd, ...rest] = process.argv.slice(2);
try {
  switch (cmd) {
    case 'dir':
      refuseUnused(cmd, rest);
      process.stdout.write((loopwrightDir(cwd) ?? 'null') + '\n');
      break;
    case 'start': {
      const base = flag(rest, '--base') ?? 'HEAD';
      const force = rest.includes('--force');
      if (force) rest.splice(rest.indexOf('--force'), 1);
      const kindGiven = flag(rest, '--kind');
      const kind = kindGiven ?? 'feature';
      const profile = flag(rest, '--profile');
      refuseUnused(cmd, [...rest.filter((w) => w.startsWith('--')), ...rest.slice(1)]);
      let task = rest[0];
      // Without a path the title comes on stdin and the state tool names the file.
      // An existing task file never reads stdin, so an open stdin cannot hold the call.
      const own = loopwrightPath(cwd);
      const exists = Boolean(task && own && existsSync(join(own, task)));
      const header = exists ? readFileSync(join(own, task), 'utf8').split(/^## /m)[0] : '';
      const proposed = settingValue(header, 'status') === 'proposed';
      if (exists)
        refuseUnused(cmd, [
          ...(kindGiven !== undefined ? ['--kind'] : []),
          ...(profile !== undefined && !proposed ? ['--profile'] : []),
        ]);
      const given = exists ? [] : inputLines().map((l) => l.trim());
      if (given.length > 1) fail(`loopwright: start takes one line of title on stdin, got ${given.length}`);
      const titled = task ? '' : (given[0] ?? '');
      if (!task && !titled) fail('loopwright: start: give a task path, or a title on stdin');
      if (kind !== 'feature' && kind !== 'fix') fail(`loopwright: start: kind must be feature or fix, not '${kind}'`);
      if (profile !== undefined && !Object.hasOwn(PROFILES, profile))
        fail(`loopwright: unknown profile '${profile}' (allowed: ${Object.keys(PROFILES).join(', ')})`);
      // A task file belongs to the worktree its header names; starting it elsewhere would split its state.
      const named = namedWorktree(header)?.path;
      if (named && realpathLoose(named) !== realpathLoose(gitTopLevel(cwd)))
        fail(`loopwright: ${task} belongs to the worktree ${named}; start it there`);
      const { dir, id } = ctx(true);
      const prior = readState(dir, id);
      if (!force && prior) fail('loopwright: task already active (run lw.mjs done first, or start --force)');
      const baseCommit = gitOut(['rev-parse', base]);
      const worktree = gitTopLevel(cwd);
      const branch = gitOut(['rev-parse', '--abbrev-ref', 'HEAD']);
      const fill = { profile, worktree: `${linePath(worktree)} (branch ${branch})`, base: baseCommit };
      if (!task) task = writeUnique(dir, stubBase(titled), fillTask(skeleton(titled, kind), fill));
      const baseMoved = prior?.baseCommit !== baseCommit;
      // Locked tests out of step with their lock now that the base moves, that the commits it moves over touched:
      // the pull's files, fixed here so a later edit of a test that matched its lock is never taken for a pull.
      const pulledSnapshot = baseMoved
        ? prior?.baseCommit && pulledLockedTests(prior, prior.baseCommit, baseCommit)
        : prior?.pulledSnapshot;
      const state = {
        version: 1,
        task,
        stage: 'plan',
        baseCommit,
        // The locked tests a pull changed, and where in the history the base moved, so a re-lock after it counts
        // as handled; both kept across restarts that leave the base alone.
        pulledSnapshot: pulledSnapshot?.length ? pulledSnapshot : undefined,
        baseMovedAt: baseMoved ? (prior?.history?.length ?? 0) : prior.baseMovedAt,
        answeredHead: prior?.answeredHead,
        madeCommits: prior?.madeCommits,
        worktree,
        branch,
        // A forced restart keeps the audit trail and the lock records, so a locked test edited
        // during Build cannot be re-baselined unnoticed.
        lockedTests: Array.isArray(prior?.lockedTests)
          ? prior.lockedTests.map(({ path, sha256 }) => ({ path, sha256 }))
          : [],
        verdict: null,
        stopBlocks: 0,
        newEntries: prior?.task === task ? prior.newEntries : undefined,
        history: Array.isArray(prior?.history) ? prior.history : [],
      };
      note(state, 'start', force ? '--force' : task, { task });
      // A file that is missing (the title comes on stdin) or a proposed stub becomes a task file at Plan; any other
      // file is left alone except for the base commit line of a forced restart.
      const file = join(dir, task);
      const title = existsSync(file) ? '' : (given[0] ?? '');
      if (title) writeFileAtomic(file, fillTask(skeleton(title, kind), fill));
      else if (proposed) rewriteTask(file, (t) => fillTask(t, fill));
      else if (force) setHeader(file, 'base commit', baseCommit);
      writeState(dir, id, state);
      if (title || proposed || titled) refreshTaskFile(file, state);
      outState(state);
      break;
    }
    case 'set': {
      const file = writerTarget('set', rest);
      const unset = rest.includes('--unset');
      if (unset) rest.splice(rest.indexOf('--unset'), 1);
      const [key, value, ...more] = rest;
      if (!SETTING_KEYS.includes(key))
        fail(`loopwright: set: unknown setting '${key ?? ''}' (one of ${SETTING_KEYS.join(', ')})`);
      if (unset !== (value === undefined) || more.length)
        fail('loopwright: usage: set <key> <value> | set <key> --unset [--file <path>]');
      editTask(file, (t) => setSetting(t, key, unset ? null : value));
      break;
    }
    case 'add': {
      const file = writerTarget('add', rest);
      const opts = Object.fromEntries(
        ['tag', 'interface', 'test', 'scope', 'resolves', 'slice', 'replaces', 'from', 'round'].map((name) => [
          name,
          flag(rest, `--${name}`),
        ]),
      );
      for (const name of Object.keys(opts)) if (opts[name] === undefined) delete opts[name];
      const [type, ...more] = rest;
      if (!ENTRY_NAMES.includes(type) || more.length)
        fail(`loopwright: add: unknown entry type '${rest.join(' ')}' (one of ${ENTRY_NAMES.join(', ')})`);
      let id;
      const input = inputLines();
      editTask(file, (t) => {
        const added = addEntry(t, type, opts, input);
        id = added.id;
        return added.text;
      });
      if (Object.values(REPLACEABLE).includes(type)) rememberNew(file, id);
      if (type === 'finding') markDismissed(file, input[0]);
      const state = activeState(file);
      const overruled = type === 'decision' && state?.awaitingUser === OVERRIDE_WAIT;
      if (state && (overruled || isChoice(type, readTaskText(file)))) markAnswered(loopwrightPath(cwd), state);
      out({ id });
      break;
    }
    case 'mark': {
      const file = writerTarget('mark', rest);
      refuseUnused(cmd, rest.slice(2));
      const [id, to] = rest;
      const change = (t) => {
        const marked = markEntry(t, id, to);
        const reopens = to === 'todo' && entriesOf(t, ID_SECTIONS.W, id).some((e) => FINISHED_ITEM.test(e.lines[0]));
        if (reopens) refuseOverwrite(cmd, file, id);
        return marked;
      };
      editTask(file, change, to === 'passed');
      const state = to === 'passed' && activeState(file);
      if (state) dropAnswers(loopwrightPath(cwd), state); // The answer about the slice commit has no use after this.
      break;
    }
    case 'edit': {
      const file = writerTarget('edit', rest);
      const opts = Object.fromEntries(
        ['interface', 'test', 'tag', 'slice', 'replaces', 'round', 'from'].map((name) => [
          name,
          flag(rest, `--${name}`),
        ]),
      );
      const subLines = rest.indexOf('--sub-lines');
      if (subLines !== -1) rest.splice(subLines, 1);
      refuseUnused(cmd, rest.slice(1));
      const lines = inputLines();
      if (subLines !== -1) opts.subLines = lines;
      else if (lines.length > 1) fail(`loopwright: edit takes one line of new text on stdin, got ${lines.length}`);
      else opts.text = lines[0];
      if (Object.values(opts).every((v) => v === undefined))
        fail(
          'loopwright: edit needs the new text on stdin, or --interface, --test, --tag, --slice, --replaces, --sub-lines, --round or --from',
        );
      let id;
      editTask(file, (t) => {
        const edited = editEntry(t, rest[0], opts);
        id = edited.id;
        if (opts.text !== undefined) refuseOverwrite(cmd, file, rest[0]);
        return edited.text;
      });
      if (id) out({ id });
      break;
    }
    case 'section': {
      const file = writerTarget('section', rest);
      const set = rest.includes('--set');
      const append = rest.includes('--append');
      const [name, ...extra] = rest.filter((a) => a !== '--set' && a !== '--append');
      refuseUnused(cmd, extra);
      if (!SECTION_NAMES.includes(name))
        fail(`loopwright: section: unknown section '${name ?? ''}' (one of ${SECTION_NAMES.join(', ')})`);
      if (set === append) fail('loopwright: section needs one of --set or --append');
      const body = readInput();
      if (set && !body.trim()) fail('loopwright: section --set needs text on stdin');
      editTask(file, (t) => writeSection(t, name, body, append));
      break;
    }
    case 'stage': {
      const name = rest[0];
      refuseUnused(cmd, rest.slice(1));
      if (!STAGES.includes(name)) fail(`loopwright: invalid stage '${name ?? ''}' (one of ${STAGES.join(', ')})`);
      const { dir, id, state } = requireState();
      const moves = name !== state.stage;
      moveStage(state, name);
      state.stopBlocks = 0;
      clearWaits(state);
      if (name === 'build') delete state.newEntries;
      note(state, 'stage', name, { slice: sliceFor(dir, state, name) });
      writeState(dir, id, state);
      if (moves) dropAnswers(dir, state);
      else dropRemoteYes(dir, state);
      const header = headerResult([setHeader(join(dir, state.task), 'stage', name)]);
      refreshTaskFile(join(dir, state.task), state);
      out({ stage: name, header });
      break;
    }
    case 'reopen': {
      const target = rest[0];
      if (target !== 'plan' && target !== 'test') fail('loopwright: usage: reopen <plan|test> "<reason>"');
      const named = flag(rest, '--slice');
      refuseUnused(cmd, rest.slice(2));
      const reason = (rest[1] ?? '').trim();
      if (!reason) fail('loopwright: reopen requires a reason');
      const { dir, id, state } = requireState();
      if (!(state.history ?? []).some((e) => e.event === 'stage' && e.detail === 'build'))
        fail('loopwright: reopen is only for a task that has begun Build');
      const file = join(dir, state.task);
      const text = existsSync(file) ? readTaskText(file) : '';
      const marks = sliceMarks(sliceEntries(text));
      const missing = named?.split(',').find((id) => !marks.has(id));
      if (missing !== undefined) fail(`loopwright: reopen: ${missing || "''"} is not a slice of this task file`);
      // A go-back normally redoes the slice the task is leaving.
      const pick = currentSlice(text, taskHistory(state), state.stage);
      const back = named ?? (pick === WHOLE_BRANCH ? undefined : pick);
      moveStage(state, target);
      state.stopBlocks = 0;
      clearWaits(state);
      delete state.reviewed;
      note(state, 'reopen', target, { slice: back });
      state.history.at(-1).reason = reason;
      writeState(dir, id, state);
      dropAnswers(dir, state);
      // Both lines are attempted even if the first misses, so a partial header is still fixed.
      const set = [setHeader(file, 'stage', target)];
      if (target === 'plan') {
        set.push(setHeader(file, 'plan', 'draft'));
        if (back)
          set.push(
            tryRewrite(file, `${back} marks`, (t) =>
              back.split(',').reduce((acc, id) => markEntry(acc, id, 'todo'), t),
            ),
          );
      }
      set.push(tryRewrite(file, 'the go-back line', (t) => logGoBack(t, target, reason)));
      const header = headerResult(set);
      refreshTaskFile(file, state);
      out({ stage: target, reopened: true, header });
      break;
    }
    case 'lock': {
      if (rest.length === 0) fail('loopwright: usage: lock <paths...>');
      const { dir, id, state } = requireState();
      // Once per file: a second entry would drop the approval and flag the re-lock.
      const files = new Map(rest.map((p) => [repoRelative(cwd, p), p]));
      if (state.stage !== 'test' && !approvedEdit(state, [...files.keys()]))
        fail('loopwright: tests can only be locked in stage test, or after approve-edit in build or review');
      for (const [rel, p] of files) {
        const abs = isAbsolute(p) ? p : resolve(cwd, p);
        if (!existsSync(abs)) fail(`loopwright: cannot lock missing file ${p}`);
        if (rel.startsWith('..')) fail(`loopwright: path outside worktree: ${p}`);
        const entry = { path: rel, sha256: sha256File(abs) };
        const i = state.lockedTests.findIndex((l) => l.path === rel);
        const approval = state.lockedTests[i]?.approved;
        if (i === -1) state.lockedTests.push(entry);
        else state.lockedTests[i] = entry;
        note(state, 'lock', rel, approval && { approved: approval });
      }
      writeState(dir, id, state);
      out(state.lockedTests);
      break;
    }
    case 'unlock': {
      // For a locked file the tester deleted on purpose: the lock would report it missing for good.
      if (rest.length === 0) fail('loopwright: usage: unlock <paths...>');
      const { dir, id, state } = requireState();
      const paths = rest.map((p) => repoRelative(cwd, p));
      if (state.stage !== 'test' && !approvedEdit(state, paths))
        fail('loopwright: unlock only works in stage test, or after approve-edit in build or review');
      const notLocked = paths.filter((p) => !state.lockedTests.some((l) => l.path === p));
      if (notLocked.length) fail(`loopwright: unlock: not locked: ${notLocked.join(', ')}`);
      for (const p of paths) {
        const approval = state.lockedTests.find((l) => l.path === p).approved;
        note(state, 'unlock', p, approval && { approved: approval });
      }
      state.lockedTests = state.lockedTests.filter((l) => !paths.includes(l.path));
      writeState(dir, id, state);
      out(state.lockedTests);
      break;
    }
    case 'approve-edit': {
      // The user's choice after the warning in prompts/user-overrides.md.
      const usage = 'loopwright: usage: approve-edit <path> --reason "<text>"';
      const reason = flag(rest, '--reason')?.trim();
      refuseUnused(cmd, rest.slice(1));
      if (!rest[0]) fail(usage);
      if (!reason) fail(`loopwright: approve-edit requires --reason <text>\n${usage}`);
      const { dir, id, state } = requireState();
      if (!APPROVAL_STAGES.includes(state.stage)) fail('loopwright: approve-edit only works in stage build or review');
      // The order the skills keep around a question to the user; it cannot show that the answer was a yes.
      const [asked, answered] = (state.history ?? []).slice(-2);
      if (asked?.event !== 'await-user' || answered?.event !== 'resume')
        fail("loopwright: approve-edit goes directly after await-user, the user's yes and resume");
      const rel = repoRelative(cwd, rest[0]);
      const lock = state.lockedTests.find((l) => l.path === rel);
      if (!lock) fail(`loopwright: approve-edit: ${rest[0]} is not a locked test`);
      lock.approved = reason;
      note(state, 'approve-edit', rel);
      state.history.at(-1).reason = reason;
      writeState(dir, id, state);
      out(state.lockedTests);
      break;
    }
    case 'check-locks': {
      refuseUnused(cmd, rest);
      const { state } = requireState();
      const top = gitTopLevel(cwd);
      const changed = [];
      const missing = [];
      for (const l of state.lockedTests) {
        const abs = resolve(top, l.path);
        if (!existsSync(abs)) missing.push(l.path);
        else if (sha256File(abs) !== l.sha256) changed.push(l.path);
      }
      const ok = changed.length === 0 && missing.length === 0;
      out({ ok, changed, missing, ...lockFlags(state.history) });
      process.exit(ok ? 0 : 1);
      break;
    }
    case 'accept-locks': {
      // Takes re-locks and a forced restart that a decision covers, or that the user dismissed, out of check-locks.
      const usage = 'loopwright: usage: accept-locks --reason "<text>" [--restart] [<path>...]';
      const reason = flag(rest, '--reason')?.trim();
      if (!reason) fail(`loopwright: accept-locks requires --reason <text>\n${usage}`);
      const restart = rest.includes('--restart');
      if (restart) rest.splice(rest.indexOf('--restart'), 1);
      const unknown = rest.filter((p) => p.startsWith('--'));
      if (unknown.length) fail(`loopwright: accept-locks: unknown flag ${unknown.join(' ')}\n${usage}`);
      if (!restart && rest.length === 0) fail(`loopwright: accept-locks needs a path or --restart\n${usage}`);
      const { dir, id, state } = requireState();
      const flags = lockFlags(state.history);
      const items = [...rest.map((p) => repoRelative(cwd, p)), ...(restart ? ['--restart'] : [])];
      const flagged = (item) =>
        item === '--restart' ? flags.forcedRestartAfterBuild : flags.lockedAfterBuild.includes(item);
      const accepted = items.filter(flagged);
      for (const item of accepted) {
        note(state, 'accept-locks', item);
        state.history.at(-1).reason = reason;
      }
      if (accepted.length) writeState(dir, id, state);
      out({ accepted, notFlagged: items.filter((item) => !flagged(item)) });
      break;
    }
    case 'keep-base': {
      // Records the current HEAD as answered, so `brief` stops reporting headMoved until HEAD moves again.
      // `--pulled`: some of those commits are pulled, so the locked tests they changed are recorded as after a base move.
      const reason = flag(rest, '--reason')?.trim();
      if (!reason) fail('loopwright: keep-base requires --reason <text>');
      const pulled = rest.includes('--pulled');
      if (pulled) rest.splice(rest.indexOf('--pulled'), 1);
      refuseUnused(cmd, rest);
      const { dir, id, state } = requireState();
      const head = gitOut(['rev-parse', 'HEAD']);
      if (pulled) {
        const files = pulledLockedTests(state, keptHead(state, head) ?? state.baseCommit, head);
        state.pulledSnapshot = files?.length ? files : undefined;
        state.baseMovedAt = state.history.length;
      }
      state.answeredHead = head;
      note(state, 'keep-base', state.answeredHead);
      state.history.at(-1).reason = reason;
      writeState(dir, id, state);
      out({ answeredHead: state.answeredHead });
      break;
    }
    case 'fingerprint': {
      refuseUnused(cmd, rest);
      const { state } = requireState();
      out({ fingerprint: fingerprint(cwd, state.baseCommit) });
      break;
    }
    case 'commit': {
      if (rest.includes('--check')) {
        refuseUnused(
          cmd,
          rest.filter((a) => a !== '--check'),
        );
        const branch = gitOut(['rev-parse', '--abbrev-ref', 'HEAD']);
        out({ branch, reason: blockedBranchReason(branch) });
        break;
      }
      const prepare = rest.includes('--prepare');
      // The user's choice after the warning in prompts/blocked-branch.md.
      const onBlocked = rest.includes('--on-blocked-branch');
      // The user's choice after the warning in prompts/user-overrides.md; --prepare runs no hook.
      const skipHooks = !prepare && rest.includes('--skip-hooks');
      refuseUnused(
        cmd,
        rest.filter((a) => a !== '--prepare' && a !== '--on-blocked-branch' && !(skipHooks && a === '--skip-hooks')),
      );
      if (!onBlocked) requireWorkingBranch();
      const names = (args, env) => gitOut(['-c', 'core.quotePath=false', 'diff', '--name-only', ...args], env);
      if (prepare) {
        const leftOut = foldersLeftOut(cwd);
        gitOut(['add', '-A', '--', ':/', ...leftOut.map((f) => `:(top,exclude,literal)${f.path}`)]);
        process.stdout.write(names(['--cached']) + '\n');
        if (leftOut.length) {
          const reason = (f) =>
            f.kind === 'worktree'
              ? 'a linked worktree of this repo'
              : `a nested git repo that is not a submodule; run \`git submodule add\` for it to commit it`;
          process.stdout.write(
            `left out of the commit:\n${leftOut.map((f) => `${f.path}: ${reason(f)}`).join('\n')}\n`,
          );
        }
        break;
      }
      const message = readInput().trim();
      if (!message) fail('loopwright: commit requires the message on stdin');
      if (!names(['--cached']))
        fail('loopwright: commit has nothing in the index to commit; run commit --prepare first');
      const { dir, id, state } = requireState();
      const before = flatTrees(cwd, [null]).trees[0];
      // --no-verify skips the pre-commit and commit-msg hooks and leaves signing on:
      // https://git-scm.com/docs/git-commit#Documentation/git-commit.txt---no-verify
      const commitArgs = ['commit', ...(skipHooks ? ['--no-verify'] : []), '-F', '-'];
      const r = spawnSync('git', commitArgs, { cwd, encoding: 'utf8', input: message });
      if (r.status !== 0) fail(`loopwright: git commit failed\n${r.stdout}${r.stderr}`.trimEnd());
      // A hook that rewrote a file changed content after the review, so the files it touched are named.
      const after = flatTrees(cwd, [null]);
      const rewritten = names([before, after.trees[0]], { GIT_ALTERNATE_OBJECT_DIRECTORIES: after.alternates });
      const head = gitOut(['rev-parse', 'HEAD']);
      // Kept by full id so that, once pushed, these are never taken for pulled commits.
      (state.madeCommits ??= []).push(head);
      const commit = head.slice(0, 7);
      note(state, 'commit', commit, skipHooks ? { skippedHooks: true } : undefined);
      writeState(dir, id, state);
      dropAnswers(dir, state);
      process.stdout.write(`committed ${commit}\n`);
      if (rewritten) process.stdout.write(`hooks rewrote files after the review:\n${rewritten}\n`);
      break;
    }
    case 'branch': {
      refuseUnused(cmd, rest.slice(1));
      const { dir, id, state } = requireState();
      const name = rest[0] ?? titleSlug(readTask(dir, state.task).title ?? '');
      if (refExists(`refs/heads/${name}`)) fail(`loopwright: branch: ${name} already exists; give another name`);
      gitOut(['switch', '-c', name]);
      state.branch = name;
      note(state, 'branch', name);
      writeState(dir, id, state);
      headerResult([setHeader(join(dir, state.task), 'worktree', `${linePath(gitTopLevel(cwd))} (branch ${name})`)]);
      process.stdout.write(`switched to ${name}\n`);
      break;
    }
    case 'verdict': {
      const result = rest.shift();
      if (result !== 'pass' && result !== 'fail') fail('loopwright: usage: verdict <pass|fail> --round <n>');
      const roundRaw = flag(rest, '--round');
      const round = Number(roundRaw);
      if (roundRaw === undefined || !Number.isInteger(round) || round < 0)
        fail('loopwright: verdict requires --round <n>');
      refuseUnused(cmd, rest);
      const { dir, id, state } = requireState();
      state.verdict = { pass: result === 'pass', fingerprint: fingerprint(cwd, state.baseCommit), round };
      // The reviewed code as a git tree, so the next round can look only at what changed since (review-diff).
      try {
        state.reviewed = { tree: flatTrees(cwd, [null]).trees[0], round, scope: sliceFor(dir, state, 'review') };
      } catch (err) {
        delete state.reviewed;
        process.stderr.write(
          `loopwright: reviewed snapshot not recorded (${err instanceof Error ? err.message : String(err)})\n`,
        );
      }
      clearWaits(state);
      note(state, 'verdict', `${result} round ${round}`, { slice: sliceFor(dir, state, 'review') });
      writeState(dir, id, state);
      dropAnswers(dir, state);
      refreshTaskFile(join(dir, state.task), state, state.verdict.pass);
      out(state.verdict);
      break;
    }
    case 'review-diff': {
      const [stat, base] = ['--stat', '--base'].map((flagName) => {
        const at = rest.indexOf(flagName);
        if (at !== -1) rest.splice(at, 1);
        return at !== -1;
      });
      refuseUnused(
        cmd,
        rest.filter((w) => w.startsWith('--')),
      );
      const { dir, state } = requireState();
      const snapshot = usableSnapshot(dir, state);
      if (!base && !snapshot) fail('loopwright: no reviewed snapshot; run a full review');
      // Numstat, not stat: git cuts long paths to `...` when stdout is not a terminal, and the paths are reused.
      // Stdout streams straight through, so a large diff never fills a buffer. Paths are relative to the worktree root.
      // The working tree's objects go to a temporary folder, because a Codex reviewer's sandbox keeps `.git/objects` read-only.
      const objects = mkdtempSync(join(tmpdir(), 'lw-objects-'));
      try {
        const { trees, alternates } = flatTrees(cwd, base ? [state.baseCommit, null] : [null], objects);
        execFileSync(
          'git',
          [
            '--no-pager',
            '-c',
            'core.quotePath=false',
            'diff',
            '--src-prefix=a/',
            '--dst-prefix=b/',
            '--no-color',
            '--no-ext-diff',
            '--no-textconv',
            '--no-renames',
            ...(stat ? ['--numstat'] : []),
            ...(base ? trees : [snapshot.tree, trees[0]]),
            '--',
            ...rest,
          ],
          {
            cwd: gitTopLevel(cwd),
            stdio: ['ignore', 'inherit', 'pipe'],
            env: { ...process.env, GIT_ALTERNATE_OBJECT_DIRECTORIES: alternates },
          },
        );
      } finally {
        rmSync(objects, { recursive: true, force: true });
      }
      break;
    }
    case 'await-user': {
      const aside = rest.includes('--aside');
      if (aside) rest.splice(rest.indexOf('--aside'), 1);
      refuseUnused(cmd, rest.slice(1));
      const reason = (rest[0] ?? '').trim();
      if (!reason) fail('loopwright: usage: await-user [--aside] "<reason>"');
      const { dir, id, state } = requireState();
      const { awaitingUser: open, question, answered } = state;
      const waits = setAsideWaits(state);
      if (aside || reason === GOAL_INTAKE_WAIT) {
        // An intake may start again before this task's question is answered.
        if (open && !(open === GOAL_INTAKE_WAIT && reason === open))
          waits.push({ awaitingUser: open, question, answered });
      } else if (open === GOAL_INTAKE_WAIT) waits.pop(); // The task goes on, so its new wait replaces the one set aside.
      clearWaits(state);
      if (waits.length) state.setAside = waits;
      state.awaitingUser = reason;
      note(state, 'await-user', reason);
      writeState(dir, id, state);
      if (!waits.some((w) => w.awaitingUser === REMOTE_WAIT)) dropRemoteYes(dir, state);
      refreshTaskFile(join(dir, state.task), state);
      outState(state);
      break;
    }
    case 'resume': {
      refuseUnused(cmd, rest);
      const { dir, id, state } = requireState();
      const ended = state.awaitingUser;
      note(state, 'resume', ended ?? '');
      const waits = setAsideWaits(state);
      // A goal intake never resumes itself: this is the answer to the wait it set aside.
      if (ended === GOAL_INTAKE_WAIT) waits.pop();
      const back = waits.pop();
      clearWaits(state);
      if (back) {
        Object.assign(state, back);
        if (waits.length) state.setAside = waits;
        // The answer to the wait that is back still has to count as the user's choice (`lockFlags`, `approve-edit`).
        note(state, 'await-user', back.awaitingUser);
      }
      writeState(dir, id, state);
      if (ended === REMOTE_WAIT) dropRemoteYes(dir, state);
      refreshTaskFile(join(dir, state.task), state);
      outState(state);
      break;
    }
    case 'tasks': {
      // Read-only: lists what is open in every worktree. Never creates a .loopwright/ or touches a task.
      refuseUnused(cmd, rest);
      const real = (p) => realpathLoose(resolve(p));
      const here = real(gitTopLevel(cwd));
      const trees = listWorktrees();
      const [main] = trees;
      const live = trees.filter((t) => t !== main && existsSync(t.path));
      const result = { inProgress: [], proposed: [], olderLayout: [], worktreeGone: [], unreadable: [] };
      const entry = (wt, branch, task, t) => ({
        worktree: wt,
        branch,
        task,
        title: t.title,
        stage: t.stage,
        goal: t.goal,
        current: real(wt) === here,
      });
      const gone = new Map();
      for (const wt of trees) {
        const root = join(wt.path, '.loopwright');
        let names = [];
        try {
          if (existsSync(join(root, 'tasks')))
            names = readdirSync(join(root, 'tasks')).filter((n) => n.endsWith('.md'));
          else if (!existsSync(wt.path)) throw new Error('folder missing');
        } catch (err) {
          result.unreadable.push({ worktree: wt.path, branch: wt.branch, reason: err.message });
          continue;
        }
        for (const name of names.sort()) {
          const task = `tasks/${name}`;
          let t;
          try {
            t = readTask(root, task);
          } catch {
            continue; // one unreadable file does not hide the rest
          }
          if (CLOSED.includes(t.status)) continue;
          if (t.status === 'proposed') {
            result.proposed.push(entry(wt.path, wt.branch, task, t));
            continue;
          }
          // Task files written before per-worktree layout sit in the main checkout and name their worktree.
          if (wt === main && t.named && real(t.named.path) !== real(main.path)) {
            const owner = live.find((l) => real(l.path) === real(t.named.path));
            if (owner) result.olderLayout.push(entry(owner.path, owner.branch, task, t));
            else gone.set(`${t.named.path}\0${task}`, entry(t.named.path, t.named.branch, task, t));
            continue;
          }
          result.inProgress.push(entry(wt.path, wt.branch, task, t));
        }
      }
      // A state file whose worktree folder is gone, even when its task file is too.
      const stateDir = join(main.path, '.loopwright', 'state');
      for (const name of existsSync(stateDir) ? readdirSync(stateDir).sort() : []) {
        let s;
        try {
          s = JSON.parse(readFileSync(join(stateDir, name), 'utf8'));
        } catch {
          continue;
        }
        if (typeof s?.worktree !== 'string' || typeof s.task !== 'string' || existsSync(s.worktree)) continue;
        const key = `${resolve(s.worktree)}\0${s.task}`;
        let t = { title: null, stage: null, goal: '' };
        try {
          t = readTask(join(main.path, '.loopwright'), s.task);
        } catch {
          // Task file gone too: report the state alone.
        }
        // An adopted or finished task leaves its main-checkout state behind; its header says it is closed.
        if (CLOSED.includes(t.status)) continue;
        gone.set(key, entry(resolve(s.worktree), s.branch ?? null, s.task, { ...t, stage: s.stage ?? t.stage }));
      }
      result.worktreeGone.push(...gone.values());
      out(result);
      break;
    }
    case 'adopt': {
      // Pulls a task written before per-worktree layout (main checkout) into the worktree it names. Copies; never deletes.
      const task = rest[0];
      refuseUnused(cmd, rest.slice(1));
      if (!task) fail('loopwright: usage: adopt <task-rel-path>');
      if (isMainCheckout())
        fail('loopwright: adopt runs in the linked worktree that should own the task, not in the main checkout');
      const mainDir = mainLoopwrightPath(cwd);
      const src = join(mainDir, task);
      if (!existsSync(src)) fail(`loopwright: adopt: ${task} not found in the main checkout's .loopwright/`);
      const named = namedWorktree(readFileSync(src, 'utf8').split(/^## /m)[0]);
      if (named && realpathLoose(named.path) !== realpathLoose(gitTopLevel(cwd)))
        fail(`loopwright: adopt: ${task} belongs to the worktree ${named.path}; run adopt there`);
      const id = worktreeId(cwd);
      const old = readState(mainDir, id);
      const state = old?.task === task ? old : null;
      const own = loopwrightPath(cwd);
      if (existsSync(join(own, task))) fail(`loopwright: adopt: ${task} already exists in this worktree`);
      if (state && readState(own, id)) fail('loopwright: adopt: this worktree already has an active task');
      const { dir } = ctx(true);
      if (existsSync(folderOf(src))) cpSync(folderOf(src), folderOf(join(dir, task)), { recursive: true });
      copyFileSync(src, join(dir, task));
      if (state) {
        note(state, 'adopt', task);
        writeState(dir, id, state);
      }
      markMoved(src, join(dir, task));
      out({ task, state: Boolean(state) });
      break;
    }
    case 'worktree': {
      // Creates a sibling worktree on a new branch with a stub to plan from. Does not enter it or start a session there.
      const usage = 'loopwright: usage: worktree "<title>" [--base <ref>] [--stub <file>] [--kind feature|fix]';
      const baseFlag = flag(rest, '--base');
      const stubFlag = flag(rest, '--stub');
      const kindGiven = flag(rest, '--kind');
      const kind = kindGiven ?? 'feature';
      refuseUnused(cmd, [...rest.slice(1), ...(stubFlag && kindGiven !== undefined ? ['--kind'] : [])]);
      const title = (rest[0] ?? '').trim();
      if (!title) fail(usage);
      if (kind !== 'feature' && kind !== 'fix') fail(`${usage} (kind must be feature or fix)`);
      // Validate everything before git changes anything.
      let source = null;
      if (stubFlag) {
        source = resolve(loopwrightPath(cwd), stubFlag);
        if (!existsSync(source)) fail(`loopwright: worktree: stub ${stubFlag} not found`);
        if (readTask(dirname(source), basename(source)).status !== 'proposed')
          fail(`loopwright: worktree: ${stubFlag} is not a proposed stub`);
      }
      let goal = '';
      if (!source) goal = readInput();
      let base = baseFlag;
      if (base !== undefined) {
        if (base.startsWith('-') || !refExists(base)) fail(`loopwright: worktree: unknown base '${base}'`);
      } else {
        // The remote's default branch beats a local main that may be ahead or stale-checked-out.
        base = ['origin/HEAD', 'main', 'master'].find(refExists) ?? 'HEAD';
      }
      const main = mainWorktreeRoot(cwd);
      const slug = titleSlug(title);
      let name;
      let folder;
      for (let n = 1; ; n++) {
        name = `${slug}${n === 1 ? '' : `-${n}`}`;
        folder = join(dirname(main), `${basename(main)}-${name}`);
        if (!existsSync(folder) && !refExists(`refs/heads/${name}`)) break;
      }
      gitOut(['worktree', 'add', '--no-track', '-b', name, folder, base]);
      const dir = join(folder, '.loopwright');
      scaffold(dir, false);
      let stub;
      if (source) {
        stub = `tasks/${basename(source)}`;
        copyFileSync(source, join(dir, stub));
        markMoved(source, join(dir, stub));
      } else {
        stub = writeUnique(dir, stubBase(title), stubText(title, kind, goal));
      }
      const hook = join('.agents', 'loopwright', 'hooks', 'lw.mjs');
      out({
        worktree: folder,
        branch: name,
        base,
        stub,
        installMissing: existsSync(join(gitTopLevel(cwd), hook)) && !existsSync(join(folder, hook)),
      });
      break;
    }
    case 'carry': {
      // Moves this worktree's proposed stubs to the main checkout so they outlive the worktree. Copies; never deletes.
      refuseUnused(cmd, rest);
      if (isMainCheckout())
        fail('loopwright: carry runs in a linked worktree; the main checkout already holds its stubs');
      const own = loopwrightPath(cwd);
      const mainDir = mainLoopwrightPath(cwd);
      scaffold(mainDir, true);
      const carried = [];
      const names = existsSync(join(own, 'tasks')) ? readdirSync(join(own, 'tasks')).sort() : [];
      for (const name of names.filter((n) => n.endsWith('.md'))) {
        const file = join(own, 'tasks', name);
        let status;
        try {
          status = readTask(own, `tasks/${name}`).status;
        } catch {
          continue; // one unreadable file does not block the rest
        }
        if (status !== 'proposed') continue;
        const to = join(mainDir, writeUnique(mainDir, name.slice(0, -3), readFileSync(file, 'utf8')));
        markMoved(file, to);
        carried.push({ from: file, to });
      }
      out({ carried });
      break;
    }
    case 'config':
      refuseUnused(cmd, rest);
      out(readConfig());
      break;
    case 'brief': {
      // One call for a stage's setup: what `dir`, `status`, `config` and `effort <role>` told it, minus the history.
      // A bad profile or an unreadable config.json costs only that field (warned on stderr), not the whole brief.
      const tool = flag(rest, '--tool');
      refuseUnused(cmd, rest.slice(1));
      if (tool !== undefined && !(rest[0] === 'reviewer' && tool === 'claude')) refuseUnused(cmd, ['--tool']);
      const effort =
        rest[0] === undefined ? undefined : effortFor(rest[0], (msg) => warn(`${msg}; brief has no effort`));
      const dir = loopwrightDir(cwd);
      const state = dir && readState(dir, worktreeId(cwd));
      const history = state?.history ?? [];
      const cfg = configOrDefault('brief');
      const { maxFixRounds, docsDir, models } = cfg;
      const crossAgentReview = cfg.crossAgentReview ?? 'codex';
      const reviewer = tool === 'claude' && rest[0] === 'reviewer' ? pickReviewer(cfg, effort) : undefined;
      const flags = lockFlags(history);
      const flaggedLocks =
        flags.lockedAfterBuild.length || flags.forcedRestartAfterBuild
          ? { lockedAfterBuild: flags.lockedAfterBuild, forcedRestartAfterBuild: flags.forcedRestartAfterBuild }
          : undefined;
      const top = state?.pulledSnapshot?.length && gitTopLevel(cwd);
      const relocked = new Set(
        history
          .slice(state?.baseMovedAt ?? 0)
          .filter((e) => e.event === 'lock')
          .map((e) => e.detail),
      );
      const pulledLocks = (state?.lockedTests ?? [])
        .filter((l) => {
          const abs = top && resolve(top, l.path);
          return (
            abs &&
            state.pulledSnapshot.includes(l.path) &&
            !relocked.has(l.path) &&
            existsSync(abs) &&
            sha256File(abs) !== l.sha256
          );
        })
        .map((l) => l.path);
      const slice = state && BRIEF_STAGES[rest[0]] ? sliceFor(dir, state, BRIEF_STAGES[rest[0]]) : undefined;
      out({
        dir,
        task: state?.task ?? null,
        stage: state?.stage,
        baseCommit: state?.baseCommit,
        lockedTests: state?.lockedTests,
        verdict: state?.verdict,
        reviewed: usableSnapshot(dir, state) ? { round: state.reviewed.round } : undefined,
        awaitingUser: state?.awaitingUser,
        flaggedLocks,
        pulledLocks: pulledLocks.length ? pulledLocks : undefined,
        headMoved: state && movedHead(state),
        ownCommits: state ? ownCommits(state) : undefined,
        reopened: state ? openReopen(state) : null,
        slice,
        fixRound: state && rest[0] === 'implementer' ? inFixRound(state, slice) : undefined,
        config: {
          maxFixRounds,
          crossAgentReview,
          docsDir,
          crossAgentReviewer: models?.crossAgentReviewer,
        },
        effort,
        reviewer,
      });
      break;
    }
    case 'context': {
      const pass = flag(rest, '--pass');
      const [role, ...more] = rest;
      refuseUnused(cmd, more);
      if (role !== 'main' && !Object.hasOwn(BRIEF_STAGES, role ?? ''))
        fail(`loopwright: context: the role is main, ${Object.keys(BRIEF_STAGES).join(', ')}, not '${role ?? ''}'`);
      if (pass !== undefined && role !== 'reviewer') refuseUnused(cmd, ['--pass']);
      if (pass !== undefined && !REVIEW_PASSES.includes(pass))
        fail(`loopwright: context: unknown pass '${pass}' (one of ${REVIEW_PASSES.join(', ')})`);
      const { dir, state } = requireState();
      const file = join(dir, state.task);
      const text = existsSync(file) ? readTaskText(file) : '';
      const next = role === 'main' ? nextStage(dir, state, text) : undefined;
      const context = startingContext({
        role,
        pass: role === 'reviewer' ? (pass ?? 'blind') : undefined,
        task: state.task,
        text,
        state,
        next,
        // A go-back chosen in Review is Review's work until it has run.
        slice: sliceFor(dir, state, BRIEF_STAGES[role] ?? (next?.startsWith('goBack') ? 'review' : next)),
        wentBack: lastOutcome(state)?.event === 'reopen',
        saved: (kind) => readSaved(dir, state.task, kind),
      });
      process.stdout.write(context + '\n');
      break;
    }
    case 'show': {
      if (!rest.length) fail('loopwright: usage: show <id>…');
      const { dir, state } = requireState();
      const text = readTaskText(join(dir, state.task));
      const found = rest.flatMap((id) => {
        const kind = /^(D|A|AC|S|W|R|U)\d+$/.exec(id)?.[1];
        const entries = kind ? entriesOf(text, ID_SECTIONS[kind], id) : [];
        if (!entries.length) fail(`loopwright: show: no item '${id}'`);
        return entries.flatMap((e) => e.lines);
      });
      process.stdout.write(found.join('\n') + '\n');
      break;
    }
    case 'log': {
      const [part, ...more] = rest;
      if (part !== undefined && !LOG_PART_NAMES.includes(part))
        fail(`loopwright: log: unknown part '${part}' (one of ${LOG_PART_NAMES.join(', ')})`);
      refuseUnused(cmd, more);
      const { dir, state } = requireState();
      const lines = logLines(readTaskText(join(dir, state.task)), part);
      process.stdout.write(lines.map((l) => `${l}\n`).join(''));
      break;
    }
    case 'codex-review': {
      // The whole Codex review in one call, so the skill never assembles the codex exec line itself.
      refuseUnused(cmd, rest);
      const prompt = readInput();
      if (!prompt.trim()) fail('loopwright: codex-review takes the reviewer prompt on stdin');
      const active = requireState();
      const result = await codexReview(prompt, active);
      if (result.verdict && contextFailure(result.verdict) === undefined) saveText(active, 'findings', result.verdict);
      out(result);
      break;
    }
    case 'save':
    case 'saved': {
      const [word, ...more] = rest;
      refuseUnused(cmd, more);
      const words = cmd === 'save' ? SAVE_WORDS : SAVED_KINDS;
      if (!words.includes(word)) fail(`loopwright: usage: ${cmd} <${words.join('|')}>`);
      const kind = SAVED_KINDS[words.indexOf(word)];
      const active = requireState();
      if (cmd === 'saved') {
        const saved = readSaved(active.dir, active.state.task, kind);
        if (!saved) {
          process.stdout.write(`no saved ${kind}\n`);
          break;
        }
        if (kind === 'answers') {
          process.stdout.write(`${answersText(saved)}\n`);
          break;
        }
        const body = kind === 'findings' ? findingsText(saved.results) : saved.text;
        process.stdout.write(`${savedTitle(kind, saved)}\n\n${body}\n`);
        break;
      }
      const text = readInput().replace(/\n+$/, '');
      if (!text.trim()) fail(`loopwright: save ${word} takes its text on stdin`);
      const length = [...text].length;
      if (kind === 'note' && length > NOTE_LIMIT)
        fail(`loopwright: save note: ${length} characters, over the limit of ${NOTE_LIMIT}`);
      if (kind === 'answers') saveAnswer(active, text);
      else saveText(active, kind, kind === 'findings' ? parseVerdict(text) : text);
      process.stdout.write(`saved ${word}\n`);
      break;
    }
    case 'effort': {
      const profile = flag(rest, '--profile');
      refuseUnused(cmd, rest.slice(1));
      process.stdout.write(effortFor(rest[0], fail, profile) + '\n');
      break;
    }
    case 'model': {
      const tool = flag(rest, '--tool');
      const [role, ...more] = rest;
      refuseUnused(cmd, [...more, ...(tool === undefined || tool === 'pi' ? [] : ['--tool', tool])]);
      const roles = Object.keys(PROFILES.balanced);
      if (!tool || !roles.includes(role)) fail(`loopwright: usage: model <${roles.join('|')}> --tool pi`);
      const { model, why } = piHelperModel(role);
      if (model) process.stdout.write(`${model}\n`);
      else warn(`loopwright: no model for the ${role}, so it uses the main session's model: ${why}`);
      break;
    }
    case 'park': {
      // Captures work found mid-task as a proposed stub. Reads state only to find the active task; never writes it.
      const usage = 'loopwright: usage: park "<title>" [--blocks] [--kind feature|fix]';
      const blocks = rest.includes('--blocks');
      if (blocks) rest.splice(rest.indexOf('--blocks'), 1);
      const kind = flag(rest, '--kind') ?? 'feature';
      if (kind !== 'feature' && kind !== 'fix') fail(`${usage} (kind must be feature or fix)`);
      refuseUnused(cmd, rest.slice(1));
      const title = (rest[0] ?? '').trim();
      if (!title) fail(usage);
      const existing = loopwrightDir(cwd);
      const active = existing ? (readState(existing, worktreeId(cwd))?.task ?? null) : null;
      if (blocks && !active) fail('loopwright: park --blocks needs an active task');
      const { dir } = ctx(true);
      const foundWhile = active && existsSync(join(dir, active)) ? active : null;
      if (active && !foundWhile)
        process.stderr.write(`loopwright: warning: active task file ${active} is missing; follow-up not linked\n`);
      const links = {
        ...(foundWhile && { 'found while': foundWhile }),
        ...(blocks && foundWhile && { blocks: foundWhile }),
      };
      if (foundWhile) refuseTypedLabel('park', title);
      const stub = writeUnique(dir, stubBase(title), stubText(title, kind, '', links));
      if (foundWhile)
        rewriteTask(
          join(dir, foundWhile),
          (t) => addEntry(t, 'followup', {}, [`${title} — ${stub}${blocks ? ' [blocking]' : ''}`]).text,
        );
      out({ stub, foundWhile, blocks: Boolean(blocks && foundWhile) });
      break;
    }
    case 'explore': {
      // Run-folder bookkeeping for /loopwright-explore. Never reads or writes worktree state.
      const usage = 'loopwright: usage: explore "<scope>" [--new]';
      const fresh = rest.includes('--new');
      if (fresh) rest.splice(rest.indexOf('--new'), 1);
      if (rest.length > 1) fail(usage);
      const top = gitTopLevel(cwd);
      const abs = resolve(top, rest[0] ?? '.');
      const rel = relative(top, abs).split(sep).join('/');
      if (rel.startsWith('..') || isAbsolute(rel) || !existsSync(abs))
        fail(`loopwright: explore: scope path does not exist in this repository: ${rest[0] ?? '.'}`);
      const scope = rel || '.';
      const headSha = () => {
        try {
          return gitOut(['rev-parse', 'HEAD']);
        } catch {
          return null; // repo without commits
        }
      };
      const { dir } = ctx(true);
      const root = join(dir, 'explore');
      mkdirSync(root, { recursive: true });
      const field = (text, name) => new RegExp(`^${name}: (.*)$`, 'm').exec(text)?.[1];
      // Same date, then the shorter name first, so `-2` sorts before `-10`.
      const byAge = (a, b) => a.slice(0, 10).localeCompare(b.slice(0, 10)) || a.length - b.length || a.localeCompare(b);
      let open = null;
      for (const name of readdirSync(root).sort(byAge)) {
        let text;
        try {
          text = readFileSync(join(root, name, 'run.md'), 'utf8');
        } catch {
          continue;
        }
        if (field(text, 'scope') === scope && field(text, 'status') === 'in-progress') open = { name, text };
      }
      const head = headSha();
      // Paths, not a boolean, so the skill can name them. The review's listing, so files inside sub-repos are named.
      const dirty = [...new Set(contentEntries(top, head).map((e) => e.slice(0, e.indexOf('\0'))))].sort();
      let name;
      let commit;
      let resume = false;
      if (open && !fresh) {
        ({ name } = open);
        resume = true;
        const c = field(open.text, 'commit');
        commit = c === undefined || c === 'null' ? null : c;
      } else {
        if (open)
          writeFileSync(join(root, open.name, 'run.md'), open.text.replace(/^status: .*$/m, 'status: abandoned'));
        const d = new Date();
        const p2 = (n) => String(n).padStart(2, '0');
        const today = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
        const slug = scope === '.' ? 'repo' : scope.replace(/\s+/g, '-').replace(/[\\/:*?"<>|]/g, '-');
        for (let n = 1; ; n++) {
          name = `${today}-${slug}${n === 1 ? '' : `-${n}`}`;
          try {
            mkdirSync(join(root, name));
            break;
          } catch (err) {
            if (err.code !== 'EEXIST') throw err;
          }
        }
        commit = head;
        writeFileSync(
          join(root, name, 'run.md'),
          `scope: ${scope}\ncommit: ${commit}\nstarted: ${today}\nstatus: in-progress\ndirty: ${dirty.length ? 'yes' : 'no'}\n`,
        );
      }
      const present = [];
      const walk = (sub) => {
        for (const e of readdirSync(join(root, name, sub), { withFileTypes: true })) {
          const r = sub ? `${sub}/${e.name}` : e.name;
          if (e.isDirectory()) walk(r);
          else present.push(r);
        }
      };
      if (resume) walk('');
      out({ dir: `explore/${name}`, resume, commit, head, dirty, present: present.sort() });
      break;
    }
    case 'status': {
      const full = rest.includes('--history');
      if (full) rest.splice(rest.indexOf('--history'), 1);
      refuseUnused(cmd, rest);
      const { state } = requireState();
      (full ? out : outState)({ ...state, reopened: openReopen(state) });
      break;
    }
    case 'done': {
      refuseUnused(cmd, rest);
      const { dir, id, state } = requireState();
      state.stage = 'done';
      note(state, 'done', state.task);
      writeState(dir, id, state);
      refreshTaskFile(join(dir, state.task), state);
      for (const kind of SAVED_KINDS) rmSync(savedFile(dir, state.task, kind), { force: true });
      const savedFolder = dirname(savedFile(dir, state.task, 'note'));
      if (existsSync(savedFolder) && !readdirSync(savedFolder).length) rmdirSync(savedFolder);
      unlinkSync(statePath(dir, id));
      outState(state);
      break;
    }
    default: {
      const usage =
        'loopwright: usage: lw.mjs <dir|start|set|add|mark|edit|section|stage|reopen|lock|unlock|approve-edit|check-locks|accept-locks|keep-base|fingerprint|codex-review|save|saved|context|show|log|commit|branch|verdict|review-diff|await-user|resume|park|explore|status|config|brief|tasks|adopt|worktree|carry|effort|model|done>';
      if (cmd === '--help' || cmd === '-h') {
        refuseUnused(cmd, rest);
        process.stdout.write(usage + '\n');
        break;
      }
      fail(usage);
    }
  }
} catch (err) {
  fail(`loopwright: ${err instanceof Error ? err.message : String(err)}`);
}
