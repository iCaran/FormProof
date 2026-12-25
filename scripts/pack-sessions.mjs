import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { zstdDecompressSync } from 'node:zlib';
import { root } from './files.mjs';

const memberLimit = 500_000;
const zipLimit = 9_000_000;
const dayZero = '2026-12-05';
const projectDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', dateStyle: 'short' });
const unknown = 'unknown';
const tokenFields = ['input_tokens', 'cached_input_tokens', 'cache_write_input_tokens', 'output_tokens',
  'reasoning_output_tokens', 'total_tokens'];
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const unique = (items) => [...new Set(items.filter((item) => item != null))];
const git = (...args) => execFileSync('git', args, { cwd: root, maxBuffer: 32 * 1024 * 1024 });
const redactedToken = '[REDACTED_TOKEN]';
const authorizationHeader = new RegExp(
  String.raw`(["'])((?:proxy-)?authorization[ \t]*:[ \t]*)((?:\\[^\r\n]|(?!\1)[^\\\r\n])*)\1` +
  String.raw`|(\b(?:proxy-)?authorization\b["']?[ \t]*[:=][ \t]*)` +
  String.raw`(?:"((?:\\[^\r\n]|[^"\\\r\n])*)"|'((?:\\[^\r\n]|[^'\\\r\n])*)'|([^\r\n]+))`,
  'gi',
);

function redactAuthorization(_match, wrapper, wrappedHeader, wrappedValue, header, doubleQuoted, singleQuoted, unquoted) {
  const value = wrappedValue ?? doubleQuoted ?? singleQuoted ?? unquoted;
  const scheme = /^(?:basic|bearer)[ \t]+/i.exec(value)?.[0] ?? '';
  if (wrapper) return wrapper + wrappedHeader + scheme + redactedToken + wrapper;
  const quote = doubleQuoted != null ? '"' : singleQuoted != null ? "'" : '';
  return header + quote + scheme + redactedToken + quote;
}

export function redact(text) {
  return text
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[REDACTED_TOKEN]')
    .replace(authorizationHeader, redactAuthorization)
    .replace(/(\b[a-z][a-z\d+.-]*:\/\/)[^/\s:@?#"'`]*:[^/\s@?#"'`]*@/gi, '$1[REDACTED_TOKEN]@')
    .replace(/\b(bearer[ \t]+)[A-Za-z0-9+/._~-]+=*/gi, '$1[REDACTED_TOKEN]')
    .replace(/\b(basic[ \t]+)([A-Za-z0-9+/]+={0,2})/gi, (match, scheme, credential) =>
      // An unpadded Basic credential decodes to user:password.
      credential.endsWith('=') || Buffer.from(credential, 'base64').includes(0x3a) ? scheme + redactedToken : match)
    .replace(/\b(?:github_pat_|gh[pousr]_|sk-(?:proj-|svcacct-)?|xox[baprs]-|AKIA|ASIA|AIza)[A-Za-z0-9_-]{12,}\b/g,
      '[REDACTED_TOKEN]')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[REDACTED_TOKEN]')
    .replace(/(\b(?:[\w-]*(?:api[_-]?key|secret|password|auth[_-]?token|access[_-]?token|refresh[_-]?token|session[_-]?token)|token)\b["']?\s*[:=]\s*["']?)([A-Za-z0-9+/._~%=-]{8,})/gi,
      '$1[REDACTED_TOKEN]')
    .replace(/(?<![\w@])[\w.!#$%&'*+=?^{|}~-]+(?:@|%40)(?:[a-z0-9-]+\.)+[a-z]{2,}\b/gi, '[REDACTED_EMAIL]')
    .replace(/(?:file:\/\/\/(?:[A-Z]:[\\/]+)?|[A-Z]:[\\/]+|(?<![\w:/])[\\/])(?:Users|home|mnt[\\/]+[a-z][\\/]+Users)[\\/]+[^\\/\s"'`<>,;]+/gi,
      '[REDACTED_HOME]')
    .replace(/(?:file:\/\/\/)?\b[A-Z]:[\\/]+[^ \t\r\n"'`<>,;|]+/gi, '[REDACTED_PATH]');
}

function json(value) {
  return JSON.stringify(value, (_key, item) => typeof item === 'string' ? redact(item) : item, 2) + '\n';
}

export function readRollouts(directory) {
  const sessions = new Map();
  for (const path of readdirSync(directory, { recursive: true }).filter((file) => /\.jsonl(?:\.zst)?$/.test(file)).sort()) {
    const bytes = readFileSync(join(directory, path));
    const lines = (path.endsWith('.zst') ? zstdDecompressSync(bytes) : bytes).toString('utf8').split('\n');
    const records = lines.filter((line) => line.trim()).map((line) => JSON.parse(line));
    const meta = records[0]?.payload;
    if (records[0]?.type !== 'session_meta' || !uuid.test(meta?.id)) throw new Error(`Invalid rollout header in ${path}`);
    if (!sessions.has(meta.id)) sessions.set(meta.id, []);
    sessions.get(meta.id).push({ path: path.replaceAll('\\', '/'), meta, records });
  }
  if (!sessions.size) throw new Error('No Codex rollouts found');
  return sessions;
}

export function summarize(parts, commitTasks = [], reviewedImage) {
  parts.sort((a, b) => String(a.meta.timestamp).localeCompare(String(b.meta.timestamp)));
  const meta = parts[0].meta;
  const source = meta.thread_source ?? (typeof meta.source === 'string' ? meta.source : unknown);
  const isChat = ['user', 'vscode', 'cli'].includes(source);
  const turns = new Map(), messages = [], tasks = [], nestedTools = [], stamps = [], seen = new Set();
  const tools = Object.create(null);
  const segments = parts.map(({ path, meta, records }) => {
    const segmentTimes = [meta.timestamp];
    let latestUsage, activeTurn;
    for (const { type, timestamp, payload: p } of records) {
      segmentTimes.push(timestamp);
      if (type === 'turn_context') turns.set(p.turn_id, { model: p.model, effort: p.effort ?? p.collaboration_mode?.settings?.reasoning_effort });
      if (type === 'event_msg' && p.type === 'task_started') activeTurn = p.turn_id;
      if (type === 'token_usage_record' && p.thread_id === meta.id && p.thread_token_usage) {
        latestUsage = { source: type, timestamp, ...p.thread_token_usage };
      }
      if (type === 'event_msg' && p.type === 'token_count' && p.info?.total_token_usage &&
          latestUsage?.source !== 'token_usage_record') {
        latestUsage = { source: 'event_msg/token_count', timestamp, ...p.info.total_token_usage };
      }
      if (type !== 'response_item') continue;
      if (p.type.endsWith('_call')) {
        const label = [p.namespace, p.name].filter(Boolean).join('.') || p.type;
        tools[label] = (tools[label] ?? 0) + 1;
        if (p.name === 'exec') for (const match of (p.input ?? '').matchAll(/\btools\.([A-Za-z_]\w*)\b/g)) nestedTools.push(match[1]);
      }
      if (!isChat || p.type !== 'message') continue;
      const info = p.internal_chat_message_metadata_passthrough;
      const parts = (p.content ?? []).flatMap((item, i) => {
        const kind = info?.content_item_kinds?.[i];
        if (p.role === 'assistant' && ['commentary', 'final_answer', undefined].includes(p.phase) && item.type === 'output_text') return [{ text: item.text }];
        if (p.role !== 'user') return [];
        if (item.type === 'input_image' && (!kind || kind === 'user.image')) {
          return reviewedImage && item.image_url === reviewedImage ? [{ image_url: reviewedImage }] : [{ omitted: 'image attachment' }];
        }
        if (item.type === 'input_text' && (kind === 'user.text' ||
          (!kind && !/^(?:# AGENTS\.md|<environment_context>)/.test(item.text)))) return [{ text: item.text }];
        return [];
      });
      if (!parts.length || (p.id && seen.has(p.id))) continue;
      if (p.id) seen.add(p.id);
      if (p.role === 'user') for (const { text } of parts) {
        const header = text?.split(/\r?\n/, 1)[0].match(/^\s*\[stage=[^\]]+\]/i)?.[0];
        tasks.push(header?.match(/\btask=([\w.-]+)/i)?.[1]);
      }
      messages.push({ timestamp, turn_id: info?.turn_id ?? activeTurn ?? unknown, role: p.role, phase: p.phase, parts });
    }
    const times = segmentTimes.filter((time) => Number.isFinite(Date.parse(time))).sort((a, b) => Date.parse(a) - Date.parse(b));
    stamps.push(...times);
    return { path, start: times[0], last_event: times.at(-1), token_usage: latestUsage ?? unknown };
  });
  stamps.sort((a, b) => Date.parse(a) - Date.parse(b));
  const start = stamps[0], end = stamps.at(-1);
  const usage = segments.findLast(({ token_usage }) => token_usage !== unknown)?.token_usage;
  const date = start ? projectDate.format(new Date(start)) : unknown;
  const prompts = messages.filter(({ role }) => role === 'user');
  return {
    session_id: meta.id, date_ist: date,
    workshop_day: date === unknown ? unknown : (Date.parse(date) - Date.parse(dayZero)) / 86_400_000,
    start_utc: start, last_event_utc: end, duration_ms: start && end ? Date.parse(end) - Date.parse(start) : unknown,
    source, originator: meta.originator, parent_session_id: meta.parent_thread_id, segment_count: segments.length,
    task_ids: unique([...tasks, ...commitTasks]), tasks_from_prompt: unique(tasks), tasks_from_git: unique(commitTasks),
    models: unique([...turns.values()].map((turn) => turn.model)),
    efforts: unique([...turns.values()].map((turn) => turn.effort)),
    ...Object.fromEntries(tokenFields.map((field) => [field, usage?.[field] ?? unknown])),
    token_source: usage?.source, token_timestamp: usage?.timestamp,
    tools: Object.keys(tools).sort(), tool_calls: tools, nested_tool_names_in_code: unique(nestedTools).sort(),
    user_messages: prompts.length, assistant_messages: messages.length - prompts.length,
    attachments_omitted: prompts.flatMap(({ parts }) => parts).filter(({ omitted }) => omitted).length,
    segments, messages: messages.map((message) => ({ ...message, ...turns.get(message.turn_id) })),
  };
}

function history(github) {
  const format = '%H%x00%P%x00%aI%x00%cI%x00%an%x00%ae%x00%cn%x00%ce%x00%B%x00%(trailers:only,unfold=true)%x1e';
  const commits = git('log', '--all', 'HEAD', `--format=${format}`).toString().trim().split('\x1e').filter((row) => row.trim())
    .map((row) => {
      const [sha, parents, authored, committed, author, author_email, committer, committer_email, message, trailers] = row.trimStart().split('\0');
      const pr = message.split('\n', 1)[0].match(/^(?:Merge pull request #(\d+)\b|.+\(#(\d+)\)$)/);
      return { sha, parents: parents.split(' ').filter(Boolean), authored, committed, author, author_email,
        committer, committer_email, message, trailers, pull_requests: pr ? [Number(pr[1] ?? pr[2])] : [] };
    });
  const bySha = new Map(commits.map((commit) => [commit.sha, commit]));
  const associate = (sha, number) => {
    const commit = bySha.get(sha);
    if (commit) commit.pull_requests = unique([...commit.pull_requests, number]).sort((a, b) => a - b);
  };
  for (const commit of commits) {
    if (commit.parents.length < 2 || !commit.pull_requests.length) continue;
    for (const sha of git('rev-list', `${commit.parents[0]}..${commit.parents[1]}`).toString().trim().split('\n')) {
      associate(sha, commit.pull_requests[0]);
    }
  }
  for (const pr of github) {
    associate(pr.head_sha, pr.number);
    if (pr.merged) associate(pr.merge_commit_sha, pr.number);
  }
  return commits;
}

function csv(rows, fields) {
  return [fields.join(','), ...rows.map((row) => fields.map((key) => {
    const value = row[key];
    const cell = Array.isArray(value) ? value.join(' | ') || unknown : value ?? unknown;
    return `"${redact(String(cell)).replaceAll('"', '""')}"`;
  }).join(','))].join('\r\n') + '\r\n';
}

function collectEvidence(add, omitted, gate) {
  const docs = ['README.md', 'capabilities.md', 'router.md', 'failures.md', 'stages.md', 'study.md', 'scorecard.md'];
  for (const name of docs) add(`evidence/${name}`, git('show', `origin/main:evidence/${name}`).toString());
  for (const name of ['docs/plan/oracle-disagreements.md', 'docs/results/corpus-run.md', 'tests/MUTANTS.md']) {
    add(name, git('show', `origin/main:${name}`).toString());
  }
  const receipts = new Map();
  const changes = git('log', '--all', '--full-history', '--raw', '--no-abbrev', '--format=', '--', 'evidence/receipts/').toString();
  for (const match of changes.matchAll(/^:\d+ \d+ ([a-f0-9]+) ([a-f0-9]+) [AMDT]\t(evidence\/receipts\/[^\r\n]+)$/gm)) {
    const [, prior, next, path] = match;
    if (path.endsWith('/.gitignore')) continue;
    if (!receipts.has(path)) receipts.set(path, new Set());
    for (const sha of [next, prior]) if (!/^0+$/.test(sha)) receipts.get(path).add(sha);
  }
  for (const [path, versions] of receipts) for (const sha of versions) {
    const name = versions.size === 1 ? path : `${path.replace(/\.json$/, '')}.${sha}.json`;
    const bytes = Number(git('cat-file', '-s', sha).toString());
    if (bytes > memberLimit || !path.endsWith('.json')) omitted.push(`${name} (${bytes} bytes)`);
    else {
      const text = git('cat-file', 'blob', sha).toString();
      const parsed = JSON.parse(text);
      const clean = json(parsed);
      add(name, clean === JSON.stringify(parsed, null, 2) + '\n' ? text : clean);
    }
  }
  const optional = ['evidence/models.md', 'evidence/kernel-failures/B7-demo/seed-716818.json'];
  if (gate) optional.push('evidence/receipts/mutation/core.json', ...readdirSync(join(root, 'evidence', 'receipts'))
    .filter((name) => /^E1(?:-[\w-]+)?\.json$/.test(name)).map((name) => `evidence/receipts/${name}`));
  for (const name of optional) {
    try {
      const path = join(root, name);
      const bytes = statSync(path).size;
      if (bytes > memberLimit) omitted.push(`${name} (${bytes} bytes)`);
      else add(name, name.endsWith('.json') ? json(JSON.parse(readFileSync(path, 'utf8'))) : readFileSync(path, 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      omitted.push(`${name} (unavailable)`);
    }
  }
  return receipts.size;
}

function writePack(output, members) {
  mkdirSync(output, { recursive: true });
  const python = `
import json, os, sys, tempfile, zipfile
from pathlib import Path
members = json.load(sys.stdin)
output = Path(sys.argv[1])
with tempfile.TemporaryDirectory(dir=output) as scratch:
    archive = Path(scratch) / "FormProof-final-evidence-pack.zip"
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for name, data in members.items():
            z.writestr(name, data.encode("utf-8"))
    with zipfile.ZipFile(archive) as z:
        if z.testzip() is not None or set(z.namelist()) != set(members):
            raise SystemExit("ZIP validation failed")
    size = archive.stat().st_size
    if size >= int(sys.argv[2]):
        raise SystemExit(f"ZIP exceeds budget: {size} bytes")
    readme = Path(scratch) / "PACK-README.txt"
    readme.write_bytes(members[readme.name].encode("utf-8"))
    os.replace(archive, output / archive.name)
    os.replace(readme, output / readme.name)
    print(f"ZIP test passed: {size} bytes, {len(members)} files")
`;
  execFileSync(process.env.PYTHON ?? 'python', ['-X', 'utf8', '-c', python, output, String(zipLimit)],
    { input: JSON.stringify(Object.fromEntries(members)), stdio: ['pipe', 'inherit', 'inherit'] });
}

function main() {
  const { values } = parseArgs({ options: {
    sessions: { type: 'string', default: join(homedir(), '.codex', 'sessions') },
    output: { type: 'string', default: join(root, 'evidence', 'submission') },
    github: { type: 'string' }, gate: { type: 'boolean' }, 'reviewed-png': { type: 'string' },
  } });
  const capturedAt = new Date().toISOString();
  const github = values.github ? JSON.parse(readFileSync(values.github, 'utf8')) : [];
  const commits = history(github);
  const tasks = new Map();
  for (const { trailers } of commits) {
    const id = /^Codex-Session:\s*(\S+)/mi.exec(trailers)?.[1];
    const task = /^Task:\s*(\S+)/mi.exec(trailers)?.[1];
    if (id && task) tasks.set(id, [...(tasks.get(id) ?? []), task]);
  }
  const reviewedImage = values['reviewed-png'] && `data:image/png;base64,${readFileSync(values['reviewed-png']).toString('base64')}`;
  const sessions = [...readRollouts(values.sessions)].map(([id, parts]) => summarize(parts, tasks.get(id), reviewedImage));
  sessions.sort((a, b) => String(a.start_utc).localeCompare(String(b.start_utc)) || a.session_id.localeCompare(b.session_id));
  const members = new Map(), omitted = [];
  const add = (name, text) => {
    const clean = name.endsWith('.json') || name.endsWith('.jsonl') || name.endsWith('.csv') ? text : redact(text);
    const bytes = Buffer.byteLength(clean);
    if (bytes > memberLimit) omitted.push(`${name} (${bytes} bytes)`);
    else members.set(name, clean);
  };
  const fields = Object.keys(sessions[0]).filter((key) => !['segments', 'messages', 'tool_calls', 'nested_tool_names_in_code'].includes(key));
  add('sessions.csv', csv(sessions, fields));
  for (const { messages, ...session } of sessions) {
    const id = session.session_id;
    add(`sessions/${id}.json`, json(session));
    let page = 1, batch = '';
    for (const message of messages) {
      const row = JSON.stringify(message, (key, item) => typeof item === 'string' && key !== 'image_url' ? redact(item) : item) + '\n';
      if (Buffer.byteLength(batch + row) > memberLimit && batch) {
        add(`chats/${id}.${page++}.jsonl`, batch);
        batch = '';
      }
      if (Buffer.byteLength(row) > memberLimit) omitted.push(`Chat record in ${id}, ${message.timestamp} (above member limit)`);
      else batch += row;
    }
    if (batch) add(`chats/${id}.${page}.jsonl`, batch);
  }
  add('git/commits.json', json(commits));
  add('git/refs.txt', git('show-ref', '--head').toString());
  if (values.github) add('git/github-prs-and-reviews.json', json(github));
  else omitted.push('GitHub PR and review snapshot was not supplied');
  const receipts = collectEvidence(add, omitted, values.gate);
  const count = (accept) => sessions.filter(accept).length;
  const sum = (field) => sessions.reduce((total, row) => total + row[field], 0);
  const missing = (field) => count((row) => row[field] === unknown || row[field] == null || row[field]?.length === 0);
  const readme = [
    'FormProof submission evidence pack', '', `Local snapshot at ${capturedAt}.`,
    'Project clock for Asia/Kolkata. Day 0 workshop 2026-12-05, repository start 2026-12-07, deadline 2027-01-05.',
    'Historical notes preserve their original labels. The local inventory includes the pre-workshop session.',
    `${sum('segment_count')} rollout files, ${sessions.length} session IDs, ${sum('user_messages')} user messages, ${sum('assistant_messages')} assistant messages.`,
    `${commits.length} Git commits reachable from local refs, ${github.length} GitHub PRs, ${receipts} committed receipt paths.`,
    '', 'How to read the evidence', '',
    'sessions.csv has one row per recorded ID, including automated review threads. Session JSON lists segments, counters and tool-call counts.',
    'Chat JSONL preserves user text verbatim apart from marked redactions. It also carries reviewed PNG data URLs and logged assistant responses.',
    'Automated review context can repeat parent prompts and is omitted. Raw logs, injected instructions, tool payloads and private reasoning are excluded.',
    'Duration runs from first to last observed event and includes idle time. An open session has a partial duration.',
    'Token columns capture the latest available cumulative snapshot. Segment snapshots show restarts and gaps.',
    'Models and efforts are observed in turn contexts. Task IDs come from first-line prompt tags or exact Codex-Session Git trailers.',
    'Tools are recorded call names. Nested API names found in exec code are leads. Logs do not prove which nested code paths ran.',
    'PRs are linked with merge subjects, introduced ancestry, and matching GitHub commit SHAs. Empty PR arrays mean unknown.',
    'GitHub dispositions describe observed thread flags, replies and PR state. Unconfirmed fixes are unknown.',
    'Committed receipts come from blobs and committed notes from origin/main. models.md and the kernel seed come from local files.',
    'Archive members are capped at 500,000 bytes. The older ZIP, browser traces, screenshots and transient test artifacts were outside this collection.',
    '', 'Unavailable or incomplete', '',
    `- Task ID unknown for ${missing('task_ids')} sessions, including automated or pre-project work without an explicit mapping.`,
    `- Model unknown for ${missing('models')} sessions, effort unknown for ${missing('efforts')}, cumulative token total unknown for ${missing('total_tokens')}.`,
    `- ${sum('attachments_omitted')} image attachment(s) omitted. Snapshot-only usage cannot establish lifetime totals where logging stopped or reset.`,
    '- Per-run allowance, exact active time, and cloud or deleted sessions outside the folder are unavailable.',
    '- Bake-off candidates beyond the local run and any review fix without a recorded disposition remain unknown.',
    ...omitted.map((entry) => `- ${entry}`),
    '', 'Archive inventory', '', 'PACK-README.txt', ...[...members].sort().map(([name, data]) => `${name} (${Buffer.byteLength(data)} bytes)`), '',
  ].join('\n');
  add('PACK-README.txt', readme);
  if (!members.has('PACK-README.txt') || !members.has('sessions.csv')) throw new Error('Required archive member exceeds size limit');
  writePack(resolve(values.output), members);
  console.log(`sessions.csv: ${sessions.length} rows from ${sum('segment_count')} rollout files`);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) main();
