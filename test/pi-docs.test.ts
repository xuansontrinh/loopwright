import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../src/core/config.js';
import { lines, readRepoFile, runCli } from './helpers.js';
import { piSection } from './pi-docs-helpers.js';
import { MODES, piTarget } from './pi-install-helpers.js';

const readme = readRepoFile('README.md');
const installation = readRepoFile('docs/installation.md');
const configuration = readRepoFile('docs/configuration.md');
const enforcement = readRepoFile('docs/enforcement.md');

const PI = /\bpi\b/i;
const WIP = /\bWIP\b|work in progress/i;
const about = (text: string, ...needles: (string | RegExp)[]) => lines(text, PI, ...needles).join('\n');

describe('README', () => {
  const table = readme.split('\n## Support')[1]!.split('\n## ')[0]!;
  const [header = [], , ...rows] = lines(table, /^\|/).map((row) => row.split('|').map((cell) => cell.trim()));
  const column = header.findIndex((cell) => PI.test(cell));

  it('has a pi column in the support table that marks the installed parts as work in progress', () => {
    expect(column).toBeGreaterThan(0);
    for (const feature of ['Skills install', 'Subagents', 'Hook enforcement', 'Global install'])
      expect(rows.find((row) => row[1]!.startsWith(feature))![column], feature).toMatch(WIP);
  });

  it('says how to start the workflow in pi', () => {
    expect(readme).toContain('/skill:loopwright-flow');
  });

  it('names the oldest supported pi version', () => {
    expect(about(readme, '1.11.0')).not.toBe('');
  });

  it('links the extension pi needs to start the helper agents', () => {
    expect(readme).toContain('https://github.com/xuansontrinh/pi-extensions');
  });
});

describe('installation reference', () => {
  it.each(['.pi/agents', '.pi/extensions/loopwright', '~/.pi/agent/agents', '~/.pi/agent/extensions/loopwright'])(
    'lists %s among the written files',
    (path) => {
      expect(installation).toContain(path);
    },
  );
});

describe('enforcement reference', () => {
  it.each(['locked-test guard', 'stop gate', 'context restore'])(
    'names the %s as a protection pi has',
    (protection) => {
      expect(about(enforcement, new RegExp(protection, 'i'))).not.toBe('');
    },
  );

  it('says a repo install protects a session only in the top folder of a trusted project', () => {
    expect(about(enforcement, /\btrust/i)).toMatch(/top folder/i);
  });

  it('says the helpers of a repo install need an approval unless trust is saved', () => {
    expect(about(enforcement, /\btrust/i, /\bapprov/i)).toMatch(/helper|agent/i);
  });
});

describe('helper models in the configuration reference', () => {
  const settings = [...configuration.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => JSON.parse(m[1]!));

  it('shows the shipped pi models in the default config', () => {
    expect(settings.find((json) => 'maxFixRounds' in json).models.pi).toEqual(DEFAULT_CONFIG.models.pi);
  });

  it('explains family names, where they are looked up and what happens without a match', () => {
    const entry = about(configuration, 'models.pi');
    expect(entry).toMatch(/newest/i);
    expect(entry).toMatch(/main session's model/i);
  });

  it('has a setup with Claude helpers to copy', () => {
    const claude = { scout: 'opus', tester: 'opus', implementer: 'opus', reviewer: 'fable' };
    expect(settings.map((json) => json.models?.pi)).toContainEqual(claude);
  });

  it('says that picking a model is not tested on Windows', () => {
    expect(about(configuration, 'Windows')).toMatch(/not tested|untested/i);
  });
});

describe('workflow reference', () => {
  it('says how to start the workflow in pi', () => {
    expect(readRepoFile('docs/workflow.md')).toContain('/skill:loopwright-flow');
  });
});

describe('dogfood checklist', () => {
  const run = piSection(readRepoFile('docs/dogfood-checklist.md'));
  const steps = lines(run, /^- \[ \] /);

  it('has a short run of the workflow in the real pi with a real model', () => {
    expect(run).toMatch(/real model/i);
    expect(run).toContain('/skill:loopwright-flow');
    expect(steps.length).toBeGreaterThan(3);
  });

  it.each([
    ['a helper', /helper|subagent/i],
    ['a numbered question', /numbered/i],
    ['a locked test', /locked test/i],
    ['the stop gate', /stop gate/i],
  ])('has a step about %s', (_name, topic) => {
    expect(steps.some((step) => topic.test(step))).toBe(true);
  });
});

describe('command line', () => {
  it('names pi as work in progress in --help', () => {
    expect(about(runCli(process.cwd(), ['--help']).stdout, WIP)).not.toBe('');
  });

  it.each(MODES)('says after a %s install that pi is work in progress, needs an extension and how to start', (mode) => {
    const summary = about(piTarget(mode).run(['init']), WIP);
    expect(summary).toMatch(/extension/i);
    expect(summary).toContain('/skill:loopwright-flow');
  });

  it('says after a repo install that pi has to trust the project', () => {
    expect(about(piTarget('repo').run(['init']), WIP)).toMatch(/\btrust/i);
  });
});
