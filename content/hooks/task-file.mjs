// Task-file edits behind the writer commands of lw.mjs. Every function maps the file's text (LF line endings) to its
// next text, or throws a message for the user; icons are written only in a file that has the yaml settings fence, except a work item's.
import { ICON_PREFIX, TASK_FILE_ICONS, settingValue } from './lib.mjs';

const { settings: SETTING_ICONS, headings: HEADING_ICONS, tags: TAG_ICONS } = TASK_FILE_ICONS;
const [TODO, DONE] = [TAG_ICONS.todo, TAG_ICONS.passed];
// A work item's state is its icon alone: written in every task file, read here and in lw.mjs.
export const WORK_ICON = `(?:${TODO}|${DONE})`;

export const SETTING_KEYS = Object.keys(SETTING_ICONS);
/** Section names in the order a new heading is placed. */
export const SECTION_NAMES = [
  'Goal',
  'Bug report',
  'Root cause',
  'Evidence',
  'Decisions',
  'Assumptions',
  'Acceptance criteria',
  'Work items',
  'Slices',
  'Review log',
  'Open questions',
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

const headingRe = (name) => new RegExp(`^## ${ICON_PREFIX}${name}[ \\t]*$`, 'm');

/** Add the section's heading when missing, before the first later section of the template order (else last). */
export function ensureSection(t, name) {
  if (headingRe(name).test(t)) return t;
  const heading = `## ${icon(t, HEADING_ICONS, name)}${name}`;
  const later = SECTION_NAMES.slice(SECTION_NAMES.indexOf(name) + 1)
    .map((n) => headingRe(n).exec(t))
    .filter(Boolean);
  const at = Math.min(...later.map((m) => m.index));
  return later.length ? `${t.slice(0, at)}${heading}\n\n${t.slice(at)}` : `${t.replace(/\n*$/, '\n')}\n${heading}\n`;
}

function sectionSpan(t, name) {
  const m = headingRe(name).exec(t);
  const from = m.index + m[0].length;
  const next = t.slice(from).search(/^## /m);
  return { from, to: next === -1 ? t.length : from + next };
}

const sectionBody = (t, name) => {
  const { from, to } = sectionSpan(t, name);
  return t.slice(from, to).trim();
};

/** Replace the section's body with the lines `change` returns for the current ones; creates a missing section. */
function changeLines(t, name, change) {
  const text = ensureSection(t, name);
  const body = sectionBody(text, name);
  const lines = change(body ? body.split('\n') : []).join('\n');
  const { from, to } = sectionSpan(text, name);
  return `${text.slice(0, from)}${lines ? `\n\n${lines}\n` : '\n'}${to < text.length ? '\n' : ''}${text.slice(to)}`;
}

export const writeSection = (t, name, body, append) =>
  changeLines(t, name, (lines) => [...(append ? lines : []), ...(body ? body.split('\n') : [])]);

const DECISION_TAGS = ['asked', 'batch-confirmed', 'overridden'];
const ASSUMPTION_TAGS = ['confirmed', 'batch-confirmed', 'overridden'];

/** `flags`: the options an entry type takes; `tags`: its allowed `--tag` values; `section`: where it is appended. */
const ENTRY_TYPES = {
  decision: { section: 'Decisions', flags: ['tag', 'resolves'], tags: DECISION_TAGS, tagRequired: true },
  assumption: { section: 'Assumptions', flags: ['tag', 'resolves'], tags: ASSUMPTION_TAGS, tagRequired: true },
  question: { section: 'Open questions', flags: [], prefix: '- ', suffix: ' — pending' },
  ac: { section: 'Acceptance criteria', flags: ['tag', 'interface', 'test'], tags: ['repro', 'regression'] },
  slice: { section: 'Slices', flags: [] },
  'work-item': { section: 'Work items', flags: ['slice'] },
  round: { section: 'Review log', flags: ['scope'] },
  finding: { section: 'Review log', flags: [], nested: true },
  sibling: { section: 'Review log', flags: [], nested: true },
  'scope-change': { section: 'Review log', flags: [], prefix: '- Scope change: ' },
  followup: { section: 'Follow-ups', flags: [], prefix: '- ' },
};
export const WHOLE_BRANCH_LINE = '- Whole branch';
export const ENTRY_NAMES = Object.keys(ENTRY_TYPES);

const hasSlices = (t) => headingRe('Slices').test(t) && /^- S\d+ /m.test(sectionBody(t, 'Slices'));

/** `lines` with `line` added at the end of the slice's (or the Whole branch line's) block; `who` prefixes the error. */
function placeUnderSlice(lines, slice, line, who) {
  const wholeBranch = slice === 'whole';
  if (wholeBranch && !lines.includes(WHOLE_BRANCH_LINE)) lines = [...lines, WHOLE_BRANCH_LINE];
  const at = lines.findIndex((l) => (wholeBranch ? l === WHOLE_BRANCH_LINE : l.startsWith(`- ${slice} `)));
  if (at === -1) throw new Error(`${who}: no slice '${slice}'`);
  let end = at + 1;
  while (lines[end]?.startsWith('  ')) end++;
  return lines.toSpliced(end, 0, line);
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
  const [text, ...more] = input;
  const subs = [
    ...(opts.interface === undefined ? [] : [`interface: ${opts.interface}`]),
    ...(opts.test === undefined ? [] : [`test: ${opts.test}`]),
    ...more,
  ].map((l) => `  - ${l}`);
  let id;
  const number = (letters) => `${letters}${nextNumber(t, new RegExp(`^- ${letters}(\\d+) `, 'gm'))}`;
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
    change = (lines) => {
      const whole = lines.indexOf(WHOLE_BRANCH_LINE);
      return lines.toSpliced(whole === -1 ? lines.length : whole, 0, `- ${id} ${tagged(t, 'todo')} ${text}`, ...subs);
    };
  } else if (type === 'work-item') {
    id = `W${nextNumber(t, /^ *- W(\d+) /gm)}`;
    const sliced = hasSlices(t);
    if (sliced !== (opts.slice !== undefined))
      throw new Error(
        sliced
          ? 'add work-item: this task has slices, so it needs --slice S<n>'
          : `add work-item: no slice '${opts.slice}'`,
      );
    section = sliced ? 'Slices' : spec.section;
    change = (lines) =>
      sliced
        ? placeUnderSlice(lines, opts.slice, `  - ${id} ${TODO} ${text}`, 'add work-item')
        : [...lines, `- ${id} ${TODO} ${text}`];
  } else if (type === 'round') {
    change = (log) => {
      const rounds = log
        .slice(log.findLastIndex((l) => l.startsWith('- Scope change:')) + 1)
        .map((l) => /^- R(\d+)(?: (\S+))?:/.exec(l))
        .filter((m) => m && m[2] === opts.scope);
      id = `R${1 + Math.max(0, ...rounds.map((m) => Number(m[1])))}`;
      return [...log, `- ${id}${opts.scope ? ` ${opts.scope}` : ''}: ${text}`, ...subs];
    };
  } else if (spec.nested) {
    change = (log) => {
      const round = log.findLastIndex((l) => /^- R\d+/.test(l));
      if (round === -1) throw new Error(`add ${type}: no review round to attach it to`);
      let end = round + 1;
      while (log[end]?.startsWith('  ')) end++;
      const n = nextNumber(log.slice(round, end).join('\n'), /^ {2}- U(\d+) /gm);
      id = type === 'finding' ? `U${n}` : undefined;
      return log.toSpliced(end, 0, type === 'finding' ? `  - ${id} ${text}` : `  - Sibling ${text}`);
    };
  } else change = entry([`${spec.prefix}${text}${spec.suffix ?? ''}`, ...subs]);
  let next = t;
  if (opts.resolves !== undefined) {
    const pending = `- ${opts.resolves} — pending`;
    if (!headingRe('Open questions').test(t) || !sectionBody(t, 'Open questions').split('\n').includes(pending))
      throw new Error(`add ${type}: no open question '${opts.resolves}'`);
    next = changeLines(t, 'Open questions', (lines) => lines.filter((l) => l !== pending));
  }
  return { text: changeLines(next, section, change), id };
}

/** Set a work item to todo or done, a slice to todo, tested or passed (with its icon). */
export function markEntry(t, id, state) {
  if (/^W\d+$/.test(id ?? '')) {
    if (!['todo', 'done'].includes(state)) throw new Error('mark: the state of a work item is todo or done');
    const item = new RegExp(`^( *- ${id}) (?:${WORK_ICON}[ \\t]+)?`, 'm');
    if (!item.test(t)) throw new Error(`mark: ${id} not found`);
    return t.replace(item, (_, lead) => `${lead} ${state === 'done' ? DONE : TODO} `);
  }
  if (!/^S\d+$/.test(id ?? '')) throw new Error('mark: expected a slice id (S<n>) or a work item id (W<n>)');
  if (!['todo', 'tested', 'passed'].includes(state)) throw new Error('mark: the state is todo, tested or passed');
  const line = new RegExp(`^- ${id} ${ICON_PREFIX}\\[(?:todo|tested|passed)\\]`, 'm');
  if (!line.test(t)) throw new Error(`mark: ${id} not found`);
  return t.replace(line, () => `- ${id} ${tagged(t, state)}`);
}

/** Replace the text of a decision, assumption, criterion, slice or work item, a criterion's tag, and/or its `interface:` and `test:` sub-lines; move a work item with `slice`. */
export function editEntry(t, id, { text, interface: iface, test, tag, slice }) {
  if (!/^(?:D|A|AC|S|W)\d+$/.test(id ?? '')) throw new Error('edit: expected an id such as D1, A1, AC1, S1 or W1');
  for (const [key, value] of [
    ['interface', iface],
    ['test', test],
    ['tag', tag],
  ])
    if (value !== undefined && !id.startsWith('AC')) throw new Error(`edit ${id} does not take --${key}`);
  if (slice !== undefined) {
    if (!id.startsWith('W')) throw new Error(`edit ${id} does not take --slice: only a work item can move`);
    if (!hasSlices(t)) throw new Error('edit: this task has no slices to move a work item to');
  }
  const kinds = ENTRY_TYPES.ac.tags;
  if (tag !== undefined && !kinds.includes(tag)) throw new Error(`edit ${id} --tag needs one of ${kinds.join(', ')}`);
  const lines = t.split('\n');
  const at = lines.findIndex((l) => new RegExp(`^ *- ${id} `).test(l));
  if (at === -1) throw new Error(`edit: ${id} not found`);
  if (text !== undefined || tag !== undefined) {
    const own = id.startsWith('AC') ? `\\[(?:${kinds.join('|')})\\] ` : `${ICON_PREFIX}\\[[a-z-]+\\] `;
    const [, lead, old, rest] = new RegExp(`^( *- ${id} )((?:${id[0] === 'W' ? `${WORK_ICON} ` : own})?)(.*)$`).exec(
      lines[at],
    );
    lines[at] = lead + (tag === undefined ? old : `[${tag}] `) + (text ?? rest);
  }
  for (const [key, value] of [
    ['interface', iface],
    ['test', test],
  ]) {
    if (value === undefined) continue;
    let end = at + 1;
    while (lines[end]?.startsWith('  ')) end++;
    const subs = lines.slice(at + 1, end);
    const own = subs.findIndex((l) => l.startsWith(`  - ${key}:`));
    const after = key === 'test' ? subs.findIndex((l) => l.startsWith('  - interface:')) : -1;
    if (own === -1) lines.splice(at + 1 + (after + 1), 0, `  - ${key}: ${value}`);
    else lines[at + 1 + own] = `  - ${key}: ${value}`;
  }
  const edited = lines.join('\n');
  if (slice === undefined) return edited;
  return changeLines(edited, 'Slices', (body) => {
    const from = body.findIndex((l) => l.startsWith(`  - ${id} `));
    if (from === -1) throw new Error(`edit: ${id} is not under a slice`);
    const parent = body.findLast((l, i) => i < from && !l.startsWith('  '));
    if (slice === 'whole' ? parent === WHOLE_BRANCH_LINE : parent.startsWith(`- ${slice} `))
      throw new Error(`edit: ${id} is already under ${slice}`);
    return placeUnderSlice(body.toSpliced(from, 1), slice, body[from], 'edit');
  });
}

/** A new task file: the title and the kind; `fillTask` adds the rest. */
export const skeleton = (title, kind) => `# ${title}\n\n\`\`\`yaml\n${SETTING_ICONS.kind} kind: ${kind}\n\`\`\`\n`;

/**
 * Bring a new file or a proposed stub to a task file at Plan: active, the settings the plan fills in later set to
 * pending, and every empty section. What the stub already has (kind, plan, links, goal, evidence) is kept.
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
  const fix = settingValue(header(t), 'kind') === 'fix';
  return [
    'Goal',
    'Decisions',
    'Assumptions',
    'Acceptance criteria',
    'Review log',
    'Open questions',
    ...(fix ? ['Bug report', 'Root cause', 'Follow-ups', 'Evidence'] : []),
  ].reduce((text, name) => ensureSection(text, name), withSettings);
}
