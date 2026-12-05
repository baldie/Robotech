// Resolve Vitest before loading its runner so Windows drive casing cannot
// give the coordinator and test files different module identities.
import { realpathSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import process from 'node:process';

process.chdir(realpathSync.native(process.cwd()));
const cli = new URL('vitest.mjs', import.meta.resolve('vitest/package.json'));
process.argv[1] = realpathSync.native(fileURLToPath(cli));
await import(pathToFileURL(process.argv[1]).href);
