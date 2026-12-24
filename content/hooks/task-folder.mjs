// The folder next to a task file, named after it: what the file keeps out of its own way. joinTask and splitTask map
// between the two files and the text of a task in one file (LF line endings), which every edit and reader works on.
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { writeFileAtomic } from './lib.mjs';
import {
  FOLDER_MARK,
  ID_SECTIONS,
  changeLines,
  crossOutReplaced,
  entriesOf,
  header,
  replacedBy,
  sectionBody,
} from './task-file.mjs';

const DETAILS = 'decisions.md';
const DETAILS_START = `# Decision details

The line of each decision is copied from the main file at every write: change it there, not here. Replaced decisions
(crossed out) are only here.

`;
/** Ends the line of a decision that comes back: until the main file is written, its text is only in decisions.md. */
const COMES_BACK = ' <!-- no longer replaced -->';
const DETAILS_LINK = `- Reasons, rejected options and replaced decisions: [${DETAILS}]`;

/** The folder of the task file at `file`; a name without `.md` gets an ending, or the two would share one path. */
export const folderOf = (file) => (file.endsWith('.md') ? file.slice(0, -3) : `${file}-files`);

/** `lines` as blocks: a decision with the lines indented under it, or one other line. */
function blocksOf(lines) {
  const blocks = [];
  for (const line of lines) {
    const id = /^- (D\d+)\b/.exec(line)?.[1];
    if (!id && blocks.at(-1)?.id && line.startsWith('  ')) blocks.at(-1).lines.push(line);
    else blocks.push({ id, lines: [line] });
  }
  return blocks;
}

const linesOf = (blocks) => blocks.flatMap((b) => b.lines);
const idsIn = (t) => new Set(entriesOf(t, ID_SECTIONS.D, 'D\\d+').map((d) => d.id));

/** Put a decision's block before the first one with a higher number, else after the last one. */
function insertBlock(blocks, block) {
  const number = (b) => Number(b.id.slice(1));
  const higher = blocks.findIndex((b) => b.id && number(b) > number(block));
  const last = blocks.findLastIndex((b) => b.id);
  blocks.splice(higher !== -1 ? higher : last !== -1 ? last + 1 : blocks.length, 0, block);
}

/**
 * The one-file text of the task file `main` and its decisions.md. The main file is written last, so it decides: its
 * line of a decision wins, and a copied line that it does not list comes from an add that stopped or was removed by hand.
 */
export function joinTask(main, details = '') {
  const crossed = [];
  const text = changeLines(main, 'Decisions', (lines) => {
    const blocks = blocksOf(lines.filter((l) => !l.startsWith(DETAILS_LINK)));
    for (const block of blocksOf(details.split('\n')).filter((b) => b.id)) {
      const [first, ...subLines] = block.lines;
      const own = blocks.find((b) => b.id === block.id);
      if (own) {
        const [line, ...typed] = own.lines;
        own.lines = [line, ...subLines, ...typed.filter((l) => !subLines.includes(l))];
        if (replacedBy(first)) crossed.push(block.id);
      } else if (replacedBy(first) || first.endsWith(COMES_BACK)) {
        insertBlock(blocks, { id: block.id, lines: [first.replace(COMES_BACK, ''), ...subLines] });
      }
    }
    return linesOf(blocks);
  });
  // Crossed out in decisions.md only: a stopped command replaced it, which holds when the newer decision is there.
  return crossed.reduce((t, id) => crossOutReplaced(t, id), text);
}

/**
 * The one-file `text` as the next `main` and `details`, given the current ones; `folder` is the folder's name.
 * `details` stays undefined until a decision has any.
 */
export function splitTask(text, main, details, folder) {
  const listed = idsIn(main);
  const before = idsIn(joinTask(main, details));
  const kept = [];
  const moved = new Map();
  const body = sectionBody(text, 'Decisions');
  for (const { id, lines } of blocksOf(body ? body.split('\n') : [])) {
    const [first, ...subLines] = lines;
    const replaced = id && replacedBy(first);
    if (!replaced) kept.push(first);
    if (!id) continue;
    const comesBack = !replaced && before.has(id) && !listed.has(id);
    if (!replaced && !comesBack && !subLines.length) continue;
    moved.set(id, [...(moved.get(id) ?? [comesBack ? first + COMES_BACK : first]), ...subLines]);
  }
  const now = idsIn(text);
  const old = (details ?? DETAILS_START).replace(/\n$/, '').split('\n');
  const blocks = blocksOf(old).flatMap((b) => {
    if (!moved.has(b.id)) return before.has(b.id) || now.has(b.id) ? [] : [b];
    const lines = moved.get(b.id);
    moved.delete(b.id);
    return [{ id: b.id, lines }];
  });
  for (const [id, lines] of moved) insertBlock(blocks, { id, lines });
  const next = details !== undefined || blocks.some((b) => b.id) ? `${linesOf(blocks).join('\n')}\n` : undefined;
  // A parenthesis would end the link's target early.
  const target = encodeURIComponent(folder).replace(/[()]/g, (c) => (c === '(' ? '%28' : '%29'));
  const link = next === undefined ? [] : [`${DETAILS_LINK}(${target}/${DETAILS})`];
  return { main: changeLines(text, 'Decisions', () => [...kept, ...link]), details: next };
}

const lf = (raw) => raw?.replace(/\r\n/g, '\n');

/** The files of a task as they are on disk; `details` is undefined when there is no decisions.md. */
function readFiles(file) {
  const main = readFileSync(file, 'utf8');
  const path = join(folderOf(file), DETAILS);
  const details = existsSync(path) ? readFileSync(path, 'utf8') : undefined;
  const hasFolder = details !== undefined || header(main).includes(FOLDER_MARK);
  return { main, path, details, hasFolder };
}

const joined = ({ main, details, hasFolder }) => (hasFolder ? joinTask(lf(main), lf(details)) : lf(main));

/** A task as one text with LF line endings, whichever files hold it. */
export const readTaskText = (file) => joined(readFiles(file));

/** Write `text` with the line endings of `like`, unless the file already holds it as `raw`. */
function save(path, text, raw, like = raw) {
  const next = like.includes('\r\n') ? text.replace(/\n/g, '\r\n') : text;
  if (next !== raw) writeFileAtomic(path, next);
}

/** Replace a task's text with `change(text)`: the folder first, the main file last, so a stop in between loses nothing. */
export function rewriteTask(file, change) {
  const files = readFiles(file);
  const text = change(joined(files));
  if (!files.hasFolder) return save(file, text, files.main);
  const next = splitTask(text, lf(files.main), lf(files.details), basename(folderOf(file)));
  if (next.details !== undefined) save(files.path, next.details, files.details, files.details ?? files.main);
  save(file, next.main, files.main);
}
