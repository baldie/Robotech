import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm, stat, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { afterAll, describe, expect, it } from 'vitest';
import { MODELS } from '../config';
import type { VariantConfig } from '../config';
import { hashFile } from '../manifest';
import { countTriangles } from '../stages';
import {
	assertDeletable,
	buildCandidates,
	COMPARE_DIR,
	ladderDimension,
	QUALITY_LADDER,
	sameSettings
} from './build';

// Resolved from this file, not from the working directory: vitest's cwd is not
// something a test should depend on.
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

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

// ---------------------------------------------------------------------------
// The claim the whole page rests on
// ---------------------------------------------------------------------------

describe('the shipping rung', () => {
	/**
	 * `buildOne` composes the pipeline stages by hand because `processVariant` is
	 * module-private and does three things a candidate must not do — write to the
	 * shipping directory, add a manifest entry, and run sanity checks against
	 * thresholds a degraded candidate is meant to breach. The plan mandated that
	 * composition and the mandate stands.
	 *
	 * What it leaves open is drift. If `processVariant` gains or reorders a
	 * stage, this file diverges in silence and the page then shows David
	 * candidates that are **not what ships** — which makes the page worse than
	 * useless, because it looks authoritative. Byte-for-byte reproduction was the
	 * evidence that the composition is right, and it was prose.
	 *
	 * Built fresh into a temp directory rather than compared against the
	 * committed `public/compare/`, for two reasons: it exercises the composition
	 * instead of comparing two files that were written by the same run, and it
	 * survives `public/compare/` being deleted once the rungs are picked
	 * (board card `task-1796470638192-2`). `public/assets/` is permanent
	 * (Decisions/0006).
	 */
	it('reproduces the shipping slice byte for byte', async () => {
		const hero = MODELS.find((m) => m.id === 'vermillion')!;
		const shipped = hero.variants.slice!;
		const out = await outDir();

		const [candidate] = await buildCandidates(hero, [shipped], {
			outDir: out,
			budgetBytes: 0
		});
		expect(candidate).toBeDefined();

		const built = join(out, 'vermillion', candidate!.label);
		const ships = join(REPO_ROOT, 'public/assets/vermillion/slice');
		// Every file, not just the glTF: the buffer is where a reordered stage
		// would actually show up.
		expect(await listFiles(built)).toEqual(await listFiles(ships));
		for (const name of await listFiles(built)) {
			expect(`${name} ${await hashFile(join(built, name))}`).toBe(
				`${name} ${await hashFile(join(ships, name))}`
			);
		}
		// And the figures the page prints are the manifest's figures.
		expect(candidate!.triangles).toBe(147_118);
		expect(candidate!.settings.targetTriangles).toBe(90_000);
	});
});

// ---------------------------------------------------------------------------
// The SHIPS TODAY badge
// ---------------------------------------------------------------------------

describe('sameSettings', () => {
	// This decides the badge, and it fails invisibly: a wrong `false` renders as
	// a *missing* badge, which reads as "none of these ships today" rather than
	// as a bug.
	const base = MODELS.find((m) => m.id === 'vermillion')!.variants.slice!;

	it('holds for a structurally equal copy', () => {
		// structuredClone rather than a spread, so this fails the day a nested
		// object joins VariantConfig and the shallow comparison starts comparing
		// by identity.
		for (const model of MODELS) {
			const shipped = model.variants.slice;
			if (!shipped) continue;
			expect(sameSettings(shipped, structuredClone(shipped))).toBe(true);
		}
	});

	it('separates rungs that differ in one scalar', () => {
		expect(sameSettings(base, { ...base, targetTriangles: 90_001 })).toBe(false);
		expect(sameSettings(base, { ...base, maxTextureSize: 512 })).toBe(false);
		expect(sameSettings(base, { ...base, targetTriangles: null })).toBe(false);
		expect(sameSettings(base, { ...base, compress: 'none' })).toBe(false);
	});

	it('separates rungs that differ only inside an array', () => {
		expect(sameSettings(base, { ...base, keepMaps: [...base.keepMaps, 'normal'] })).toBe(false);
		expect(sameSettings(base, { ...base, keepMaps: [] })).toBe(false);
		expect(
			sameSettings({ ...base, keepMaps: ['normal'] }, { ...base, keepMaps: ['baseColor'] })
		).toBe(false);
		// Same contents, different array instance, still equal.
		expect(sameSettings(base, { ...base, keepMaps: [...base.keepMaps] })).toBe(true);
	});

	it('covers every key of VariantConfig, so a new one cannot slip past', () => {
		// Changing any single key must be detected. Driven off the config's own
		// keys rather than a list written here, which would go stale.
		for (const key of Object.keys(base) as (keyof VariantConfig)[]) {
			const changed = { ...base, [key]: Array.isArray(base[key]) ? ['emissive'] : 'a-new-value' };
			expect(sameSettings(base, changed as VariantConfig), `key ${key} was not compared`).toBe(
				false
			);
		}
	});
});

describe('QUALITY_LADDER', () => {
	it('gives every model exactly one rung that ships today', () => {
		for (const model of MODELS) {
			const ladder = QUALITY_LADDER[model.id];
			expect(ladder, `no ladder for ${model.id}`).toBeDefined();
			const shipped = model.variants.slice!;
			const matches = ladder!.filter((rung) => sameSettings(rung, shipped));
			expect(matches, `${model.id} should have one shipping rung`).toHaveLength(1);
		}
	});

	it('varies one dimension per model, which is what keeps the page readable', () => {
		expect(ladderDimension(QUALITY_LADDER['vermillion']!)).toBe('triangles');
		expect(ladderDimension(QUALITY_LADDER['meltrandi']!)).toBe('triangles');
		expect(ladderDimension(QUALITY_LADDER['sdf1']!)).toBe('textures');
		expect(ladderDimension(QUALITY_LADDER['veritech']!)).toBe('none');
	});
});

describe('assertDeletable', () => {
	// buildOne recursively deletes its target before writing. The target is built
	// from a caller-supplied outDir.
	it('allows the two places candidates are written', () => {
		expect(() => assertDeletable(join(COMPARE_DIR, 'vermillion', 'tris-90000'))).not.toThrow();
		expect(() =>
			assertDeletable(join(tmpdir(), 'compare-x', 'veritech', 'shipping'))
		).not.toThrow();
	});

	// Minor F from review round 2. `mkdtemp` returns a *real* path while
	// `tmpdir()` often returns a symlink to it — `/private/var/…` against
	// `/var/…` on macOS. Comparing the two as strings makes every temp build
	// throw.
	it('allows a real mkdtemp path, not just the string tmpdir() reports', async () => {
		const real = await mkdtemp(join(tmpdir(), 'deletable-'));
		made.push(real);
		expect(() => assertDeletable(real)).not.toThrow();
		expect(() => assertDeletable(join(real, 'vermillion', 'tris-90000'))).not.toThrow();
	});

	// Round 3 caught the test above being inert *here*: on Windows `mkdtemp` and
	// `tmpdir()` come from the same TEMP string and `path.win32.relative`
	// compares case-insensitively, so it passes against the unfixed code too. A
	// pin that cannot fail on the machine it runs on is not a pin.
	//
	// This one can. It reaches a directory that genuinely is inside the temp
	// directory by a path that is not, textually, anywhere near it — which is
	// the actual shape of the macOS failure. Junctions need no elevation on
	// Windows, so it runs here rather than skipping. Without `realpathSync` on
	// both sides, `relative()` from the temp directory to this link yields a
	// path starting `..` and `assertDeletable` throws.
	it('follows a link into the temp directory rather than judging the path text', async () => {
		const real = await mkdtemp(join(tmpdir(), 'deletable-real-'));
		made.push(real);
		// Deliberately outside the temp directory, so the string comparison the
		// old code did would reject it.
		const link = join(REPO_ROOT, `deletable-link-${process.pid}`);
		try {
			await symlink(real, link, 'junction');
		} catch {
			// Some CI images forbid even junctions. Fail loudly rather than
			// passing quietly: a silent skip is how the previous version of this
			// test hid for a whole round.
			expect.unreachable('could not create a directory link, so this assertion could not be made');
		}
		try {
			expect(() => assertDeletable(join(link, 'vermillion', 'tris-90000'))).not.toThrow();
			// And the guard still bites through a link that leads somewhere else.
			const outward = join(REPO_ROOT, `deletable-out-${process.pid}`);
			await symlink(join(REPO_ROOT, 'src'), outward, 'junction');
			try {
				expect(() => assertDeletable(join(outward, 'core'))).toThrow(/refusing to delete/);
			} finally {
				await rm(outward, { recursive: true, force: true });
			}
		} finally {
			await rm(link, { recursive: true, force: true });
		}
	});

	it('refuses anywhere else, including the shipping assets and the root itself', () => {
		expect(() => assertDeletable(join(REPO_ROOT, 'public/assets/vermillion/slice'))).toThrow(
			/refusing to delete/
		);
		expect(() => assertDeletable(join(REPO_ROOT, 'src'))).toThrow(/refusing to delete/);
		expect(() => assertDeletable(COMPARE_DIR)).toThrow(/refusing to delete/);
		expect(() => assertDeletable(join(COMPARE_DIR, '..', '..', 'src'))).toThrow(
			/refusing to delete/
		);
	});
});

describe("the hero row's note", () => {
	// The note on the page states a measurement as fact: the worst part's p95 is
	// *identical* at 90,000 and 150,000 triangles. That is the kind of claim this
	// plan has already been burned by four times — asserted because it matched
	// expectation, with nothing that would have failed had it been false. This is
	// that something.
	//
	// Its one weakness, stated rather than hidden: it reads the committed page
	// index, so it skips once `public/compare/` is deleted (which is the plan for
	// it, Decisions/0007). It cannot rebuild the measurement instead — two hero
	// candidates plus per-part surface sampling is a pipeline run, not a test. So
	// it pins the claim for exactly as long as the page the claim is printed on
	// exists, which is the window that matters.
	const indexPath = join(COMPARE_DIR, 'index.json');
	const havePage = existsSync(indexPath);

	it.skipIf(!havePage)('is true of the index the page is served', async () => {
		const index = JSON.parse(await readFile(indexPath, 'utf8')) as {
			rows: {
				id: string;
				note?: string;
				candidates: {
					settings: { targetTriangles: number | null };
					highlights: { name: string; p95: number }[];
				}[];
			}[];
		};
		const row = index.rows.find((r) => r.id === 'vermillion');
		expect(row, 'the hero row').toBeDefined();
		expect(row!.note, 'the note the page prints').toMatch(
			/at 90,000 and 150,000 triangles.*identical to the last digit/s
		);

		// The note said "because it has reached the simplifier's error ceiling"
		// for one round. That cause was never measured and the repo contradicts
		// it: stages.geometry.test.ts records a sweep of SIMPLIFY_ERROR across
		// four orders of magnitude that moved the result by 2%, so the binding
		// constraint is the mesh, not the tolerance. Nothing on this page may
		// assert a mechanism for the equality, because nothing here measures one.
		expect(row!.note, 'the note must not attribute a cause it cannot show').not.toMatch(
			/error ceiling|because it has|SIMPLIFY_ERROR/i
		);

		const worstAt = (target: number) => {
			const candidate = row!.candidates.find((c) => c.settings.targetTriangles === target);
			expect(candidate, `the target-${target} rung`).toBeDefined();
			return candidate!.highlights[0]!;
		};
		const mid = worstAt(90_000);
		const high = worstAt(150_000);

		// Identical, not approximately so — that is the whole claim, and
		// toBeCloseTo would pass on two merely similar numbers.
		expect(high.name).toBe(mid.name);
		expect(high.p95).toBe(mid.p95);
		// And the figure the note quotes, rounded the way the note rounds it.
		expect(`${(mid.p95 * 100).toFixed(3)}%`).toBe('0.428%');

		// The claim is only interesting because 150,000 is really a bigger model:
		// if the two rungs had collapsed to the same geometry the equality above
		// would be trivially true for an uninteresting reason.
		const triangles = (target: number) =>
			(
				row!.candidates.find((c) => c.settings.targetTriangles === target) as unknown as {
					triangles: number;
				}
			).triangles;
		expect(triangles(150_000)).toBeGreaterThan(triangles(90_000));
	});
});
