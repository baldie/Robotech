// Miriya's Queadluun-Rau is the boss as drawn (#1289). Reads the committed kit
// the game loads (public/assets/kits/queadluun, x mirrored as Babylon loads
// glTF) and checks she stands at least a battle pod's height, faces +z as core
// aims her, and that core's muzzles (core/foes/muzzles) sit on the mouths of
// the tri-barrel guns under her forearms, her pivot `hang` metres over her soles.
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="../../../tools/assets/draco3dgltf.d.ts" />
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { beforeAll, describe, expect, it } from 'vitest';
import { ITEM_SIZES } from '../city/kits';
import { length, sub, type Vec3 } from '../math';
import { FOE_MUZZLES } from './muzzles';
import { FOE_LOOKS } from './pods';

const KIT = resolve(
	fileURLToPath(import.meta.url),
	'../../../../public/assets/kits/queadluun/scene.glb'
);

/** Every vertex of the kit's `miriya`, as Babylon loads it: x mirrored, soles at 0. */
async function points(): Promise<Vec3[]> {
	const io = new NodeIO()
		.registerExtensions(ALL_EXTENSIONS)
		.registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
	const doc = await io.readBinary(new Uint8Array(await readFile(KIT)));
	const node = doc
		.getRoot()
		.listNodes()
		.find((n) => n.getName() === 'miriya');
	const out: Vec3[] = [];
	for (const prim of node!.getMesh()!.listPrimitives()) {
		const pos = prim.getAttribute('POSITION')!;
		for (let i = 0; i < pos.getCount(); i++) {
			const [x, y, z] = pos.getElement(i, []) as number[];
			out.push({ x: -x!, y: y!, z: z! });
		}
	}
	return out;
}

describe("Miriya's figure, the boss (#1289)", () => {
	let model: Vec3[] = [];
	const hang = FOE_LOOKS.miriya.hang!;
	beforeAll(async () => {
		model = await points();
	});

	it('stands at least a battle pod tall, on her soles, in her proportions', () => {
		const top = Math.max(...model.map((p) => p.y));
		expect(Math.min(...model.map((p) => p.y))).toBeCloseTo(0, 3);
		// David, 2026-12-14: never shorter than a battle pod.
		expect(top).toBeGreaterThanOrEqual(ITEM_SIZES['sd_macross/regult']![1] - 1e-3);
		expect(top).toBeCloseTo(18.67, 2);
		// SD: about as wide and deep as she is tall, never more.
		const [w, h, d] = ITEM_SIZES['queadluun/miriya']!;
		expect(h).toBeCloseTo(top, 3);
		expect(w).toBeLessThan(h);
		expect(d).toBeLessThan(h);
	});

	it('faces +z: her forearms reach forward, her backpack behind', () => {
		const arms = model.filter((p) => Math.abs(p.x) > 3 && p.y > 4.5 && p.y < 7);
		const back = model.filter((p) => Math.abs(p.x) < 2 && p.y > 8 && p.y < 10.5);
		expect(arms.length).toBeGreaterThan(50);
		expect(Math.max(...arms.map((p) => p.z))).toBeGreaterThan(4);
		expect(Math.min(...back.map((p) => p.z))).toBeLessThan(-4.5);
	});

	it('each muzzle is the mouth of a forearm gun: on the geometry, at its front, one per arm', () => {
		const guns = FOE_MUZZLES.miriya!.map((g) => ({ ...g, y: g.y + hang }));
		expect(guns).toHaveLength(2);
		for (const g of guns) {
			const near = Math.min(...model.map((p) => length(sub(p, g))));
			expect(near).toBeLessThan(0.5);
			// The barrels' mouths: along the gun's own line (a barrel's width round it), nothing
			// reaches much further forward. Her hand, over the guns, reaches on past them.
			const round = model.filter((p) => Math.hypot(p.x - g.x, p.y - g.y) < 0.35);
			expect(Math.max(...round.map((p) => p.z)) - g.z).toBeLessThan(0.4);
			// Under her forearms, below her shoulders and above her knees.
			expect(g.y).toBeGreaterThan(4);
			expect(g.y).toBeLessThan(7);
		}
		expect(Math.sign(guns[0]!.x)).toBe(-Math.sign(guns[1]!.x));
	});

	it('her burners sit on her: the backpack vents behind her, her boots under her', () => {
		for (const n of FOE_LOOKS.miriya.nozzles!) {
			const at = { ...n.position, y: n.position.y + hang };
			if (n.group === 'main') {
				const near = Math.min(...model.map((p) => length(sub(p, at))));
				expect(near).toBeLessThan(1);
				expect(at.z).toBeLessThan(-4);
			} else {
				// A boot's, tucked up under her as she flies (MIRIYA_WALK `tuck`): under her hips.
				expect(at.y).toBeLessThan(3);
				expect(n.direction.y).toBe(-1);
			}
		}
	});
});
