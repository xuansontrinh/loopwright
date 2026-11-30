import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runLw } from './helpers.js';
import { SETTING_ICONS, STALE_PROGRESS, layoutTask, startedTask, withoutProgress } from './task-file-fixtures.js';

/** Section lines with their icons right: the tool leaves a file like this alone. */
const RIGHT_BODY = `## 🎯 Goal

Ship the widget.

## ⚖️ Decisions

- D1 🙋 [asked] pick a — rejected: b, because c
- D2 ☑️ [batch-confirmed] keep it
- D3 ✏️ [overridden] user's version (was: mine)

## 🔎 Assumptions

- A1 ☑️ [confirmed] the runner exists — package.json

## 🧪 Acceptance criteria

- AC1 it works

## 🧩 Slices

- S1 ⬜ [todo] first — AC1
- S2 🧪 [tested] second — AC1
- S3 ✅ [passed] third — AC1

## 🔁 Review log

- R1: fail — 1 blocking
  - U1 src/a.ts:3: fix — because

## ❓ Open questions

- Is it fast enough? — the user

## 🌱 Root cause

## 📎 Evidence
`;

/** The same lines with icons missing or wrong. */
const WRONG_BODY = `## Goal

Ship the widget.

## 🔎 Decisions

- D1 [asked] pick a — rejected: b, because c
- D2 🙋 [batch-confirmed] keep it
- D3 [overridden] user's version (was: mine)

## Assumptions

- A1 [confirmed] the runner exists — package.json

## 🎯 Acceptance criteria

- AC1 it works

## Slices

- S1 [todo] first — AC1
- S2 ✅ [tested] second — AC1
- S3 [passed] third — AC1

## Review log

- R1: fail — 1 blocking
  - U1 src/a.ts:3: fix — because

## Open questions

- Is it fast enough? — the user

## Root cause

## Evidence
`;

const SETTINGS: Record<string, string> = {
  kind: 'feature',
  tier: 'standard',
  profile: 'thorough',
  'two-pass': 'off',
  'fix-round cap': '3',
  checks: '`npm test`',
  'base commit': 'abc123',
  'found while': 'tasks/other.md',
  blocks: 'tasks/other.md',
};
const KEYS = Object.keys(SETTINGS);

/** Settings lines in a yaml fence as the tool should leave them, and as an agent might have written them. */
function settingsFence(iconFor: (key: string) => string): string {
  const lines = [
    ...KEYS.map((k) => `${iconFor(k)}${k}: ${SETTINGS[k]}`),
    `${iconFor('status')}status: active`,
    `${iconFor('stage')}stage: plan`,
    `${iconFor('plan')}plan: confirmed`,
    'custom key: stays',
    '🎲 other key: stays',
  ];
  return `\`\`\`yaml\n${lines.join('\n')}\n\`\`\``;
}

const right = (k: string) => `${SETTING_ICONS[k]} `;
const wrong = (k: string) => (['kind', 'status', 'blocks'].includes(k) ? '🎲 ' : '');

const file = (fence: string, body: string) => `# Title\n\n${STALE_PROGRESS}\n\n${fence}\n\n${body}`;

const RIGHT = file(settingsFence(right), RIGHT_BODY);
const WRONG = file(
  settingsFence(wrong),
  WRONG_BODY + '\n## Misc\n\n- a plain line under an unknown heading\n\n## 🎲 Weird\n',
);
const EXPECTED_WRONG = RIGHT + '\n## Misc\n\n- a plain line under an unknown heading\n\n## 🎲 Weird\n';

const commands: Record<string, { args: string[]; stage: string }> = {
  stage: { args: ['stage', 'test'], stage: 'test' },
  'await-user': { args: ['await-user', 'a question'], stage: 'plan' },
  verdict: { args: ['verdict', 'pass', '--round', '1'], stage: 'plan' },
};

describe.each(Object.entries(commands))('icon repair on %s', (_, { args, stage }) => {
  const settle = (text: string) => text.replace('📍 stage: plan', `📍 stage: ${stage}`);

  it('leaves a file whose icons are all right byte for byte', () => {
    const { repo, file: path } = startedTask(RIGHT);
    expect(runLw(repo, args).code).toBe(0);
    expect(withoutProgress(readFileSync(path, 'utf8'))).toBe(withoutProgress(settle(RIGHT)));
  });

  it('adds missing icons and fixes wrong ones on settings lines, known headings and tagged lines', () => {
    const { repo, file: path } = startedTask(WRONG);
    expect(runLw(repo, args).code).toBe(0);
    expect(withoutProgress(readFileSync(path, 'utf8'))).toBe(withoutProgress(settle(EXPECTED_WRONG)));
  });
});

describe('icon repair on a file without the fenced settings block', () => {
  it('adds no icon to settings, headings or tagged lines', () => {
    const plain = layoutTask({ plainSettings: true, progress: null, body: WRONG_BODY });
    const { repo, file: path } = startedTask(plain);
    expect(runLw(repo, ['stage', 'test']).code).toBe(0);
    expect(withoutProgress(readFileSync(path, 'utf8'))).toBe(
      withoutProgress(plain).replace('stage: plan', 'stage: test'),
    );
  });
});
