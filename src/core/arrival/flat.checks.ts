/**
 * Every breach opens on flat hull (#1177). David, 2026-12-13: "when new waves
 * breach the hull, make sure its on a flat part of the hull, not near the
 * curves". Measured on the hull's own shape (core/city/hull inHull: a point
 * on a wall's plane is in the hull only where a rounded corner or a bulge
 * stands off it), not on the flat stretches the picks are made from, so the
 * check does not trust what it checks.
 *
 * Every kind of breach: the doors on the end wall (arrival/wall wallBreach),
 * the ceiling's hole (arrival/ceiling ceilingBreach) and every later wave's
 * blasted hole (core/waves/raid pickHole), on every wave. Shared by
 * flat.test.ts (a seeded sample) and flat.sweep.test.ts (every seed).
 */
import type { CeilingBreach } from './arrival';
import { CURVE_CLEAR, ceilingBreach } from './ceiling';
import { landing, raidHall, WALL_BREACH, wallBreach } from './wall';
import { inHull, type Hull } from '../city/hull';
import { CITY, cityLayout, type CityLayout } from '../city/layout';
import { pickHole, RAID, type RaidHall } from '../waves/raid';

/** Is (x, z) inside the hold and clear of the hull: open air a craft can be in? */
const open = (h: Hull | null | undefined, x: number, z: number) =>
	x > CITY.x0 && x < CITY.x1 && z > CITY.z0 && z < CITY.z1 && !(h && inHull(h, x, z));

/**
 * What is wrong with `b`'s place on the hull, `margin` metres either side of
 * it along its face: null when it is flat all the way, and the way in leads
 * into the hold's open air.
 */
export function offFlat(
	h: Hull | null | undefined,
	b: CeilingBreach,
	margin: number
): string | null {
	const { hole, half, heading } = b;
	const at = `${b.kind ?? 'ceiling'} at (${hole.x.toFixed(1)}, ${hole.z.toFixed(1)})`;
	if (b.kind === 'wall') {
		const endWall = heading.x === 1;
		if (!endWall && Math.abs(heading.z) !== 1) return `${at}: heading off every wall`;
		const plane = endWall ? CITY.x0 : heading.z > 0 ? CITY.z0 : CITY.z1;
		if ((endWall ? hole.x : hole.z) !== plane) return `${at}: not on its wall's face`;
		const mid = endWall ? hole.z : hole.x;
		const lo = endWall ? CITY.z0 : CITY.x0;
		const hi = endWall ? CITY.z1 : CITY.x1;
		if (mid - half.z - margin < lo || mid + half.z + margin > hi)
			return `${at}: within ${margin} m of the hold's corner`;
		for (let s = mid - half.z - margin; s <= mid + half.z + margin + 1e-9; s += 1) {
			const x = endWall ? CITY.x0 : s;
			const z = endWall ? s : plane;
			if (h && inHull(h, x, z))
				return `${at}: the hull curves ${Math.abs(s - mid).toFixed(1)} m off its middle`;
		}
		// The way in: out along its heading, into open air.
		for (const ahead of [RAID.clear, 120])
			if (!open(h, hole.x + heading.x * ahead, hole.z + heading.z * ahead))
				return `${at}: ${ahead} m in, still in the hull`;
		return null;
	}
	// The ceiling's: its footprint, `margin` more each way, over open floor.
	for (let x = hole.x - half.x - margin; x <= hole.x + half.x + margin + 1e-9; x += 2)
		for (let z = hole.z - half.z - margin; z <= hole.z + half.z + margin + 1e-9; z += 2)
			if (h && inHull(h, x, z)) return `${at}: over the hull at (${x.toFixed(0)}, ${z.toFixed(0)})`;
	return null;
}

/** Wave 1 to `waves`' holes in run `seed`, each after the ones before, as core/run picks them. */
export function raidHoles(hall: RaidHall, doors: CeilingBreach, seed: number, waves = 4) {
	const holes: CeilingBreach[] = [];
	for (let wave = 1; wave <= waves; wave++) holes.push(pickHole(hall, doors, holes, seed, wave));
	return holes;
}

/** Every breach off the flat in city `layout` over runs `runs`: none, to pass. */
export function offFlatAll(layout: CityLayout, runs: readonly number[]): string[] {
	const h = layout.hull;
	const bad: string[] = [];
	const add = (why: string | null, tag: string) => {
		if (why) bad.push(`${tag}: ${why}`);
	};
	const doors = wallBreach(layout);
	add(offFlat(h, doors, WALL_BREACH.margin), 'doors');
	// The doors' wave flies on into the city: where it reaches the streets is open air.
	const down = landing(doors);
	if (!open(h, down.x, down.z)) bad.push('doors: their wave comes down in the hull');
	add(offFlat(h, ceilingBreach(layout), CURVE_CLEAR), 'ceiling');
	const hall = raidHall(layout);
	for (const seed of runs)
		raidHoles(hall, doors, seed).forEach((b, i) =>
			add(offFlat(h, b, RAID.margin), `run ${seed} wave ${i + 1}`)
		);
	return bad;
}

/** offFlatAll over city seed `city`. */
export const offFlatIn = (city: number, runs: readonly number[]) =>
	offFlatAll(cityLayout(city), runs);
