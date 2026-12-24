import { describe, expect, it } from 'vitest';
import { readContent, readRepoFile, readSkill } from './helpers.js';

const ROLES = ['scout', 'tester', 'implementer', 'reviewer'] as const;
type Role = (typeof ROLES)[number];

const page = readRepoFile('docs/headless-launch.md').replace(/\\\n\s*/g, ' ');
const readme = readRepoFile('README.md');

const sectionOf = (text: string, heading: RegExp): string => {
  const m = heading.exec(text);
  if (!m) return '';
  const level = m[0].match(/^#+/)![0].length;
  const rest = text.slice(m.index + m[0].length);
  const next = new RegExp(`\\n#{1,${level}} `).exec(rest);
  return next ? rest.slice(0, next.index) : rest;
};

const roleSection = (role: Role) => {
  const rules = sectionOf(page, /^## Rules per role.*$/im);
  return sectionOf(rules, new RegExp(`^### ${role}\\b.*$`, 'im'));
};

const flagSegment = (section: string, flag: string): string =>
  section
    .split(new RegExp(`(?=--(?:allowedTools|disallowedTools)\\b)`))
    .filter((s) => s.startsWith(`--${flag}`))
    // `--pass` belongs to a `context reviewer` rule, not to claude.
    .map((s) => s.replace(/\n```[\s\S]*$/, '').split(/\s(?!--pass\b)--?[a-zA-Z-]*(?=\s|$)/)[0])
    .join('\n');

const allowed = (role: Role) => flagSegment(roleSection(role), 'allowedTools');
const denied = (role: Role) => flagSegment(roleSection(role), 'disallowedTools');

const commandsIn = (text: string, rx: RegExp) => [...text.matchAll(rx)].map((m) => m[1]!);
const stateCommands = (text: string) => commandsIn(text, /node "[^"]*lw\.mjs" (\w[\w-]*)/g);
const stateToolRef = (cmd: string) => new RegExp(`(?:lw\\.mjs|\\$\\w+)"? ${cmd}\\b`);

const ruleCommands = (text: string) => commandsIn(text, /Bash\(node [^\s)]+ (\w[\w-]*)/g);
const quotedRule = (text: string, cmd: string) => new RegExp(`Bash\\(node "[^"]+" ${cmd}\\b`).test(text);
const unquotedRule = (text: string, cmd: string) => new RegExp(`Bash\\(node [^\\s"]+ ${cmd}\\b`).test(text);

const SHARED = ['status', 'check-locks'];
const reviewerAllowList = (): string[] => {
  const line = readContent('prompts/reviewer.md')
    .split('\n')
    .find((l) => l.startsWith('State tool:'))!;
  return commandsIn(line.slice(line.indexOf('Use only')), /`([\w-]+)`/g);
};
const ownCommands = (role: Role): string[] =>
  role === 'reviewer'
    ? // Claude Code refuses `save findings` in a headless session, so the caller runs it.
      reviewerAllowList().filter((cmd) => cmd !== 'save')
    : role === 'scout'
      ? []
      : stateCommands(readContent(`agents/${role}.md`));

const expectAllowedInBothPathForms = (role: Role, commands: string[]) => {
  for (const cmd of commands) {
    expect(quotedRule(allowed(role), cmd), `${role} quoted ${cmd}`).toBe(true);
    expect(unquotedRule(allowed(role), cmd), `${role} unquoted ${cmd}`).toBe(true);
  }
};

describe('headless launch page', () => {
  it('is linked from the README Learn more list', () => {
    expect(sectionOf(readme, /^## Learn more.*$/m)).toContain('docs/headless-launch.md');
  });

  it.each(ROLES)('shows a claude -p launch with JSON output for the %s', (role) => {
    const launch = page.split('\n').filter((l) => l.includes(`claude -p`) && l.includes(`--agent loopwright-${role}`));
    expect(launch.length).toBeGreaterThan(0);
    expect(launch.some((l) => l.includes('--output-format json'))).toBe(true);
  });
});

describe('Claude Code rules per role', () => {
  it.each(ROLES)('the %s has allow rules in a section of its own', (role) => {
    expect(allowed(role)).toMatch(/Bash\(/);
  });

  it.each(ROLES)('allows the %s every shared read command in both path forms', (role) => {
    expectAllowedInBothPathForms(role, SHARED);
  });

  it.each(['tester', 'implementer', 'reviewer'] as const)(
    'allows the %s each state command its instructions run, in both path forms',
    (role) => {
      const needed = [...new Set(ownCommands(role))];
      expect(needed.length).toBeGreaterThan(0);
      expectAllowedInBothPathForms(role, needed);
    },
  );

  it.each(ROLES)('allows the %s no state command beyond its own and the shared ones', (role) => {
    const own = ownCommands(role);
    const extra = ruleCommands(allowed(role)).filter((c) => ![...own, ...SHARED, 'dir'].includes(c));
    expect(extra).toEqual([]);
  });

  it.each(['implementer', 'reviewer'] as const)('never allows the %s lock, unlock, stage or reopen', (role) => {
    const cmds = ruleCommands(allowed(role));
    for (const cmd of ['lock', 'unlock', 'stage', 'reopen']) expect(cmds).not.toContain(cmd);
  });

  it('denies the implementer Edit on one absolute path per locked test read from status', () => {
    const section = roleSection('implementer');
    expect(denied('implementer')).toMatch(/Edit\(\/\/[^)]+\)/);
    expect(section).toContain('lockedTests');
    expect(section).toMatch(stateToolRef('status'));
  });

  it('denies the reviewer every file edit tool', () => {
    for (const tool of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit']) {
      expect(denied('reviewer')).toMatch(new RegExp(`\\b${tool}\\b`));
    }
  });
});

describe('launch checks on the page', () => {
  const preflight = sectionOf(page, /^#{2,4} .*preflight.*$/im);

  it('shows a read-only preflight that runs dir, status and check-locks', () => {
    for (const cmd of ['dir', 'status', 'check-locks']) {
      expect(preflight, cmd).toMatch(stateToolRef(cmd));
    }
  });

  it('shows reading permission_denials from the JSON output', () => {
    expect(page).toContain('permission_denials');
  });

  it('says one command per line, no trailing punctuation, with check-locks . as the example', () => {
    expect(page).toMatch(/one command per line/i);
    expect(page).toMatch(/trailing punctuation/i);
    expect(page).toMatch(/check-locks \./);
  });

  it('never sets LOOPWRIGHT_HOOKS=off in a code block', () => {
    const blocks = [...page.matchAll(/```[\s\S]*?```/g)].map((m) => m[0]);
    expect(blocks.length).toBeGreaterThan(0);
    expect(blocks.join('\n')).not.toContain('LOOPWRIGHT_HOOKS=off');
  });
});

describe('results a headless role cannot save itself', () => {
  it('has the caller save the reviewer verdict after a Claude Code and a Codex launch', () => {
    expect(roleSection('reviewer')).toMatch(/structured_output[^\n]*save findings/);
    expect(page).toContain('save findings < "$OUT/report.txt"');
  });

  it('has the cross-agent review command save its own verdict', () => {
    expect(readSkill('review')).toMatch(
      /LOOPWRIGHT_ROLE=reviewer claude -p [^\n]*structured_output[^\n]*save findings/,
    );
  });
});
