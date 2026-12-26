// Bakes one model (tools/assets/config.ts) and leaves every other committed one as it
// is (#3246), so a new model needs no other's source: `npm run assets` bakes them all.
//   npx tsx tools/assets/bake-one-model.ts <model id>
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { writeManifest, type ManifestEntry } from './manifest';
import { runPipeline } from './run';

const id = process.argv[2] ?? '';
const out = resolve(import.meta.dirname, '../../public/assets');
const made = await mkdtemp(join(tmpdir(), 'one-model-'));
try {
	const { entries, findings } = await runPipeline({ models: [id], outDir: made });
	const said = findings.flatMap((f) => f.findings.map((x) => ({ variant: f.variant, ...x })));
	for (const f of said) console.log(`${f.severity}: ${id}/${f.variant} ${f.check}: ${f.detail}`);
	if (said.some((f) => f.severity === 'fail')) process.exit(1);
	await rm(join(out, id), { recursive: true, force: true });
	await cp(join(made, id), join(out, id), { recursive: true });
	const file = join(out, 'manifest.json');
	const before = JSON.parse(await readFile(file, 'utf8')) as ManifestEntry[];
	await writeManifest([...before.filter((e) => e.id !== id), ...entries], file);
	for (const e of entries)
		console.log(
			`${id}/${e.variant}: ${e.bytes} bytes, ${e.triangles} triangles, ${e.primitives} draws`
		);
} finally {
	await rm(made, { recursive: true, force: true });
}
