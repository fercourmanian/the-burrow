/**
 * Bun loads `.env` into every `bun test` run. The house's real `.env` holds
 * live credentials (an Apple calendar link, Google tokens, …): left in, the
 * suite would switch integrations from their fixtures to the house's real
 * ones and reach for the network. So every name a local `.env` file sets is
 * taken back out before the first test file loads; a test that needs one sets
 * it itself.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..', '..');
for (const file of ['.env', '.env.local', '.env.test', '.env.test.local']) {
  const path = join(ROOT, file);
  if (!existsSync(path)) continue;
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const name = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line)?.[1];
    if (name) delete process.env[name];
  }
}
