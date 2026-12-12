import { randomUUID } from 'node:crypto';
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { compare, toWorkbook } from './compare.ts';
import { generate } from './generate.ts';
import { shrink } from './shrink.ts';

export async function runCampaign(start = 716807, count = 2000, directory = 'evidence/kernel-failures') {
  if (!Number.isSafeInteger(start) || start < 0 || !Number.isSafeInteger(count) || count < 1 ||
    start + count > 0x100000000) throw new RangeError('Expected a nonempty range of uint32 seeds');
  for (let offset = 0; offset < count; offset++) {
    const seed = start + offset;
    const original = generate(seed);
    const finding = await compare(original);
    if (!finding.mismatch) continue;
    const input = await shrink(original, async candidate => (await compare(candidate)).mismatch === finding.mismatch);
    const artifact = { seed, originalQuestions: original.form.filter(row => row.kind !== 'group').length,
      input, ...toWorkbook(input), finding: await compare(input) };
    mkdirSync(directory, { recursive: true });
    const path = join(directory, `seed-${seed}.json`);
    const temporary = join(directory, `.${randomUUID()}.tmp`);
    try {
      writeFileSync(temporary, JSON.stringify(artifact, null, 2) + '\n', { flag: 'wx' });
      renameSync(temporary, path);
    } finally {
      rmSync(temporary, { force: true });
    }
    return { checked: offset + 1, failure: { path, ...artifact } };
  }
  return { checked: count };
}

if (import.meta.main) {
  const [seed, count, directory] = process.argv.slice(2);
  const result = await runCampaign(seed === undefined ? undefined : Number(seed),
    count === undefined ? undefined : Number(count), directory);
  if (result.failure) throw new Error(`Seed ${result.failure.seed} disagreed. Fixture at ${result.failure.path}`);
  console.log(`PASS kernel campaign (${result.checked} seeded forms)`);
}
