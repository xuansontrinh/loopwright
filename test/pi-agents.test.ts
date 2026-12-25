import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { PROFILES } from '../src/core/profiles.js';
import { parseAgentSource, renderPiAgent } from '../src/generate/agents.js';
import { readContent } from './helpers.js';
import { GUARDED_ROLES, MODES, piFields, piTarget, piTools, ROLES } from './pi-install-helpers.js';

// https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/tools/index.ts (ToolName)
const PI_TOOLS = ['read', 'bash', 'powershell', 'edit', 'write', 'grep', 'find', 'ls'];
// https://github.com/xuansontrinh/pi-extensions/blob/main/subagents/README.md (Define agents)
const PI_FIELDS = ['name', 'description', 'model', 'thinkingLevel', 'tools', 'extensions'];

const source = (role: string) => parseAgentSource(role, readContent(`agents/${role}.md`));

describe('renderPiAgent', () => {
  it.each(ROLES)('gives the %s its name, description and instructions, and only fields pi agents have', (role) => {
    const src = source(role);
    const md = renderPiAgent(src, 'openai/gpt-6.3-astra', 'high');
    const fields = piFields(md);
    expect(fields).toMatchObject({ name: `loopwright-${role}`, description: src.description });
    for (const field of Object.keys(fields)) expect(PI_FIELDS).toContain(field);
    expect(md).toContain(`You are the loopwright ${role}`);
  });

  it.each([
    ['scout', ['read', 'grep', 'find', 'bash']],
    ['tester', ['read', 'grep', 'find', 'edit', 'write', 'bash']],
    ['implementer', ['read', 'grep', 'find', 'edit', 'write', 'bash']],
    ['reviewer', ['read', 'grep', 'find', 'bash']],
  ])("gives the %s pi's own tools, each once", (role, needed) => {
    const tools = piTools(renderPiAgent(source(role), 'inherit'));
    expect(tools).toEqual(expect.arrayContaining(needed));
    for (const tool of tools) expect(PI_TOOLS).toContain(tool);
    expect(new Set(tools).size).toBe(tools.length);
  });

  it.each(['scout', 'reviewer'])('gives the %s no tool that changes files', (role) => {
    const tools = piTools(renderPiAgent(source(role), 'inherit'));
    expect(tools).toContain('read');
    for (const tool of ['edit', 'write']) expect(tools).not.toContain(tool);
  });

  it.each(['low', 'medium', 'high', 'xhigh'])('writes the level %s as thinkingLevel', (level) => {
    expect(piFields(renderPiAgent(source('tester'), 'inherit', level)).thinkingLevel).toBe(level);
  });

  it('writes no thinkingLevel without a level', () => {
    expect(piFields(renderPiAgent(source('tester'), 'inherit'))).not.toHaveProperty('thinkingLevel');
  });
});

describe('installed pi agent files', () => {
  it.each(Object.entries(PROFILES))('have the levels of the profile %s', (profile, levels) => {
    const { run, agent } = piTarget('repo');
    run(['init', '--profile', profile]);
    for (const [role, level] of Object.entries(levels)) expect(piFields(agent(role)).thinkingLevel, role).toBe(level);
  });

  describe.each(MODES)('in a %s install', (mode) => {
    let target: ReturnType<typeof piTarget>;
    beforeAll(() => {
      target = piTarget(mode);
      target.run(['init']);
    });

    it.each(GUARDED_ROLES)("list the %s's own installed protection by a relative path", (role) => {
      const listed = `../extensions/loopwright/${role}.js`;
      expect(piFields(target.agent(role)).extensions).toEqual([listed]);
      expect(existsSync(join(dirname(target.agentPath(role)), listed))).toBe(true);
    });

    it('list no protection for the scout', () => {
      expect(piFields(target.agent('scout'))).not.toHaveProperty('extensions');
    });

    it.each(ROLES)('point the %s to the installed state tool', (role) => {
      const lwHome = mode === 'repo' ? '.agents/loopwright' : join(target.home, '.config/loopwright');
      expect(target.agent(role)).not.toContain('{{');
      expect(target.agent(role)).toContain(`${lwHome}/`);
    });
  });
});
