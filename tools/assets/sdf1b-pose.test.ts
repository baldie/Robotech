import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO, type Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { beforeAll, describe, expect, it } from 'vitest';
import { SDF1B_SPANS } from '../../src/core/collision/sdf1b';
import { sdf1Proxies } from '../../src/core/collision/sdf1';
import { catapultX, defaultIntroTuning, PROMETHEUS_DECK } from '../../src/core/intro/launch';
import { unseal } from '../../src/core/sealed';
import { NEW_SDF1_ID, SDF1_SCALE } from '../../src/core/sdf1';
import { readSealedManifest, SEALED_DIR, type SealedEntry } from './sealed';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '../../..');
const OUT = join(REPO_ROOT, 'public/assets');

/**
 * Today's deck in the frame the new SDF-1 is baked in: glTF, canon metres,
 * relative to the ship's root (src/core/sdf1.ts places both at (-350, 0, 0)
 * and the loader shows glTF x as -x).
 */
const ROOT_X = -350;
const toGltfX = (worldX: number) => -(worldX / SDF1_SCALE - ROOT_X);
const DECK = {
	top: PROMETHEUS_DECK.top / SDF1_SCALE,
	bow: toGltfX(PROMETHEUS_DECK.bowX),
	island: toGltfX(PROMETHEUS_DECK.islandX),
	z: PROMETHEUS_DECK.z / SDF1_SCALE,
	park: toGltfX(catapultX(defaultIntroTuning))
};

type V = [number, number, number];

/** Every triangle of the model, its corners in the file's (placed) frame. */
function triangles(doc: Document): [V, V, V][] {
	const out: [V, V, V][] = [];
	for (const mesh of doc.getRoot().listMeshes()) {
		for (const prim of mesh.listPrimitives()) {
			const pos = prim.getAttribute('POSITION')!;
			const idx = prim.getIndices()!;
			for (let i = 0; i + 2 < idx.getCount(); i += 3) {
				const at = (k: number) => pos.getElement(idx.getScalar(i + k), [0, 0, 0]) as V;
				out.push([at(0), at(1), at(2)]);
			}
		}
	}
	return out;
}

/**
 * The new SDF-1 (#281) as it ships, opened from its blob and measured here,
 * not from the bake's own numbers: the deck the launch uses must be where
 * today's is, level, long enough and clear (#281 "Done when").
 */
describe('the posed CGTrader SDF-1 (#281)', () => {
	let entry: SealedEntry;
	let tris: [V, V, V][];
	beforeAll(async () => {
		entry = (await readSealedManifest(OUT)).find((e) => e.id === NEW_SDF1_ID)!;
		const blob = await readFile(join(OUT, SEALED_DIR, entry.id, entry.file));
		const io = new NodeIO()
			.registerExtensions(ALL_EXTENSIONS)
			.registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
		tris = triangles(await io.readBinary(await unseal(new Uint8Array(blob), entry.id)));
	}, 60_000);

	it('ships static: no clip, no hierarchy, one draw per material', () => {
		expect(entry.runtime.animations).toEqual([]);
		expect(entry.runtime.primitives).toBe(entry.runtime.materials);
		// Every triangle the blob decodes to (#1374): the import's, but the degenerate
		// faces Draco drops as it encodes.
		expect(entry.runtime.triangles).toBe(tris.length);
		expect(entry.runtime.triangles).toBeLessThanOrEqual(entry.lossless!.triangles);
	});

	it('is at canon size: the cruiser (its rest pose) 1,210 m long, and no smaller than today’s ship', () => {
		const restLongest = Math.max(...entry.lossless!.size);
		expect(restLongest * entry.pose!.scale).toBeCloseTo(1210, 0);
		// Today's stands 1,210 m to the tips of its gun booms (sdf1.ts proxies: y -605..605).
		const todayHeight = Math.max(...sdf1Proxies.map((b) => b.center.y + b.half.y));
		expect(entry.runtime.size[1]).toBeGreaterThanOrEqual((2 * todayHeight) / SDF1_SCALE);
	});

	it('has a level deck where today’s is: the left carrier’s, within half a degree', () => {
		// Upward faces over the runway in front of the island, within a metre of the deck's height.
		let area = 0;
		const n: V = [0, 0, 0];
		for (const [a, b, c] of tris) {
			const centre: V = [0, 1, 2].map((k) => (a[k]! + b[k]! + c[k]!) / 3) as V;
			if (centre[0] < DECK.bow || centre[0] > DECK.island) continue;
			if (Math.abs(centre[2] - DECK.z) > 30 || Math.abs(centre[1] - DECK.top) > 1) continue;
			const u: V = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
			const v: V = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
			const cross: V = [
				u[1] * v[2] - u[2] * v[1],
				u[2] * v[0] - u[0] * v[2],
				u[0] * v[1] - u[1] * v[0]
			];
			if (cross[1] <= 0) continue;
			for (let k = 0; k < 3; k++) n[k]! += cross[k]!;
			area += Math.hypot(...cross) / 2;
		}
		// A 60 m wide strip of the deck from the bow to today's island: nearly all of it is deck.
		expect(area).toBeGreaterThan(0.9 * 60 * (DECK.island - DECK.bow));
		const tilt = (Math.acos(n[1] / Math.hypot(...n)) * 180) / Math.PI;
		expect(tilt).toBeLessThan(0.5);
		expect(entry.pose!.deck.tilt).toBeLessThan(0.5);
		expect(entry.pose!.deck.top).toBeCloseTo(DECK.top, 0);
		expect(entry.pose!.deck.middle).toBeCloseTo(DECK.z, 0);
		// As long as today's runway from its island to the bow, or longer.
		expect(entry.pose!.deck.length).toBeGreaterThanOrEqual(DECK.island - DECK.bow);
	});

	it('has nothing ahead of the bow, so the launch leaves the hull behind (launch.ts releaseX)', () => {
		const ahead = Math.min(...tris.flat().map((p) => p[0]));
		expect(ahead).toBeGreaterThanOrEqual(DECK.bow - 0.05);
		expect(ahead).toBeLessThan(DECK.bow + 0.5);
	});

	it('has a clear runway: nothing stands on the deck between the parked craft and the bow', () => {
		const standing = tris
			.flat()
			.filter(
				(p) =>
					p[0] > DECK.bow &&
					p[0] < DECK.park + 10 &&
					Math.abs(p[2] - DECK.z) < 12 &&
					p[1] > DECK.top + 0.5 &&
					p[1] < DECK.top + 30
			);
		expect(standing).toEqual([]);
	});

	it('collides with the proxies the bake measured on it (src/core/collision/sdf1b.ts)', () => {
		expect(SDF1B_SPANS).toEqual(entry.pose!.proxies);
	});
});
