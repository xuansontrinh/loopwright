import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { sha256, type Manifest } from './manifest.js';

export type WriteOutcome = 'created' | 'updated' | 'unchanged' | 'kept';

export interface InstallWriterOptions {
  manifest: Manifest | null;
  dryRun: boolean;
  force: boolean;
  confirm: (q: string) => Promise<boolean>;
  toKey: (abs: string) => string;
  toAbs: (key: string) => string;
  mode?: Manifest['mode'];
}

type ConfigEntry = Manifest['config'][number];

export class InstallWriter {
  private readonly recorded = new Map<string, string>();
  private readonly config: ConfigEntry[] = [];

  constructor(private readonly opts: InstallWriterOptions) {}

  async writeFile(abs: string, content: string): Promise<WriteOutcome> {
    const key = this.opts.toKey(abs);
    const newHash = sha256(content);

    if (!existsSync(abs)) {
      this.write(abs, content);
      this.recorded.set(key, newHash);
      return 'created';
    }

    const current = readFileSync(abs, 'utf-8');
    const currentHash = sha256(current);
    if (current === content) {
      this.recorded.set(key, currentHash);
      return 'unchanged';
    }

    const prior = this.opts.manifest?.files.find((f) => f.path === key)?.sha256;
    let overwrite = prior !== undefined && prior === currentHash;
    if (!overwrite) {
      if (this.opts.force) overwrite = true;
      else if (this.opts.dryRun) overwrite = false;
      else overwrite = await this.opts.confirm(`${abs} was modified. Overwrite?`);
    }

    if (overwrite) {
      this.write(abs, content);
      this.recorded.set(key, newHash);
      return 'updated';
    }
    // Declined: never claim the user's content as ours. Keep the prior hash, or no entry at all.
    if (prior !== undefined) this.recorded.set(key, prior);
    return 'kept';
  }

  /**
   * Delete files an earlier version installed and this run does not ship. An edited one goes only with `force` or
   * after the same confirmation as an overwrite; otherwise it stays and stays tracked. Call before `result()`.
   */
  async removeStale(): Promise<{ removed: string[]; kept: string[] }> {
    const removed: string[] = [];
    const kept: string[] = [];
    for (const f of this.opts.manifest?.files ?? []) {
      if (this.recorded.has(f.path)) continue;
      const abs = this.opts.toAbs(f.path);
      if (!existsSync(abs)) continue;
      const edited = sha256(readFileSync(abs, 'utf-8')) !== f.sha256;
      const remove =
        !edited ||
        this.opts.force ||
        (!this.opts.dryRun && (await this.opts.confirm(`${abs} is no longer shipped and was modified. Delete?`)));
      if (remove) {
        if (!this.opts.dryRun) rmSync(abs);
        removed.push(abs);
      } else {
        this.recorded.set(f.path, f.sha256);
        kept.push(abs);
      }
    }
    return { removed, kept };
  }

  /** Whether an earlier run installed `abs` and it is still there. */
  isInstalled(abs: string): boolean {
    const key = this.opts.toKey(abs);
    return existsSync(abs) && (this.opts.manifest?.files.some((f) => f.path === key) ?? false);
  }

  /** Record a wired config file (absolute path); stored under the same key scheme as files. */
  recordConfig(entry: ConfigEntry): void {
    this.addConfig({ file: this.opts.toKey(entry.file), kind: entry.kind });
  }

  /** Hooks skipped this run: existing wiring stays in place, so its manifest record must too. */
  carryPriorConfig(kinds: ConfigEntry['kind'][]): void {
    for (const c of this.opts.manifest?.config ?? []) if (kinds.includes(c.kind)) this.addConfig(c);
  }

  private addConfig(entry: ConfigEntry): void {
    if (!this.config.some((c) => c.file === entry.file && c.kind === entry.kind)) {
      this.config.push({ file: entry.file, kind: entry.kind });
    }
  }

  result(): Manifest {
    const files = [...this.recorded.entries()]
      .map(([path, hash]) => ({ path, sha256: hash }))
      .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    return {
      version: 1,
      mode: this.opts.mode ?? this.opts.manifest?.mode ?? 'repo',
      files,
      config: [...this.config],
    };
  }

  private write(abs: string, content: string): void {
    if (this.opts.dryRun) return;
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content, 'utf-8');
  }
}
