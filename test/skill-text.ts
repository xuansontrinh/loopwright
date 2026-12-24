/** The body of a `## ` section of a skill or prompt. */
export const sectionOf = (text: string, heading: string): string =>
  text.split(`\n## ${heading}\n`)[1]!.split('\n## ')[0]!;

/** The paragraphs, bullets and numbered steps of a text, each bullet or step with its indented lines. */
export const itemsOf = (text: string): string[] => text.split(/\n\n|\n(?=- |\d+\. )/);
