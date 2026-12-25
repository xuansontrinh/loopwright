// Finds the file pi's `edit` and `write` change, as pi 1.11 does:
// https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/tools/path-utils.ts
// https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/utils/paths.ts
import { lstatSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const UNICODE_SPACES = /[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g;

/** The spellings of `name` that `edit` tries, in its order, repeats included. */
function forms(name) {
  return [name, name.replace(UNICODE_SPACES, ' ')].flatMap((spelling) => {
    const decomposed = spelling.normalize('NFD');
    return [
      spelling,
      spelling.replace(/ (AM|PM)\./gi, '\u202F$1.'),
      decomposed,
      spelling.replace(/'/g, '\u2019'),
      decomposed.replace(/'/g, '\u2019'),
    ];
  });
}

/** `forms` of a path; those of a file URL are taken from its decoded names and written back encoded. */
function spellings(path) {
  if (!path.startsWith('file://')) return forms(path);
  const url = new URL(path);
  const names = url.pathname.split('/').map((name) => forms(decodeURIComponent(name)));
  return names[0].map((_, form) => {
    url.pathname = names.map((name) => encodeURIComponent(name[form]).replace(/%3A/gi, ':')).join('/');
    return url.href;
  });
}

/** The absolute path pi reads `path` as. */
function place(path, cwd) {
  const windows = process.platform === 'win32';
  const drive = windows && /^\/(?:mnt\/|cygdrive\/)?([a-z])(?:\/([^\\]*))?$/i.exec(path);
  if (drive) return resolve(`${drive[1]}:/${drive[2] ?? ''}`);
  if (path === '~' || path.startsWith('~/') || (windows && path.startsWith('~\\')))
    return resolve(join(homedir(), path.slice(2)));
  return resolve(cwd, path.startsWith('file://') ? fileURLToPath(path) : path);
}

/** Whether pi's search stops at `path`: something is there, or looking fails for another reason than its absence. */
function stopsAt(path) {
  try {
    lstatSync(path);
    return true;
  } catch (error) {
    return error.code !== 'ENOENT';
  }
}

/** The absolute path of the file that `tool` changes when it is given `path`; throws when `path` names no file. */
export function changedFile(tool, path, cwd) {
  if (tool === 'write') return place(path, cwd);
  const places = spellings(path).map((spelling) => place(spelling, cwd));
  return places.find(stopsAt) ?? places[0];
}
