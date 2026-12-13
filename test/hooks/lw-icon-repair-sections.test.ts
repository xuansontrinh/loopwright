import { describe, expect, it } from 'vitest';
import { sectionOf, write } from './lw-write-helpers.js';
import { layoutTask, startedTask } from './task-file-fixtures.js';

const task = (body: string) => startedTask(layoutTask({ settings: { plan: 'draft' }, body }));

describe('icon repair of tagged entries', () => {
  it.each([
    ['Open questions', '❓', '- D2 [asked] kept as written\n- A3 [confirmed] kept too\n- S2 [todo] and this\n'],
    ['Bug report', '🐞', '- D2 [asked] kept as written\n- A3 [confirmed] kept too\n- S2 [todo] and this\n'],
  ])('leaves tagged lines under %s as written', (heading, icon, lines) => {
    const { repo } = task(`## ${icon} ${heading}\n\n${lines}`);
    const text = write(repo, ['add', 'question'], 'Which store?\n');
    expect(sectionOf(text, heading)).toContain(lines.trim());
  });

  it('still adds the icon to a tagged decision under Decisions', () => {
    const { repo } = task('## ⚖️ Decisions\n\n- D1 [asked] real decision\n');
    const text = write(repo, ['add', 'question'], 'Which store?\n');
    expect(sectionOf(text, 'Decisions')).toBe('- D1 🙋 [asked] real decision');
  });
});
