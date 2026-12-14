import { listCodexModels, pickCodexModel } from '../../content/hooks/lib.mjs';

type Resolved = { model?: string; why?: string };

const isFamily = (configured: string): boolean => configured !== 'inherit' && !/\d/.test(configured);

/**
 * Resolver for the Codex agent model of a role. `settings` are all the configured names of the run: codex is asked
 * once, and only when one of them is a family name. Once asked, an unlisted pin is also checked.
 */
export function codexModelResolver(cwd: string, settings: string[], warn: (role: string, why: string) => void) {
  const catalog = settings.some(isFamily) ? listCodexModels(cwd) : undefined;
  const done = new Map<string, Resolved>();
  return (role: string, configured: string): Resolved => {
    const known = done.get(role);
    if (known) return known;
    let result: Resolved = { model: configured };
    if (catalog?.why !== undefined) {
      if (isFamily(configured)) result = { why: catalog.why };
    } else if (catalog && configured !== 'inherit') {
      const chosen = pickCodexModel(catalog.models, configured);
      result = chosen ? { model: chosen.slug } : { why: `codex lists no ${configured} model` };
    }
    if (result.why) warn(role, result.why);
    done.set(role, result);
    return result;
  };
}
