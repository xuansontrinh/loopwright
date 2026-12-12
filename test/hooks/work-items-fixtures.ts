import { DEFAULT_BODY, layoutTask, startedTask } from './task-file-fixtures.js';

export const WORK_ITEMS_HEADING = '🛠️ Work items';

const BEFORE = '## 🔁 Review log';

const insertBeforeReviewLog = (section: string): string =>
  DEFAULT_BODY.replace(BEFORE, () => `${section}\n\n${BEFORE}`);

/** A standard-tier body; `items` are full list lines such as `- W1 ⬜ text`. No items leaves the section out. */
export const flatBody = (items: string[] = []): string =>
  items.length ? insertBeforeReviewLog(`## ${WORK_ITEMS_HEADING}\n\n${items.join('\n')}`) : DEFAULT_BODY;

/** A large-tier body: each slice line followed by its work items (full list lines) indented under it. */
export const slicedBody = (slices: [slice: string, ...items: string[]][]): string =>
  insertBeforeReviewLog(
    `## 🧩 Slices\n\n${slices.flatMap(([slice, ...items]) => [slice, ...items.map((i) => `  ${i}`)]).join('\n')}`,
  );

export const TWO_SLICES: [string, ...string[]][] = [['- S1 ⬜ [todo] first — AC1'], ['- S2 ⬜ [todo] second — AC1']];

export const flatTask = (items: string[] = []) => startedTask(layoutTask({ body: flatBody(items) }));

export const slicedTask = (slices: [string, ...string[]][] = TWO_SLICES) =>
  startedTask(layoutTask({ settings: { tier: 'large' }, body: slicedBody(slices) }));
