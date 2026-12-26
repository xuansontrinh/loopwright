import { isPiModelName } from '../../content/hooks/lib.mjs';
import { renderTemplate } from '../core/content.js';

export interface AgentSource {
  role: string;
  name: string;
  description: string;
  tools?: string;
  body: string;
}

export function parseAgentSource(role: string, md: string): AgentSource {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(md);
  if (!m) throw new Error(`Agent source "${role}" is missing frontmatter`);
  const fm: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i < 0) continue;
    fm[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  if (!fm.name) throw new Error(`Agent source "${role}" is missing name`);
  if (!fm.description) throw new Error(`Agent source "${role}" is missing description`);
  return {
    role,
    name: fm.name,
    description: fm.description,
    ...(fm.tools ? { tools: fm.tools } : {}),
    body: m[2].trim(),
  };
}

export function renderClaudeAgent(src: AgentSource, model: string, effort?: string): string {
  const lines = ['---', `name: ${src.name}`, `description: ${src.description}`];
  if (src.tools) lines.push(`tools: ${src.tools}`);
  if (model !== 'inherit') lines.push(`model: ${model}`);
  if (effort) lines.push(`effort: ${effort}`);
  lines.push('---', '', src.body, '');
  return lines.join('\n');
}

function basicString(s: string): string {
  return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function multilineBasic(s: string): string {
  const esc = s
    .replace(/\\/g, '\\\\')
    .replace(/"""/g, '\\"\\"\\"')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
  return `"""\n${esc}\n"""`;
}

export function renderCodexAgent(src: AgentSource, model: string, effort?: string): string {
  const instructions = src.body.includes("'''") ? multilineBasic(src.body) : `'''\n${src.body}\n'''`;
  const lines = [`name = ${basicString(src.name)}`, `description = ${basicString(src.description)}`];
  if (model !== 'inherit') lines.push(`model = ${basicString(model)}`);
  if (effort) lines.push(`model_reasoning_effort = ${basicString(effort)}`);
  lines.push(`developer_instructions = ${instructions}`, '');
  return lines.join('\n');
}

// Junie's built-in tool group labels: https://junie.jetbrains.com/docs/junie-cli-subagents.html (Supported tool groups)
const JUNIE_TOOLS = new Set(['Read', 'Bash', 'Glob', 'Grep', 'Write', 'Edit', 'WebSearch', 'AskUserQuestion']);

/** Junie takes the role source's tool labels as a YAML list, minus labels it does not document. */
export function renderJunieAgent(
  src: AgentSource,
  model: string,
  effort?: string,
  lwHome = '.agents/loopwright',
): string {
  const lines = ['---', `name: ${src.name}`, `description: ${src.description}`];
  if (src.tools) {
    lines.push('tools:');
    for (const t of src.tools
      .split(',')
      .map((x) => x.trim())
      .filter((x) => JUNIE_TOOLS.has(x)))
      lines.push(`  - ${t}`);
  }
  if (model !== 'inherit') lines.push(`model: ${model}`);
  if (effort) lines.push(`reasoningLevel: ${effort}`);
  lines.push('---', '', renderTemplate(src.body, { LW_HOME: lwHome }), '');
  return lines.join('\n');
}

// pi's built-in tools: https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/tools/index.ts (ToolName)
const PI_TOOLS: Record<string, string> = {
  Read: 'read',
  Grep: 'grep',
  Glob: 'find',
  Edit: 'edit',
  MultiEdit: 'edit',
  Write: 'write',
  Bash: 'bash',
};

/**
 * The fields are those of the subagent extension:
 * https://github.com/xuansontrinh/pi-extensions/blob/main/subagents/README.md (Define agents)
 * Only a full model name gets a model line: the session looks a family name up when the helper starts.
 */
export function renderPiAgent(src: AgentSource, model: string, effort?: string, guarded = false): string {
  const lines = ['---', `name: ${src.name}`, `description: ${src.description}`];
  const tools = (src.tools ?? '').split(',').flatMap((t) => PI_TOOLS[t.trim()] ?? []);
  if (tools.length) lines.push(`tools: ${[...new Set(tools)].join(', ')}`);
  if (isPiModelName(model)) lines.push(`model: ${model}`);
  if (effort) lines.push(`thinkingLevel: ${effort}`);
  if (guarded) lines.push('extensions:', `  - ../extensions/loopwright/${src.role}.js`);
  lines.push('---', '', src.body, '');
  return lines.join('\n');
}
