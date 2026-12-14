import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { seal, unseal } from '../../src/core/sealed';
import { SEALED_KITS, type KitId } from '../../src/core/city/kits';
import { loadGlbBytesInBabylon } from './babylon';
import {
	checkLossless,
	checkSealedOutput,
	countObj,
	planSealed,
	readSealedManifest,
	SEALED,
	SEALED_DIR,
	SEALED_FILE,
	SEALED_MANIFEST,
	type SealedEntry
} from './sealed';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '../../..');
const OUT = join(REPO_ROOT, 'public/assets');
const hash = (b: Uint8Array) => createHash('sha256').update(b).digest('hex').slice(0, 16);

describe('the sealed-model pipeline (#280)', () => {
	it('counts an OBJ’s triangles by fanning its n-gons, and its objects', () => {
		const obj = ['o a', 'v 0 0 0', 'f 1 2 3', 'f 1 2 3 4', 'o b', 'f 1 2 3 4 5 ', 'g x'].join('\n');
		expect(countObj(obj)).toEqual({ triangles: 1 + 2 + 3, objects: 2 });
	});

	it('fails an import that lost a part the OBJ has, and passes one that fans a few n-gons differently', () => {
		const obj = { triangles: 37220, objects: 124 };
		expect(checkLossless({ triangles: 37228, meshes: 124 }, obj)).toEqual([]);
		expect(checkLossless({ triangles: 36900, meshes: 124 }, obj)[0]?.check).toBe('lossless');
		expect(checkLossless({ triangles: 37220, meshes: 123 }, obj)[0]?.detail).toMatch(/123 meshes/);
	});

	it('bakes where the source is, keeps the committed blob where it is not, and refuses neither', () => {
		const cfg = { id: 'x', dir: 'assets/private/x', fbx: 'x.fbx' };
		const entry = { id: 'x' } as SealedEntry;
		expect(planSealed(cfg, true, undefined, false)).toBe('bake');
		expect(planSealed(cfg, false, entry, true)).toBe('keep');
		expect(() => planSealed(cfg, false, undefined, false)).toThrow(/never committed/);
		expect(() => planSealed(cfg, false, entry, false)).toThrow(/no sealed blob/);
	});
});

describe('checkSealedOutput: the committed blob against its manifest', () => {
	let dir = '';
	afterEach(async () => {
		if (dir) await rm(dir, { recursive: true, force: true });
	});

	async function fixture(): Promise<{ out: string; entry: SealedEntry }> {
		dir = mkdtempSync(join(tmpdir(), 'sealed-'));
		const plain = new Uint8Array(512);
		plain.set([0x67, 0x6c, 0x54, 0x46]);
		const blob = await seal(plain, 'm');
		await mkdir(join(dir, SEALED_DIR, 'm'), { recursive: true });
		await writeFile(join(dir, SEALED_DIR, 'm', SEALED_FILE), blob);
		const entry = {
			id: 'm',
			file: SEALED_FILE,
			bytes: blob.length,
			hash: hash(blob)
		} as SealedEntry;
		await writeFile(join(dir, SEALED_DIR, SEALED_MANIFEST), JSON.stringify([entry]));
		return { out: dir, entry };
	}

	it('passes a blob of the recorded size and hash, alone in its folder', async () => {
		const { out } = await fixture();
		expect(await checkSealedOutput(out)).toEqual([]);
	});

	it('fails a blob whose bytes changed, or that is missing', async () => {
		const { out, entry } = await fixture();
		await writeFile(join(out, SEALED_DIR, 'm', SEALED_FILE), new Uint8Array(entry.bytes));
		const problems = await checkSealedOutput(out);
		expect(problems.join('\n')).toMatch(/hashes to/);
		expect(problems.join('\n')).toMatch(/not a sealed blob/);
		await rm(join(out, SEALED_DIR, 'm', SEALED_FILE));
		expect(await checkSealedOutput(out)).toEqual([
			`m/${SEALED_FILE} is in ${SEALED_MANIFEST} but not on disk`
		]);
	});

	it('fails a blob of another size', async () => {
		const { out, entry } = await fixture();
		await writeFile(
			join(out, SEALED_DIR, SEALED_MANIFEST),
			JSON.stringify([{ ...entry, bytes: entry.bytes + 1 }])
		);
		expect((await checkSealedOutput(out)).join('\n')).toMatch(/says \d+$/m);
	});

	it('fails any readable model left beside it, whatever it is called', async () => {
		const { out } = await fixture();
		await writeFile(join(out, SEALED_DIR, 'm', 'model.glb'), 'glTF....');
		await writeFile(join(out, SEALED_DIR, 'm', 'notes.dat'), 'glTF....');
		const problems = (await checkSealedOutput(out)).join('\n');
		expect(problems).toMatch(/m\/model\.glb is a readable glTF/);
		expect(problems).toMatch(/m\/notes\.dat is a readable glTF/);
		expect(problems).toMatch(/in no entry/);
	});
});

describe('the committed sealed models', () => {
	it('are the configured ones, and hold to their manifest', async () => {
		const entries = await readSealedManifest(OUT);
		// The SDF-1, and the sealed prop kits (#632) beside it.
		expect(entries.map((e) => e.id)).toEqual([...SEALED.map((c) => c.id), ...SEALED_KITS].sort());
		for (const e of entries) expect(!!e.kit, e.id).toBe(SEALED_KITS.includes(e.id as KitId));
		expect(await checkSealedOutput(OUT)).toEqual([]);
	});

	it('open to the GLB that was baked, which Babylon loads from memory with its hierarchy', async () => {
		for (const entry of await readSealedManifest(OUT)) {
			const blob = await readFile(join(OUT, SEALED_DIR, entry.id, entry.file));
			const glb = await unseal(new Uint8Array(blob), entry.id);
			expect(new TextDecoder().decode(glb.subarray(0, 4))).toBe('glTF');
			expect(glb.length).toBe(entry.plainBytes);
			expect(hash(glb)).toBe(entry.plainHash);
			const loaded = await loadGlbBytesInBabylon(glb);
			// Every mesh node of the import, plus the loader's own root.
			expect(loaded.meshes).toBeGreaterThanOrEqual(entry.runtime.meshes);
			expect(loaded.vertices).toBeGreaterThan(0);
		}
	}, 60_000);

	it('were imported losslessly: the triangles and parts of the seller’s OBJ', async () => {
		for (const entry of (await readSealedManifest(OUT)).filter((e) => !e.kit)) {
			expect(checkLossless(entry.lossless!, entry.obj!)).toEqual([]);
			// The runtime model keeps every triangle that draws: textures and encoding
			// change, and a posed model (#281) is joined by material, so its meshes are
			// fewer. Draco drops the degenerate faces as it encodes (#1374: the SDF-1's
			// 42 of 37,228), and the count is what the blob holds.
			const lost = entry.lossless!.triangles - entry.runtime.triangles;
			expect(lost).toBeGreaterThanOrEqual(0);
			expect(lost).toBeLessThanOrEqual(entry.lossless!.triangles * 0.002);
			if (!entry.pose) expect(entry.runtime.meshes).toBe(entry.lossless!.meshes);
		}
	});
});

describe('what git tracks of a sealed model', () => {
	const tracked = execFileSync('git', ['ls-files'], { cwd: REPO_ROOT, encoding: 'utf8' })
		.split('\n')
		.filter(Boolean);

	it('is nothing under assets/private/, and no source file of it anywhere', () => {
		expect(tracked.filter((f) => f.startsWith('assets/private/'))).toEqual([]);
		expect(tracked.filter((f) => /(^|\/)SDF-1\.(fbx|max|obj|mtl)$/i.test(f))).toEqual([]);
		expect(tracked.filter((f) => /\/lossless\.glb$/.test(f))).toEqual([]);
		// The grove's source (#632): Lux Art Studios' Blender file, its Unreal assets, its export.
		expect(tracked.filter((f) => /\.(blend|uasset|umap)$/i.test(f))).toEqual([]);
		expect(tracked.filter((f) => /(^|\/)grove\.glb$/.test(f))).toEqual([]);
		expect(
			tracked.filter((f) => /^public\/assets\/kits\/grove\/(?!license\.txt$)/.test(f))
		).toEqual([]);
	});

	it('is only the manifest and the sealed blobs under public/assets/sealed/', () => {
		const sealed = tracked.filter((f) => f.startsWith(`public/assets/${SEALED_DIR}/`));
		for (const f of sealed) {
			expect(f).toMatch(
				new RegExp(`^public/assets/${SEALED_DIR}/(${SEALED_MANIFEST}|[^/]+/${SEALED_FILE})$`)
			);
		}
	});
});
