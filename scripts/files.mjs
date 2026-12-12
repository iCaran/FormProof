import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url));
const excluded = new Set(['.git', '.stryker-tmp', 'node_modules', 'apps/web/dist', 'apps/cli/dist', 'evidence/receipts']);

export function filesUnder(directory, base = root) {
  const paths = [];
  for (const entry of readdirSync(join(base, directory), { withFileTypes: true })) {
    const path = directory ? `${directory}/${entry.name}` : entry.name;
    if (excluded.has(path)) continue;
    if (entry.isSymbolicLink()) throw new Error(`Unexpected symbolic link: ${path}`);
    if (entry.isDirectory()) paths.push(...filesUnder(path, base));
    if (entry.isFile()) paths.push(path);
  }
  return paths.sort();
}
