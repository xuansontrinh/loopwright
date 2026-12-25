// The starting context `lw.mjs context <role>` prints: what a role needs from its task, instead of the whole task file.
import {
  CODEX_REVIEW_WAIT,
  CODEX_REVIEW_WAIT_NOTE,
  GOAL_INTAKE_WAIT,
  ICON_PREFIX,
  LW_COMMAND,
  OVERRIDE_WAIT,
  REMOTE_WAIT,
  openWait,
  promptFile,
  setAsideWaits,
  settingValue,
} from './lib.mjs';
import {
  FINISHED_ITEM,
  ID_SECTIONS,
  SETTING_KEYS,
  decisionsOf,
  entriesOf,
  header,
  logScope,
  reaches,
  repeatedSections,
  replacedBy,
  replacementIn,
  roundOf,
  sectionBody,
  sectionsText,
  withoutLabel,
} from './task-file.mjs';

const answeredGoBack = (target) =>
  `Continue /loopwright-review with the go-back to ${target} the user chose for an undecided finding (reopen ${target.toLowerCase()}), without a new review before it`;

/** The next steps the user chose, which run directly after `resume`. */
const CHOSEN = {
  picked:
    'Continue /loopwright-review with the picked minor findings still to be sent on, without a new review before their go-back or Build',
  goBack:
    'Continue /loopwright-review with the go-back to Plan the user chose (reopen plan), without a new review before it',
  goBackPlan: answeredGoBack('Plan'),
  goBackTest: answeredGoBack('Test'),
  doneGoBack:
    'Continue /loopwright-done with the go-back the user chose (reopen plan or test), before anything else in Done',
};

const NEXT = {
  plan: 'Continue /loopwright-plan: finish the assumption ledger and confirm the tier.',
  test: 'Continue /loopwright-test.',
  build: 'Continue /loopwright-build; locked tests must not be edited.',
  review: 'Continue /loopwright-review.',
  done: 'Run /loopwright-done.',
};

/** A report outlives a session that ended before the main thread dealt with it; Review has no step for these. */
const REPORT_SAVED =
  "The implementer's report is saved, but Build may not have dealt with it yet: go on at step 3 of the Build skill (root cause, deviations no recorded decision or work item settles, blocked checks), then continue /loopwright-review.";

/** The waits of the fix-round cap: a plain `resume` loses the answer, because a new session then goes on with Build. */
export const CAP_WAITS = ['the fix-round cap is reached', 'the hand fix, then /loopwright-review again'];

/** Interruptions whose yes the next session still acts on, before `resume` ends them. */
const YES_GIVEN = {
  [OVERRIDE_WAIT]: `The user's yes to an override is recorded as a decision: act on it first, unless that is done, as ${promptFile('user-overrides')} says after a yes.`,
  [REMOTE_WAIT]: `The user's yes to a remote operation is saved, see "Saved answers" below: act on it first, as "A saved yes in a new session" in ${promptFile('remote-operations')} says. Its resume comes last, because it drops the yes.`,
};
const yesGiven = (wait) => wait.answered && YES_GIVEN[wait.awaitingUser];

const SETTING_LINE = new RegExp(`^${ICON_PREFIX}(?:${SETTING_KEYS.join('|')}):`);
/** The sub-lines of a decision that only a lookup prints. */
const DETAIL = /^ +- (?:reason|rejected):/;

export const findingsOf = (verdict) => [...verdict.blocking, ...verdict.undecided];

function keptFindings(results, keep = () => true) {
  const open = (list) => list.filter((f) => !f.dismissed);
  const shown = results.map((v) => ({ ...v, blocking: open(v.blocking), undecided: open(v.undecided).filter(keep) }));
  return JSON.stringify(shown, null, 2);
}

/** The saved review results, the dismissed findings listed apart so no one takes them up again. */
export function findingsText(results) {
  const dismissed = results
    .flatMap(findingsOf)
    .filter((f) => f.dismissed)
    .map((f) => `Dismissed by the user, do not fix or raise again: ${f.location} — ${f.expectation}`);
  return [keptFindings(results), ...new Set(dismissed)].join('\n');
}

export const answersText = ({ answers }) =>
  answers.map(({ wait, text }) => `Answer${wait ? ` to "${wait}"` : ''}:\n${text}`).join('\n\n');

export const savedTitle = (kind, { slice, round }) =>
  `Saved ${kind} (${slice ? `${slice}, ` : ''}review round ${round})`;

const unlabelled = ({ lines: [first, ...subs] }) => [withoutLabel(first), ...subs];

const part = (title, body) => (body ? [`## ${title}\n\n${body}`] : []);

/** Whether the user answered "fix" for a location in the review round that raised `findings`. */
function approvedIn(text, { slice, round }) {
  const logged = entriesOf(text, ID_SECTIONS.R, `R${round}`).find(
    (r) => roundOf(r.lines[0])?.scope === logScope(slice),
  );
  return ({ location }) => !!logged?.lines.some((l) => l.replace(/^ {2}- U\d+ /, '').startsWith(`${location}: fix`));
}

/** `shown`: the decisions that apply somewhere in `scope` (slice ids; none for the whole branch). */
function decisionsFor(text, scope) {
  const all = decisionsOf(text);
  const applies = (d) =>
    (scope ? scope.filter((s) => reaches(d, s)) : [d.slice]).some((s) => !replacementIn(all, d.id, s));
  return { all, shown: all.filter(applies) };
}

/** `await-user` would drop the question a waiting task has saved, and the stop gate already lets the turn end. */
const missingFile = (task, waiting) =>
  `Stop: the task file .loopwright/${task} is missing. Do nothing else on this task: ${waiting ? '' : 'run lw.mjs await-user "the missing task file" and '}ask the user to restore the file. Once it is back, run ${waiting ? '' : 'lw.mjs resume and '}lw.mjs context main again.`;

/** What the session goes on with. `waits`: the user's answer is recorded, but `resume` has not run yet. */
function nextLines(state, next, waits, answers) {
  const lines = [];
  if (CHOSEN[next])
    lines.push(
      `${CHOSEN[next]}${waits ? '. The task still waits: run lw.mjs resume and that command as one call.' : ' and without a second lw.mjs resume (it already ran after the answer).'}`,
    );
  else lines.push(state.stage === 'build' && next === 'review' ? REPORT_SAVED : (NEXT[next] ?? NEXT.plan));
  if (answers)
    lines.push(
      `The user's answer is saved, see "Saved answers" below: ${waits && !CHOSEN[next] ? 'run lw.mjs resume, then ' : ''}act on it as the skill's Setup says and ask only about what it leaves open.`,
    );
  return lines;
}

function opening(role, task, state, slice, next, fileGone, answers) {
  const lines = [
    role === 'main' ? `loopwright: active task ${task}` : `loopwright: starting context for the ${role}, task ${task}`,
    `Stage: ${state.stage}${slice ? `, scope ${slice}` : ''}`,
  ];
  if (role !== 'main') return lines;
  const open = openWait(state);
  const { awaitingUser: wait, question, answered, during } = open;
  if (fileGone) lines.push(missingFile(task, wait));
  if (wait === CODEX_REVIEW_WAIT)
    lines.push(
      `${CODEX_REVIEW_WAIT_NOTE} Then read the result from the task output; if the notice was lost, check whether the codex-review result is in the background task output, then run lw.mjs resume.`,
    );
  else if (wait && !answered) {
    const then = CAP_WAITS.includes(wait)
      ? 'follow Setup of the Review skill, which says what ends this wait, and run no lw.mjs resume before that'
      : 'run lw.mjs resume';
    lines.push(`Waiting on the user: ${wait} — do not proceed until they answer; then ${then}.`);
  } else if (!fileGone) {
    const others = answers?.answers.some((a) => a.wait !== REMOTE_WAIT);
    lines.push(...nextLines(state, next, !!wait && !yesGiven(open), others));
  }
  const approved = (state.lockedTests ?? []).filter((l) => l.approved).map((l) => l.path);
  if (approved.length && !fileGone)
    lines.push(
      `The user approved an edit of ${approved.join(', ')}: finish it, then lock the file again (lw.mjs lock <path>, or unlock <path> for a deleted test).`,
    );
  // A goal intake is never resumed: the `resume` after the answer above ends it too.
  const interruptions = (yesGiven(open) ? [open, ...during] : during).filter(
    (w) => w.awaitingUser !== GOAL_INTAKE_WAIT,
  );
  const yesAt = interruptions.findLastIndex(yesGiven);
  const unfinished = interruptions.slice(yesAt + 1).map((w) => w.awaitingUser);
  if (unfinished.length)
    lines.push(
      `Interrupted by: ${unfinished.join(', then ')}. Still doing that in this conversation? Finish it: its own lw.mjs resume brings back the wait before it. Otherwise first run lw.mjs resume ${unfinished.length === 1 ? 'once' : `${unfinished.length} times`} to end it, then go on with the ${yesAt === -1 ? 'wait above' : 'yes below'}.`,
    );
  if (yesAt !== -1 && !fileGone) lines.push(yesGiven(interruptions[yesAt]));
  // Compaction can also come in the middle of the intake, which must not turn to this task.
  if ([...setAsideWaits(state), state].some((w) => w.awaitingUser === GOAL_INTAKE_WAIT))
    lines.push(
      'Still handing a new goal to a new worktree in this conversation? Finish that and leave this task alone.',
    );
  if (wait && question && !answered)
    lines.push(
      'The question asked, with its options:',
      ...question.flatMap((q) => [q.question, ...(q.options ?? []).map((o) => `- ${o.label}: ${o.description}`)]),
    );
  return lines;
}

/**
 * The starting context of `role` (`pass` for the reviewer). `slice` is the state tool's pick for the role's stage, for
 * the main thread for `next`, the stage it goes on with. `wentBack`: the task went back to Plan or Test after its last
 * review result. `saved(kind)` reads a saved text, and `text` is the task's text (`readTaskText`), empty when its file
 * is missing.
 */
export function startingContext({ role, pass, task, text, state, slice, next, wentBack, saved }) {
  const main = role === 'main';
  const seesFindings = main || role === 'implementer' || pass === 'change';
  const scope = /^S\d/.test(slice ?? '') ? slice.split(',') : null;
  const all = (letters) => entriesOf(text, ID_SECTIONS[letters], `${letters}\\d+`);

  const slices = all('S');
  const mine = scope ? slices.filter((s) => scope.includes(s.id)) : slices;
  const criteriaOf = (list) => new Set(list.flatMap((s) => s.lines[0].match(/\bAC\d+\b/g) ?? []));
  const [here, anywhere] = [criteriaOf(mine), criteriaOf(slices)];
  const isReplaced = (e) => replacedBy(e.lines[0]);
  const criteria = all('AC');
  const shownCriteria = criteria.filter((c) => !isReplaced(c) && (here.has(c.id) || !anywhere.has(c.id)));
  const work = (scope ? mine.flatMap((s) => s.lines) : sectionsText(text, ID_SECTIONS.W).split('\n')).filter(
    (l) => l.trim() && !FINISHED_ITEM.test(l) && !replacedBy(l),
  );
  const items = all('W');
  const decisions = decisionsFor(text, scope);

  const answers = main && saved('answers');
  const texts = [];
  const note = (main || role === 'implementer') && saved('note');
  if (note) texts.push(...part(savedTitle('note', note), note.text));
  // Findings from before a go-back are about a plan or tests that have changed since, so they are not work to do.
  const findings = seesFindings && !(role === 'implementer' && wentBack) && saved('findings');
  // A helper would take another slice's findings for its own work; the main thread only relays them.
  if (findings && (main || findings.slice === slice)) {
    const body = main
      ? findingsText(findings.results)
      : keptFindings(
          // A minor finding is work only once the user picked it: then it is a work item, or the reason of a go-back to
          // Test when it is inside a locked test.
          findings.results.map(({ minor: _, ...v }) => v),
          // The implementer fixes an undecided finding only once the user said so.
          role === 'implementer' ? approvedIn(text, findings) : undefined,
        );
    texts.push(...part(savedTitle('findings', findings), body));
  }
  const report = (main || pass === 'second') && saved('report');
  if (report && pass === 'second' && report.slice === slice)
    texts.push(...part(savedTitle('report', report), report.text));
  if (pass === 'blind' || pass === 'change')
    texts.push('The implementer report is withheld from this pass: do not read it or ask for it.');

  const left = [
    ['decisions replaced or for other slices', decisions.all.filter((d) => !decisions.shown.includes(d))],
    ['reasons and rejected options of', decisions.shown.filter((d) => d.lines.some((l) => DETAIL.test(l)))],
    ['criteria of other slices', criteria.filter((c) => !isReplaced(c) && !shownCriteria.includes(c))],
    ['replaced criteria and work items', [...criteria, ...items].filter(isReplaced)],
    ['finished work items', items.filter((w) => FINISHED_ITEM.test(w.lines[0]))],
    [
      'open work items of other slices',
      items.filter((w) => !FINISHED_ITEM.test(w.lines[0]) && !isReplaced(w) && !work.includes(w.lines[0])),
    ],
    ['other slices', slices.filter((s) => !mine.includes(s))],
    ['assumptions', all('A')],
    ['review rounds', seesFindings ? all('R') : []],
  ]
    .filter(([, list]) => list.length)
    .map(([name, list]) => `- ${name}: ${[...new Set(list.map((e) => e.id))].join(', ')}`);
  if (main && report) left.push(`- the implementer report: ${LW_COMMAND} saved report`);

  const fix = settingValue(header(text), 'kind') === 'fix';
  return [
    opening(role, task, state, slice, next, !text, answers).join('\n'),
    ...(text || main ? [] : ['The task file is missing.']),
    ...repeatedSections(text).map(
      (name) =>
        `Warning: the task file holds the "## ${name}" section more than once; only the first one is read, so move what the others hold into it.`,
    ),
    ...(answers ? part('Saved answers', answersText(answers)) : []),
    ...(main ? part('Open questions', sectionBody(text, 'Open questions')) : []),
    ...part(
      'Settings',
      header(text)
        .split('\n')
        .filter((l) => SETTING_LINE.test(l))
        .join('\n'),
    ),
    ...part('Goal', sectionBody(text, 'Goal')),
    ...(fix
      ? [...part('Bug report', sectionBody(text, 'Bug report')), ...part('Root cause', sectionBody(text, 'Root cause'))]
      : []),
    ...part('Acceptance criteria', shownCriteria.flatMap(unlabelled).join('\n')),
    ...part('Open work items', work.join('\n')),
    ...part('Decisions', decisions.shown.flatMap((d) => unlabelled(d).filter((l) => !DETAIL.test(l))).join('\n')),
    ...texts,
    ...part(
      'Left out',
      left.length ? [`Print any of these ids in full with ${LW_COMMAND} show <id>…`, ...left].join('\n') : '',
    ),
  ].join('\n\n');
}
