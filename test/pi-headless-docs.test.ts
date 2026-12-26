import { describe, expect, it } from 'vitest';
import { readRepoFile } from './helpers.js';
import { piSection } from './pi-docs-helpers.js';
import { GUARDED_ROLES, ROLES } from './pi-install-helpers.js';

const section = piSection(readRepoFile('docs/headless-launch.md').replace(/\\\n\s*/g, ' '));
const blocks = [...section.matchAll(/```[^\n]*\n([\s\S]*?)```/g)].map((m) => m[1]!);

// https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/cli.md (--print, --mode, --extension)
const HEADLESS = /^(?:.*\s)?pi\s(?:.*\s)?(?:-p|--print|--mode[ =]json)\s.*$/m;

/** The one pi command that starts `role`, and all code of the section before and after it. */
function launchOf(role: string) {
  const own = blocks.filter((block) => HEADLESS.test(block) && new RegExp(`\\b${role}\\b`).test(block));
  expect(own, `code blocks that start the ${role}`).toHaveLength(1);
  const [command] = HEADLESS.exec(own[0]!)!;
  const [before, after] = own[0]!.split(command) as [string, string];
  const at = blocks.indexOf(own[0]!);
  return {
    command,
    before: [...blocks.slice(0, at), before].join('\n'),
    after: [after, ...blocks.slice(at + 1)].join('\n'),
  };
}

describe('pi launches on the headless launch page', () => {
  it('sit in a section marked WIP that names the pi version they were run on', () => {
    expect(section).toMatch(/\bpi (version )?1\.\d+\.\d+/i);
  });

  it.each(ROLES)('show one launch of the %s with stdin closed', (role) => {
    expect(launchOf(role).command).toMatch(/<\s*\/dev\/null/);
  });

  it.each(GUARDED_ROLES)("load the %s's protection explicitly", (role) => {
    expect(launchOf(role).command).toMatch(new RegExp(`\\s(-e|--extension)[ =]"?[^"\\n]*\\b${role}\\.js`));
  });
});

describe('checks around a pi launch', () => {
  it('are explained by pi not being able to limit a helper to certain shell commands', () => {
    const sentences = section.split(/(?<=\.)\s+/).filter((s) => /\b(cannot|can't)\b/i.test(s));
    expect(sentences.some((s) => /\bpi\b/i.test(s) && /commands?\b/i.test(s))).toBe(true);
  });

  it.each(ROLES)(
    'check the locked tests before and after the %s runs, and stop the script when one changed',
    (role) => {
      const { before, after } = launchOf(role);
      expect(before).toMatch(/\bcheck-locks\b/);
      expect(after).toMatch(/\bcheck-locks\s*\|\|\s*exit 1\b/);
    },
  );

  it.each(['scout', 'reviewer'])(
    'compare the working tree before and after the %s, which must change nothing',
    (role) => {
      const { before, after } = launchOf(role);
      for (const command of [/\bgit status\b/, /\bfingerprint\b/]) {
        expect(before).toMatch(command);
        expect(after).toMatch(command);
      }
    },
  );
});
