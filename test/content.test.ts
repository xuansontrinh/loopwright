import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { listContent, renderTemplate } from '../src/core/content.js';
import { parseAgentSource } from '../src/generate/agents.js';
import { lines, readContent, readRepoFile, readSkill } from './helpers.js';

const ROLES = ['scout', 'tester', 'implementer', 'reviewer'];
const agent = (role: string) => parseAgentSource(role, readContent(`agents/${role}.md`));

const SKILLS = ['flow', 'plan', 'fix', 'park', 'explore', 'test', 'build', 'review', 'done'];
function skillMeta(name: string): { name?: string; description?: string; body: string } {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(readSkill(name));
  if (!m) throw new Error(`${name}: missing frontmatter`);
  const fm: Record<string, string> = {};
  for (const line of m[1]!.split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) fm[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return { name: fm.name, description: fm.description, body: m[2]! };
}

describe('content', () => {
  it('no TODO-BODY remains in agents, prompts or schemas', () => {
    for (const sub of ['agents', 'prompts', 'schemas']) {
      for (const f of listContent(sub)) expect(readContent(`${sub}/${f}`), `${sub}/${f}`).not.toContain('TODO-BODY');
    }
  });

  it('every agent parses with a body and a safe unquoted description', () => {
    for (const role of ROLES) {
      const a = agent(role);
      expect(a.name).toBe(`loopwright-${role}`);
      expect(a.body.length).toBeGreaterThan(200);
      expect(a.description).not.toContain(': ');
      expect(a.description).not.toMatch(/^[#'"]/);
    }
  });

  it('reviewer prompt carries the review procedure', () => {
    const p = readContent('prompts/reviewer.md');
    for (const s of [
      'Blocking',
      'Undecided',
      'proof',
      'check-locks',
      "Don't report anything",
      'lockedAfterBuild',
      'forcedRestartAfterBuild',
      'task state was force-restarted after Build began; user must confirm locked tests',
      'schemas/verdict.json',
      '`droppedCount` is a non-negative integer',
    ]) {
      expect(p, s).toContain(s);
    }
  });

  it('reviewer agent follows the shared prompt and never edits', () => {
    const b = agent('reviewer').body;
    expect(b).toContain('{{LW_HOME}}/prompts/reviewer.md');
    expect(b).toContain('Do not modify any file');
  });

  it('scout states it is read-only', () => {
    expect(agent('scout').body).toContain('Do not modify any file');
  });

  it('shared standards file contains the comment rule verbatim', () => {
    expect(readContent('prompts/standards.md')).toContain(
      'Comments explain why, briefly. State each rationale in exactly one place. Never restate what the code does.',
    );
  });

  it('tester references lw.mjs lock', () => {
    expect(agent('tester').body).toContain('node "{{LW_HOME}}/hooks/lw.mjs" lock');
  });

  it('tester treats an absent named module as the expected failure', () => {
    const b = agent('tester').body;
    expect(b).toContain('"Module not found" or a missing export at that path is the expected failure');
    expect(b).toContain(
      'If the task file names no module path or interface for an AC, stop and report it under Needs.',
    );
  });

  it('verdict schema is valid JSON with required keys', () => {
    const s = JSON.parse(readContent('schemas/verdict.json'));
    expect(s).not.toHaveProperty('$schema');
    expect(s.type).toBe('object');
    expect(s.required.sort()).toEqual([
      'approach',
      'blockedChecks',
      'blocking',
      'droppedCount',
      'minor',
      'pass',
      'siblings',
      'undecided',
    ]);
    expect(s.additionalProperties).toBe(false);
    expect(s.properties.droppedCount).toEqual({ type: 'integer' });
    const f = s.$defs.Finding;
    expect(f.required.sort()).toEqual(['confidence', 'expectation', 'impact', 'location', 'proof', 'scenario']);
    expect(f.additionalProperties).toBe(false);
    expect(f.properties.impact).toEqual({ type: 'string', enum: ['high'] });
    expect(f.properties.confidence.enum).toEqual(['high', 'mid', 'low']);
    expect(s.properties.blocking.items.$ref).toBe('#/$defs/Finding');
  });

  describe('skills', () => {
    it('every skill exists and no TODO-BODY remains in content/skills', () => {
      expect(listContent('skills')).toEqual([...SKILLS].sort().map((n) => `loopwright-${n}/SKILL.md`));
      for (const f of listContent('skills')) expect(readContent(`skills/${f}`), f).not.toContain('TODO-BODY');
    });

    it('every skill name matches folder and is spec-valid', () => {
      for (const n of SKILLS) {
        const { name } = skillMeta(n);
        expect(name).toBe(`loopwright-${n}`);
        expect(name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
        expect(name!.length).toBeLessThanOrEqual(64);
      }
    });

    it('every skill has a safe description and a real body', () => {
      for (const n of SKILLS) {
        const { description, body } = skillMeta(n);
        expect(description, n).toBeTruthy();
        expect(description!.length, n).toBeGreaterThan(40);
        expect(description, n).not.toContain(': ');
        expect(description, n).not.toMatch(/^[#'"]/);
        expect(description, n).not.toMatch(/TODO/);
        expect(body.length, n).toBeGreaterThan(500);
      }
    });

    it('no unknown placeholders', () => {
      for (const n of SKILLS)
        expect(() => renderTemplate(readSkill(n), { LW_HOME: '.agents/loopwright' }), n).not.toThrow();
    });

    it('every skill runs lw.mjs from the worktree root and tells agents to spawn subagents', () => {
      for (const n of SKILLS) {
        const b = readSkill(n);
        expect(b, n).toContain('node "{{LW_HOME}}/hooks/lw.mjs"');
        expect(b, n).toContain('cd -P "./$(git rev-parse --show-cdup)"');
        expect(b, n).toContain('spawn the');
      }
    });

    it('dir → null inside git is not an error: lw.mjs start creates .loopwright/', () => {
      for (const n of SKILLS) {
        const setup = readSkill(n).split('## Setup')[1]!.split('\n## ')[0]!;
        expect(setup, n).toContain('`null` inside a git repo');
        expect(setup, n).toContain('creates `.loopwright/`');
        expect(setup, n).toContain('Not a git repo → tell the user loopwright must run inside a git repo');
        expect(setup, n).not.toMatch(/`null` → tell the user to run `npx loopwright init`/);
      }
    });

    it('subagent-dispatching skills name their role with the spawn phrase', () => {
      const roles: Record<string, string> = {
        plan: 'scout',
        test: 'tester',
        build: 'implementer',
        review: 'reviewer',
      };
      for (const [n, role] of Object.entries(roles)) {
        expect(readSkill(n), n).toContain(`spawn the \`loopwright-${role}\` subagent and wait for its result`);
      }
    });

    const phrases: Record<string, string[]> = {
      flow: [
        'rebuild state',
        'loopwright/hooks/',
        'lw.mjs" status',
        '--base',
        ...SKILLS.filter((s) => s !== 'flow').map((s) => `loopwright-${s}`),
      ],
      plan: [
        'Assumption ledger',
        '-2',
        'high-impact',
        'low-impact',
        'loopwright-scout',
        'small',
        'standard',
        'large',
        'two-pass',
        'maxFixRounds',
        'AskUserQuestion',
        '/plan',
        'asked',
        'batch-confirmed',
        'overridden',
        'lw.mjs" start',
        'lw.mjs" dir',
        'creates `.loopwright/`',
        '## Goal',
        'plan: draft',
        'plan: confirmed',
        '--force',
      ],
      test: ['lw.mjs" stage test', 'lw.mjs" brief tester', 'lockedTests', 'plan: confirmed'],
      build: [
        'lw.mjs" stage build',
        'task file path',
        'chat history',
        'slice',
        'plan: confirmed',
        'lw.mjs" await-user',
        'lw.mjs" resume',
        'AskUserQuestion',
      ],
      review: [
        'lw.mjs" stage review',
        'Blocking',
        'Undecided',
        'crossAgentReview',
        'crossAgentReviewer',
        'verdict pass',
        'verdict fail',
        '{{LW_HOME}}/prompts/reviewer.md',
        '{{LW_HOME}}/schemas/verdict.json',
        'structured_output',
        'lw.mjs" codex-review',
        'LOOPWRIGHT_ROLE=reviewer claude -p',
        '--effort',
        '--json-schema',
        'implementer report',
        'Review log',
        'whole-branch',
        'lw.mjs" await-user',
        'lw.mjs" resume',
        'Second pass.',
        '--allowedTools',
        '--disallowedTools',
        ' -- "$PROMPT"',
        'sandbox',
      ],
      done: ['AGENTS.md', 'docs/agents', '@AGENTS.md', 'set status done', 'lw.mjs" done', 'rejected'],
    };
    it('cross-agent claude allowlist permits only read-only lw.mjs subcommands, quoted and unquoted', () => {
      const b = readSkill('review');
      for (const sub of ['status', 'check-locks', 'fingerprint']) {
        expect(b).toContain(`Bash(node "{{LW_HOME}}/hooks/lw.mjs" ${sub})`);
        expect(b).toContain(`Bash(node {{LW_HOME}}/hooks/lw.mjs ${sub})`);
      }
      expect(b).not.toContain('lw.mjs:*');
      expect(readContent('prompts/reviewer.md')).toContain('Use only `status`, `check-locks`, `fingerprint`');
    });

    it('review second pass is not labelled blind and the slice-lock workaround is gone', () => {
      const b = readSkill('review');
      const second = b.split('\n').find((l) => l.includes('**Second pass**'))!;
      expect(second).toContain('Second pass.');
      expect(second).not.toContain('Blind pass');
      expect(b).not.toContain("later slice's Test stage");
    });

    it('review skips both extra passes from an answer that picked a minor finding until the next passing round', () => {
      const [rule] = lines(readSkill('review'), '**Picked minor findings.**');
      expect(rule).toMatch(
        /at least one picked finding and no `pass` round after the answer → [^.]*change review and in the full review after/,
      );
      expect(rule).toMatch(/whatever the settings, skip steps 3 and 4/);
      expect(rule).toMatch(/After the next `pass` round, or when the user picked none, the steps run as usual/);
      expect(lines(readSkill('review'), /^3\. \*\*Second pass/)).toHaveLength(1);
      expect(lines(readSkill('review'), /^4\. \*\*Cross-agent pass/)).toHaveLength(1);
    });

    it('review gives the reviewer every picked minor finding word for word, as recorded with the answer', () => {
      const review = readSkill('review');
      const [rule] = lines(review, '**Picked minor findings.**');
      expect(rule).toMatch(
        /for the subagent and for Codex, with "Picked minor findings:" and every finding[^.]*word for word/,
      );
      expect(lines(review, 'add minor-answer`', /one line per picked finding[^.]*word for word/)).toHaveLength(1);
      expect(
        lines(review, 'The prompt is the same text the subagent would get', 'the picked minor findings'),
      ).toHaveLength(1);
    });

    it('review makes new minor findings follow-ups when it logs any round after the answer', () => {
      const [log] = lines(readSkill('review'), 'lw.mjs" add round', 'lw.mjs" add minor');
      expect(log).toMatch(/Once the user answered the minor findings[^\n]*add followup[^\n]*failed or passed/);
    });

    for (const [n, list] of Object.entries(phrases)) {
      it(`loopwright-${n} carries its required phrases`, () => {
        const b = readSkill(n);
        for (const s of list) expect(b, `${n}: ${s}`).toContain(s);
      });
    }
  });
});

describe('cross-agent rename', () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : [join(dir, n)]));

  it('review skill uses the cross-agent names and heading', () => {
    const b = readSkill('review');
    expect(b).toContain('**Cross-agent pass**');
    expect(b).toContain('`models.crossAgentReviewer`');
  });

  it('docs use the new keys and README the support-table label', () => {
    const r = readRepoFile('README.md') + readRepoFile('docs/configuration.md');
    expect(r).toContain('"crossAgentReview": "codex"');
    expect(r).toContain('"crossAgentReviewer"');
    expect(r).toContain('Cross-agent review');
  });

  it('no cross-model wording remains', () => {
    const targets = [
      ...files(root + 'src'),
      ...files(root + 'content'),
      root + 'README.md',
      root + 'CLAUDE.md',
      ...readdirSync(root + 'docs')
        .filter((n) => n.endsWith('.md'))
        .map((n) => root + 'docs/' + n),
    ];
    for (const f of targets) expect(readRepoFile(relative(root, f)), f).not.toMatch(/cross[-_ ]?model/i);
  });
});

it('plan skill says never to type an order number into the text of an entry', () => {
  const [layout, ...more] = lines(readSkill('plan'), 'The state tool writes this layout');
  expect(more).toEqual([]);
  expect(layout).toMatch(/never type an order number[^.:;]* into an entry's text/);
});

describe('plan skill resolves flag quoting', () => {
  it('tells the agent to write an apostrophe in the question as the shell escape', () => {
    expect(readSkill('plan')).toContain("each apostrophe in it written as `'\\''`");
  });
});

describe('effort profiles content', () => {
  it('plan skill proposes a profile and writes the profile header', () => {
    const b = readSkill('plan');
    expect(b).toMatch(/profile:/);
    for (const n of ['lean', 'balanced', 'thorough', 'deep']) expect(b).toContain(n);
  });
  it('plan scout spawn passes effort from lw.mjs effort scout with fallback', () => {
    const b = readSkill('plan');
    expect(b).toMatch(/lw\.mjs"? effort scout/);
    expect(b).toMatch(/fall ?back|falls back|reject/i);
  });
  it.each([
    ['test', 'tester'],
    ['build', 'implementer'],
    ['review', 'reviewer'],
  ])('loopwright-%s spawn passes effort from lw.mjs brief %s with fallback', (s, role) => {
    const b = readSkill(s);
    expect(b).toContain(`lw.mjs" brief ${role}`);
    expect(b).toMatch(/fall ?back|falls back|reject/i);
  });
  it('README documents profiles and the subagent-only caveat', () => {
    const r = readRepoFile('README.md') + readRepoFile('docs/configuration.md');
    expect(r).toContain('--profile');
    for (const n of ['lean', 'balanced', 'thorough', 'deep']) expect(r).toContain(n);
    expect(r).toMatch(/subagent/i);
    expect(r).toMatch(/main[- ]thread/i);
  });
  it('README says there is no profile config key and config.json stays free of it', () => {
    const r = readRepoFile('README.md') + readRepoFile('docs/configuration.md');
    expect(r).not.toMatch(/^- `profile`:/m);
    expect(r).toMatch(
      /no `profile` (config )?key|`profile` is not a config|no profile (config )?key|config\.json[^.\n]*(never|not|free of)[^.\n]*profile/i,
    );
  });
});

describe('task ids stay out of shipped work', () => {
  const RULE = 'Never write task ids (AC, D, S shorthands) into tests, code, comments, commit messages or PR drafts.';
  const files: Record<string, () => string> = {
    'agents/tester.md': () => readContent('agents/tester.md'),
    'agents/implementer.md': () => readContent('agents/implementer.md'),
    'prompts/reviewer.md': () => readContent('prompts/reviewer.md'),
    'skills/loopwright-test': () => readSkill('test'),
    'skills/loopwright-build': () => readSkill('build'),
    'skills/loopwright-done': () => readSkill('done'),
  };

  for (const [name, get] of Object.entries(files)) {
    it(`${name} states the no-task-ids rule`, () => {
      expect(get()).toContain(RULE);
    });
  }

  it('tester names tests by behavior and no longer asks for an id in test names', () => {
    const b = agent('tester').body;
    expect(b).toContain('Name each test by the behavior it checks');
    expect(b).not.toContain('so the AC id is visible');
    expect(b).not.toMatch(/`AC\d+: /);
  });
});

describe('workflow guards content', () => {
  const flat = (s: string) => s.replace(/\s+/g, ' ');
  const has = (text: string, phrases: string[]) => {
    for (const p of phrases) expect(flat(text), p).toContain(p);
  };

  it('plan setup checks upstream without prompting for credentials', () => {
    has(readSkill('plan'), ['GIT_TERMINAL_PROMPT=0 git fetch --quiet', 'HEAD..@{u}', 'origin/HEAD', 'sibling repo']);
  });

  it('plan asks high-impact questions in plain language', () => {
    has(readSkill('plan'), ['reader who does not know the code']);
  });

  it('build setup checks upstream and skips it on a fix round', () => {
    has(readSkill('build'), [
      'GIT_TERMINAL_PROMPT=0 git fetch --quiet',
      'HEAD..@{u}',
      'origin/HEAD',
      'await-user "upstream changed"',
      'Skip this check on a fix round',
    ]);
  });

  it('build tells the user the work items the implementer changed, without stopping', () => {
    has(readSkill('build'), [
      'Work items part not "none"',
      'which work items it added, split, reworded or moved',
      'no stop and no question',
    ]);
  });

  it('tester runs a format check before locking and accepts missing-module lint errors', () => {
    has(agent('tester').body, ['format check', 'lint errors that come only from the missing module']);
  });

  it('reviewer routes failing checks by whether the file is locked', () => {
    has(readContent('prompts/reviewer.md'), [
      'on a changed file that is not locked is Blocking',
      'on a locked test file is Undecided',
    ]);
  });

  it('implementer guards line endings', () => {
    has(agent('implementer').body, ['git ls-files --eol', 'unchanged by your edit', 'never `w/mixed`']);
  });

  it('workflow doc lists new upstream commits as a stop', () => {
    const doc = readRepoFile('docs/workflow.md');
    const m = /## Where loopwright stops and waits for you\n([\s\S]*?)(\n## |$)/.exec(doc);
    expect(m).not.toBeNull();
    expect(m![1]).toContain('New upstream commits');
  });
});
