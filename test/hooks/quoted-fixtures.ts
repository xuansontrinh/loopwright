import { expect } from 'vitest';

// https://spec.commonmark.org/0.31.2/#block-quotes
const QUOTE_LINE = /^>($| )/;
const held = (lines: string[]) => lines.map((l) => l.slice(2)).join('\n');

/** The text a Markdown quote holds; every line of `block` must belong to it. */
export function unquoted(block: string): string {
  const all = block.split('\n');
  expect(
    all.filter((l) => !QUOTE_LINE.test(l)),
    'lines outside the quote',
  ).toEqual([]);
  return held(all);
}

export const quotedPart = (text: string) => held(text.split('\n').filter((l) => QUOTE_LINE.test(l)));

export const outsideQuotes = (text: string) =>
  text
    .split('\n')
    .filter((l) => !QUOTE_LINE.test(l))
    .join('\n');
