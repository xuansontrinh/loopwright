import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readContent, readSkill } from './helpers.js';
import { itemsOf } from './skill-text.js';

const PI_RULES = '{{LW_HOME}}/prompts/pi-sessions.md';
const PI = /\bpi\b/;
const SKILLS = readdirSync(resolve(__dirname, '../content/skills')).map((name) => name.replace('loopwright-', ''));
const TOOL_BULLET = /^\s*- (?:on )?(?:Claude Code|Codex|Junie|pi)\b/;

/** The lines of a skill; neighboring bullets that each start with a tool are one step. */
function stepsOf(skill: string): string[] {
  const steps: string[] = [];
  for (const line of readSkill(skill).split('\n')) {
    const last = steps.at(-1);
    if (last && TOOL_BULLET.test(line) && TOOL_BULLET.test(last)) steps[steps.length - 1] = `${last}\n${line}`;
    else steps.push(line);
  }
  return steps;
}

const TOOL_STEPS: [what: string, step: RegExp][] = [
  ['starts a helper with an effort', /on Claude Code (?:pass|with) `effort`/i],
  ['starts several helpers at once', /subagent.*in parallel/],
  ['asks the user a question', /AskUserQuestion/],
  ['offers or starts a fresh session', /`\/clear`/],
  ['prints a start command', /Start command, by tool/],
  ['mentions a skill to run', /\$loopwright-/],
  ['treats Codex and Junie alike', /Codex and Junie/],
];

describe('skill steps that depend on the tool', () => {
  it.each(TOOL_STEPS)('each step that %s covers pi', (_what, pattern) => {
    const steps = SKILLS.flatMap((skill) =>
      stepsOf(skill)
        .filter((step) => pattern.test(step))
        .map((step) => ({ step: `${skill}: ${step.trim().slice(0, 80)}`, pi: PI.test(step) })),
    );
    expect(steps).not.toEqual([]);
    expect(steps.filter(({ pi }) => !pi)).toEqual([]);
  });

  const dependent = SKILLS.filter((skill) =>
    stepsOf(skill).some((step) => TOOL_STEPS.some(([, pattern]) => pattern.test(step))),
  );

  it.each(dependent)(
    'the %s skill sends only a pi session to the pi rules and names no tool of an extension',
    (name) => {
      const skill = readSkill(name);
      const pointers = skill.split('\n').filter((line) => line.includes(PI_RULES));
      expect(pointers).not.toEqual([]);
      for (const line of pointers) expect(line.replaceAll(PI_RULES, '')).toMatch(PI);
      expect(skill).not.toMatch(/`subagent`|thinkingLevel|subagents:capabilities|agentExtensions/);
    },
  );
});

// pi's commands: https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/slash-commands.md (/new, /skill:name)
describe('the pi rules', () => {
  it.each<[string, RegExp[]]>([
    [
      'start the named helper with whatever tool the session has and wait for its result',
      [
        /loopwright-<role>/,
        /\b(whatever|whichever|any|own) tool\b|\btool (that )?(the|this|your) session has\b/i,
        /\bwait\b/i,
      ],
    ],
    ['start several helpers at once', [/\bat once\b|\bin parallel\b/i, /\bhelpers\b/i]],
    ['take the model from the state tool', [/hooks\/lw\.mjs" model <role> --tool pi/]],
    [
      "leave the model out when the state tool names none, for the main session's model",
      [/\bno model\b|\bnames none\b/i, /\bmain session's model\b/i],
    ],
    ['pass model and effort only when the tool takes them', [/\bmodel\b/, /\beffort\b/, /\btool (takes|accepts)\b/i]],
    ['ask questions as numbered plain text and end the turn', [/\bnumbered\b/i, /\bend (the|your) turn\b/i]],
    ['open a fresh session with /new and run the flow', [/`\/new`/, /\/skill:loopwright-flow\b/]],
    ['print a start command for another worktree', [/cd <path> && pi ["']\/skill:loopwright-flow["']/]],
    ['write a skill to run as /skill:', [/\/skill:loopwright-<\w+>/]],
  ])('%s', (_rule, patterns) => {
    const items = itemsOf(readContent('prompts/pi-sessions.md'));
    expect(items.filter((item) => patterns.every((pattern) => pattern.test(item)))).not.toEqual([]);
  });
});
