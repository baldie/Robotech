// The armour's boots on the rider everywhere (#4277), on the models as the game loads them: one
// boot a leg all through the change, clear of the bike and the road in every way they ride, and
// the same two on foot.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ARMOUR } from '../../core/drive/armour';
import { add, multiply, rotateVector, type Quat, type Vec3 } from '../../core/math';
import {
	jointFrames,
	PILOT_REST,
	pilotBody,
	type PilotBodyInput
} from '../../core/onfoot/pilotRig';
import { BOOT_TOP, heldAt, pickBigBoots, type Side } from './bigBoots';
import { booted, cornersOf, insideBoot, jointOf, moved, surface, within } from './bigBoots.checks';
import { bootedLegs, WALK_HELD } from './bootWalk';
import type { CycloneModel } from './cycloneModel';
import { STANDING } from './cycloneStance';
import type { CycloneSwapModel } from './cycloneSwapModel';
import { bootsFrom } from './footBoots';
import { leantBy, RIDE_LOOK, roadUnder, STAND_LEAN, TYRE } from './rideLook';
import { LEVEL_ROAD, RIDER_SOLE, SEATED, type RidePose } from './ridePose';

const SIDES = ['L', 'R'] as const;
/** One frame of the change at 60 a second. */
const FRAME = 1000 / 60 / ARMOUR.changeMs;

/** How many faces of each joint's a mesh draws. */
function drawn(mesh: AbstractMesh): Map<string, number> {
	const count = new Map<string, number>();
	if (!mesh.isEnabled(false)) return count;
	const names: string[] = [];
	for (const b of mesh.skeleton!.bones) names[b.getIndex()] = b.getTransformNode()?.name ?? b.name;
	const by = mesh.getVerticesData('matricesIndices')!;
	const indices = mesh.getIndices()!;
	const { indexStart, indexCount } = mesh.subMeshes[0]!;
	for (let i = indexStart; i < indexStart + indexCount; i += 3) {
		const name = names[by[indices[i]! * 4]!]!;
		count.set(name, (count.get(name) ?? 0) + 1);
	}
	return count;
}

it('is off unless the link says so', () => {
	expect(pickBigBoots('')).toBe(false);
	expect(pickBigBoots('?boots=big')).toBe(true);
});

describe('one pair of boots', () => {
	const scene = new Scene(new NullEngine());
	let bare: CycloneModel;
	let model: CycloneSwapModel;
	let shell: AbstractMesh;
	beforeAll(async () => {
		({ bare, model, shell } = await booted(scene));
	});
	afterAll(() => scene.getEngine().dispose());

	/** How far a point is from the middle of a boot's top, where its shin goes in. */
	const offMiddle = (s: Side, p: Vector3) => {
		const { x, y, z } = Vector3.TransformCoordinates(p, moved(shell, `foot_${s}`).invert());
		return Math.hypot(x - BOOT_TOP[s].x, y - 0.3, z - BOOT_TOP[s].z);
	};
	const there = Array.from({ length: Math.ceil(1 / FRAME) }, (_, i) => Math.min(1, i * FRAME));
	const ways = {
		there: [...there, 1],
		back: [1, ...[...there].reverse()],
		'turned half way': [...there.slice(0, 25), ...there.slice(0, 24).reverse()],
		'turned as the right shin locks on': [...there.slice(0, 7), ...there.slice(0, 6).reverse()]
	};

	it.each(Object.entries(ways))('one a leg, as big, with no jump: %s', (_, ks) => {
		model.change(ks[0]!);
		const faces = SIDES.map((s) => drawn(shell).get(`foot_${s}`)!);
		faces.forEach((n) => expect(n).toBeGreaterThan(1900));
		const last = new Map<Side, { at: Vector3; toe: Vector3 }>();
		for (const k of ks) {
			model.change(k);
			const [suit, own] = [drawn(shell), drawn(bare.rider[0]!)];
			SIDES.forEach((s, i) => {
				expect(suit.get(`foot_${s}`), `${s} at ${k}`).toBe(faces[i]);
				// (But for the ring where it met the shin, down inside.)
				expect(own.get(`foot_${s}`) ?? 0, `the rider's own ${s} at ${k}`).toBeLessThan(80);
				const turned = moved(shell, `foot_${s}`);
				const { size } = jointOf(shell, `foot_${s}`);
				for (const n of size.asArray()) expect(Math.abs(n)).toBeCloseTo(1, 3);
				const at = Vector3.TransformCoordinates(new Vector3(0, 0, 0), turned);
				const toe = Vector3.TransformCoordinates(new Vector3(0.5, 0, 0.5), turned);
				const was = last.get(s);
				if (was) {
					expect(Vector3.Distance(at, was.at), `${s} at ${k}`).toBeLessThan(0.05);
					expect(Vector3.Distance(toe, was.toe), `${s} at ${k}`).toBeLessThan(0.05);
				}
				last.set(s, { at, toe });
			});
		}
	});

	it('begins where they ride and ends where the armour stands', () => {
		const all = () => SIDES.flatMap((s) => cornersOf(shell, s));
		const same = (a: readonly Vector3[], b: readonly Vector3[], off: number) =>
			expect(Math.max(...a.map((p, i) => Vector3.Distance(p, b[i]!)))).toBeLessThan(off);
		model.change(0);
		const ridden = all();
		model.change(1e-4);
		same(all(), ridden, 5e-3);
		model.change(1);
		const on = all();
		model.stand({ ...STANDING, settle: 0 });
		same(all(), on, 2e-3);
		model.change(0);
		same(all(), ridden, 5e-4);
	});

	it('keeps the shin in its boot till the armour’s is on', () => {
		model.change(0);
		/** Where the shin comes to its end, from the knee: further on than its boot is held. */
		const share = heldAt(0.505, RIDER_SOLE);
		const [L, R] = SIDES.map((s) => bare.nodes.rider.get(`foot_${s}`)!.position.scale(1 / share));
		const ends = { L: L!, R: R! };
		for (const [s, till] of [
			['R', 0.12],
			['L', 0.22]
		] as const)
			for (let k = 0; k < till; k += FRAME) {
				model.change(k);
				const shin = Vector3.TransformCoordinates(
					ends[s],
					bare.nodes.rider.get(`lower_leg_${s}`)!.computeWorldMatrix(true)
				);
				// Under the boot's top, and inside its wall.
				const { x, y, z } = Vector3.TransformCoordinates(shin, moved(shell, `foot_${s}`).invert());
				expect(y, `${s} ${k}`).toBeLessThan(0.36);
				expect(Math.hypot(x - BOOT_TOP[s].x, z - BOOT_TOP[s].z), `${s} ${k}`).toBeLessThan(0.14);
			}
		model.change(0);
	});

	it('leaves none on a bike with nobody on it, but does in the armour', () => {
		model.change(0);
		model.seat(false);
		expect([...drawn(shell).keys()].sort()).toEqual(['pipe_L', 'pipe_R']);
		model.change(1);
		for (const s of SIDES) expect(drawn(shell).get(`foot_${s}`)).toBeGreaterThan(1900);
		model.change(0);
		model.seat(true);
		for (const s of SIDES) expect(drawn(shell).get(`foot_${s}`)).toBeGreaterThan(1900);
	});

	/** How it is ridden, and how far the bike is over (radians, + its right side up). */
	const lean = (h: number) => -h * (0.61 * (0.68 + 0.32 * Math.abs(h)) + RIDE_LOOK.over * 1);
	const poses: Readonly<
		Record<string, readonly [Partial<RidePose>, number, on?: readonly Side[]]>
	> = {
		seated: [{}, 0],
		'leant over slowly': [{}, -0.61],
		tucked: [{ tuck: 1 }, 0],
		braking: [{ sit: 1 }, 0],
		'up on the pegs': [{ rise: 1 }, 0],
		'landing hard': [{ fold: 1, squash: RIDE_LOOK.land.squash[1] }, 0],
		'going over to the right': [{ hang: 0.5 }, lean(0.5)],
		'a knee down on the right': [{ hang: 1 }, lean(1)],
		'a knee down on the left': [{ hang: -1 }, lean(-1)],
		'a boot going down': [{ foot: -0.5 }, 0.5 * RIDE_LOOK.tilt],
		'stopped, the left boot down': [{ foot: -1 }, RIDE_LOOK.tilt, ['L']],
		'stopped, the right boot down': [{ foot: 1 }, -RIDE_LOOK.tilt, ['R']],
		'a brake slide to the right': [{ foot: 1, slide: 1 }, -0.3],
		'a brake slide to the left': [{ foot: -1, slide: 1 }, 0.3],
		'pushing off': [{ push: 1 }, 0, SIDES],
		'...the bike gone on': [{ push: 1, stroke: 0.5 }, 0, SIDES],
		...Object.fromEntries(
			Array.from({ length: 18 }, (_, i) => +(0.1 + i * 0.05).toFixed(2)).flatMap((b) =>
				([-1, 1] as const).map((side) => [
					`${b} of the way off to the ${side < 0 ? 'left' : 'right'}`,
					[{ beside: b, side, foot: side * (1 - b) }, b * STAND_LEAN]
				])
			)
		),
		'stood beside it': [{ beside: 1, side: -1 }, STAND_LEAN, SIDES],
		'coming down into the saddle': [{ drop: 0.4 }, 0]
	};
	/** The bike's own surface, by how far down it is on its wheels: nothing else here moves it. */
	const bikes = new Map<number, readonly Vector3[]>();
	it.each(Object.entries(poses))('fits the bike and the road: %s', (_, [at, roll, on = []]) => {
		const pose = { ...SEATED, ...at };
		const { up, over } = roadUnder(
			{ pitch: 0, roll: 0, lift: 0 },
			leantBy({ pitch: 0, roll }),
			TYRE * Math.abs(roll)
		);
		model.change(0);
		model.ride(pose, { up, over: over - pose.squash * up.y });
		if (!bikes.has(pose.squash))
			bikes.set(pose.squash, [
				...surface(bare.bike[0]!, () => true, 0.03),
				...surface(shell, (j) => j.startsWith('pipe_'), 0.03)
			]);
		for (const s of SIDES) {
			const inside = insideBoot(shell, s);
			const hit = within(shell, s, inside, bikes.get(pose.squash)!);
			expect(hit.length, `${s} ${hit[0]?.toString()}`).toBe(0);
			// (The scene's x is the file's, turned over.)
			const low = Math.min(
				...cornersOf(shell, s).map((p) => -p.x * up.x + p.y * up.y + p.z * up.z + over)
			);
			expect(low, s).toBeGreaterThan(-0.004);
			if (on.includes(s)) expect(low, s).toBeLessThan(0.006);
			// The shin goes down into it, and is not bent further than an ankle is.
			const [knee, held] = [`lower_leg_${s}`, `foot_${s}`].map(
				(j) => jointOf(bare.rider[0]!, j).at
			) as [Vector3, Vector3];
			expect(offMiddle(s, held), `${s}'s shin`).toBeLessThan(0.03);
			const top = Vector3.TransformNormal(Vector3.Up(), moved(shell, `foot_${s}`));
			expect(Vector3.Dot(top, knee.subtract(held).normalize()), s).toBeGreaterThan(Math.cos(1.05));
		}
		model.ride(null, LEVEL_ROAD);
	});

	it('rides along level, well off the road', () => {
		model.change(0);
		for (const s of SIDES) {
			const all = cornersOf(shell, s);
			const top = Vector3.TransformNormal(Vector3.Up(), moved(shell, `foot_${s}`));
			expect(top.y).toBeGreaterThan(0.999);
			expect(Math.min(...all.map((p) => p.y))).toBeGreaterThan(0.2);
		}
	});

	// ---- on foot ----
	const walk: PilotBodyInput = { stride: 0, gait: 0, crouch: 0, air: 0, vy: 0, moving: 0 };
	const steps = [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75];
	const feet: Readonly<Record<string, readonly PilotBodyInput[]>> = {
		stood: [walk],
		walking: steps.map((stride) => ({ ...walk, stride, gait: 0.4, moving: 1, pace: 2 })),
		running: steps.map((stride) => ({ ...walk, stride, gait: 1, moving: 1, pace: 6 })),
		sidestepping: steps.map((stride) => ({
			...{ ...walk, stride, gait: 0.5, moving: 1, travel: Math.PI / 2 }
		})),
		'down on one knee': [{ ...walk, crouch: 1 }],
		'crouched, walking': steps.map((stride) => ({ ...walk, stride, crouch: 1, moving: 1 })),
		'sliding off the bike': [{ ...walk, slide: 1 }],
		'lying where they were thrown': (['back', 'front'] as const).map((side) => ({
			...walk,
			lying: { k: 1, side }
		})),
		'in the air': [-4, 0, 4].map((vy) => ({ ...walk, air: 1, vy })),
		'rolling off it': [0, 1.5, 3, 4.5, 6].map((turn) => ({ ...walk, tumble: { k: 1, turn } }))
	};
	it.each(Object.entries(feet))('on foot, the same boots: %s', (name, inputs) => {
		const { boots, parts } = bootsFrom(shell);
		for (const input of inputs) {
			const body = pilotBody(input);
			const legs = bootedLegs(body, boots);
			const { at, turn } = jointFrames(body);
			const inBoot = {} as Record<Side, { hold: Vec3; turn: Quat; corners: Vec3[] }>;
			for (const s of SIDES) {
				const thigh = multiply(turn.hips, legs[`upper_leg_${s}`]);
				const knee = add(
					at[`upper_leg_${s}`],
					rotateVector(thigh, PILOT_REST[`lower_leg_${s}`].at)
				);
				const shin = multiply(thigh, legs[`lower_leg_${s}`]);
				const rest = PILOT_REST[`foot_${s}`].at;
				const down = { x: rest.x * WALK_HELD, y: rest.y * WALK_HELD, z: rest.z * WALK_HELD };
				const hold = add(knee, rotateVector(shin, down));
				const sole = multiply(shin, legs[`foot_${s}`]);
				const { positions } = parts[s];
				const corners = Array.from({ length: positions.length / 3 }, (_, v) =>
					add(
						hold,
						rotateVector(sole, {
							x: positions[v * 3]!,
							y: positions[v * 3 + 1]!,
							z: positions[v * 3 + 2]!
						})
					)
				);
				inBoot[s] = { hold, turn: sole, corners };
			}
			const low = SIDES.map((s) => Math.min(...inBoot[s].corners.map((p) => p.y)));
			for (const y of low) expect(y).toBeGreaterThan(-0.012);
			if (name === 'stood' || name === 'walking') expect(Math.min(...low)).toBeLessThan(0.03);
			if (name === 'stood')
				// Side by side, not in one another.
				expect(Math.min(...inBoot.L.corners.map((p) => p.x))).toBeGreaterThan(
					Math.max(...inBoot.R.corners.map((p) => p.x)) - 0.012
				);
		}
	});
});

it('with the switch off, draws the rider’s own boots, and the armour’s as each shin locks on', async () => {
	const scene = new Scene(new NullEngine());
	const { bare, model, shell } = await booted(scene, false);
	const own = () => SIDES.map((s) => (drawn(bare.rider[0]!).get(`foot_${s}`) ?? 0) > 1500);
	const suit = () => SIDES.map((s) => (drawn(shell).get(`foot_${s}`) ?? 0) > 1500);
	for (const [k, L, R] of [
		[0, false, false],
		[0.13, false, true],
		[0.23, true, true]
	] as const) {
		model.change(k);
		expect(suit(), `${k}`).toEqual([L, R]);
		expect(own(), `${k}`).toEqual([!L, !R]);
	}
	scene.getEngine().dispose();
});
