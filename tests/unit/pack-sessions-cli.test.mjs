import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { root } from '../../scripts/files.mjs';

test('the pack CLI archives redacted fixture sessions and reconciles row counts', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'formproof-pack-cli-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const sessions = fileURLToPath(new URL('../fixtures/pack-sessions/sessions/', import.meta.url));
  const output = join(directory, 'output');
  const snapshot = join(directory, 'github.json');
  const notes = [
    'evidence/README.md', 'evidence/capabilities.md', 'evidence/router.md', 'evidence/failures.md',
    'evidence/stages.md', 'evidence/study.md', 'evidence/scorecard.md',
    'docs/plan/oracle-disagreements.md', 'docs/results/corpus-run.md', 'tests/MUTANTS.md',
  ];
  const receipt = 'evidence/receipts/fixture.json';
  for (const name of [...notes, receipt]) {
    const path = join(directory, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, name === receipt ? '{"message":"Bearer receipt-demo"}\n' : 'Authorization: Demo fixture-note\n');
  }
  mkdirSync(join(directory, 'scripts'));
  for (const name of ['scripts/files.mjs', 'scripts/pack-sessions.mjs']) {
    copyFileSync(join(root, name), join(directory, name));
  }

  const git = (...args) => execFileSync('git', args, { cwd: directory, encoding: 'utf8' }).trim();
  git('init');
  git('-c', 'core.autocrlf=false', 'add', '--', ...notes, receipt);
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test',
    'commit', '--no-gpg-sign', '-m', 'Fixture evidence');
  const sha = git('rev-parse', 'HEAD');
  git('update-ref', 'refs/remotes/origin/main', sha);
  writeFileSync(snapshot, JSON.stringify([{ number: 1, head_sha: sha, title: 'Basic dXNlcjpwYXNz' }]));

  execFileSync(process.execPath, [
    join(directory, 'scripts/pack-sessions.mjs'), '--sessions', sessions, '--output', output, '--github', snapshot,
  ], { cwd: directory });
  const zip = join(output, 'FormProof-final-evidence-pack.zip');
  const zipSize = statSync(zip).size;
  assert.ok(zipSize > 0 && zipSize < 9_000_000);

  const inspect = [
    'import csv, io, json, sys, zipfile',
    'with zipfile.ZipFile(sys.argv[1]) as archive:',
    '    members = {entry.filename: archive.read(entry).decode("utf-8") for entry in archive.infolist()}',
    '    rows = list(csv.DictReader(io.StringIO(members["sessions.csv"])))',
    '    print(json.dumps({"members": members, "rows": rows, "corrupt": archive.testzip()}))',
  ].join('\n');
  const { members, rows, corrupt } = JSON.parse(execFileSync(process.env.PYTHON ?? 'python',
    ['-X', 'utf8', '-c', inspect, zip], { encoding: 'utf8' }));
  assert.ok(corrupt === null, 'zip members pass CRC validation');
  const expected = new Map();
  for (const name of readdirSync(sessions)) {
    const [meta, ...events] = readFileSync(join(sessions, name), 'utf8').trim().split(/\r?\n/).map((line) => JSON.parse(line));
    const counts = expected.get(meta.payload.id) ?? { segment_count: 0, user_messages: 0, assistant_messages: 0 };
    counts.segment_count++;
    for (const { payload } of events) counts[payload.role + '_messages']++;
    expected.set(meta.payload.id, counts);
  }
  const required = ['PACK-README.txt', 'sessions.csv', 'git/commits.json', 'git/refs.txt',
    'git/github-prs-and-reviews.json', ...notes, receipt];
  for (const id of expected.keys()) required.push('sessions/' + id + '.json', 'chats/' + id + '.1.jsonl');
  assert.deepEqual(Object.keys(members).sort(), required.sort());
  assert.deepEqual(rows.map((row) => row.session_id).sort(), [...expected.keys()].sort());
  for (const row of rows) {
    const id = row.session_id;
    const summary = JSON.parse(members['sessions/' + id + '.json']);
    const chat = members['chats/' + id + '.1.jsonl'].trim().split('\n').map((line) => JSON.parse(line));
    const counts = expected.get(id);
    for (const [field, count] of Object.entries(counts)) {
      assert.equal(Number(row[field]), count);
      assert.equal(summary[field], count);
    }
    assert.equal(summary.segments.length, counts.segment_count);
    assert.equal(chat.filter(({ role }) => role === 'user').length, counts.user_messages);
    assert.equal(chat.filter(({ role }) => role === 'assistant').length, counts.assistant_messages);
    assert.equal(chat.length, counts.user_messages + counts.assistant_messages);
  }
  assert.deepEqual(JSON.parse(members['git/commits.json']).map((commit) => commit.sha), [sha]);
  const secrets = ['dXNlcjpwYXNz', 'dTpw', 'demo%40user', 'p%40ss%2Fword', 'ab9~+/', 'fixture-origin', 'fixture-note', 'receipt-demo'];
  for (const [name, content] of Object.entries(members)) {
    assert.ok(Buffer.byteLength(content) <= 500_000, name + ' exceeds the member limit');
    for (const secret of secrets) assert.ok(!content.includes(secret), name + ' contains ' + secret);
  }
});
