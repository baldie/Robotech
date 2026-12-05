import { mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { afterAll, describe, expect, it } from 'vitest';
import { MODELS } from '../config';
import type { VariantConfig } from '../config';
import { countTriangles } from '../stages';
import { buildCandidates } from './build';

// veritech throughout: 1.1 MB of source, 19,669 triangles, zero images. It is
// the only model in the set a test can build several times without the suite
// turning into a pipeline run. The same reasoning picked it for the
// determinism test (Decisions/0007, F3).
const veritech = MODELS.find((m) => m.id === 'veritech')!;
const SHIPPED = veritech.variants.slice!;

/** The shipped slice settings with one dimension moved, which is what a rung is. */
const rung = (over: Partial<VariantConfig>): VariantConfig => ({ ...SHIPPED, ...over });

const made: string[] = [];
afterAll(async () => {
	await Promise.all(made.map((d) => rm(d, { recursive: true, force: true })));
});

async function outDir(): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), 'compare-'));
	made.push(dir);
	return dir;
}

/** Every file under dir, as '/'-separated paths relative to it. */
async function listFiles(dir: string, prefix = ''): Promise<string[]> {
	const out: string[] = [];
	for (const e of await readdir(join(dir, prefix), { withFileTypes: true })) {
		const rel = prefix ? `${prefix}/${e.name}` : e.name;
		if (e.isDirectory()) out.push(...(await listFiles(dir, rel)));
		else out.push(rel);
	}
	return out.sort();
}

describe('buildCandidates', () => {
	it('produces one candidate per ladder rung', async () => {
		const out = await outDir();
		const ladder = [
			rung({ targetTriangles: 2_000 }),
			rung({ targetTriangles: 8_000 }),
			rung({ targetTriangles: null })
		];
		// budgetBytes 0 puts every model over budget, so the skip in the next test
		// cannot be what makes this one pass.
		const candidates = await buildCandidates(veritech, ladder, { outDir: out, budgetBytes: 0 });

		expect(candidates).toHaveLength(3);
		expect(new Set(candidates.map((c) => c.label)).size).toBe(3);
		expect(candidates.map((c) => c.settings.targetTriangles)).toEqual([2_000, 8_000, null]);
		for (const candidate of candidates) {
			expect(candidate.id).toBe('veritech');
			expect((await stat(join(out, candidate.path))).isFile()).toBe(true);
		}
		// Every rung gets its own directory, and the CC-BY credit travels with it.
		const files = await listFiles(out);
		expect(files.filter((f) => f.endsWith('/license.txt'))).toHaveLength(3);
	});

	it('skips a model already under budget at its loosest rung', async () => {
		// Review Focus 5. veritech is 1 MB; do not generate four degraded copies of it.
		const out = await outDir();
		const ladder = [
			rung({ targetTriangles: 2_000 }),
			rung({ targetTriangles: 8_000 }),
			rung({ targetTriangles: null })
		];
		const candidates = await buildCandidates(veritech, ladder, { outDir: out });

		expect(candidates).toHaveLength(1);
		// The one built is the loosest rung — the best the model can look — not the
		// first in the list.
		expect(candidates[0]!.settings.targetTriangles).toBeNull();
		// And the degraded rungs were never written, not merely left out of the
		// return value.
		expect(await readdir(join(out, 'veritech'))).toHaveLength(1);
	});

	it('records real measured triangles and bytes, not the configured target', async () => {
		const out = await outDir();
		const target = 2_000;
		const candidates = await buildCandidates(veritech, [rung({ targetTriangles: target })], {
			outDir: out,
			budgetBytes: 0
		});
		expect(candidates).toHaveLength(1);
		const candidate = candidates[0]!;

		// The simplifier overshoots its target, so the configured number is not the
		// number on the page. Measured on this model, not assumed: veritech asked
		// for 2,000 and reaches 9,384 — a 4.7x overshoot. The assertion stays an
		// inequality rather than that figure, so a simplifier that got better does
		// not read as a regression.
		expect(candidate.triangles).not.toBe(target);
		expect(candidate.triangles).toBeGreaterThan(target);

		// The pin: the count must match the document that was written, read back
		// off disk by something that never saw the config.
		const written = await new NodeIO()
			.registerExtensions(ALL_EXTENSIONS)
			.read(join(out, candidate.path));
		expect(candidate.triangles).toBe(countTriangles(written));

		// Bytes are the directory as it sits on disk, including the licence.
		let bytes = 0;
		for (const rel of await listFiles(out)) bytes += (await stat(join(out, rel))).size;
		expect(bytes).toBeGreaterThan(0);
		expect(candidate.bytes).toBe(bytes);
	});
});
