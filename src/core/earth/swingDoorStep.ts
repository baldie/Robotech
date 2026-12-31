/**
 * The town's swing doors' part of `stepRun` (#3366; how one swings is
 * ./swingDoors): whoever walked, ran or rode into one this step, and the ones
 * still swinging. Last in the step, once everybody stands where it leaves them:
 * a door moves nobody, and nothing in the step answers to one.
 */
import { hasLeaves, streetDoorsOf } from '../city/interior';
import type { CityLayout } from '../city/layout';
import { STEP_MS } from '../loop';
import type { Run, RunRules, RunStep } from '../run';
import { scoutUp, SOLDIER_SIZE } from './scout';
import {
	doorReach,
	doorShut,
	SHUT,
	stepLeaves,
	SWING,
	touched,
	type Body,
	type DoorSwing,
	type SwingDoor,
	type TownDoor
} from './swingDoors';

/** The swing doors' rules, on Earth alone. */
export interface SwingDoorRules {
	/** Their own code, as the garages' is: only a run on Earth loads it. */
	readonly code: typeof SWING_DOOR_CODE;
	/** Every street door of the town, in `SwingDoor.at`'s order. */
	readonly at: readonly TownDoor[];
}

/** Every door of `layout`'s houses that has leaves (`hasLeaves`). */
export const townDoors = (layout: CityLayout): TownDoor[] =>
	layout.buildings.flatMap((_, building) =>
		streetDoorsOf(layout, building)
			.filter((d) => d.street && hasLeaves(d))
			.map((door) => ({ building, door }))
	);

/** Further than this in a step (m), somebody was put there (the storm, a lift), not walking. */
const LEAP = 1.5;

/** The pilot as a door meets them: on foot, as wide as they walk; on a Cyclone, a circle at each end and the middle. */
function bodiesOf(was: Run, run: Run, rules: RunRules): Body[] {
	const { foot: pilot, drive } = run;
	const kit = rules.foot;
	if (!pilot || !kit) return [];
	const { x, y, z } = pilot.position;
	const from = was.foot?.position ?? pilot.position;
	const leapt = Math.hypot(x - from.x, z - from.z) > LEAP;
	const [dx, dz] = leapt ? [0, 0] : [x - from.x, z - from.z];
	// On the move, their arms are out ahead of them; the body has the last word.
	const went = Math.hypot(dx, dz);
	const ahead = went > 1e-3 ? SWING.reach / went : 0;
	const walker = (radius: number, tall: number) => [
		body(x + dx * ahead, z + dz * ahead, radius, tall),
		body(x, z, radius, tall)
	];
	const body = (bx: number, bz: number, radius: number, tall: number): Body => ({
		x: bx,
		z: bz,
		wasX: bx - dx,
		wasZ: bz - dz,
		y,
		tall,
		radius
	});
	const code = rules.drive?.code;
	const car = drive && rules.drive?.cars[drive.id];
	if (!drive || !car || !code) return walker(kit.tuning.radius, kit.tuning.height);
	const legs = rules.drive?.tuning.classes[drive.cls].armour?.legs;
	if (code.inArmour(drive) && legs) return walker(legs.radius, legs.height);
	const wide = Math.max(car.hw, kit.tuning.radius);
	const long = Math.max(0, car.hd - wide);
	return [-long, 0, long].map((k) =>
		body(
			drive.x + Math.sin(drive.heading) * k,
			drive.z + Math.cos(drive.heading) * k,
			wide,
			kit.tuning.height
		)
	);
}

/** The Invid that go in at a door (#3424): the Soldiers, as wide as they are gone sideways. */
const invidBodies = (run: Run): Body[] =>
	(run.scouts ?? []).flatMap((s) => {
		if (s.kind !== 'soldier' || !scoutUp(s)) return [];
		const { position: p, before } = s;
		return [
			{
				x: p.x,
				z: p.z,
				wasX: before.position.x,
				wasZ: before.position.z,
				y: p.y,
				tall: SOLDIER_SIZE.y,
				radius: SOLDIER_SIZE.z / 2
			}
		];
	});

/** Each door's middle on plan, and how near it a body of no width can touch a leaf: worked out once a town. */
interface Middle {
	readonly x: number;
	readonly z: number;
	readonly reach: number;
}
const middles = new WeakMap<readonly TownDoor[], readonly Middle[]>();
function middlesOf(at: readonly TownDoor[]): readonly Middle[] {
	let known = middles.get(at);
	if (!known)
		middles.set(
			at,
			(known = at.map(({ door }) => ({
				x: (door.a[0] + door.b[0]) / 2,
				z: (door.a[1] + door.b[1]) / 2,
				reach: doorReach(door, 0)
			})))
		);
	return known;
}

/** Whether a body's middle is in the square `by` round (x, z). */
const within = (b: Body, x: number, z: number, by: number) =>
	Math.abs(b.x - x) < by && Math.abs(b.z - z) < by;

/** `step` with the doors moved on: pushed by whoever is at one, and those let go swinging shut. */
function swung(was: Run, step: RunStep, rules: RunRules): RunStep {
	const kit = rules.swingDoors;
	const { run } = step;
	// While the run holds still (a card, a cut, the stamp), so do they.
	if (!kit || run.clock === was.clock) return step;
	const moving = new Map((run.swingDoors ?? []).map((d) => [d.at, d]));
	const bodies = [...bodiesOf(was, run, rules), ...invidBodies(run)];
	const next: SwingDoor[] = [];
	const did: DoorSwing[] = [];
	const mids = middlesOf(kit.at);
	kit.at.forEach(({ building, door }, at) => {
		const open = moving.get(at);
		const { x: mx, z: mz, reach } = mids[at]!;
		// Nearly every door has nobody by it: told from the middles alone, a hair generous.
		if (!open && !bodies.some((b) => within(b, mx, mz, reach + b.radius + 1e-6))) return;
		const near = bodies.filter((b) => Math.hypot(b.x - mx, b.z - mz) < doorReach(door, b.radius));
		if (!open && !near.length) return;
		const leaves = open?.leaves ?? ([SHUT, SHUT] as const);
		if (!open && !touched(door, leaves, near)) return;
		// Its house down (#454), it is under it.
		if (rules.ruins?.fallen(building)) return;
		const [y0, y1] = [door.y0 + 0.1, door.y1 - 0.1];
		const solids = (rules.foot?.world.near(mx, mz, reach, y0, y1) ?? []).filter(
			// Not a heap or a dune: a leaf rides over the sand at its foot.
			(b) => !b.cuts && b.center.y + b.half.y > y0 && b.center.y - b.half.y < y1
		);
		// The world's own part of the tick is done (#2429): this player only pushes.
		const swing = stepLeaves(door, leaves, near, solids, STEP_MS, !!run.others?.worldMoved);
		did.push(...swing.did);
		const now = { at, leaves: swing.leaves };
		if (!doorShut(now)) next.push(now);
	});
	if (!next.length && !run.swingDoors) return step;
	const after: { -readonly [K in keyof Run]: Run[K] } = { ...run, swingDoors: next };
	if (!next.length) delete after.swingDoors;
	return {
		...step,
		run: after,
		...(did.length ? { swings: did } : {})
	};
}

/** What `RunRules.swingDoors` brings with it, for `stepRun`. */
export const SWING_DOOR_CODE = { swung } as const;
