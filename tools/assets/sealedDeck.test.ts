import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import draco3d from 'draco3dgltf';
import { MeshoptDecoder } from 'meshoptimizer';
import { describe, expect, it } from 'vitest';
import { PROMETHEUS_DECK } from '../../src/core/intro/launch';
import { unseal } from '../../src/core/sealed';
import { SDF1_SCALE } from '../../src/core/sdf1';
import { createIO } from './run';
import { readSealedManifest, SEALED_DIR } from './sealed';

const OUT = join(resolve(fileURLToPath(import.meta.url), '../../..'), 'public/assets');

/**
 * The Prometheus deck as the player sees it (#2339): the sealed SDF-1's level
 * top plane, read from the committed blob, so `PROMETHEUS_DECK.deckEndX` and
 * the deck strobes laid by it follow a re-bake. The posed model's frame is
 * glTF metres at canon size; the game shows glTF x as canon x = root - x, with
 * the ship's root at -350 (tools/assets/sealed.ts `proxies.root`).
 */
describe('the sealed SDF-1’s Prometheus deck', () => {
	it('ends its level plane at PROMETHEUS_DECK.deckEndX, and spans portZ..starboardZ there', async () => {
		const entry = (await readSealedManifest(OUT)).find((e) => e.id === 'sdf1b')!;
		const top = entry.pose!.deck.top;
		const glb = await unseal(
			new Uint8Array(await readFile(join(OUT, SEALED_DIR, entry.id, entry.file))),
			entry.id
		);
		await MeshoptDecoder.ready;
		const io = (await createIO()).registerDependencies({
			'draco3d.decoder': await draco3d.createDecoderModule(),
			'meshopt.decoder': MeshoptDecoder
		});
		const doc = await io.readBinary(glb);

		// Every vertex of an upward-facing triangle on the deck plane (within
		// 0.6 m of its height) on the left carrier (+z), in canon x and z.
		const deck: { x: number; z: number }[][] = [];
		for (const node of doc.getRoot().listNodes()) {
			for (const prim of node.getMesh()?.listPrimitives() ?? []) {
				const pos = prim.getAttribute('POSITION')!;
				const idx = prim.getIndices();
				const count = idx ? idx.getCount() : pos.getCount();
				const at = (i: number) => pos.getElement(idx ? idx.getScalar(i) : i, []) as number[];
				for (let i = 0; i + 2 < count; i += 3) {
					const [a, b, c] = [at(i), at(i + 1), at(i + 2)] as [number[], number[], number[]];
					if (![a, b, c].every((p) => Math.abs(p[1]! - top) < 0.6 && p[2]! > 90)) continue;
					const u = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!];
					const v = [c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!];
					const n = [
						u[1]! * v[2]! - u[2]! * v[1]!,
						u[2]! * v[0]! - u[0]! * v[2]!,
						u[0]! * v[1]! - u[1]! * v[0]!
					];
					const len = Math.hypot(n[0]!, n[1]!, n[2]!);
					if (len < 1e-9 || Math.abs(n[1]!) / len < Math.cos((10 * Math.PI) / 180)) continue;
					deck.push([a, b, c].map((p) => ({ x: -350 - p[0]!, z: p[2]! })));
				}
			}
		}
		// The plane is the one the bake measured (sealed.json `pose.deck`).
		const xs = deck.flatMap((t) => t.map((p) => p.x));
		expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(entry.pose!.deck.length, 0);
		// Where it ends across the strobe lane (canon z 150..190, the rows at
		// 170 ± 3): the plane's triangles that reach into that band. The two
		// narrow side strips that run on further lie outside it.
		const lane = deck.filter((t) => t.some((p) => p.z < 190) && t.some((p) => p.z > 150));
		const fore = Math.max(...lane.flatMap((t) => t.map((p) => p.x)));
		expect(fore * SDF1_SCALE).toBeCloseTo(PROMETHEUS_DECK.deckEndX, -1);
		expect(PROMETHEUS_DECK.deckEndX).toBeLessThanOrEqual(fore * SDF1_SCALE);
		// Its side edges at that end, the narrowest part: portZ..starboardZ lie within them.
		const foreZ = deck.flatMap((t) =>
			t.filter((p) => p.x > fore - 10 && p.x <= fore).map((p) => p.z)
		);
		expect(PROMETHEUS_DECK.portZ).toBeGreaterThanOrEqual(Math.min(...foreZ) * SDF1_SCALE);
		expect(PROMETHEUS_DECK.starboardZ).toBeLessThanOrEqual(Math.max(...foreZ) * SDF1_SCALE);
	}, 60_000);
});
