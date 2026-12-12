// The pilot at speed never passes through a wall (#1008), shared by two test
// files (#472):
//
//   speed.test.ts         three buildings' thin walls, every few, in `npm run ci:fast`;
//   speed.sweep.test.ts   a spread over every building of city 1, in `npm test`,
//                         `npm run ci` and CI's `ci` job.
//
// Strafe-jumping gains speed without limit (David, 2026-12-12), and the walls
// are an overlap test (pilot pushClear), so the move is cut into pieces no
// longer than half the radius. These checks fire the pilot at the thin boxes
// of the buildings' insides (partitions and lift shafts, the wall either side
// of each doorway, the stair's and the wells' guard rails) at 30 m/s and at
// the top speed of a long strafe-jump soak, from several distances so every
// phase of the step is met, against the boxes round each, and ask that it
// ends on the side it came from, clear of every box.
//
// The street has no thin box: a footbridge is one solid box up over its rails
// (core/world/structure bridgeBoxes), the highway's barriers are 0.5 m thick.
// What a footbridge risks is its edge, so the pilot is run off each one's side
// on its feet and must stop there (the ledge rule) as at a walk.
//
// The street doors' shutters (#420) are drawn, not solid: they open as the
// pilot nears. What stops a pilot at a doorway is the wall either side of it,
// which is in the sample.
//
// Not a test file itself: it only registers tests when one of those calls it.
import { expect, it } from 'vitest';
import type { Box } from '../collision/proxy';
import { box } from '../collision/proxy';
import { cityProxies } from '../city/biome';
import { interiorFor } from '../city/interior';
import type { CityLayout } from '../city/layout';
import { STEP_MS } from '../loop';
import { rotateVector } from '../math';
import { createPilot, PILOT, pushClear, STAND_STILL, stepPilot, type Pilot } from './pilot';
import { strafeHop } from './strafeHop';
import { createFootWorld } from './world';

/** Seconds of perfect strafe-jumping the soak runs: far past what a hand keeps up. */
export const SOAK_SECONDS = 30;

/** The top speed a long, perfect strafe-jump chain reaches on open ground (m/s). */
export function soakTop(): number {
	const ground = box({ x: 0, y: -1, z: 0 }, { x: 5000, y: 1, z: 5000 });
	return strafeHop(PILOT, [ground], SOAK_SECONDS).top;
}

/** A thin, upright box the pilot could meet face on: a wall, a rail, a barrier. */
interface Thin {
	readonly box: Box;
	/** Unit normal of its thin face, on plan. */
	readonly n: { x: number; z: number };
	/** Half its thickness, and half its length, m. */
	readonly half: number;
	readonly long: number;
	/** Where it stands: the feet's height. */
	readonly base: number;
	readonly label: string;
	/** What stands round it: its floor's, stair's or well's boxes, or the street's. */
	readonly group: readonly Box[];
}

/** Thin enough to step through in one unguarded step at speed. */
const THIN = 0.2;

function thinOf(b: Box, label: string, group: readonly Box[]): Thin | null {
	const q = b.orientation;
	// Upright, turned about y only.
	if (Math.abs(q.x) > 1e-6 || Math.abs(q.z) > 1e-6) return null;
	const thinX = b.half.x <= b.half.z;
	const half = thinX ? b.half.x : b.half.z;
	const long = thinX ? b.half.z : b.half.x;
	if (half > THIN / 2 || long < 0.3) return null;
	// Taller than a step: a wall to the pilot, not a kerb.
	if (2 * b.half.y < PILOT.stepUp + 0.2) return null;
	const n = rotateVector(q, thinX ? { x: 1, y: 0, z: 0 } : { x: 0, y: 0, z: 1 });
	return { box: b, n: { x: n.x, z: n.z }, half, long, base: b.center.y - b.half.y, label, group };
}

/**
 * A slice of a stair's ramp (core/city/interior builds a flight of thin
 * boxes, each a few centimetres higher than the last): a box beside it,
 * face to face, whose top is within a step of its own. A flight is for
 * climbing, so running at one side-on climbs it rather than meeting a wall.
 */
function slice(t: Thin): boolean {
	const b = t.box;
	const top = b.center.y + b.half.y;
	return t.group.some((o) => {
		if (o === b) return false;
		const d = (o.center.x - b.center.x) * t.n.x + (o.center.z - b.center.z) * t.n.z;
		const side = Math.hypot(
			o.center.x - b.center.x - d * t.n.x,
			o.center.z - b.center.z - d * t.n.z
		);
		return (
			Math.abs(d) > 1e-6 &&
			Math.abs(d) <= 2 * t.half + 0.12 &&
			side <= t.long &&
			Math.abs(o.center.y + o.half.y - top) <= PILOT.stepUp
		);
	});
}

/** Every thin box of a building's inside. */
export function interiorThins(city: CityLayout, id: number): Thin[] {
	const inside = interiorFor(city, id);
	const groups: [string, readonly Box[]][] = [
		...inside.floors.map((f, k) => [`b${id} floor ${k}`, f.boxes] as [string, readonly Box[]]),
		[`b${id} stair`, inside.stair.boxes],
		...inside.wells.map((w, k) => [`b${id} well ${k}`, w.boxes] as [string, readonly Box[]]),
		...(inside.roof ? [[`b${id} roof`, inside.roof.boxes] as [string, readonly Box[]]] : [])
	];
	return groups.flatMap(([label, boxes]) =>
		boxes.flatMap((b, k) => thinOf(b, `${label} box ${k}`, boxes) ?? [])
	);
}

export interface SpeedChecks {
	readonly city: CityLayout;
	/** The buildings whose insides are checked. */
	readonly ids: readonly number[];
	/** Of the thin boxes found, every `every`th is fired at (1: all). */
	readonly every: number;
	/** Phases of a step's travel to start from (0..1), and places along each box (fractions of its half length). */
	readonly phases: readonly number[];
	readonly along: readonly number[];
	/** The firing test's time limit, ms. */
	readonly timeout?: number;
}

/** Inside, or overlapping, a box that stands between the step's height and the head? */
function walledIn(boxes: readonly Box[], p: Pilot): number {
	const q = { x: p.position.x, z: p.position.z };
	pushClear(
		boxes,
		q,
		p.position.y + PILOT.stepUp,
		p.position.y + PILOT.headroom,
		PILOT.radius - 1e-3
	);
	return Math.hypot(q.x - p.position.x, q.z - p.position.z);
}

/**
 * Fires the pilot at `t` at `speed` from `gap` m off its face, airborne at its
 * foot (no friction), and steps it for a fifth of a second. Null when it
 * stayed on its side and clear; otherwise what went wrong.
 */
function fire(t: Thin, along: number, speed: number, gap: number, side: 1 | -1): string | null {
	const b = t.box;
	const n = { x: t.n.x * side, z: t.n.z * side };
	const u = { x: -t.n.z, z: t.n.x };
	const off = t.half + PILOT.radius + gap;
	const start = {
		x: b.center.x + u.x * along + n.x * off,
		y: t.base + 0.05,
		z: b.center.z + u.z * along + n.z * off
	};
	// What stands near enough to meet in the fifth of a second it is stepped for.
	const reach = off + speed * 0.25 + t.long;
	const boxes = t.group.filter(
		(o) =>
			Math.abs(o.center.x - start.x) <= reach + Math.hypot(o.half.x, o.half.z) &&
			Math.abs(o.center.z - start.z) <= reach + Math.hypot(o.half.x, o.half.z)
	);
	let pilot: Pilot = {
		...createPilot(start, Math.atan2(-n.x, -n.z)),
		vx: -n.x * speed,
		vz: -n.z * speed,
		grounded: false
	};
	// A start already in something (a corner, a jamb) says nothing about this box.
	if (walledIn(boxes, pilot) > 1e-3) return null;
	for (let i = 0; i < 12; i++) {
		pilot = stepPilot(pilot, STAND_STILL, STEP_MS, PILOT, boxes).pilot;
		const rel = (pilot.position.x - b.center.x) * n.x + (pilot.position.z - b.center.z) * n.z;
		const head = pilot.position.y + PILOT.headroom;
		const overHead = pilot.position.y + PILOT.stepUp >= b.center.y + b.half.y || head <= t.base;
		if (rel < 0 && !overHead)
			return `${t.label} at ${speed.toFixed(1)} m/s, gap ${gap.toFixed(2)}: through, ${rel.toFixed(3)} m past its middle`;
	}
	const inside = walledIn(boxes, pilot);
	if (inside > 0.01)
		return `${t.label} at ${speed.toFixed(1)} m/s, gap ${gap.toFixed(2)}: ended ${inside.toFixed(3)} m inside a box`;
	return null;
}

/** Registers the checks. */
export function speedChecks({ city, ids, every, phases, along, timeout }: SpeedChecks) {
	const world = createFootWorld(city, cityProxies(city));
	const soak = soakTop();

	it('a long strafe-jump soak runs far past a sprint, so the walls are tested at its speed', () => {
		expect(soak).toBeGreaterThan(30);
	});

	const sample = (all: Thin[]) => all.filter((t, k) => k % every === 0 && !slice(t));
	const thins = ids.flatMap((id) => sample(interiorThins(city, id)));

	it(`finds thin walls and rails to fire at (${thins.length})`, () => {
		expect(thins.length).toBeGreaterThan(20);
	});

	it('at 30 m/s and at the soak’s top speed, never runs off a footbridge’s side on its feet', () => {
		const bad: string[] = [];
		const bridges = city.bridges;
		expect(bridges.length).toBeGreaterThan(0);
		for (const [k, br] of bridges.entries()) {
			// Across the bridge, both ways: off its side is a drop it will not walk down.
			const across = br.axis === 'x' ? { x: 0, z: 1 } : { x: 1, z: 0 };
			const mid = { x: (br.x0 + br.x1) / 2, z: (br.z0 + br.z1) / 2 };
			const ground = world.near(mid.x, mid.z, 1, br.y - 3, br.y + 5);
			const top = Math.max(
				...ground
					.filter(
						(b) =>
							Math.abs(b.center.x - mid.x) <= b.half.x && Math.abs(b.center.z - mid.z) <= b.half.z
					)
					.map((b) => b.center.y + b.half.y)
			);
			for (const speed of [30, soak])
				for (const sign of [1, -1]) {
					let pilot: Pilot = {
						...createPilot({ x: mid.x, y: top, z: mid.z }, 0),
						vx: across.x * sign * speed,
						vz: across.z * sign * speed
					};
					for (let i = 0; i < 60; i++) {
						const p = pilot.position;
						const boxes = [...world.near(p.x, p.z, 3 + speed * 0.25, p.y - 3, p.y + 5)];
						pilot = stepPilot(pilot, STAND_STILL, STEP_MS, PILOT, boxes).pilot;
					}
					if (top - pilot.position.y > PILOT.ledge)
						bad.push(
							`bridge ${k} at ${speed.toFixed(1)} m/s: fell ${(top - pilot.position.y).toFixed(2)} m off its side`
						);
				}
		}
		expect(bad).toEqual([]);
	});

	it(
		'at 30 m/s and at the soak’s top speed, never ends inside or through a thin wall or rail',
		() => {
			const bad: string[] = [];
			for (const t of thins)
				for (const speed of [30, soak])
					for (const phase of phases) {
						// Every phase of a step's travel, and the middle of the box and near an end.
						const gap = phase * speed * (STEP_MS / 1000);
						for (const k of along)
							for (const side of [1, -1] as const) {
								const why = fire(t, k * t.long, speed, gap, side);
								if (why) bad.push(why);
							}
					}
			expect(bad.slice(0, 10)).toEqual([]);
		},
		timeout
	);
}
