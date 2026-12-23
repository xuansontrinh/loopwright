/** The `run: |` script of the step named `name` in the workflow text `yml`. */
export function stepScript(yml: string, name: string): string {
  const lines = yml.split('\n');
  const start = lines.findIndex((l) => l.trim() === `- name: ${name}`);
  if (start < 0) throw new Error(`step not found: ${name}`);
  const runIdx = lines.findIndex((l, i) => i > start && /^\s+run: \|\s*$/.test(l));
  if (runIdx < 0) throw new Error(`no run script in step: ${name}`);
  const indent = /^(\s*)/.exec(lines[runIdx + 1]!)![1]!.length;
  const body: string[] = [];
  for (let i = runIdx + 1; i < lines.length; i++) {
    const l = lines[i]!;
    if (l.trim() !== '' && !(/^(\s*)/.exec(l)![1]!.length >= indent)) break;
    body.push(l.slice(indent));
  }
  return body.join('\n');
}
