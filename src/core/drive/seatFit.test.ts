// The seated pilot fits inside the car (#1646): sat in any drivable car kind,
// at the wheel or beside it, no part of the body shows below or through the
// car's shell. The pose (core/onfoot/pilotRig SEATED) is put where the game
// puts it (seatSpot, as render/city/footStage turns it into the car), and
// checked against the baked car itself (public/assets/kits/rivercars), read
// as the game draws it: every point of the body has the car's floor below it
// and its roof above it, the lowest is above the car's sill (the bottom of
// its side, so nothing shows under the doors) and the crown is under the roof.
import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { MeshoptDecoder } from 'meshoptimizer';
import { beforeAll, describe, expect, it } from 'vitest';
import { itemSize, RIVER_CARS, type ItemRef } from '../city/kits';
import { bakedGlb } from '../city/kitMeshes.checks';
import { add, multiply, rotateVector, scale, type Quat, type Vec3 } from '../math';
import { PILOT } from '../onfoot/pilot';
import {
	contactPoints,
	jointFrames,
	pilotBody,
	PILOT_REST,
	PILOT_JOINTS,
	WHEEL_RIM,
	type PilotJoint
} from '../onfoot/pilotRig';
import { CABINS, seatSpot, type CarSeat } from './drive';

/** A triangle of the car, in the baked model's frame (x, y, z per corner). */
type Tri = readonly number[];

const cars = new Map<string, Tri[]>();

/** A vertex of the pilot's skin (#2461): the joint it follows most, and its place in each of its joints' frames. */
interface SkinPoint {
	readonly joint: PilotJoint;
	readonly bound: readonly { joint: PilotJoint; weight: number; at: Vec3 }[];
}
const skin: SkinPoint[] = [];
/** David's TRELLIS pilot's own joint offsets: its arms are not the rig's. */
const rest = {} as Record<PilotJoint, Vec3>;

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
	const pilot = await io.readBinary(
		new Uint8Array(readFileSync('public/assets/pilot-trellis/slice/pilot.glb'))
	);
	const bones = pilot.getRoot().listSkins()[0]!;
	const joints = bones.listJoints().map((j) => j.getName() as PilotJoint);
	bones.listJoints().forEach((j, i) => {
		const [x, y, z] = j.getTranslation();
		rest[joints[i]!] = { x, y, z };
	});
	for (const mesh of pilot.getRoot().listMeshes())
		for (const p of mesh.listPrimitives()) {
			const pos = p.getAttribute('POSITION')!,
				js = p.getAttribute('JOINTS_0')!,
				ws = p.getAttribute('WEIGHTS_0')!;
			for (let i = 0; i < pos.getCount(); i++) {
				const [x, y, z] = pos.getElement(i, [0, 0, 0]) as [number, number, number];
				const w = ws.getElement(i, [0, 0, 0, 0]);
				const bound = js.getElement(i, [0, 0, 0, 0]).flatMap((j, k) => {
					if (!w[k]) return [];
					const m = bones.getInverseBindMatrices()!.getElement(j, new Array<number>(16).fill(0));
					const row = (r: number) => m[r]! * x + m[4 + r]! * y + m[8 + r]! * z + m[12 + r]!;
					return [{ joint: joints[j]!, weight: w[k], at: { x: row(0), y: row(1), z: row(2) } }];
				});
				const most = bound.reduce((a, b) => (b.weight > a.weight ? b : a));
				skin.push({ joint: most.joint, bound });
			}
		}
}, 60_000);

/** The pilot's skin sat in the car, in the baked car's frame (as `seatedPoints`): each vertex with its joint. */
function seatedSkin(item: ItemRef, seat: CarSeat): { joint: PilotJoint; at: Vec3 }[] {
	const [w, h, d] = itemSize(item);
	const spot = seatSpot({ item, hw: w / 2, hd: d / 2, h }, seat);
	const pose = pilotBody({
		stride: 0,
		gait: 0,
		crouch: 0,
		air: 0,
		vy: 0,
		seat,
		...(spot.wheel ? { wheel: spot.wheel } : {})
	});
	const at = {} as Record<PilotJoint, Vec3>;
	const turn = {} as Record<PilotJoint, Quat>;
	for (const name of PILOT_JOINTS) {
		const parent = PILOT_REST[name].parent;
		const own = pose.joints[name] ?? { x: 0, y: 0, z: 0, w: 1 };
		at[name] = parent
			? add(at[parent], rotateVector(turn[parent], rest[name]))
			: add(rest[name], pose.lift);
		turn[name] = parent ? multiply(turn[parent], own) : own;
	}
	return skin.map((v) => {
		let p: Vec3 = { x: -spot.right, y: spot.up, z: spot.ahead };
		for (const b of v.bound)
			p = add(p, scale(add(at[b.joint], rotateVector(turn[b.joint], b.at)), b.weight));
		return { joint: v.joint, at: p };
	});
}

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
	const pose = pilotBody({
		stride: 0,
		gait: 0,
		crouch: 0,
		air: 0,
		vy: 0,
		seat,
		...(spot.wheel ? { wheel: spot.wheel } : {})
	});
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

/** The middle of the seat's width, where the body is (m either side of it). */
const SEAT_HALF = 0.2;

/** The joints whose skin is the torso. */
const TORSO: readonly PilotJoint[] = ['hips', 'spine', 'chest'];

describe("the pilot sits on the car's own seat, its hands on its wheel (#2461)", () => {
	for (const item of ITEMS)
		it(`${item}: the model's cushion, seat back and wheel are where CABINS says`, () => {
			const cabin = CABINS[item]!;
			const tris = cars.get(item)!;
			// Down through the cushion's middle, over the wheel's rim out of the way.
			const down = crossings(tris, { x: 0.33, y: 0, z: cabin.back + 0.2 }, 'y');
			expect(down.some((y) => Math.abs(y - cabin.cushion) < 0.005)).toBe(true);
			// The rim, met on its left and right at the wheel's centre height and depth.
			const rim = tris.flatMap((t) =>
				[0, 3, 6].map((k) => ({ x: t[k]!, y: t[k + 1]!, z: t[k + 2]! }))
			);
			for (const side of [-1, 1]) {
				const x = 0.33 + side * WHEEL_RIM.radius;
				const near = Math.min(
					...rim.map((p) => Math.hypot(p.x - x, p.y - cabin.wheel.up, p.z - cabin.wheel.ahead))
				);
				expect(near).toBeLessThan(0.035);
			}
		});

	for (const item of ITEMS)
		for (const seat of ['driver', 'passenger'] as const)
			it(`${item}, the ${seat}'s: on the cushion, the torso clear of the seat's back`, () => {
				const cabin = CABINS[item]!;
				const tris = cars.get(item)!;
				const body = seatedSkin(item, seat).filter((v) => TORSO.includes(v.joint));
				const middle = seat === 'driver' ? 0.33 : -0.33;
				const over = body.filter((v) => Math.abs(v.at.x - middle) < SEAT_HALF);
				// Sat: the suit presses into the cushion a little, never hovers or sinks.
				const low = Math.min(...over.map((v) => v.at.y));
				expect(low).toBeGreaterThan(cabin.cushion - 0.03);
				expect(low).toBeLessThan(cabin.cushion + 0.01);
				// Ahead of the seat's back at its own height: the back's front face, from the model.
				let gap = Infinity;
				for (const y of [0.45, 0.55, 0.65, 0.75, 0.85].map((v) => v + cabin.cushion - 0.373)) {
					const face = Math.max(
						...crossings(
							tris.map((t) => [t[2]!, t[1]!, t[0]!, t[5]!, t[4]!, t[3]!, t[8]!, t[7]!, t[6]!]),
							{ x: 0, y, z: middle + 0.03 },
							'x'
						).filter((z) => z > cabin.back - 0.2 && z < cabin.back + 0.12)
					);
					const back = Math.min(
						...over.filter((v) => Math.abs(v.at.y - y) < 0.05).map((v) => v.at.z)
					);
					expect(Number.isFinite(face)).toBe(true);
					expect(back, `${item} at ${y}`).toBeGreaterThan(face - 0.02);
					gap = Math.min(gap, back - face);
				}
				// And leant to it, not perched on the edge.
				expect(gap).toBeLessThan(0.06);
			});

	for (const item of ITEMS)
		it(`${item}: the driver's hands close on the wheel's rim`, () => {
			const { wheel } = CABINS[item]!;
			const hands = seatedSkin(item, 'driver');
			for (const side of ['L', 'R'] as const) {
				const fist = hands.filter(
					(v) => /^(hand|fingers_1|fingers_2|thumb)_/.test(v.joint) && v.joint.endsWith(side)
				);
				const mid = scale(
					fist.reduce((a, v) => add(a, v.at), { x: 0, y: 0, z: 0 }),
					1 / fist.length
				);
				// From the wheel's centre: along its plane, and off it.
				const dy = mid.y - wheel.up,
					dz = mid.z - wheel.ahead;
				const along = dy * Math.cos(WHEEL_RIM.rake) + dz * Math.sin(WHEEL_RIM.rake);
				const off = dy * Math.sin(WHEEL_RIM.rake) - dz * Math.cos(WHEEL_RIM.rake);
				const r = Math.hypot(mid.x - 0.33, along) - WHEEL_RIM.radius;
				expect(Math.hypot(r, off), `${item} ${side}`).toBeLessThan(0.035);
				expect(Math.sign(mid.x - 0.33)).toBe(side === 'L' ? 1 : -1);
			}
		});
});
