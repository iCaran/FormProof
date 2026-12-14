import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const pathKey = (path) => {
  const normalized = path.replaceAll('\\', '/');
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
};
const tests = pathKey(resolve(root, 'tests'));
const locked = tests + '/locked';
const isLocked = (path) => path === locked || path.startsWith(locked + '/');

const { cwd, tool_name: tool, tool_input: input } = JSON.parse(readFileSync(0, 'utf8'));
const { command } = input ?? {};
let deny = typeof command !== 'string';
if (!deny && tool === 'apply_patch') {
  const targets = command.matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm);
  deny = [...targets].some(([, path]) => isLocked(pathKey(resolve(cwd, path.trim()))));
}
if (!deny && tool === 'Bash') {
  const workdir = pathKey(resolve(cwd, input.workdir ?? input.cwd ?? '.'));
  // Shell text is only a guardrail for literal references. Quoted paths are included.
  const text = command.replaceAll('\\', '/').replace(/\/(?:\.\/)+/g, '/');
  deny = isLocked(workdir) ||
    /(?:^|[^\w.-])tests\/locked(?![\w.-])/i.test(text) ||
    (workdir === tests && /(?:^|[^\w.-])locked(?![\w.-])/i.test(text));
}

if (deny) {
  console.log(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: 'FormProof blocked a tool call targeting tests/locked/. Treat locked acceptance tests as read-only.',
    },
  }));
}
