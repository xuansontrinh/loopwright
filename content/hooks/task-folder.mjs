// The folder next to a task file, named after it: what the file keeps out of its own way. joinTask and splitTask map
// between the main file with the files of its folder and the text of a task in one file (LF line endings), which every
// edit and reader works on.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { TASK_FILE_ICONS, settingValue, writeFileAtomic } from './lib.mjs';
import {
  CLOSED,
  FOLDER_MARK,
  ID_SECTIONS,
  MINOR_ANSWER,
  MINOR_FIXES_LINE,
  SCOPE_CHANGE,
  WENT_BACK,
  WHOLE_BRANCH,
  WHOLE_BRANCH_LINE,
  changeLines,
  crossOutReplaced,
  entriesOf,
  hasSlices,
  header,
  labelOf,
  passedText,
  pickedMinors,
  replacedBy,
  roundOf,
  sectionBody,
  sliceEntries,
  sliceMarks,
  withFolderLayout,
  withLengthWarning,
} from './task-file.mjs';

const DETAILS_START = `# Decision details

The line of each decision is copied from the main file at every write: change it there, not here. Replaced decisions
(crossed out) and those of finished slices are only here.

`;
/** Ends the line of a decision that comes back: until the main file is written, its text is only in decisions.md. */
const COMES_BACK = ' <!-- no longer replaced -->';
const DETAILS_LINK = '- Reasons, rejected options, replaced decisions and those of finished slices: ';
const DETAILS_LINE = /^- Reasons, rejected options.*: \[decisions\.md\]\(/;

/**
 * The files of the folder by name. A piece of work has a file of its own: a slice, a task without slices, whole-branch
 * work, and the fixes of the picked minor findings.
 */
const [DETAILS, TASK, WHOLE, MINORS] = ['decisions', 'task', 'whole-branch', 'minor-fixes'];
const FILE_NAME = /^(decisions|S\d+|task|whole-branch|minor-fixes)\.md$/;
/** A task of an older version as it was before its file switched to the folder: only for the user, never read here. */
const FULL_COPY = 'full-copy.md';
const TITLES = { [TASK]: 'Whole task', [WHOLE]: 'Whole branch', [MINORS]: 'Minor fixes' };
const PIECE_NOTE =
  '<!-- loopwright: moved out of the main file. "log 3" after an entry is its place in the whole review log. -->';

const [CRITERIA, WORK, LOG] = ['Acceptance criteria', 'Work items', 'Review log'];
/** Ends the first line of a Review log entry in a piece's file: its place among all entries of the log. */
const PLACE = / <!-- log (\d+) -->$/;
const SHARED = '- Rounds stored with another slice: ';
const EARLIER = '- Findings of ';
const FINISHED = '- Rounds of finished work: ';
const LOG_LINK = new RegExp(`^(?:${EARLIER}|${FINISHED}).*\\.md\\]\\([^()\\s]*\\)$`);
/** What the line of a finished piece of work has after its title. */
const RESULT = / — [^—]*: \[([\w-]+)\.md\]\([^()\s]*\)$/;

/** The folder of the task file at `file`; a name without `.md` gets an ending, or the two would share one path. */
export const folderOf = (file) => (file.endsWith('.md') ? file.slice(0, -3) : `${file}-files`);

const decisionKey = (line) => /^- (D\d+)\b/.exec(line)?.[1];
const criterionKey = (line) => /^- (AC\d+)\b/.exec(line)?.[1];
const workKey = (line) =>
  line === WHOLE_BRANCH_LINE || line === MINOR_FIXES_LINE ? line : /^- ([SW]\d+)\b/.exec(line)?.[1];
const logKey = (line) => roundOf(line)?.name ?? (line.startsWith('- ') ? line : undefined);
/** In a piece's file only a round, or an entry with its place, belongs to the log; any other line is a note there. */
const storedLogKey = (line) =>
  PLACE.test(line) || roundOf(line)
    ? placedKey(placeOf({ lines: [line] }), logKey(line.replace(PLACE, '')))
    : undefined;
/** Two entries can have the same text, such as a scope change, so the place in the log tells stored ones apart. */
const placedKey = (place, key) => `${place} ${key}`;
const STORED_KEYS = { [CRITERIA]: criterionKey, [WORK]: workKey, [LOG]: storedLogKey };

/** `lines` as blocks: an entry (a line with a key) with the lines indented under it, or one other line. */
function blocksOf(lines, keyOf) {
  const blocks = [];
  for (const line of lines) {
    const key = keyOf(line);
    if (!key && blocks.at(-1)?.key && line.startsWith('  ')) blocks.at(-1).lines.push(line);
    else blocks.push({ key, lines: [line] });
  }
  return blocks;
}

const sectionLines = (t, name) => {
  const body = sectionBody(t, name);
  return body ? body.split('\n') : [];
};
const sectionBlocks = (t, name, keyOf) => blocksOf(sectionLines(t, name), keyOf);
const linesOf = (blocks) => blocks.flatMap((b) => b.lines);
const idsIn = (t) => new Set(entriesOf(t, ID_SECTIONS.D, 'D\\d+').map((d) => d.id));

/** `change` applied to a section's lines; a section it leaves as it is keeps its blank lines, or stays missing. */
function setLines(t, name, change) {
  const old = sectionLines(t, name);
  const next = change(old);
  return next.join('\n') === old.join('\n') ? t : changeLines(t, name, () => next);
}

/** Orders the entries of a list: ids by number, the headings of work on the whole task after them. */
const numberOf = ({ key }) =>
  key === WHOLE_BRANCH_LINE ? 1e9 : key === MINOR_FIXES_LINE ? 1e9 + 1 : Number(/\d+$/.exec(key)[0]);
const placeOf = ({ lines }) => Number(PLACE.exec(lines[0])?.[1] ?? Infinity);

/** Put `block` before the first entry of a higher rank, else after the last entry. */
function insertBlock(blocks, block, rank = numberOf) {
  const higher = blocks.findIndex((b) => b.key && rank(b) > rank(block));
  const last = blocks.findLastIndex((b) => b.key);
  blocks.splice(higher !== -1 ? higher : last !== -1 ? last + 1 : blocks.length, 0, block);
}

/** The pieces of work that have left the main file: the ones its lines link to. */
const linkedPieces = (main) =>
  [...sectionLines(main, 'Slices'), ...sectionLines(main, WORK)].flatMap((l) => RESULT.exec(l)?.[1] ?? []);

/** The criteria part of a slice's line, which its line in the main file does not show once the slice is finished. */
const criteriaPart = (line) => / — [^—]*\bAC\d[^—]*$/.exec(line)?.[0] ?? '';
const withoutCriteria = (line) => line.slice(0, line.length - criteriaPart(line).length);

/** The main file decides about a decision: its line wins, and one it does not list comes from an add that stopped or was removed by hand. */
function joinDecisions(main, details) {
  const crossed = [];
  const finished = linkedPieces(main);
  const text = changeLines(main, 'Decisions', (lines) => {
    const blocks = blocksOf(
      lines.filter((l) => !DETAILS_LINE.test(l)),
      decisionKey,
    );
    for (const block of blocksOf(details.split('\n'), decisionKey).filter((b) => b.key)) {
      const [first, ...subLines] = block.lines;
      const own = blocks.find((b) => b.key === block.key);
      if (own) {
        own.lines = withSubLines([own.lines[0], ...subLines], own.lines);
        if (replacedBy(first)) crossed.push(block.key);
      } else if (replacedBy(first) || first.endsWith(COMES_BACK) || finished.includes(labelOf(subLines, 'slice'))) {
        insertBlock(blocks, { key: block.key, lines: [first.replace(COMES_BACK, ''), ...subLines] });
      }
    }
    return linesOf(blocks);
  });
  // Crossed out in decisions.md only: a stopped command replaced it, which holds when the newer decision is there.
  return crossed.reduce((t, id) => crossOutReplaced(t, id), text);
}

/** An entry's `lines` with the sub-lines of `other` they do not hold. */
const withSubLines = (lines, other) => [...lines, ...other.slice(1).filter((l) => !lines.includes(l))];

/**
 * The one-file text of the task file `main` and the `files` of its folder, by name. The main file is written after what
 * leaves it and before what returns to it, so it decides: an entry it holds is the one that counts.
 */
export function joinTask(main, files) {
  let text = joinDecisions(main, files[DETAILS] ?? '');
  const pieces = Object.keys(files).filter((name) => name !== DETAILS);
  const stored = (section) => pieces.map((name) => sectionBlocks(files[name], section, STORED_KEYS[section]));
  /** Adds the entries of each file that neither `blocks` nor an earlier file holds. */
  const addStored = (blocks, section) => {
    for (const list of stored(section)) {
      const held = new Set(blocks.map((b) => b.key));
      for (const block of list) if (block.key && !held.has(block.key)) insertBlock(blocks, block);
    }
    return linesOf(blocks);
  };
  text = setLines(text, CRITERIA, (lines) => addStored(blocksOf(lines, criterionKey), CRITERIA));
  text = setLines(text, hasSlices(text) ? 'Slices' : WORK, (lines) => {
    const blocks = blocksOf(lines, workKey).flatMap((block) => {
      const [line, ...typed] = block.lines;
      const name = RESULT.exec(line)?.[1];
      if (!name || files[name] === undefined) return [block];
      // The line of other work than a slice stands for a heading, which the file has only when there were work items.
      if (!block.key) return [];
      const own = sectionBlocks(files[name], WORK, workKey).find((b) => b.key === block.key)?.lines;
      if (!own) return [block];
      const full = line.replace(RESULT, '') + criteriaPart(own[0]);
      return [{ key: block.key, lines: withSubLines([full, ...own.slice(1)], [line, ...typed]) }];
    });
    return addStored(blocks, WORK);
  });
  return setLines(text, LOG, (lines) => {
    const blocks = blocksOf(
      lines.filter((l) => !LOG_LINK.test(l)),
      logKey,
    );
    const entries = stored(LOG)
      .flat()
      .filter((b, i, all) => b.key && all.findIndex((other) => other.key === b.key) === i)
      .sort((a, b) => placeOf(a) - placeOf(b));
    const back = new Set();
    for (const entry of entries) {
      const [placed, ...findings] = entry.lines;
      const line = placed.replace(PLACE, '');
      const key = logKey(line);
      const isSame = (b) => b?.key === key && !back.has(b);
      const at = placeOf(entry) - 1;
      // All entries before it are back, so the main file's copy is at its place, or elsewhere when a hand edit moved it.
      let own = isSame(blocks[at]) ? blocks[at] : roundOf(line) && blocks.find(isSame);
      if (own) own.lines = withSubLines([own.lines[0], ...findings], own.lines);
      else blocks.splice(at, 0, (own = { key, lines: [line, ...findings] }));
      back.add(own);
    }
    return linesOf(blocks);
  });
}

/**
 * The entries of the Review log, each with the pieces of work it belongs to (`owners`) and the one that work on the
 * whole task was then at (`piece`). A go-back belongs to the round after it.
 */
function logEntries(text) {
  const [scope, base] = hasSlices(text) ? ['whole', WHOLE] : [undefined, TASK];
  const picked = pickedMinors(text);
  let piece = base;
  const entries = sectionBlocks(text, LOG, logKey).map((block, at) => {
    const [line] = block.lines;
    const round = roundOf(line);
    const answer = picked && line.startsWith(MINOR_ANSWER);
    if (answer) piece = MINORS;
    const owners = !round
      ? answer && [MINORS]
      : round.scope === scope
        ? [piece]
        : /^S\d/.test(round.scope)
          ? round.scope.split(',')
          : [];
    const entry = { ...block, place: at + 1, round, owners, piece };
    if (piece === MINORS && block.key === picked.closing?.name) piece = base;
    return entry;
  });
  let next = [];
  for (const entry of entries.toReversed()) {
    if (entry.round) next = entry.owners;
    entry.owners ||= entry.key ? next : [];
  }
  return entries;
}

const roundsOf = (entries, piece) => entries.filter((e) => e.round && e.owners.includes(piece));
const isPass = (entry) => !!entry?.round?.text.startsWith('pass');

/**
 * The failed rounds of the review log `entries` that cover all of `pieces`, since the last scope change before the
 * latest of their rounds: a later scope change is about other work, or about a review still to come.
 */
function failedRounds(entries, pieces) {
  const covers = (e) => e.round && pieces.every((name) => e.owners.includes(name));
  const latest = entries.findLastIndex(covers);
  const change = entries.findLastIndex((e, i) => i < latest && e.lines[0].startsWith(SCOPE_CHANGE));
  return entries.slice(change + 1).filter((e) => covers(e) && e.round.text.startsWith('fail')).length;
}

/** How the finished `slice` of the state tool passed, with the count that the lines of finished work give. */
export const howPassed = (text, slice) =>
  passedText(failedRounds(logEntries(text), slice === WHOLE_BRANCH ? [WHOLE] : slice.split(',')));

/**
 * The pieces of work whose review has passed. `reopened`: the slices of a go-back that still holds, whose marks may
 * still say passed; `inReview`: a review runs that has no result yet.
 */
export function finishedPieces(text, { reopened = [], inReview }) {
  const marks = sliceMarks(sliceEntries(text));
  const slices = [...marks.keys()].filter((id) => marks.get(id) === 'passed' && !reopened.includes(id));
  const slicesOpen = slices.length < marks.size;
  const entries = logEntries(text);
  const base = hasSlices(text) ? WHOLE : TASK;
  const last = entries.findLast((e) => e.owners.includes(e.piece) || WENT_BACK.test(e.lines[0]));
  const current = last?.piece ?? base;
  const passed = [base, MINORS].filter((piece) => {
    const round = roundsOf(entries, piece).at(-1);
    // While a slice is open again, work on the whole task waits for it.
    return isPass(round) && (piece !== current || slicesOpen || (round === last && !inReview));
  });
  return [...slices, ...passed];
}

/** The slices that list each criterion; a replaced one goes where the one that replaced it is. */
function criteriaOwners(text, blocks) {
  const sliced = hasSlices(text);
  const listing = sliceEntries(text).map(([line, id]) => ({ id, listed: line.match(/\bAC\d+\b/g) ?? [] }));
  const replacements = new Map(blocks.map((b) => [b.key, replacedBy(b.lines[0])]));
  return ({ key }) => {
    if (!sliced) return [TASK];
    let id = key;
    while (replacements.get(id)) id = replacements.get(id);
    return listing.filter((s) => s.listed.includes(id)).map((s) => s.id);
  };
}

/** The next decisions.md and the decisions that stay in the main file, for the one-file `text`. */
function splitDecisions(text, main, details, finished) {
  const listed = idsIn(main);
  const before = idsIn(joinDecisions(main, details ?? ''));
  const left = linkedPieces(main);
  const kept = [];
  const moved = new Map();
  for (const { key, lines } of sectionBlocks(text, 'Decisions', decisionKey)) {
    const [first, ...subLines] = lines;
    const slice = labelOf(subLines, 'slice');
    const replaced = key && replacedBy(first);
    const leaves = replaced || (key && finished.includes(slice));
    if (!leaves) kept.push(first);
    if (!key) continue;
    const comesBack = !replaced && before.has(key) && !listed.has(key) && !left.includes(slice);
    if (!leaves && !comesBack && !subLines.length) continue;
    moved.set(key, [...(moved.get(key) ?? [comesBack ? first + COMES_BACK : first]), ...subLines]);
  }
  const now = idsIn(text);
  const old = (details ?? DETAILS_START).replace(/\n$/, '').split('\n');
  const blocks = blocksOf(old, decisionKey).flatMap((b) => {
    if (!moved.has(b.key)) return before.has(b.key) || now.has(b.key) ? [] : [b];
    const lines = moved.get(b.key);
    moved.delete(b.key);
    return [{ key: b.key, lines }];
  });
  for (const [key, lines] of moved) insertBlock(blocks, { key, lines });
  const needed = details !== undefined || blocks.some((b) => b.key);
  return { kept, details: needed ? `${linesOf(blocks).join('\n')}\n` : undefined };
}

/** The file of a piece of work with `title` and `entries` (a list of blocks per section); its other lines stay. */
function pieceFile(file, title, entries, shared) {
  return Object.entries(entries).reduce(
    (t, [section, blocks]) =>
      setLines(t, section, (lines) => {
        const rank = section === LOG ? placeOf : numberOf;
        const left = [...blocks];
        const next = blocksOf(
          lines.filter((l) => section !== LOG || !l.startsWith(SHARED)),
          STORED_KEYS[section],
        ).flatMap((old) => {
          if (!old.key) return [old];
          const own = left.filter((b) => b.key === old.key);
          for (const b of own) left.splice(left.indexOf(b), 1);
          return own;
        });
        for (const block of left) insertBlock(next, block, rank);
        return [...(section === LOG && shared.length ? [`${SHARED}${shared.join(', ')}`] : []), ...linesOf(next)];
      }),
    file?.replace(/^# S\d+: .*/, (old) => (title ? `# ${title}` : old)) ?? `# ${title}\n\n${PIECE_NOTE}\n`,
  );
}

/** `entries` with those of `file` that have left it: they stay there until the main file is written. */
function withLeaving(entries, file) {
  const next = Object.entries(entries).map(([section, blocks]) => {
    const old = sectionBlocks(file, section, STORED_KEYS[section]).filter((b) => b.key);
    const held = blocks.map((b) => {
      const same = section === LOG && old.find((o) => o.key === b.key);
      return same ? { ...b, lines: withSubLines(b.lines, same.lines) } : b;
    });
    return [section, [...held, ...old.filter((o) => !blocks.some((b) => b.key === o.key))]];
  });
  return Object.fromEntries(next);
}

/**
 * The one-file `text` as the next `main` and `files`, given the current ones; `folder` is the folder's name and
 * `finished` names the pieces of work that leave the main file. `first` holds the files as they are until the main file
 * is written: with everything that returns to it.
 */
export function splitTask(text, main, files, folder, finished) {
  // A parenthesis would end the link's target early.
  const target = encodeURIComponent(folder).replace(/[()]/g, (c) => (c === '(' ? '%28' : '%29'));
  const link = (name) => `[${name}.md](${target}/${name}.md)`;
  const sliced = hasSlices(text);
  const pieces = new Map();
  const pieceOf = (name) => {
    if (!pieces.has(name)) pieces.set(name, { entries: { [CRITERIA]: [], [WORK]: [], [LOG]: [] }, shared: [] });
    return pieces.get(name);
  };
  for (const name of Object.keys(files)) if (name !== DETAILS) pieceOf(name);
  const leaves = (owners) => owners.length > 0 && owners.every((name) => finished.includes(name));
  const log = logEntries(text);

  const { kept, details } = splitDecisions(text, main, files[DETAILS], finished);
  let next = changeLines(text, 'Decisions', () => [
    ...kept,
    ...(details === undefined ? [] : [`${DETAILS_LINK}${link(DETAILS)}`]),
  ]);

  const criteria = sectionBlocks(text, CRITERIA, criterionKey);
  const ownersOf = criteriaOwners(text, criteria);
  const staying = criteria.filter((block) => {
    const owners = block.key ? ownersOf(block) : [];
    if (leaves(owners)) pieceOf(owners[0]).entries[CRITERIA].push(block);
    return !leaves(owners);
  });
  next = setLines(next, CRITERIA, () => linesOf(staying));

  const result = (name) => {
    const count = (n, one, many) => (n ? [`${n} ${n === 1 ? one : many}`] : []);
    const met = criteria.filter((b) => b.key && !replacedBy(b.lines[0]) && ownersOf(b).includes(name)).length;
    const picked = name === MINORS && log.find((e) => e.lines[0].startsWith(MINOR_ANSWER))?.lines.length - 1;
    const facts = [
      ...count(met, 'criterion met', 'criteria met'),
      ...count(picked, 'finding picked', 'findings picked'),
      passedText(failedRounds(log, [name])),
    ];
    return ` — ${facts.join(', ')}: ${link(name)}`;
  };
  next = setLines(next, sliced ? 'Slices' : WORK, (lines) => {
    const blocks = blocksOf(lines, workKey).flatMap((block) => {
      const [line] = block.lines;
      // The line of other work than a slice, still there because its file is gone, is written again below.
      if (!block.key && finished.includes(RESULT.exec(line)?.[1])) return [];
      const slice = /^S/.test(block.key);
      const owner = slice
        ? block.key
        : ({ [WHOLE_BRANCH_LINE]: WHOLE, [MINOR_FIXES_LINE]: MINORS }[block.key] ?? (sliced || !block.key ? '' : TASK));
      if (!leaves([owner]))
        return [slice ? { ...block, lines: [line.replace(RESULT, ''), ...block.lines.slice(1)] } : block];
      // Still there because the file of the slice is gone: what the result says cannot be worked out again.
      if (RESULT.test(line)) return [block];
      pieceOf(owner).entries[WORK].push(block);
      return slice ? [{ key: block.key, lines: [withoutCriteria(line) + result(owner)] }] : [];
    });
    for (const [name, key] of [
      [TASK, 'W0'],
      [WHOLE, WHOLE_BRANCH_LINE],
      [MINORS, MINOR_FIXES_LINE],
    ])
      if (finished.includes(name))
        insertBlock(blocks, {
          key,
          lines: [`- ${TASK_FILE_ICONS.tags.passed} ${TITLES[name]}${result(name)}`],
        });
    return linesOf(blocks);
  });

  const latest = new Set(
    log
      .flatMap((e) => e.owners)
      .filter((name) => !finished.includes(name))
      .map((name) => roundsOf(log, name).at(-1)),
  );
  const [earlier, holders] = [new Map(), new Set()];
  const logLines = log.flatMap((entry) => {
    const { key, lines, round, owners, place } = entry;
    const [line, ...findings] = lines;
    const out = leaves(owners);
    if (!out && (!round || !owners.length || latest.has(entry) || !findings.length)) return lines;
    const [holder, ...others] = owners;
    pieceOf(holder).entries[LOG].push({
      key: placedKey(place, key),
      lines: [`${line} <!-- log ${place} -->`, ...findings],
    });
    if (!out) {
      earlier.set(holder, [...(earlier.get(holder) ?? []), key]);
      return [line];
    }
    if (round) {
      holders.add(holder);
      for (const name of others) pieceOf(name).shared.push(`${key} in [${holder}.md](${holder}.md)`);
    }
    return [];
  });
  if (earlier.size)
    logLines.push(EARLIER + [...earlier].map(([name, rounds]) => `${rounds.join(', ')}: ${link(name)}`).join('; '));
  if (holders.size)
    logLines.push(
      FINISHED +
        finished
          .filter((name) => holders.has(name))
          .map(link)
          .join(', '),
    );
  next = setLines(next, LOG, () => logLines);

  const titles = new Map(
    sliceEntries(text).map(([, id, , title]) => [id, `${id}: ${withoutCriteria(title.replace(RESULT, ''))}`]),
  );
  const [first, last] = [{ [DETAILS]: details }, { [DETAILS]: details }];
  for (const [name, { entries, shared }] of pieces) {
    const file = files[name];
    const title = TITLES[name] ?? titles.get(name);
    last[name] = pieceFile(file, title, entries, shared);
    first[name] = file === undefined ? last[name] : pieceFile(file, title, withLeaving(entries, file), shared);
  }
  return { main: next, first, files: last };
}

const lf = (raw) => raw?.replace(/\r\n/g, '\n');

/** The files of a task as they are on disk: the main file and those of its folder by name, when it has one. */
function readFiles(file) {
  const main = readFileSync(file, 'utf8');
  const folder = folderOf(file);
  const names = existsSync(folder) ? readdirSync(folder).flatMap((name) => FILE_NAME.exec(name)?.[1] ?? []) : [];
  const files = Object.fromEntries(names.map((name) => [name, readFileSync(join(folder, `${name}.md`), 'utf8')]));
  const hasFolder = names.length > 0 || header(main).includes(FOLDER_MARK);
  return { main, files, folder, hasFolder };
}

const lfFiles = (files) => Object.fromEntries(Object.entries(files).map(([name, raw]) => [name, lf(raw)]));

const joined = ({ main, files, hasFolder }) => (hasFolder ? joinTask(lf(main), lfFiles(files)) : lf(main));

/** A task as one text with LF line endings, whichever files hold it. */
export const readTaskText = (file) => joined(readFiles(file));

/** Write `text` with the line endings of `like`, unless the file already holds it as `raw`; returns what it holds. */
function save(path, text, raw, like = raw) {
  const next = like.includes('\r\n') ? text.replace(/\n/g, '\r\n') : text;
  if (next !== raw) writeFileAtomic(path, next);
  return next;
}

/**
 * Replace a task's text with `change(text)`. The files of the folder are written before the main file, and once more
 * after it without what has returned to it, so a stop in between can leave text twice but loses nothing. `finishedIn`
 * names the pieces of work that are finished in a text; without it they are the ones that have left the main file.
 * `reviewPassed`: the change records a passing review, at which an open task still in one file switches to the folder.
 */
export function rewriteTask(file, change, finishedIn, reviewPassed = false) {
  const { main, files, folder, hasFolder } = readFiles(file);
  const changed = change(joined({ main, files, hasFolder }));
  if (!hasFolder) {
    if (!reviewPassed || CLOSED.includes(settingValue(header(changed), 'status')))
      return save(file, withLengthWarning(changed), main);
    // Before any other file of the folder: once one is there, the switch has begun and the copy is complete.
    writeFileAtomic(join(folder, FULL_COPY), main);
  }
  const text = withFolderLayout(changed);
  const finished = finishedIn?.(text) ?? stillFinished(text, linkedPieces(lf(main)));
  const next = splitTask(text, lf(main), lfFiles(files), basename(folder), finished);
  const saveFolder = (texts) => {
    for (const [name, t] of Object.entries(texts))
      if (t !== undefined) files[name] = save(join(folder, `${name}.md`), t, files[name], files[name] ?? main);
  };
  saveFolder(next.first);
  save(file, withLengthWarning(next.main), main);
  saveFolder(next.files);
}

/** Those of the finished `pieces` that no edit has opened again: the mark of a slice decides. */
function stillFinished(text, pieces) {
  const marks = sliceMarks(sliceEntries(text));
  return pieces.filter((name) => TITLES[name] || marks.get(name) === 'passed');
}
