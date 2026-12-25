import { spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { cpSync, mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, onTestFinished, vi } from 'vitest';
import { readJson } from '../helpers.js';
import { isolatedEnv } from './helpers.js';

/**
 * A stand-in for a pi session. It replays events recorded from pi 1.11.0, whose model was scripted; the fixture leaves
 * out the system prompt and pi's previews of the conversation. What it does with an extension's answers was compared
 * with the same pi version and follows
 * https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/extensions.md (Events, pi.sendMessage).
 */
const RECORDED = readJson(resolve(__dirname, '../fixtures/pi/events-1.11.0.json'));
const CONTENT = resolve(__dirname, '../../content');

export const COMPACTIONS = Object.keys(RECORDED.compaction);

type Handler = (event: any, ctx: unknown) => unknown;
type Factory = (pi: unknown) => unknown;
type Message = { role?: string; content?: unknown; summary?: string };

/** One load of the extensions: a new session or a reload replaces it. */
interface Runtime {
  state: 'loading' | 'active' | 'stale';
  handlers: [event: string, handler: Handler][];
  unsubscribe: (() => void)[];
}

/** Copies loopwright's content folder, so that each session evaluates its own modules and a test can damage the scripts. */
export function contentCopy(dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'lw-pi-')))): string {
  cpSync(CONTENT, dir, { recursive: true });
  return dir;
}

const text = ({ content, summary }: Message): string =>
  typeof content === 'string'
    ? content
    : Array.isArray(content)
      ? content.map((part) => part.text ?? '').join('\n')
      : (summary ?? '');

export class PiSession {
  /** What the user saw: a warning notification in the interactive mode, stderr in print mode. */
  readonly warnings: string[] = [];
  readonly dialogs: string[] = [];
  /** Errors an extension threw into pi. */
  readonly errors: unknown[] = [];
  /** The text of each request to the model. */
  readonly modelCalls: string[] = [];
  /** What the extensions added at each end of a run that made it go on. */
  readonly continuedWith: string[] = [];
  /** How many model calls came before the last compaction. */
  callsBeforeCompaction = 0;

  private factories: Factory[] = [];
  private runtime!: Runtime;
  private bus = new EventEmitter();
  private reloads = 0;
  private running = false;
  private conversation: Message[] = [];
  private added: Message[] = [];
  private steering: Message[] = [];
  private followUps: Message[] = [];
  private forNextPrompt: Message[] = [];
  private forTurnEnd: Message[] = [];

  constructor(
    private readonly cwd: string,
    private readonly files: string[],
    private readonly others: Factory[],
    private readonly hasUI: boolean,
  ) {}

  async start(): Promise<void> {
    await this.importFiles();
    await this.load('startup');
  }

  /** pi runs the same extension functions again for a new session; a reload imports only the entry files again. */
  async replaceSession(reason: 'new' | 'reload'): Promise<void> {
    await this.emit(this.sessionEvent('session_shutdown', reason));
    this.runtime.state = 'stale';
    for (const unsubscribe of this.runtime.unsubscribe) unsubscribe();
    if (reason === 'new') {
      this.bus = new EventEmitter();
      this.added = [];
    } else {
      this.reloads += 1;
      await this.importFiles();
    }
    await this.load(reason);
  }

  /** Why the extensions block this tool call, or null when it goes through. */
  async toolCall(toolName: string, path: string): Promise<string | null> {
    const event = structuredClone(RECORDED.toolCalls.find((e: any) => e.toolName === toolName));
    event.input.path = path;
    return this.emitToolCall(event);
  }

  prompt(): Promise<void> {
    return this.play(RECORDED.prompt);
  }

  /** A run and a second prompt, with a compaction in `situation`. */
  compact(situation: string): Promise<void> {
    return this.play(RECORDED.compaction[situation]);
  }

  private async importFiles(): Promise<void> {
    this.factories = [...this.others];
    for (const file of this.files) {
      const url = pathToFileURL(file).href + (this.reloads ? `?reload=${this.reloads}` : '');
      this.factories.push((await import(url)).default);
    }
  }

  private async load(reason: string): Promise<void> {
    this.runtime = { state: 'loading', handlers: [], unsubscribe: [] };
    for (const factory of this.factories) await factory(this.api(this.runtime));
    this.runtime.state = 'active';
    await this.emit(this.sessionEvent('session_start', reason));
  }

  private sessionEvent(type: string, reason: string) {
    return RECORDED.sessions.find((e: any) => e.type === type && e.reason === reason);
  }

  private api(runtime: Runtime) {
    const active = () => {
      if (runtime.state === 'stale')
        throw new Error('This extension ctx is stale after session replacement or reload.');
    };
    const action =
      <A extends unknown[], R>(run: (...args: A) => R) =>
      (...args: A): R => {
        active();
        if (runtime.state === 'loading') throw new Error('Action methods cannot be called during extension loading.');
        return run(...args);
      };
    return {
      on: (event: string, handler: Handler) => {
        active();
        const entry: Runtime['handlers'][number] = [event, handler];
        runtime.handlers.push(entry);
        return () => void (runtime.handlers = runtime.handlers.filter((other) => other !== entry));
      },
      events: {
        emit: (channel: string, data: unknown) => {
          active();
          this.bus.emit(channel, data);
        },
        on: (channel: string, handler: (data: unknown) => unknown) => {
          active();
          const { bus } = this;
          const safe = async (data: unknown) => {
            try {
              await handler(data);
            } catch (error) {
              this.errors.push(error);
            }
          };
          bus.on(channel, safe);
          const unsubscribe = () => void bus.off(channel, safe);
          runtime.unsubscribe.push(unsubscribe);
          return unsubscribe;
        },
      },
      sendMessage: action((message: Message, options?: { deliverAs?: string; triggerTurn?: boolean }) =>
        this.send(message, options),
      ),
      appendEntry: action(() => {}),
      getAllTools: action(() => []),
      getActiveTools: action(() => []),
      registerMessageRenderer: active,
      registerEntryRenderer: active,
      registerCommand: active,
      registerTool: active,
    };
  }

  private context() {
    const { runtime } = this;
    const dialog = (name: string) => async () => void this.dialogs.push(name);
    const ctx = {
      cwd: this.cwd,
      mode: this.hasUI ? 'tui' : 'print',
      hasUI: this.hasUI,
      ui: {
        notify: (message: string, type?: string) => {
          if (this.hasUI && type === 'warning') this.warnings.push(message);
        },
        ...Object.fromEntries(['select', 'confirm', 'input', 'editor', 'custom'].map((name) => [name, dialog(name)])),
        setStatus: () => {},
        setWidget: () => {},
      },
      isIdle: () => !this.running,
      isProjectTrusted: () => true,
      hasPendingMessages: () => this.steering.length + this.followUps.length > 0,
      sessionManager: { getSessionFile: () => undefined, getEntries: () => [], getBranch: () => [] },
      signal: undefined,
    };
    return new Proxy(ctx, {
      get(target, key) {
        if (runtime.state === 'stale')
          throw new Error('This extension ctx is stale after session replacement or reload.');
        return Reflect.get(target, key);
      },
    });
  }

  private send(message: Message, { deliverAs, triggerTurn }: { deliverAs?: string; triggerTurn?: boolean } = {}): void {
    if (deliverAs === 'nextTurn') this.forNextPrompt.push(message);
    else if (this.running && triggerTurn === false) this.forTurnEnd.push(message);
    else if (this.running) (deliverAs === 'followUp' ? this.followUps : this.steering).push(message);
    else if (triggerTurn) throw new Error('the stand-in cannot start a run for an extension');
    else this.added.push(message);
  }

  /** Runs the handlers in load order; `take` gets each answer before the next handler runs. */
  private async emit(event: any, take: (answer: any) => void = () => {}): Promise<void> {
    for (const [type, handler] of [...this.runtime.handlers]) {
      if (type !== event.type) continue;
      try {
        take(await handler(event, this.context()));
      } catch (error) {
        this.errors.push(error);
      }
    }
  }

  private async emitToolCall(event: any): Promise<string | null> {
    for (const [type, handler] of [...this.runtime.handlers]) {
      if (type !== 'tool_call') continue;
      try {
        const answer = (await handler(event, this.context())) as { block?: boolean; reason?: string } | undefined;
        if (answer?.block) return answer.reason ?? '';
      } catch (error) {
        // pi blocks a call whose handler throws.
        this.errors.push(error);
        return String(error);
      }
    }
    return null;
  }

  private async play(events: any[]): Promise<void> {
    for (const [i, event] of structuredClone(events).entries()) {
      switch (event.type) {
        case 'before_agent_start':
          this.running = true;
          this.added.push(...this.forNextPrompt.splice(0));
          await this.emit(event, (answer) => answer?.message && this.added.push(answer.message));
          break;
        case 'context':
          this.conversation = event.messages;
          await this.callModel();
          break;
        case 'tool_call':
          await this.emitToolCall(event);
          break;
        case 'turn_end':
          await this.emit(event);
          this.added.push(...this.forTurnEnd.splice(0));
          break;
        case 'session_compact':
          // The summary takes the place of everything the extensions had added before.
          this.added = [];
          this.conversation = events.slice(i).find((e) => e.type === 'context').messages;
          this.callsBeforeCompaction = this.modelCalls.length;
          await this.emit(event);
          break;
        case 'agent_before_settle':
          await this.settle(event);
          break;
        case 'agent_settled':
          this.running = false;
          await this.emit(event);
          break;
        default:
          await this.emit(event);
      }
    }
  }

  private async callModel(): Promise<void> {
    this.added.push(...this.steering.splice(0));
    const request = { type: 'context', messages: structuredClone([...this.conversation, ...this.added]) };
    await this.emit(request, (answer) => {
      request.messages = answer?.messages ?? request.messages;
    });
    this.modelCalls.push(request.messages.map(text).join('\n'));
  }

  /** The end of a run: queued messages and an extension's `continue` each make pi call the model again. */
  private async settle(recorded: any): Promise<void> {
    for (let round = 0; round < 10; round++) {
      while (this.steering.length + this.followUps.length > 0) {
        this.steering.push(...this.followUps.splice(0));
        await this.callModel();
      }
      const event = { ...recorded, entries: [] as Message[], continue: false };
      await this.emit(event, (answer) => {
        event.entries = answer?.entries ?? event.entries;
        event.continue = answer?.continue ?? event.continue;
      });
      this.added.push(...event.entries, ...this.forTurnEnd.splice(0));
      if (!event.continue) return;
      this.continuedWith.push(event.entries.map(text).join('\n'));
      await this.callModel();
    }
    throw new Error('the run never ends');
  }
}

interface SessionOptions {
  /** Content folders whose extension pi loads, in load order. */
  copies?: string[];
  /** The entry file: `index` in a main session, a role's own file in a helper session. */
  entry?: string;
  /** Extensions of the user, loaded first. */
  others?: ((pi: any) => void)[];
  /** False for print mode (`pi -p`). */
  hasUI?: boolean;
  home?: string;
}

/** Starts a pi session in `cwd` with loopwright's extension; its process environment is undone after the test. */
export async function startPi(
  cwd: string,
  { copies = [contentCopy()], entry = 'index', others = [], hasUI = true, home }: SessionOptions = {},
): Promise<PiSession> {
  const env = isolatedEnv(home === undefined ? {} : { HOME: home, USERPROFILE: home });
  for (const name of ['HOME', 'USERPROFILE', 'CODEX_HOME']) vi.stubEnv(name, env[name]);
  vi.stubEnv('LOOPWRIGHT_ROLE', undefined);
  onTestFinished(() => void vi.unstubAllEnvs());
  const files = copies.map((copy) => join(copy, 'pi', `${entry}.js`));
  const session = new PiSession(cwd, files, others, hasUI);
  if (!hasUI) {
    const seen = (...args: unknown[]) => void session.warnings.push(args.join(' '));
    const spies = [
      vi.spyOn(console, 'error').mockImplementation(seen),
      vi.spyOn(console, 'warn').mockImplementation(seen),
      vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
        seen(chunk);
        return true;
      }),
    ];
    onTestFinished(() => spies.forEach((spy) => spy.mockRestore()));
  }
  await session.start();
  return session;
}

/** The starting context `copy`'s state tool prints for `role`. */
export function startingContext(copy: string, repo: string, ...role: string[]): string {
  const args = [join(copy, 'hooks/lw.mjs'), 'context', ...role];
  const r = spawnSync('node', args, { cwd: repo, encoding: 'utf8', env: isolatedEnv() });
  expect(r.status, r.stderr).toBe(0);
  return r.stdout.trimEnd();
}

/** pi got no error, the user no dialog and no warning. */
export function expectNoTrouble({ errors, dialogs, warnings }: PiSession): void {
  expect({ errors, dialogs, warnings }).toEqual({ errors: [], dialogs: [], warnings: [] });
}

export const occurrences = (whole: string | undefined, part: string): number => (whole ?? '').split(part).length - 1;
