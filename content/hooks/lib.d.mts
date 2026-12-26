// Types for the lib.mjs exports that src/ imports.
export type CodexModel = { slug: string; visibility?: string };

export function pickCodexModel(listed: CodexModel[], configured: string): CodexModel | undefined;

export function listCodexModels(
  cwd: string,
): { models: CodexModel[]; why?: undefined } | { why: string; models?: undefined };

export function isPiModelName(configured: string): boolean;

export function gitTopLevel(cwd: string): string;

export function mainWorktreeRoot(cwd: string): string;
