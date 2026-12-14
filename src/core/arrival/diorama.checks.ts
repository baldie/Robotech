// The space diorama's checks (#1398), shared by diorama.test.ts (a seeded
// sample) and diorama.sweep.test.ts (every city and raid seed in range):
// a box behind every breach, the end wall's doors and every raid's hole, at
// the full depth, and every craft that comes through one inside it all the
// way to the wall, clear of its sides and far end.
import { cityLayout } from '../city/layout';
import { pointAt } from '../mission/path';
import { LINEUP, WAVES, dropFoe } from '../waves/waves';
import { RAID, pickHole } from '../waves/raid';
import { ARRIVAL, arrivalRoute, type CeilingBreach } from './arrival';
import { DIORAMA, diorama, dioramaCorners, dioramaLocal, insideDiorama } from './diorama';
import { raidHall, wallBreach } from './wall';
import type { Vec3 } from '../math';

/** A craft's reach off its centre, across and up, metres: a VF-1's span is under 15 m, a pod's body a few metres tall. */
export const CRAFT_REACH = { u: 8, v: 6 } as const;

/** The raid waves a run can blast a hole for, and a few past them. */
const RAID_WAVES = [1, 2, 3, 4];

export interface BreachCase {
	readonly label: string;
	readonly breach: CeilingBreach;
	/** The doors (framed) or a raid's hole. */
	readonly framed: boolean;
	/** Every craft that comes in through it: its path up to the wall and a little past. */
	readonly paths: readonly { readonly who: string; readonly points: readonly Vec3[] }[];
}

/** A straight run from `a` to `b`, every `step` metres. */
function line(a: Vec3, b: Vec3, step = 2): Vec3[] {
	const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / step));
	return Array.from({ length: n + 1 }, (_, i) => ({
		x: a.x + ((b.x - a.x) * i) / n,
		y: a.y + ((b.y - a.y) * i) / n,
		z: a.z + ((b.z - a.z) * i) / n
	}));
}

/** Each foe of every wave through `breach`, from where it waits to where it levels out in the hold. */
function wavePaths(breach: CeilingBreach, raid: number | null) {
	return LINEUP.flatMap((slots, wave) =>
		slots.map((slot, k) => {
			const foe = dropFoe(
				slot,
				k,
				breach,
				0,
				WAVES,
				raid === null
					? undefined
					: { hole: raid, to: slots.map(() => breach.hole), pace: RAID.pace }
			);
			const via = foe.drop?.via ?? foe.position;
			return { who: `wave ${wave} foe ${k}`, points: line(foe.position, via) };
		})
	);
}

/** Every breach of city `citySeed` with raids seeded `raidSeed`: its doors, then each raid wave's hole. */
export function breachCases(citySeed: number, raidSeed: number): BreachCase[] {
	const layout = cityLayout(citySeed);
	const doors = wallBreach(layout);
	const route = arrivalRoute(doors);
	const fighter = Array.from({ length: Math.ceil(ARRIVAL.lead / 2) + 6 }, (_, i) =>
		pointAt(route, i * 2)
	);
	const cases: BreachCase[] = [
		{
			label: `city ${citySeed}: the doors`,
			breach: doors,
			framed: true,
			paths: [{ who: 'the fighter', points: fighter }, ...wavePaths(doors, null)]
		}
	];
	const hall = raidHall(layout);
	const holes: CeilingBreach[] = [];
	for (const wave of RAID_WAVES) {
		const hole = pickHole(hall, doors, holes, raidSeed, wave);
		holes.push(hole);
		cases.push({
			label: `city ${citySeed}, raid ${raidSeed}: wave ${wave}'s hole`,
			breach: hole,
			framed: false,
			paths: wavePaths(hole, holes.length - 1)
		});
	}
	return cases;
}

/** What is wrong with the box behind `c`'s breach and the craft through it; empty when all is well. */
export function dioramaFaults(c: BreachCase): string[] {
	const faults: string[] = [];
	const d = diorama(c.breach, c.framed);
	if (d.depth < DIORAMA.depth) faults.push(`${c.label}: only ${d.depth} m deep`);
	if (d.u <= 0 || d.v <= 0) faults.push(`${c.label}: no mouth (${d.u} by ${d.v})`);
	const corners = dioramaCorners(d).map((p) => dioramaLocal(d, p));
	// The mouth on the wall, a hair proud; the far end the full depth behind it.
	if (corners.slice(0, 4).some((l) => l.back > 0 || l.back < -1))
		faults.push(`${c.label}: the mouth is off the wall`);
	if (corners.slice(4).some((l) => Math.abs(l.back - d.depth) > 1e-6))
		faults.push(`${c.label}: the far end is not ${d.depth} m behind the wall`);
	for (const path of c.paths) {
		const start = dioramaLocal(d, path.points[0]!);
		// It starts well behind the wall, never at the opening.
		if (start.back < 100)
			faults.push(`${c.label}: ${path.who} starts ${start.back.toFixed(0)} m behind the wall`);
		const out = path.points.find((p) => !insideDiorama(d, p, CRAFT_REACH));
		if (out) {
			const l = dioramaLocal(d, out);
			faults.push(
				`${c.label}: ${path.who} leaves the box at (${l.u.toFixed(1)}, ${l.v.toFixed(1)}) ${l.back.toFixed(1)} m back`
			);
		}
		// ...and it comes on through into the hold.
		if (dioramaLocal(d, path.points[path.points.length - 1]!).back > 0)
			faults.push(`${c.label}: ${path.who} never comes through`);
	}
	return faults;
}
