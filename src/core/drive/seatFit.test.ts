// The seated pilot fits inside the car (#1646): sat in any drivable car kind,
// at the wheel or beside it, no part of the body shows below or through the
// car's shell. The pose (core/onfoot/pilotRig SEATED) is put where the game
// puts it (seatSpot, as render/city/footStage turns it into the car), and
// checked against the baked car itself (public/assets/kits/rivercars), read
// as the game draws it: every point of the body has the car's floor below it
// and its roof above it, the lowest is above the car's sill (the bottom of
// its side, so nothing shows under the doors) and the crown is under the roof.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { MeshoptDecoder } from 'meshoptimizer';
import { beforeAll, describe, expect, it } from 'vitest';
import { itemSize, RIVER_CARS, type ItemRef } from '../city/kits';
import { bakedGlb } from '../city/kitMeshes.checks';
import { rotateVector, type Vec3 } from '../math';
import { PILOT } from '../onfoot/pilot';
import {
	contactPoints,
	jointFrames,
	pilotBody,
	PILOT_REST,
	PILOT_JOINTS
} from '../onfoot/pilotRig';
import { seatSpot, type CarSeat } from './drive';

/** A triangle of the car, in the baked model's frame (x, y, z per corner). */
type Tri = readonly number[];

const cars = new Map<string, Tri[]>();

beforeAll(async () => {
	await MeshoptDecoder.ready;
	const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
		'draco3d.decoder': await draco3d.createDecoderModule(),
		'meshopt.decoder': MeshoptDecoder
	});
	const doc = await io.readBinary(await bakedGlb('rivercars'));
	for (const node of doc.getRoot().getDefaultScene()!.listChildren()) {
		const tris: Tri[] = [];
		for (const p of node.getMesh()?.listPrimitives() ?? []) {
			const pos = p.getAttribute('POSITION')!;
			const idx = p.getIndices()!;
			for (let i = 0; i + 2 < idx.getCount(); i += 3)
				tris.push([0, 1, 2].flatMap((k) => pos.getElement(idx.getScalar(i + k), [0, 0, 0])));
		}
		cars.set(`rivercars/${node.getName()}`, tris);
	}
}, 60_000);

/**
 * Where a line along axis `along` through (the other two coordinates of `p`)
 * crosses the car's triangles: the crossings' coordinate on that axis.
 */
function crossings(tris: readonly Tri[], p: Vec3, along: 'x' | 'y'): number[] {
	// The plane the line pierces: (u, v) the two coordinates it holds, w the one it runs along.
	const [u, v, w] = along === 'y' ? [0, 2, 1] : [1, 2, 0];
	const pu = along === 'y' ? p.x : p.y;
	const pv = p.z;
	const out: number[] = [];
	for (const t of tris) {
		const au = t[u]!,
			av = t[v]!,
			bu = t[3 + u]!,
			bv = t[3 + v]!,
			cu = t[6 + u]!,
			cv = t[6 + v]!;
		const d = (bv - cv) * (au - cu) + (cu - bu) * (av - cv);
		if (Math.abs(d) < 1e-12) continue;
		const l1 = ((bv - cv) * (pu - cu) + (cu - bu) * (pv - cv)) / d;
		const l2 = ((cv - av) * (pu - cu) + (au - cu) * (pv - cv)) / d;
		const l3 = 1 - l1 - l2;
		if (l1 < 0 || l2 < 0 || l3 < 0) continue;
		out.push(l1 * t[w]! + l2 * t[3 + w]! + l3 * t[6 + w]!);
	}
	return out;
}

/** The crown's reach over the head joint (m): the pilot's height over where the head joint stands at rest. */
const CROWN = (() => {
	let y = 0;
	for (let j: (typeof PILOT_JOINTS)[number] | null = 'head'; j; j = PILOT_REST[j].parent)
		y += PILOT_REST[j].at.y;
	return PILOT.height - y;
})();

/**
 * The seated body's points (the joints, the soles and knees, the crown) in
 * the baked car's frame. The car is drawn with the model's x negated
 * (render/city/kitView), so its right (seatSpot's `right`) is the model's -x;
 * its nose, `ahead`, the model's +z. The pilot faces the nose, its left (+x
 * in its own frame) on the car's left.
 */
function seatedPoints(item: ItemRef, seat: CarSeat): { points: Vec3[]; crown: Vec3 } {
	const [w, h, d] = itemSize(item);
	const spot = seatSpot({ item, hw: w / 2, hd: d / 2, h }, seat);
	const pose = pilotBody({ stride: 0, gait: 0, crouch: 0, air: 0, vy: 0, seat });
	const { at, turn } = jointFrames(pose);
	const top = rotateVector(turn.head, { x: 0, y: CROWN, z: 0 });
	const crownAt = { x: at.head.x + top.x, y: at.head.y + top.y, z: at.head.z + top.z };
	const toCar = (p: Vec3): Vec3 => ({
		x: -(spot.right - p.x),
		y: spot.up + p.y,
		z: spot.ahead + p.z
	});
	return {
		points: [...Object.values(at), ...contactPoints(pose), crownAt].map(toCar),
		crown: toCar(crownAt)
	};
}

/** The bottom of the car's side at depth `z`: the lowest height a line in from the side meets its body. */
function sillAt(tris: readonly Tri[], z: number): number {
	for (let y = 0; y < 1.5; y += 0.005)
		if (crossings(tris, { x: 0, y, z }, 'x').length > 0) return y;
	return Infinity;
}

const ITEMS = [...new Set(Object.values(RIVER_CARS).flat())] as ItemRef[];

describe('the seated pilot fits inside every drivable car (#1646)', () => {
	for (const item of ITEMS)
		for (const seat of ['driver', 'passenger'] as const)
			it(`${item}, the ${seat}'s seat: nothing below the sill or through the roof`, () => {
				const tris = cars.get(item)!;
				expect(tris.length).toBeGreaterThan(0);
				const { points, crown } = seatedPoints(item, seat);
				for (const p of points) {
					const ys = crossings(tris, p, 'y');
					const at = `${item} ${seat} at ${JSON.stringify(p)}`;
					// The floor under it and the roof (or the glass) over it.
					expect(
						ys.some((y) => y < p.y),
						`${at}: no floor below`
					).toBe(true);
					expect(
						ys.some((y) => y > p.y),
						`${at}: no roof above`
					).toBe(true);
					// Behind the car's side, from either side.
					const xs = crossings(tris, p, 'x');
					expect(
						xs.some((x) => x > p.x) && xs.some((x) => x < p.x),
						`${at}: shows at the side`
					).toBe(true);
				}
				// The lowest point above the sill under it; the crown below the roof's underside over it.
				const low = points.reduce((a, b) => (b.y < a.y ? b : a));
				expect(low.y, `${item} ${seat}: lowest point vs the sill`).toBeGreaterThan(
					sillAt(tris, low.z)
				);
				const roof = Math.min(...crossings(tris, crown, 'y').filter((y) => y > crown.y));
				expect(crown.y, `${item} ${seat}: the crown vs the roof`).toBeLessThan(roof - 0.03);
				// And the head shows: over the car's waist, up in the glass.
				expect(crown.y, `${item} ${seat}: the head shows`).toBeGreaterThan(
					sillAt(tris, crown.z) + 0.9
				);
			});
});
