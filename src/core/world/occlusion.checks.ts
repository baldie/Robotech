import { boxFaces, type Face } from '../collision/cuts';
import { box, pushOut, type Box } from '../collision/proxy';
import { DEATH, fireOnMachine, pilotKiller } from '../death/death';
import { aimAt } from '../gun/gun';
import { sees } from '../guide/alert';
import { landing, through, type RoamShot, type RoamWorld } from '../guide/roam';
import { add, cross, dot, length, rotateVector, scale, sub, type Vec3 } from '../math';
import { backblast, blastHits, blastKillsPilot, DUMBFIRE } from '../missile/dumbfire';
import { createMissiles, stepMissiles, type MissileWorld } from '../missile/missile';
import { missileTarget, type Run } from '../run';
import { BEACON, shellHits } from '../beacon/beacon';
import { OPEN_BOUNDS } from './bounds';
import { LAYER } from './layers';
import {
	bodyTarget,
	boxesNear,
	exposure,
	occluders,
	ray,
	stops,
	type Occluders,
	type Weapon
} from './occlusion';
import type { World } from './world';

/**
 * The checks behind the occlusion matrix (#971 S2), shared by the fast test
 * (occlusion.matrix.test) and the sweep (occlusion.sweep.test): every weapon
 * through its real entry point, fired along +z across a slab at z = 0.
 *
 * Each case says whether what it fired reached its target. The slab is wide
 * and tall enough that nothing goes round it; the shooter and the target sit
 * level at `Y`, at distances each weapon's reach allows.
 */
export const Y = 10;

/** A slab of `layers` across the line at z = 0, 1 m thick, wide and tall. */
export function slab(layers: number, half = 0.5): World {
	const b = box({ x: 0, y: Y, z: 0 }, { x: 400, y: 400, z: half });
	return { biome: 'city', boxes: [{ box: b, layers }], bounds: OPEN_BOUNDS };
}

/** No slab: the control. */
export const OPEN: World = { biome: 'city', boxes: [], bounds: OPEN_BOUNDS };

/** A roam world that is only `o`: what landing, through and sees read. */
const roamOf = (o: Occluders): RoamWorld =>
	({ occluders: o, buildings: [], grid: new Map() }) as unknown as RoamWorld;

const at = (z: number, y = Y): Vec3 => ({ x: 0, y, z });
const shot = (from: Vec3, to: Vec3): RoamShot => ({
	from,
	to,
	travelMs: 50,
	lands: 'world',
	kind: 'pulse'
});

/** How far the shooter stands off the slab for line weapons: the slab mid-line, far from both ends. */
export const FAR = 200;

/** A case: whether the weapon, fired across `o`, reached its target. `far` sets a line weapon's ends off the slab. */
export type Case = (o: Occluders, far: number) => boolean;

/** A missile's flight from `far` short of the slab to its target as far past it: whether one burst on it. */
function missileReached(o: Occluders, far: number, load: 'salvo' | 'dumbfire'): boolean {
	const craft = { position: at(-far), orientation: { x: 0, y: 0, z: 0, w: 1 }, speed: 150 };
	const world: MissileWorld = { occluders: o, target: at(far), load };
	const state = createMissiles();
	const STEP = 1000 / 60;
	// Lock (the salvo), then the press.
	for (let i = 0; i < 120 && load === 'salvo' && !state.lock.locked; i++)
		stepMissiles(state, false, true, craft, world, STEP);
	for (let i = 0; i < 600; i++) {
		const out = stepMissiles(state, i === 0, true, craft, world, STEP);
		if (out.bursts.some((b) => b.onTarget)) return true;
		if (i > 30 && state.queued === 0 && !state.slots.some((m) => m.live)) return false;
	}
	return false;
}

/**
 * Every weapon's case. A `Record` over `Weapon`: a weapon added to WEAPONS
 * is a compile error here until it has one.
 */
export const CASES: { readonly [W in Weapon]: Case } = {
	enemyPulsePilot: (o, far) => {
		const soles = at(far / 40 + 3, Y - 0.9);
		const muzzle = at(-far);
		const to = landing(roamOf(o), muzzle, soles);
		return pilotKiller([shot(muzzle, to)], [], soles, DEATH, o) !== null;
	},
	enemyPulseMachine: (o, far) => {
		const body = at(far / 20 + 10);
		const muzzle = at(-far);
		const to = through(roamOf(o), muzzle, body, 30);
		return fireOnMachine([shot(muzzle, to)], [], body, DEATH, null, o).damage > 0;
	},
	enemyHavoc: (o, far) => {
		const aim = at(far);
		const to = landing(roamOf(o), at(-far), aim);
		return Math.hypot(to.x - aim.x, to.y - aim.y, to.z - aim.z) < 0.01;
	},
	enemyShellOnMachine: (o) => fireOnMachine([], [at(-3)], at(7), DEATH, null, o).damage > 0,
	enemyShellOnPilot: (o) => pilotKiller([], [at(-3)], at(3, Y - 0.9), DEATH, o) !== null,
	beaconShell: (o) => {
		const foe = at(8);
		const share = exposure(o, at(-3), bodyTarget(foe, 4));
		return Math.round(shellHits(at(-3), foe, BEACON) * share) > 0;
	},
	gunPod: (o, far) =>
		aimAt({ origin: at(-far), direction: { x: 0, y: 0, z: 1 } }, { occluders: o, target: at(far) })
			.lands === 'target',
	homingMissile: (o, far) => missileReached(o, far, 'salvo'),
	dumbfireFlight: (o, far) => missileReached(o, far, 'dumbfire'),
	dumbfireBlast: (o) => blastHits(at(-3), at(8), DUMBFIRE, o) > 0,
	dumbfireBackblast: (o) => backblast(at(-3), at(8), DUMBFIRE, o) !== null,
	dumbfireOnPilot: (o) => blastKillsPilot(at(-3), at(3, Y - 0.9), DUMBFIRE, o),
	enemySight: (o, far) =>
		sees(roamOf(o), at(-far), { x: 0, y: 0, z: 0, w: 1 }, { position: at(far), afoot: false }),
	lock: (o, far) => {
		const run = {
			lead: null,
			mission: { phase: 'chase', intruder: { visible: true, position: at(far) } },
			craft: { position: at(-far), orientation: { x: 0, y: 0, z: 0, w: 1 }, speed: 150 }
		} as unknown as Run;
		return missileTarget(run, o) !== null;
	}
};

/** Every weapon, in WEAPONS order. */
export const WEAPON_NAMES = Object.keys(CASES) as Weapon[];

/** Whether `weapon` reaches its target across `world` (`legacy`: `?occlusion=off`). */
export function reaches(weapon: Weapon, world: World, far = FAR, legacy = false): boolean {
	return CASES[weapon](occluders(world, { legacy }), far);
}

/** A foe's body across the line, for the intruder's rounds (#971 S2): an Regult-sized box at the slab. */
export const BODY_BOX: Box = box(at(0), { x: 4, y: 9, z: 4 });

/** Each distinct layer set a world's boxes carry. */
export function layerSets(world: World): number[] {
	return [...new Set(world.boxes.map((e) => e.layers))].sort((a, b) => a - b);
}

/** A layer set's names, for a test's title. */
export function layerName(layers: number): string {
	return (Object.keys(LAYER) as (keyof typeof LAYER)[]).filter((n) => layers & LAYER[n]).join('|');
}

/**
 * The line a box is crossed along: through its middle by its own x. A cut box
 * (#2878, a plate of the SDF-1) need not hold the middle of its bounds, so it
 * is crossed through the middle of its largest face, square to it. `thin` is
 * half its thickness on the line, `room` how far its edge stands off the line.
 */
function across(b: Box): { middle: Vec3; way: Vec3; thin: number; room: number } {
	if (!b.cuts)
		return {
			middle: b.center,
			way: rotateVector(b.orientation, { x: 1, y: 0, z: 0 }),
			thin: b.half.x,
			room: Math.min(b.half.y, b.half.z)
		};
	const faces = boxFaces(b);
	const size = ({ ring }: Face) => {
		let sum = { x: 0, y: 0, z: 0 };
		for (let i = 1; i + 1 < ring.length; i++)
			sum = add(sum, cross(sub(ring[i]!, ring[0]!), sub(ring[i + 1]!, ring[0]!)));
		return length(sum);
	};
	const face = faces.reduce((a, f) => (size(f) > size(a) ? f : a));
	const n = face.normal;
	const on = scale(
		face.ring.reduce((a, p) => add(a, p), { x: 0, y: 0, z: 0 }),
		1 / face.ring.length
	);
	const deep = Math.max(...faces.flatMap((f) => f.ring.map((p) => dot(n, sub(on, p)))));
	const local = add(on, scale(n, -deep / 2));
	return {
		middle: add(b.center, rotateVector(b.orientation, local)),
		way: rotateVector(b.orientation, n),
		thin: deep / 2,
		room: Math.min(
			...faces
				.filter((f) => Math.abs(dot(f.normal, n)) < 0.99)
				.map((f) => f.offset - dot(f.normal, local))
		)
	};
}

/**
 * Every box of `world` in `picked` that a use stops on, crossed through its
 * middle (`across`): the line uses must stop by its far face, and a blast
 * on one side must not reach a point on the other. Returns what failed, as
 * "use: box k (layers)", so a sweep can list them. Slanted boxes are left out
 * (their middle can be in the air over the slant), and boxes under a metre
 * thick across, which a blast's sample points could pass beside. A blast is not
 * set off inside another plate.
 */
export function crossings(world: World, picked: readonly number[]): string[] {
	const o = occluders(world);
	const fails: string[] = [];
	const lines = ['enemyRound', 'enemySight', 'playerRound', 'missile', 'lock'] as const;
	for (const k of picked) {
		const e = world.boxes[k]!;
		const b = e.box;
		if (b.slope) continue;
		const { middle, way, thin, room } = across(b);
		const out = thin + 3;
		const near = add(middle, scale(way, -out));
		const far = add(middle, scale(way, out));
		for (const use of lines) {
			if (!stops(o.masks[use], e.layers)) continue;
			const hit = ray(o, near, far, use);
			if (!hit || hit.distance > out + thin + 1e-6)
				fails.push(`${use}: box ${k} (${layerName(e.layers)})`);
		}
		if (stops(o.masks.blast, e.layers) && room >= 1) {
			const blast = add(middle, scale(way, -(thin + 0.6)));
			const target = add(middle, scale(way, thin + 0.6));
			// Nothing bursts inside a solid: a plate close behind another leaves no room for this one.
			const within = boxesNear(o, blast.x, blast.z, 1, o.masks.blast.stop).some(
				(other) => other !== e && other.box.cuts && pushOut([other.box], blast, 1e-3)
			);
			if (!within && exposure(o, blast, { center: target, reach: 0.2 }) > 0)
				fails.push(`blast: box ${k} (${layerName(e.layers)})`);
		}
	}
	return fails;
}

/** Up to `n` boxes of each layer set of `world`, spread through its order: the fast test's sample. */
export function sample(world: World, n: number): number[] {
	const out: number[] = [];
	for (const layers of layerSets(world)) {
		const all = world.boxes.flatMap((e, k) => (e.layers === layers ? [k] : []));
		const step = Math.max(1, Math.floor(all.length / n));
		for (let i = 0; i < all.length; i += step) out.push(all[i]!);
	}
	return out;
}
