// Bakes one kit (or a few) without touching the others (#1295): `npm run assets`
// re-bakes every kit whose source is on the machine, which for the EH98 kits
// (all in assets/private/eh98/) is every one of them. This bakes only the kits
// named and merges their entries into kits.json and sealed.json as they stand.
//
//   npx tsx tools/assets/bake-one-kit.ts prefabs
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bakeKit, kitConfigHash, readKitsManifest, withConfigHash } from './kit';
import { KITS } from './kits';
import { createIO } from './run';
import { readSealedManifest } from './sealed';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = join(REPO_ROOT, 'public/assets');

const wanted = process.argv.slice(2);
if (!wanted.length) throw new Error('name the kits to bake');
const io = await createIO();
const entries = await readKitsManifest(OUT);
const sealed = await readSealedManifest(OUT);
for (const id of wanted) {
	const kit = KITS.find((k) => k.id === id);
	if (!kit) throw new Error(`no kit '${id}'`);
	const baked = await bakeKit(io, kit, REPO_ROOT, OUT);
	for (const f of baked.findings) console.log(`${id}: ${f.severity} ${f.check}: ${f.detail}`);
	const at = entries.findIndex((e) => e.id === id);
	const entry = withConfigHash(baked.entry, kitConfigHash(kit));
	if (at >= 0) entries[at] = entry;
	else entries.push(entry);
	if (baked.sealed) {
		const s = sealed.findIndex((e) => e.id === id);
		if (s >= 0) sealed[s] = baked.sealed;
		else sealed.push(baked.sealed);
	}
	console.log(`${id}: baked ${baked.entry.bytes} bytes`);
}
const byId = <T extends { id: string }>(a: T, b: T) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
entries.sort(byId);
sealed.sort(byId);
await writeFile(join(OUT, 'kits/kits.json'), JSON.stringify(entries, null, '\t') + '\n');
await writeFile(join(OUT, 'sealed/sealed.json'), JSON.stringify(sealed, null, '\t') + '\n');
void readFile;
