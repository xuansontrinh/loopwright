/** The section of a docs page about pi, whose heading marks it as work in progress; '' without one. */
export const piSection = (page: string): string =>
  (page.split(/^## .*\bpi\b.*\(WIP\).*$/im)[1] ?? '').split('\n## ')[0]!;
