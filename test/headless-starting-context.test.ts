import { describe, expect, it } from 'vitest';
import { lines, readContent, readRepoFile, readSkill } from './helpers.js';

const page = readRepoFile('docs/headless-launch.md');
const launch = (role: string) => page.split(`\n### ${role}\n`)[1]!.split(/\n##+ /)[0]!;

/** The docs page and the skill write the state tool's path differently; both become LW. */
const rulesOf = (text: string) =>
  [
    ...text
      .replaceAll(`"'$LW'"`, '"LW"')
      .replaceAll('$LW', 'LW')
      .replaceAll('{{LW_HOME}}/hooks/lw.mjs', 'LW')
      .matchAll(/Bash\((node "?LW"? [^)]*)\)/g),
  ].map((m) => m[1]!);

// https://code.claude.com/docs/en/permissions (a `:*` or ` *` ending allows the command followed by anything)
const allows = (rules: string[], command: string) =>
  rules.some((rule) => {
    const prefix = /^(.*?)(?::\*| \*)$/.exec(rule)?.[1];
    return prefix === undefined ? command === rule : command === prefix || command.startsWith(`${prefix} `);
  });

const OTHERS_TEXTS = [
  'saved report',
  'saved findings',
  'saved note',
  'context main',
  'context implementer',
  'context reviewer --pass second',
];

const REVIEWER_NEEDS = ['context reviewer --pass blind', 'context reviewer --pass change', 'show R1 U1'];

const LAUNCHES: [string, string, string[], string[]][] = [
  ['tester', launch('tester'), ['context tester', 'show D1 AC2'], OTHERS_TEXTS],
  ['implementer', launch('implementer'), ['context implementer', 'show D1 W2', "save report <<'LW_TEXT'"], []],
  ['reviewer', launch('reviewer'), REVIEWER_NEEDS, OTHERS_TEXTS],
  [
    'cross-agent reviewer',
    lines(readSkill('review'), 'LOOPWRIGHT_ROLE=reviewer claude -p --model').join('\n'),
    REVIEWER_NEEDS,
    OTHERS_TEXTS,
  ],
];

const forms = (command: string) => [`node "LW" ${command}`, `node LW ${command}`];

describe('headless command rules for the starting context', () => {
  it.each(LAUNCHES)(
    "the %s may run what its role needs and nothing that prints another role's texts",
    (_role, text, needed, forbidden) => {
      const rules = rulesOf(text);
      for (const full of needed.flatMap(forms)) expect(allows(rules, full), full).toBe(true);
      for (const full of forbidden.flatMap(forms)) expect(allows(rules, full), full).toBe(false);
    },
  );

  it.each(LAUNCHES.filter(([role]) => role.endsWith('reviewer')))(
    'the %s may not save findings, which its caller does',
    (_role, text) => {
      const rules = rulesOf(text);
      for (const full of ['save findings', "save findings <<'LW_TEXT'"].flatMap(forms)) {
        expect(allows(rules, full), full).toBe(false);
      }
    },
  );
});

describe('a reviewer whose output is held to the verdict schema and that has no starting context', () => {
  it('names the failed command in a finding, which Review does not count as a verdict', () => {
    const [rule] = lines(readContent('prompts/reviewer.md'), 'could not load your starting context', 'schema');
    expect(rule).toMatch(/`pass` false with one blocking finding: `location` is the command/);
    const [step] = lines(readSkill('review'), 'could not load its starting context');
    expect(step).toMatch(/only blocking finding[^;]*`location`[^;]*no verdict[^;]*out of the merge/);
  });
});

describe('a cross-agent reviewer that has no starting context', () => {
  it('is skipped, and the user is told the reason', () => {
    const [rule] = lines(readSkill('review'), 'unparseable output', 'missing starting context');
    expect(rule).toMatch(/missing starting context[^.]*→ skip and note it, and tell the user the reason\./);
  });
});
