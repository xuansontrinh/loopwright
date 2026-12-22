import { codexEnv, doctor, okChecks, startedRepo } from './fake-codex.js';
import { runLw } from './helpers.js';

/** The result `lw.mjs codex-review` prints when the codex stand-in writes `verdict`. */
export function codexReviewOf(verdict: unknown) {
  const r = runLw(startedRepo({ codexModel: 'inherit' }), ['codex-review'], 'prompt\n', {
    PATH: codexEnv(true).PATH,
    FAKE_DOCTOR_OUT: doctor(okChecks),
    FAKE_EXEC_VERDICT: JSON.stringify(verdict),
  });
  return JSON.parse(r.stdout);
}
