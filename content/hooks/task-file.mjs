// Task-file edits behind the writer commands of lw.mjs. Every function maps the file's text (LF line endings) to its
// next text, or throws a message for the user; icons are written only in a file that has the yaml settings fence, except a work item's and a replaced entry's.
import { ICON_PREFIX, TASK_FILE_ICONS, settingValue } from './lib.mjs';

const { settings: SETTING_ICONS, headings: HEADING_ICONS, tags: TAG_ICONS } = TASK_FILE_ICONS;
const [TODO, DONE] = [TAG_ICONS.todo, TAG_ICONS.passed];
// A work item's state is its icon alone: written in every task file, read here and in lw.mjs.
export const WORK_ICON = `(?:${TODO}|${DONE})`;
export const FINISHED_ITEM = new RegExp(`^ *- W\\d+ ${DONE}`);

/** What follows the id on a replaced entry's line, in every task file. */
export const REPLACED = `${TASK_FILE_ICONS.replaced} .*~~ \\(replaced by [A-Z]+\\d+\\)$`;
const REPLACED_LINE = new RegExp(`^ *- [A-Z]+\\d+ ${REPLACED}`);
/** The id of the entry that replaced the one on `line`, else undefined. */
export const replacedBy = (line) => (REPLACED_LINE.test(line) ? /([A-Z]+\d+)\)$/.exec(line)[1] : undefined);

export const SETTING_KEYS = Object.keys(SETTING_ICONS);
/** The statuses of a task that is no longer worked on. */
export const CLOSED = ['done', 'stopped', 'moved', 'dropped'];
/** Section names in the order a new heading is placed. */
export const SECTION_NAMES = [
  'Goal',
  'Bug report',
  'Root cause',
  'Evidence',
  'Open questions',
  'Decisions',
  'Assumptions',
  'Acceptance criteria',
  'Work items',
  'Slices',
  'Review log',
  'Notes for Done',
  'Follow-ups',
];

export const header = (t) => t.split(/^## /m)[0];
export const fenced = (t) => /^```yaml[ \t]*$/m.test(header(t));
const icon = (t, table, name) => (fenced(t) ? `${table[name]} ` : '');
const tagged = (t, tag) => `${icon(t, TAG_ICONS, tag)}[${tag}]`;
const nextNumber = (text, re) => 1 + Math.max(0, ...Array.from(text.matchAll(re), (m) => Number(m[1])));

/** Set `key: value` in the settings (added when missing), or drop the line when `value` is null. */
export function setSetting(t, key, value) {
  const head = header(t);
  const rest = t.slice(head.length);
  const line = new RegExp(`^(${ICON_PREFIX})${key}:[^\\n]*(\\n?)`, 'm');
  if (line.test(head))
    return head.replace(line, (_, ic, nl) => (value === null ? '' : `${ic}${key}: ${value}${nl}`)) + rest;
  if (value === null) return t;
  const added = `${icon(t, SETTING_ICONS, key)}${key}: ${value}\n`;
  if (fenced(t)) {
    const open = /^```yaml[ \t]*\n/m.exec(head);
    const from = open.index + open[0].length;
    const close = from + head.slice(from).search(/^```[ \t]*$/m);
    return head.slice(0, close) + added + head.slice(close) + rest;
  }
  const last = [...head.matchAll(new RegExp(`^${ICON_PREFIX}(?:${SETTING_KEYS.join('|')}):[^\\n]*\\n`, 'gm'))].at(-1);
  const at = last ? last.index + last[0].length : head.length;
  return head.slice(0, at) + added + head.slice(at) + rest;
}

const headingRe = (name, flags = 'm') => new RegExp(`^## ${ICON_PREFIX}${name}[ \\t\\r]*$`, flags);
const headingAt = (t, name) => headingRe(name).exec(t);

/** The sections whose heading is there more than once; only the first of each is read. */
export const repeatedSections = (t) => SECTION_NAMES.filter((n) => t.match(headingRe(n, 'gm'))?.length > 1);

/** Add the section's heading when missing, before the first later section of the template order (else last). */
export function ensureSection(t, name) {
  if (headingAt(t, name)) return t;
  const heading = `## ${icon(t, HEADING_ICONS, name)}${name}`;
  const later = SECTION_NAMES.slice(SECTION_NAMES.indexOf(name) + 1)
    .map((n) => headingAt(t, n))
    .filter(Boolean);
  const at = Math.min(...later.map((m) => m.index));
  return later.length ? `${t.slice(0, at)}${heading}\n\n${t.slice(at)}` : `${t.replace(/\n*$/, '\n')}\n${heading}\n`;
}

function sectionSpan(t, name) {
  const m = headingAt(t, name);
  const from = m.index + m[0].length;
  const next = t.slice(from).search(/^## /m);
  return { from, to: next === -1 ? t.length : from + next };
}

/** Where each kind of numbered entry lives; a line shaped like an id anywhere else is not that entry. */
export const ID_SECTIONS = {
  D: ['Decisions'],
  A: ['Assumptions'],
  AC: ['Acceptance criteria'],
  S: ['Slices'],
  W: ['Work items', 'Slices'],
  R: ['Review log'],
  U: ['Review log'],
};

const spansOf = (t, names) => names.filter((n) => headingAt(t, n)).map((n) => sectionSpan(t, n));

/** The text of the named sections that exist, joined; empty when none does. */
export const sectionsText = (t, names) =>
  spansOf(t, names)
    .map(({ from, to }) => t.slice(from, to))
    .join('\n');

/** A section's text as written, without the blank lines around it; empty when the section is missing. */
export const sectionBody = (t, name) =>
  sectionsText(t, [name])
    .replace(/^\s*\n/, '')
    .trimEnd();

/** `t` with `change` applied to the text of each named section that exists. */
export function mapSections(t, names, change) {
  const spans = spansOf(t, names).sort((a, b) => b.from - a.from);
  return spans.reduce((acc, { from, to }) => acc.slice(0, from) + change(acc.slice(from, to)) + acc.slice(to), t);
}

/** The index of the first line of `lines` inside the named sections of `t` that `test` accepts, else -1. */
function findLine(t, names, test) {
  const spans = spansOf(t, names);
  let offset = 0;
  const lines = t.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const at = offset;
    offset += lines[i].length + 1;
    if (spans.some((s) => at >= s.from && at < s.to) && test(lines[i])) return i;
  }
  return -1;
}

/** Replace the section's body with the lines `change` returns for the current ones; creates a missing section. */
export function changeLines(t, name, change) {
  const text = ensureSection(t, name);
  const body = sectionBody(text, name);
  const lines = change(body ? body.split('\n') : []).join('\n');
  const { from, to } = sectionSpan(text, name);
  return `${text.slice(0, from)}${lines ? `\n\n${lines}\n` : '\n'}${to < text.length ? '\n' : ''}${text.slice(to)}`;
}

/** Sections of free text, often pasted: saved as a Markdown quote, so no line in them is a heading or an entry. */
const FREE_TEXT = ['Goal', 'Bug report', 'Root cause', 'Evidence', 'Notes for Done'];
// https://spec.commonmark.org/0.31.2/#block-quotes
const isQuote = (lines) => lines.every((l) => /^>(?: |$)/.test(l));
const quoted = (lines) => lines.map((l) => (l ? `> ${l}` : '>'));

/** A section's text without its quote marks; text that is not one whole quote is returned as it is. */
export function unquoted(body) {
  const lines = body.split('\n');
  return isQuote(lines) ? lines.map((l) => l.slice(2)).join('\n') : body;
}

export function writeSection(t, name, input, append) {
  const free = FREE_TEXT.includes(name);
  // Blank lines and indentation can carry meaning in pasted text, such as a log or code.
  const body = free ? input.replace(/\n$/, '') : input.replace(/^\n+/, '').trimEnd();
  const added = body ? body.split('\n') : [];
  if (name === 'Notes for Done' && append && body) added.unshift(originLabel(t, {}));
  if (!free && added.some((l) => l.startsWith('## ')))
    throw new Error(`section ${name}: it holds list entries and is not quoted, so a '## ' line would start a section`);
  return changeLines(t, name, (lines) => {
    const old = append ? lines : [];
    if (!free) return [...old, ...added];
    // An older file may hold the text unquoted.
    return [...(isQuote(old) ? old : quoted(old)), ...quoted(added)];
  });
}

const DECISION_TAGS = ['asked', 'batch-confirmed', 'overridden'];
const ASSUMPTION_TAGS = ['confirmed', 'batch-confirmed', 'overridden'];

// The names a caller can give; the state tool writes Planner itself.
const SOURCES = ['Reviewer', 'Tester', 'Implementer', 'User', 'Main thread'];
/** An origin label as `originLabel` writes it, with the space after it. */
export const ORIGIN_LABEL = `\\[from (?:Planner|${SOURCES.join('|')}), [^\\]]+\\] `;
const ENTRY_LABEL = new RegExp(`^( *- (?:[A-Z]+\\d+ )?(?:${WORK_ICON} |${ICON_PREFIX}\\[[a-z-]+\\] )?)${ORIGIN_LABEL}`);
/** An entry's line without its origin label. */
export const withoutLabel = (line) => line.replace(ENTRY_LABEL, '$1');

/** What a review round covers, as the Review log names it. */
export const ROUND_SCOPE = '(?:whole|S\\d+(?:,S\\d+)*)';

const ROUND_LINE = new RegExp(`^- (?:(${ROUND_SCOPE}) )?R(\\d+)(?: (\\S+))?: ?(.*)`);
/** The review round a Review log line starts, else null. Older lines name the scope after the round (`R5 S2`). */
export function roundOf(line) {
  const m = ROUND_LINE.exec(line);
  if (!m) return null;
  const scope = m[1] ?? m[3];
  return { n: Number(m[2]), scope, name: `${scope ? `${scope} ` : ''}R${m[2]}`, text: m[4] };
}

/** A round name in either spelling as new lines write it. */
const roundName = (given) => roundOf(`- ${given}:`)?.name ?? given;

const roundNames = (t) =>
  sectionBody(t, 'Review log')
    .split('\n')
    .flatMap((l) => roundOf(l)?.name ?? []);

/** The label of a new entry: whose idea it was, and the last review round or the stage it was added at. */
function originLabel(t, { from, round }, who) {
  if (from !== undefined && !SOURCES.includes(from))
    throw new Error(`${who}: --from needs one of ${SOURCES.join(', ')}, not '${from}'`);
  if (round !== undefined && from === undefined) throw new Error(`${who}: --round needs --from`);
  const rounds = roundNames(t);
  const after = round === undefined ? rounds.at(-1) : roundName(round);
  if (round !== undefined && !rounds.includes(after))
    throw new Error(`${who}: the review log holds no round '${after}'`);
  // A file without a stage line has not left Plan.
  const stage = settingValue(header(t), 'stage') ?? 'plan';
  const wentBack = /^- (?:Back to |Scope change:)/m.test(sectionBody(t, 'Review log'));
  const first = ['plan', 'test', 'build'].includes(stage) && !wentBack ? `first ${stage}` : 'before the first review';
  return `[from ${from ?? (stage === 'plan' ? 'Planner' : 'Main thread')}, ${after ? `after ${after}` : first}]`;
}

const TYPED_LABEL = new RegExp(
  `^(?:\\d+[.)](?=\\s|$)|(?:${ROUND_SCOPE} )?R\\d+(?=[\\s:.,;)]|$)|[Dd]eviation:|\\[from\\b)`,
);

/** An origin or order typed into the text would stand beside the label the state tool writes. */
export function refuseTypedLabel(who, text) {
  const typed = TYPED_LABEL.exec(text.trimStart())?.[0];
  if (typed)
    throw new Error(
      `${who}: the text starts with the typed label '${typed}'; leave it out: the state tool writes the origin and order, and add takes the source as --from <name> [--round <round>]`,
    );
}

export const SCOPE_CHANGE = '- Scope change:';
export const MINOR_ANSWER = '- Minor findings answered: ';
/** A go-back in the Review log; a scope change counts once its go-back has run. */
export const WENT_BACK = /^- (?:Back to |Scope change:.* — back to )/;

/** The index of a scope-change line that is the last of the Review log `lines` and has no go-back yet, else -1. */
export function openScopeChange(lines) {
  const last = lines.findLastIndex((l) => l.startsWith('- '));
  const wentBack = / — back to (?:Plan|Test)(?: after [^:]+)?: /;
  return lines[last]?.startsWith(SCOPE_CHANGE) && !wentBack.test(lines[last]) ? last : -1;
}

/** The first answer a finding's line holds, so a reason that quotes another answer is not read as one. */
const ANSWER = /^ {2}- U\d+ .*?: (?:fix|dismissed|back to (Plan|Test)) — /;

/**
 * The target of a go-back the user answered a finding of the last review round with, among the Review log `lines`, else
 * undefined. Plan when both were chosen, because Test follows Plan.
 */
export function answeredGoBack(lines) {
  const targets = lines.slice(lines.findLastIndex(roundOf)).map((l) => ANSWER.exec(l)?.[1]);
  return ['Plan', 'Test'].find((target) => targets.includes(target));
}

/**
 * Record a go-back to `target` as one line in the Review log. A scope-change line added just before it is the same
 * go-back, so that line is completed instead.
 */
export function logGoBack(t, target, reason) {
  const after = roundNames(t).at(-1);
  const stage = target === 'plan' ? 'Plan' : 'Test';
  const back = `to ${stage}${after ? ` after ${after}` : ''}: ${reason.replace(/\s*[\r\n]+\s*/g, ' ')}`;
  return changeLines(t, 'Review log', (log) => {
    const open = openScopeChange(log);
    return open === -1 ? [...log, `- Back ${back}`] : log.with(open, `${log[open]} — back ${back}`);
  });
}

const ORIGIN_FLAGS = ['from', 'round'];
/**
 * `flags`: the options an entry type takes (`from` marks one that gets an origin label); `tags`: its allowed `--tag`
 * values; `section`: where it is appended; `nested`: it goes under the latest review round, after its `label` when it
 * has no id; `once`: a second one is refused.
 */
const ENTRY_TYPES = {
  decision: {
    section: 'Decisions',
    flags: ['tag', 'resolves', 'slice', 'replaces', ...ORIGIN_FLAGS],
    tags: DECISION_TAGS,
    tagRequired: true,
  },
  assumption: {
    section: 'Assumptions',
    flags: ['tag', 'resolves', ...ORIGIN_FLAGS],
    tags: ASSUMPTION_TAGS,
    tagRequired: true,
  },
  question: { section: 'Open questions', flags: ORIGIN_FLAGS, prefix: '- ', suffix: ' — pending' },
  ac: {
    section: 'Acceptance criteria',
    flags: ['tag', 'interface', 'test', 'replaces', ...ORIGIN_FLAGS],
    tags: ['repro', 'regression'],
  },
  slice: { section: 'Slices', flags: ORIGIN_FLAGS },
  'work-item': { section: 'Work items', flags: ['slice', 'replaces', ...ORIGIN_FLAGS] },
  round: { section: 'Review log', flags: ['scope'] },
  finding: { section: 'Review log', flags: [], nested: true },
  sibling: { section: 'Review log', flags: [], nested: true, label: 'Sibling' },
  minor: { section: 'Review log', flags: [], nested: true, label: 'Minor' },
  'minor-answer': { section: 'Review log', flags: [], prefix: MINOR_ANSWER, once: true },
  'scope-change': { section: 'Review log', flags: [], prefix: `${SCOPE_CHANGE} ` },
  followup: { section: 'Follow-ups', flags: ORIGIN_FLAGS, prefix: '- ' },
};
export const WHOLE_BRANCH_LINE = '- Whole branch';
export const MINOR_FIXES_LINE = '- Minor fixes';
const HEADING_LINES = [WHOLE_BRANCH_LINE, MINOR_FIXES_LINE];
export const WHOLE_BRANCH = 'whole branch';
/** The state tool's slice pick as the Review log names it. */
export const logScope = (slice) => (slice === WHOLE_BRANCH ? 'whole' : slice || undefined);
export const ENTRY_NAMES = Object.keys(ENTRY_TYPES);

export const hasSlices = (t) => /^- S\d+ /m.test(sectionBody(t, 'Slices'));

const SLICE_ENTRY = new RegExp(
  `^- (S\\d+) ${ICON_PREFIX}\\[(todo|tested|passed)\\][ \\t]*(?:${ORIGIN_LABEL})?(.*)$`,
  'gm',
);
/** The slice lines of `t` as matches: id, mark, title with its criteria. */
export const sliceEntries = (t) => [...sectionsText(t, ID_SECTIONS.S).matchAll(SLICE_ENTRY)];
export const sliceMarks = (entries) => new Map(entries.map((m) => [m[1], m[2]]));

/**
 * Undefined when the user picked no minor finding, or included siblings in the same answer: then the picks are ordinary
 * work of the new plan. Else `closing` is the pass round after the answer, which reviewed their fixes, if any.
 */
export function pickedMinors(t) {
  const log = sectionsText(t, ['Review log']).split('\n');
  const answer = log.findIndex((l) => l.startsWith(MINOR_ANSWER));
  // The picked findings are the answer's sub-lines.
  if (answer === -1 || !log[answer + 1]?.startsWith('  ')) return undefined;
  const after = log.slice(answer + 1);
  if (after.find((l) => l.startsWith('- '))?.startsWith(SCOPE_CHANGE)) return undefined;
  const rounds = scopeRounds(after, sliceEntries(t).length ? 'whole' : undefined);
  return { closing: rounds.find((r) => r.text.startsWith('pass')) };
}

/** Whether work on the whole task now fixes the picked minor findings. */
export function fixesMinors(t) {
  const picked = pickedMinors(t);
  return !!picked && !picked.closing;
}

/** `lines` with `added` put before the first of the lines in `before`, else at the end. */
function insertBefore(lines, before, ...added) {
  const at = lines.findIndex((l) => before.includes(l));
  return lines.toSpliced(at === -1 ? lines.length : at, 0, ...added);
}

/** `lines` with `line` added at the end of the block of a slice or of a heading line; `who` prefixes the error. */
function placeUnder(lines, parent, line, who) {
  const heading = HEADING_LINES.includes(parent);
  if (heading && !lines.includes(parent))
    lines = parent === WHOLE_BRANCH_LINE ? insertBefore(lines, [MINOR_FIXES_LINE], parent) : [...lines, parent];
  const at = lines.findIndex((l) => (heading ? l === parent : l.startsWith(`- ${parent} `)));
  if (at === -1) throw new Error(`${who}: no slice '${parent}'`);
  let end = at + 1;
  while (lines[end]?.startsWith('  ')) end++;
  return lines.toSpliced(end, 0, line);
}

/** The review rounds of `scope` (none for the task itself) among Review log `lines`, in the order written: number and text. */
export const scopeRounds = (lines, scope) => lines.map(roundOf).filter((r) => r && r.scope === scope);

export const nextRoundNumber = (lines, scope) => 1 + Math.max(0, ...scopeRounds(lines, scope).map((r) => r.n));

/** How work with `count` failed review rounds passed. */
export const passedText = (count) =>
  `passed ${count ? `after ${count} fix round${count === 1 ? '' : 's'}` : 'with no fix rounds'}`;

/** A stdin line as a sub-line's text: trimmed, without a leading `- `. */
const subLineText = (l) => l.trim().replace(/^- /, '');

/** A decision's label, as a sub-line's text or as its line in the task file. */
const LABEL = /^(?: {2}- )?(?:slice|replaces):/;

/** The value of a decision's `slice:` or `replaces:` label among its lines, else undefined. */
export const labelOf = (lines, name) => new RegExp(`^ {2}- ${name}: *(\\S+)`, 'm').exec(lines.join('\n'))?.[1];

/** The decisions of `t`, each with the values of its labels. */
export const decisionsOf = (t) =>
  entriesOf(t, ID_SECTIONS.D, 'D\\d+').map((d) => ({
    ...d,
    slice: labelOf(d.lines, 'slice'),
    replaces: labelOf(d.lines, 'replaces'),
  }));

export const reaches = (decision, slice) => !decision.slice || decision.slice === slice;

/**
 * The last of `decisions` that replaces decision `id` in `slice`, else undefined: a newer decision replaces an older
 * one only where it applies itself. Everywhere the older one applies is its own `slice`, undefined for the whole task.
 */
export const replacementIn = (decisions, id, slice) =>
  decisions.findLast((d) => d.replaces === id && reaches(d, slice));

/** A label typed as a sub-line would skip the id checks below. */
function checkLabels(t, who, { slice }, subLines) {
  if (subLines.some((l) => LABEL.test(subLineText(l))))
    throw new Error(`${who}: set slice: and replaces: with --slice and --replaces, not as a sub-line`);
  if (slice !== undefined) lineOf(t, who, 'S', slice);
}

/** The entry types a newer entry can replace, by the letters of their ids. */
export const REPLACEABLE = { D: 'decision', AC: 'ac', W: 'work-item' };
const KIND_NAMES = { S: 'slice', D: 'decision', AC: 'criterion', W: 'work item' };

/** The line of entry `id`, which must be of `kind` and in the task file. */
function lineOf(t, who, kind, id) {
  const [entry] = new RegExp(`^${kind}\\d+$`).test(id) ? entriesOf(t, ID_SECTIONS[kind], id) : [];
  if (!entry) throw new Error(`${who}: no ${KIND_NAMES[kind]} '${id}'`);
  return entry.lines[0];
}

function refuseReplaced(who, id, line) {
  const by = replacedBy(line);
  if (by) throw new Error(`${who}: ${id} is already replaced by ${by}`);
}

/** The parts of an entry's line: up to its id, its icon and tag, its origin label, its text. */
function partsOf(line) {
  const kind = /[A-Z]+/.exec(line)[0];
  const own = { W: `${WORK_ICON} `, AC: `\\[(?:${ENTRY_TYPES.ac.tags.join('|')})\\] ` };
  const icon = own[kind] ?? `${ICON_PREFIX}\\[[a-z-]+\\] `;
  const parts = new RegExp(`^( *- [A-Z]+\\d+ )((?:${icon})?)((?:${ORIGIN_LABEL})?)(.*)$`).exec(line);
  return parts.slice(1);
}

/** Cross entry `id` out as replaced by `by`; a replaced criterion gives `by` its place on the slice lines. */
function replaceEntry(t, id, by) {
  const lines = t.split('\n');
  const at = entryAt(t, id);
  const [lead, old, label, text] = partsOf(lines[at]);
  const tag = /\[.*/.exec(old)?.[0] ?? '';
  lines[at] = `${lead}${TASK_FILE_ICONS.replaced} ${tag}${label}~~${text}~~ (replaced by ${by})`;
  const crossed = lines.join('\n');
  if (!id.startsWith('AC')) return crossed;
  return mapSections(crossed, ID_SECTIONS.S, (body) =>
    body.replace(/^- S\d+ .*/gm, (line) => line.replace(new RegExp(`\\b${id}\\b`, 'g'), by)),
  );
}

/** Cross decision `id` out when the labels say that another one replaces it everywhere it applies. */
export function crossOutReplaced(t, id) {
  const all = decisionsOf(t);
  const old = all.find((d) => d.id === id);
  if (!old || replacedBy(old.lines[0])) return t;
  const by = replacementIn(all, id, old.slice);
  return by ? replaceEntry(t, id, by.id) : t;
}

/** Undo the crossing out of the decision `by` replaced: its labels may now name another one, or a single slice. */
function restoreReplacedBy(t, by) {
  const crossed = new RegExp(
    `^(- D\\d+ )${TASK_FILE_ICONS.replaced} (?:\\[([a-z-]+)\\] )?(.*?)~~(.*)~~ \\(replaced by ${by}\\)$`,
    'gm',
  );
  return mapSections(t, ID_SECTIONS.D, (body) =>
    body.replace(crossed, (_, lead, tag, label, text) => `${lead}${tag ? `${tagged(t, tag)} ` : ''}${label}${text}`),
  );
}

/**
 * Append the next-numbered entry of `type`. `opts` holds the flags given, `input` the stdin lines: the first is the
 * entry's text, the rest become sub-lines. Returns the new text and the entry's id, when it has one.
 */
export function addEntry(t, type, opts, input) {
  const spec = ENTRY_TYPES[type];
  const extra = Object.keys(opts).find((k) => !spec.flags.includes(k));
  if (extra) throw new Error(`add ${type} does not take --${extra}`);
  if (opts.tag === undefined ? spec.tagRequired : !spec.tags.includes(opts.tag))
    throw new Error(`add ${type} needs --tag, one of ${spec.tags.join(', ')}`);
  if (!input.length) throw new Error(`add ${type} needs its text on stdin`);
  if ((spec.nested || type === 'work-item') && input.length > 1) throw new Error(`add ${type} takes one line of text`);
  if (type === 'decision') checkLabels(t, 'add decision', opts, input.slice(1));
  if (opts.replaces !== undefined) {
    const kind = Object.keys(REPLACEABLE).find((k) => REPLACEABLE[k] === type);
    refuseReplaced(`add ${type}`, opts.replaces, lineOf(t, `add ${type}`, kind, opts.replaces));
  }
  if (spec.once && findLine(t, [spec.section], (l) => l.startsWith(spec.prefix)) !== -1)
    throw new Error(`add ${type}: the task file already holds one`);
  const [first, ...more] = input;
  let text = first.trimStart();
  if (spec.flags.includes('from')) {
    refuseTypedLabel(`add ${type}`, text);
    text = `${originLabel(t, opts, `add ${type}`)} ${text}`;
  }
  const flagged = (key) => (opts[key] === undefined ? [] : [`${key}: ${opts[key]}`]);
  const subs = [
    ...flagged('interface'),
    ...flagged('test'),
    ...more.map(subLineText),
    ...flagged('slice'),
    ...(type === 'decision' ? flagged('replaces') : []),
  ].map((l) => `  - ${l}`);
  let id;
  const number = (letters) =>
    `${letters}${nextNumber(sectionsText(t, ID_SECTIONS[letters]), new RegExp(`^- ${letters}(\\d+) `, 'gm'))}`;
  const entry = (lines) => (log) => [...log, ...lines];
  let change;
  let section = spec.section;
  if (type === 'decision' || type === 'assumption') {
    id = number(type === 'decision' ? 'D' : 'A');
    change = entry([`- ${id} ${tagged(t, opts.tag)} ${text}`, ...subs]);
  } else if (type === 'ac') {
    id = number('AC');
    change = entry([`- ${id}${opts.tag ? ` [${opts.tag}]` : ''} ${text}`, ...subs]);
  } else if (type === 'slice') {
    id = number('S');
    change = (lines) => insertBefore(lines, HEADING_LINES, `- ${id} ${tagged(t, 'todo')} ${text}`, ...subs);
  } else if (type === 'work-item') {
    id = `W${nextNumber(sectionsText(t, ID_SECTIONS.W), /^ *- W(\d+) /gm)}`;
    const sliced = hasSlices(t);
    const slice = opts.slice ?? (opts.replaces && sliceOf(t, opts.replaces));
    if (sliced !== (slice !== undefined))
      throw new Error(
        sliced
          ? 'add work-item: this task has slices, so it needs --slice S<n> or --slice whole'
          : `add work-item: no slice '${slice}'`,
      );
    section = sliced ? 'Slices' : spec.section;
    const line = `- ${id} ${TODO} ${text}`;
    const parent = headingFor(t, slice);
    change = (lines) =>
      parent ? placeUnder(lines, parent, `  ${line}`, 'add work-item') : insertBefore(lines, HEADING_LINES, line);
  } else if (type === 'round') {
    if (opts.scope !== undefined && !new RegExp(`^${ROUND_SCOPE}$`).test(opts.scope))
      throw new Error(`add round: --scope is a slice (S2), several (S1,S2) or whole, not '${opts.scope}'`);
    change = (log) => {
      id = `R${nextRoundNumber(log, opts.scope)}`;
      return [...log, `- ${opts.scope ? `${opts.scope} ` : ''}${id}: ${text}`, ...subs];
    };
  } else if (spec.nested) {
    change = (log) => {
      const round = log.findLastIndex(roundOf);
      if (round === -1) throw new Error(`add ${type}: no review round to attach it to`);
      let end = round + 1;
      while (log[end]?.startsWith('  ')) end++;
      const n = nextNumber(log.slice(round, end).join('\n'), /^ {2}- U(\d+) /gm);
      id = type === 'finding' ? `U${n}` : undefined;
      return log.toSpliced(end, 0, `  - ${id ?? spec.label} ${text}`);
    };
  } else change = entry([`${spec.prefix}${text}${spec.suffix ?? ''}`, ...subs]);
  let next = t;
  if (opts.resolves !== undefined) {
    const resolved = (l) => [l, withoutLabel(l)].includes(`- ${opts.resolves} — pending`);
    if (!sectionBody(t, 'Open questions').split('\n').some(resolved))
      throw new Error(`add ${type}: no open question '${opts.resolves}'`);
    next = changeLines(t, 'Open questions', (lines) => lines.filter((l) => !resolved(l)));
  }
  const added = changeLines(next, section, change);
  if (opts.replaces === undefined) return { text: added, id };
  return {
    text: type === 'decision' ? crossOutReplaced(added, opts.replaces) : replaceEntry(added, opts.replaces, id),
    id,
  };
}

/** Set a work item to todo or done, a slice to todo, tested or passed (with its icon). */
export function markEntry(t, id, state) {
  if (/^W\d+$/.test(id ?? '')) {
    if (!['todo', 'done'].includes(state)) throw new Error('mark: the state of a work item is todo or done');
    const item = new RegExp(`^(${ENTRY_START.W}${id}) (?:${WORK_ICON}[ \\t]+)?`);
    const lines = t.split('\n');
    const at = findLine(t, ID_SECTIONS.W, (l) => item.test(l));
    if (at === -1) throw new Error(`mark: ${id} not found`);
    refuseReplaced('mark', id, lines[at]);
    lines[at] = lines[at].replace(item, (_, lead) => `${lead} ${state === 'done' ? DONE : TODO} `);
    return lines.join('\n');
  }
  if (!/^S\d+$/.test(id ?? '')) throw new Error('mark: expected a slice id (S<n>) or a work item id (W<n>)');
  if (!['todo', 'tested', 'passed'].includes(state)) throw new Error('mark: the state is todo, tested or passed');
  const line = new RegExp(`^- ${id} ${ICON_PREFIX}\\[(?:todo|tested|passed)\\]`);
  const lines = t.split('\n');
  const at = findLine(t, ID_SECTIONS.S, (l) => line.test(l));
  if (at === -1) throw new Error(`mark: ${id} not found`);
  lines[at] = lines[at].replace(line, () => `- ${id} ${tagged(t, state)}`);
  return lines.join('\n');
}

/** The end of the block indented under the line at `at`. */
function blockEnd(lines, at) {
  const deeper = `${/^ */.exec(lines[at])[0]}  `;
  let end = at + 1;
  while (lines[end]?.startsWith(deeper)) end++;
  return end;
}

/** What each kind of entry has before its id: its own indentation, so a sub-line that starts with an id is not taken for one, and a round's scope before it. */
const ENTRY_START = { D: '- ', A: '- ', AC: '- ', S: '- ', W: '(?: {2})?- ', R: `- (?:${ROUND_SCOPE} )?`, U: ' {2}- ' };

/** The index of the line of entry `id` in `t`, else -1. */
function entryAt(t, id) {
  const kind = /^[A-Z]+/.exec(id)[0];
  return findLine(t, ID_SECTIONS[kind], (l) => new RegExp(`^${ENTRY_START[kind]}${id} `).test(l));
}

/** The list entries of the named sections whose id matches `id`: each its line and the lines indented under it. */
export function entriesOf(t, names, id) {
  const lines = sectionsText(t, names).split('\n');
  const start = new RegExp(`^${ENTRY_START[/^[A-Z]+/.exec(id)[0]]}(${id})\\b`);
  return lines.flatMap((line, at) => {
    const found = start.exec(line);
    return found ? [{ id: found[1], lines: lines.slice(at, blockEnd(lines, at)) }] : [];
  });
}

/** The parent of a work item given for `slice`, `whole` or, in a task without slices, nothing. */
const headingFor = (t, slice) =>
  slice && slice !== 'whole' ? slice : fixesMinors(t) ? MINOR_FIXES_LINE : slice && WHOLE_BRANCH_LINE;

/** The slice whose list holds work item `id`, `whole` for a heading line; undefined when it is under neither. */
function sliceOf(t, id) {
  const lines = sectionBody(t, 'Slices').split('\n');
  const at = lines.findIndex((l) => l.startsWith(`  - ${id} `));
  const parent = lines.findLast((l, i) => i < at && !l.startsWith('  '));
  return HEADING_LINES.includes(parent) ? 'whole' : /^- (S\d+) /.exec(parent)?.[1];
}

/** Move finding `id` from round `from` (default: the last one) to just after the last finding of round `round`; it keeps its number unless the target round uses it. */
function moveFinding(t, id, round, from) {
  let moved;
  const text = changeLines(t, 'Review log', (log) => {
    const first = log.findLastIndex((l) => l.startsWith(SCOPE_CHANGE)) + 1;
    const rounds = log.flatMap((l, at) => {
      const name = roundOf(l)?.name;
      return name ? [{ name, at }] : [];
    });
    const find = (given) => rounds.findLast((r) => r.name === roundName(given) && r.at >= first);
    const target = find(round);
    if (!target) throw new Error(`edit: no round ${roundName(round)}`);
    const source = from === undefined ? rounds.at(-1) : find(from);
    if (!source)
      throw new Error(from === undefined ? 'edit: no review round to move from' : `edit: no round ${roundName(from)}`);
    if (source.at === target.at) throw new Error(`edit: ${id} is already in ${target.name}`);
    const k = log.slice(source.at + 1, blockEnd(log, source.at)).findIndex((l) => l.startsWith(`  - ${id} `));
    if (k === -1) throw new Error(`edit: ${id} not found in ${source.name}`);
    const line = log[source.at + 1 + k];
    const rest = log.toSpliced(source.at + 1 + k, 1);
    const at = target.at - (source.at < target.at ? 1 : 0);
    const block = rest.slice(at + 1, blockEnd(rest, at));
    const used = block.join('\n');
    const end = at + 1 + (block.findLastIndex((l) => /^ {2}- U\d+ /.test(l)) + 1 || block.length);
    const n = new RegExp(`^  - ${id} `, 'm').test(used) ? nextNumber(used, /^ {2}- U(\d+) /gm) : Number(id.slice(1));
    moved = `U${n}`;
    return rest.toSpliced(end, 0, `  - ${moved}${line.slice(line.indexOf(' ', 4))}`);
  });
  return { text, id: moved };
}

/**
 * Replace the text of a decision, assumption, criterion, slice or work item; the tag of a criterion, decision or
 * assumption (a decision's or assumption's icon with it); a criterion's `interface:` and `test:` sub-lines; all sub-lines
 * of a decision or assumption (`subLines`, which leaves a decision's labels); a decision's `slice:` and `replaces:`
 * labels. Move a work item with `slice`, a finding with `round` and `from`.
 * Returns the new text and the finding's id after a move.
 */
export function editEntry(t, id, { text, interface: iface, test, tag, slice, replaces, subLines, round, from }) {
  if (!/^(?:D|A|AC|S|W|U)\d+$/.test(id ?? ''))
    throw new Error('edit: expected an id such as D1, A1, AC1, S1, W1 or U1');
  const kind = id.replace(/\d+$/, '');
  const ruled = [
    ['interface', iface, ['AC']],
    ['test', test, ['AC']],
    ['tag', tag, ['AC', 'D', 'A']],
    ['sub-lines', subLines, ['D', 'A']],
    ['replaces', replaces, ['D']],
    ['round', round, ['U']],
    ['from', from, ['U']],
  ];
  for (const [key, value, kinds] of ruled)
    if (value !== undefined && !kinds.includes(kind)) throw new Error(`edit ${id} does not take --${key}`);
  if (kind === 'U') {
    if (round === undefined)
      throw new Error(from === undefined ? `edit ${id} needs --round` : 'edit: --from needs --round');
    if (text !== undefined || slice !== undefined) throw new Error(`edit ${id} takes only --round and --from`);
    return moveFinding(t, id, round, from);
  }
  if (slice !== undefined && kind !== 'D') {
    if (kind !== 'W') throw new Error(`edit ${id} does not take --slice: only a work item can move`);
    if (!hasSlices(t)) throw new Error('edit: this task has no slices to move a work item to');
  }
  const kinds = kind === 'AC' ? ENTRY_TYPES.ac.tags : kind === 'D' ? DECISION_TAGS : ASSUMPTION_TAGS;
  if (tag !== undefined && !kinds.includes(tag)) throw new Error(`edit ${id} --tag needs one of ${kinds.join(', ')}`);
  const lines = t.split('\n');
  const at = entryAt(t, id);
  if (at === -1) throw new Error(`edit: ${id} not found`);
  refuseReplaced('edit', id, lines[at]);
  if (kind === 'D') checkLabels(t, 'edit', { slice }, subLines ?? []);
  if (replaces === id) throw new Error(`edit: ${id} cannot replace itself`);
  if (replaces !== undefined) {
    const line = lineOf(t, 'edit', 'D', replaces);
    if (replacedBy(line) !== id) refuseReplaced('edit', replaces, line);
  }
  if (text !== undefined) refuseTypedLabel(`edit ${id}`, text);
  if (text !== undefined || tag !== undefined) {
    const [lead, old, label, rest] = partsOf(lines[at]);
    const swapped = kind === 'AC' ? `[${tag}] ` : `${tagged(t, tag)} `;
    lines[at] = lead + (tag === undefined ? old : swapped) + label + (text?.trimStart() ?? rest);
  }
  if (subLines !== undefined) {
    const end = blockEnd(lines, at);
    const labels = kind === 'D' ? lines.slice(at + 1, end).filter((l) => LABEL.test(l)) : [];
    lines.splice(at + 1, end - at - 1, ...subLines.map((l) => `  - ${subLineText(l)}`), ...labels);
  }
  for (const [key, value] of [
    ['interface', iface],
    ['test', test],
    ['slice', kind === 'D' ? slice : undefined],
    ['replaces', replaces],
  ]) {
    if (value === undefined) continue;
    const subs = lines.slice(at + 1, blockEnd(lines, at));
    const own = subs.findIndex((l) => l.startsWith(`  - ${key}:`));
    const after = key === 'test' ? subs.findIndex((l) => l.startsWith('  - interface:')) : -1;
    if (own === -1) lines.splice(at + 1 + (after + 1), 0, `  - ${key}: ${value}`);
    else lines[at + 1 + own] = `  - ${key}: ${value}`;
  }
  const edited = lines.join('\n');
  if (slice === undefined && replaces === undefined) return { text: edited };
  if (kind === 'D') {
    const all = decisionsOf(edited);
    const target = all.find((d) => d.id === id).replaces;
    const before = all.filter((d) => replacedBy(d.lines[0]) === id);
    const changed = [...before.map((d) => d.id), target, id];
    return { text: changed.reduce((acc, d) => crossOutReplaced(acc, d), restoreReplacedBy(edited, id)) };
  }
  const under = sliceOf(edited, id);
  if (!under) throw new Error(`edit: ${id} is not under a slice`);
  if (under === slice) throw new Error(`edit: ${id} is already under ${slice}`);
  return {
    text: changeLines(edited, 'Slices', (body) => {
      const old = body.findIndex((l) => l.startsWith(`  - ${id} `));
      return placeUnder(body.toSpliced(old, 1), headingFor(edited, slice), body[old], 'edit');
    }),
  };
}

/** In the header of a task file whose folder takes its decision details, also before the folder is there. */
export const FOLDER_MARK = '<!-- loopwright: the folder named after this file holds the rest of this task -->';

function markFolder(t) {
  const head = header(t);
  return `${head.trimEnd()}\n\n${FOLDER_MARK}\n\n${t.slice(head.length)}`;
}

/** A file of an older version in the layout with a folder: marked, and its open questions before the decisions. */
export function withFolderLayout(t) {
  if (header(t).includes(FOLDER_MARK)) return t;
  const marked = markFolder(t);
  const [questions, decisions] = ['Open questions', 'Decisions'].map((name) => headingAt(marked, name)?.index ?? -1);
  if (decisions === -1 || questions < decisions) return marked;
  const { to } = sectionSpan(marked, 'Open questions');
  const others = `${marked.slice(decisions, questions)}${marked.slice(to)}`.trimEnd();
  return `${marked.slice(0, decisions)}${marked.slice(questions, to).trimEnd()}\n\n${others}\n`;
}

const TARGET_LINES = 250;
/** The first line of the progress block, and the length warning when one is under it. */
const UNDER_NOW = /^(<!-- loopwright progress[^\n]*-->\n[^\n]*\n)(?:\n\*\*Too long:\*\*[^\n]*\n)?/m;

/** The main file `t` with the length warning under its Now line, or without one when it is short enough. */
export function withLengthWarning(t) {
  const text = t.replace(UNDER_NOW, '$1');
  const length = text.trimEnd().split('\n').length;
  if (length <= TARGET_LINES) return text;
  // The warning and the blank line before it are lines of the file too.
  const withWarning = length + 2;
  const sections = text.split(/^## /m).slice(1);
  const lengths = sections.map((s) => s.trimEnd().split('\n').length);
  const [longest] = sections[lengths.indexOf(Math.max(...lengths))].split('\n');
  const warning = `**Too long:** this file has ${withWarning} lines, the target is ${TARGET_LINES}; its longest section is ${longest}.`;
  return text.replace(UNDER_NOW, (now) => `${now}\n${warning}\n`);
}

/** A new task file: the title and the kind; `fillTask` adds the rest. */
export const skeleton = (title, kind) => `# ${title}\n\n\`\`\`yaml\n${SETTING_ICONS.kind} kind: ${kind}\n\`\`\`\n`;

/**
 * Bring a new file or a proposed stub to a task file at Plan: active, the settings the plan fills in later set to
 * pending, the folder mark, and every empty section. What the stub already has (kind, plan, links, goal, evidence) is
 * kept.
 */
export function fillTask(t, { profile, worktree, base }) {
  const settings = [
    ['status', 'active', true],
    ['stage', 'plan', true],
    ['plan', 'draft'],
    ['tier', 'pending'],
    ['profile', profile ?? 'pending', profile !== undefined],
    ['two-pass', 'pending'],
    ['fix-round cap', 'pending'],
    ['checks', 'pending'],
    ['worktree', worktree, true],
    ['base commit', base, true],
  ];
  const withSettings = settings.reduce(
    (text, [key, value, force]) =>
      force || settingValue(header(text), key) === undefined ? setSetting(text, key, value) : text,
    t,
  );
  const fix = settingValue(header(withSettings), 'kind') === 'fix';
  return [
    'Goal',
    'Decisions',
    'Assumptions',
    'Acceptance criteria',
    'Review log',
    'Open questions',
    ...(fix ? ['Bug report', 'Root cause', 'Follow-ups', 'Evidence'] : []),
  ].reduce((text, name) => ensureSection(text, name), markFolder(withSettings));
}

const nestedOfRounds = (label) => (log) => {
  let round;
  return log.flatMap((l) => {
    round = roundOf(l)?.name ?? round;
    return l.startsWith(`  - ${label} `) ? [`${round} ${l.slice(4)}`] : [];
  });
};
/** What `log <part>` prints of the Review log lines. */
const LOG_PARTS = {
  rounds: (log) => log.filter(roundOf),
  minor: nestedOfRounds(ENTRY_TYPES.minor.label),
  sibling: nestedOfRounds(ENTRY_TYPES.sibling.label),
  answer: (log) => {
    const at = log.findIndex((l) => l.startsWith(MINOR_ANSWER));
    return at === -1 ? [] : log.slice(at, blockEnd(log, at));
  },
};
export const LOG_PART_NAMES = Object.keys(LOG_PARTS);

/** The lines of the Review log, or only those of `part`, each finding with its round. */
export function logLines(t, part) {
  const body = sectionBody(t, 'Review log');
  const log = body ? body.split('\n') : [];
  return part ? LOG_PARTS[part](log) : log;
}
