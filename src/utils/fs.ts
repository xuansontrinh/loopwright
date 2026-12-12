import {
  existsSync,
  lstatSync,
  mkdirSync,
  symlinkSync,
  unlinkSync,
  readdirSync,
  rmSync,
  rmdirSync,
  readlinkSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export function ensureDir(path: string): void {
  mkdirSync(path, { recursive: true });
}

export function isSymlink(path: string): boolean {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}

export function symlinkTarget(path: string): string | null {
  try {
    return readlinkSync(path);
  } catch {
    return null;
  }
}

/** Windows readlink may return backslashes for a link we created with slashes. */
export function sameLinkTarget(
  actual: string | null,
  expected: string,
  platform: NodeJS.Platform = process.platform,
): boolean {
  if (actual === null) return false;
  if (platform === 'win32') return actual.replaceAll('\\', '/') === expected.replaceAll('\\', '/');
  return actual === expected;
}

export function isEmptyDir(path: string): boolean {
  try {
    return lstatSync(path).isDirectory() && readdirSync(path).length === 0;
  } catch {
    return false;
  }
}

/** Remove `start` and each parent folder in turn while it is empty, stopping at a folder in `stops`. */
export function pruneEmptyDirs(start: string, stops: Set<string>): void {
  let dir = resolve(start);
  while (!stops.has(dir)) {
    try {
      if (readdirSync(dir).length > 0) return;
      rmdirSync(dir);
    } catch {
      return;
    }
    dir = dirname(dir);
  }
}

/** The folders pruning never removes: the install root and the tool folders directly under it. */
export function pruneStops(root: string): Set<string> {
  return new Set(
    [root, ...['.agents', '.claude', '.codex', '.config'].map((d) => join(root, d))].map((p) => resolve(p)),
  );
}

export function dirExists(path: string): boolean {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

export function createSymlink(target: string, linkPath: string): void {
  ensureDir(dirname(linkPath));
  symlinkSync(target, linkPath, 'dir');
}

export function removeDir(path: string): void {
  rmSync(path, { recursive: true, force: true });
}

export function removePath(path: string): void {
  try {
    unlinkSync(path);
  } catch {
    rmSync(path, { recursive: true, force: true });
  }
}

export { existsSync, readdirSync };
