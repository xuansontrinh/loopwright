import { existsSync, rmSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { filesIn, GUARDED_ROLES, MODES, piFields, piTarget, ROLES } from './pi-install-helpers.js';

describe.each(MODES)('--no-hook in a %s install', (mode) => {
  it('init writes the agent files without the protections and without naming them', () => {
    const { run, agent, extension } = piTarget(mode);
    run(['init', '--no-hook']);
    for (const role of ROLES) {
      expect(piFields(agent(role)).name).toBe(`loopwright-${role}`);
      expect(piFields(agent(role)), role).not.toHaveProperty('extensions');
    }
    expect(existsSync(extension)).toBe(false);
  });

  it.each(['update', 'init'])('%s keeps installed protections and their list, also on the next update', (command) => {
    const { run, dir, agent } = piTarget(mode);
    run(['init']);
    const installed = filesIn(dir);
    expect(piFields(agent('tester'))).toHaveProperty('extensions');
    run([command, '--no-hook']);
    expect(filesIn(dir)).toEqual(installed);
    run(['update']);
    expect(filesIn(dir)).toEqual(installed);
  });

  it('uninstall removes protections that an update kept', () => {
    const { run, extension, agentPath } = piTarget(mode);
    run(['init']);
    expect(existsSync(extension)).toBe(true);
    run(['update', '--no-hook']);
    run(['uninstall']);
    expect(existsSync(extension)).toBe(false);
    for (const role of ROLES) expect(existsSync(agentPath(role)), role).toBe(false);
  });

  it('update names no protection that is missing on disk', () => {
    const { run, agent, extension } = piTarget(mode);
    run(['init']);
    expect(existsSync(extension)).toBe(true);
    rmSync(extension, { recursive: true });
    run(['update', '--no-hook']);
    expect(existsSync(extension)).toBe(false);
    for (const role of GUARDED_ROLES) expect(piFields(agent(role)), role).not.toHaveProperty('extensions');
  });

  it('a later init without it adds the protections and their list', () => {
    const { run, agent, extension } = piTarget(mode);
    run(['init', '--no-hook']);
    run(['init']);
    expect(existsSync(extension)).toBe(true);
    for (const role of GUARDED_ROLES) expect(piFields(agent(role)), role).toHaveProperty('extensions');
  });
});
