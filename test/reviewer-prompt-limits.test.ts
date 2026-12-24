import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createTempGitRepo, lines, readContent, readRepoFile, readSkill } from './helpers.js';
import { itemsOf, sectionOf } from './skill-text.js';

const review = readSkill('review');
const page = readRepoFile('docs/headless-launch.md');
const LIMITS = /\breading limits\b|\b(do not|never) (read|open)\b/i;
const GIVES_TASK_FILE = /Task file: |(?<!\b(?:no|not|never|without)\b[^.;:]{0,80})\btask file path\b/i;

const step = (section: string, start: RegExp) => itemsOf(sectionOf(review, section)).find((i) => start.test(i))!;

function expectNamesLimits(text: string | undefined) {
  expect(text, 'a rule on what the reviewer may not read').toBeDefined();
  for (const part of [/\btask file\b/i, /\btask folder\b/i, /\bsaved\b/i]) expect(text).toMatch(part);
}

describe('prompts the review skill gives a reviewer', () => {
  it.each([
    ['blind pass and change review', step('Passes', /^2\. /)],
    ['second pass', step('Passes', /^3\. /)],
    ['cross-agent pass', step('Passes', /^4\. /)],
    ['Codex run', step('Codex as the reviewer', /^2\. /)],
  ])('open with the reading limits and hold no task file path: %s', (_name, text) => {
    expect(text).not.toMatch(GIVES_TASK_FILE);
    expect(text).toMatch(LIMITS);
    expect(text.search(LIMITS)).toBeLessThan(text.indexOf('prompts/reviewer.md'));
  });

  it('name the task file, its task folder and the saved texts as the limits', () => {
    expectNamesLimits(lines(review, LIMITS, /\btask folder\b/i)[0]);
  });
});

describe('reading limits in the reviewer instructions', () => {
  it.each(['agents/reviewer.md', 'prompts/reviewer.md'])(
    '%s names the task file, its task folder and the saved texts',
    (file) => {
      expectNamesLimits(lines(readContent(file), LIMITS, /\btask folder\b/i)[0]);
    },
  );
});

const bashBlocks = (text: string) => [...text.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1]!);
const under = (heading: string) => page.split(`\n${heading}\n`)[1]!.split(/\n##+ /)[0]!;
const settingPrompt = (heading: string) => bashBlocks(under(heading)).filter((b) => /^ *PROMPT=/m.test(b));

/** The prompt a reviewer launch of the page passes on, run with a stand-in for the CLI and for the state tool. */
function promptOf(...blocks: string[]) {
  const root = createTempGitRepo();
  const agents = join(root, '.codex/agents');
  mkdirSync(agents, { recursive: true });
  writeFileSync(
    join(agents, 'loopwright-reviewer.toml'),
    "name = 'loopwright-reviewer'\ndeveloper_instructions = '''\nReview.\n'''\n",
  );
  const tool = join(root, 'lw.mjs');
  writeFileSync(tool, `console.log('{"task":"tasks/the-task.md","lockedTests":[]}');\n`);
  const standIn = 'last() { printf %s "${@: -1}" > "$OUT/prompt"; }\nclaude() { last "$@"; }\ncodex() { last "$@"; }';
  const run = spawnSync('bash', ['-c', [standIn, ...blocks].join('\n')], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, HOME: root, ROOT: root, LW: tool, OUT: root },
  });
  expect(run.status, run.stderr).toBe(0);
  return readFileSync(join(root, 'prompt'), 'utf8');
}

describe.skipIf(process.platform === 'win32')('prompts of the headless reviewer examples', () => {
  it.each([
    [
      'Claude Code',
      [
        ...settingPrompt('## Launch a role'),
        ...bashBlocks(under('### reviewer')).filter((b) => !b.includes('save findings')),
      ],
    ],
    [
      'Codex',
      [
        ...settingPrompt('### Prepare a Codex launch'),
        ...bashBlocks(under('### Codex launch per role')).filter((b) => b.includes('LOOPWRIGHT_ROLE=reviewer')),
      ],
    ],
  ])('open with the reading limits and hold no task file path: %s', (_tool, blocks) => {
    const prompt = promptOf(...blocks);
    expect(prompt).toContain('do not save it yourself');
    expect(prompt).not.toContain('the-task.md');
    expect(prompt).not.toContain('Task file: ');
    expect(prompt.split(/\.\s/)[0]).toMatch(LIMITS);
    expectNamesLimits(prompt);
  });
});
