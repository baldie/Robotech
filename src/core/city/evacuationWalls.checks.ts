// Nothing the evacuation leaves hangs on a shopfront (#950), shared by two test files (#472):
//
//   evacuationWalls.test.ts        one seeded city, in `npm run ci:fast`;
//   evacuationWalls.sweep.test.ts  several cities at both powers, the exhaustive
//                                  sweep, in `npm test`, `npm run ci` and CI's `ci` job.
//
// The old half-down roller shutter (#336) hung 2 m up any shop wall, and a
// shopfront is glass and sliding doors now, so it floated over the glass beside
// the door. It is cut; these hold that every left-behind thing stands on the
// pavement, clear of any glass and any street door.
//
// Not a test file itself: it only registers tests when one of those calls it.
import { expect, it } from 'vitest';
import { dressCity } from './dressing';
import { evacuate, OLD_THING_KINDS, PAVEMENT, THING_REACH, type ThingKind } from './evacuation';
import { GOODS_KINDS } from './evacuationGoods';
import { Panes } from './glass';
import { streetDoorsOf, type StreetDoor } from './interior';
import type { CityLayout } from './layout';
import { groundAt } from './levels';

/** What may be left on a pavement: no wall-hung kind among them, the shops' (#1212) with them. */
const KINDS: readonly ThingKind[] = [...OLD_THING_KINDS, ...GOODS_KINDS];

/** Metres on plan from (x, z) to a door's opening. */
function toDoor(d: StreetDoor, x: number, z: number): number {
	const ux = d.b[0] - d.a[0],
		uz = d.b[1] - d.a[1];
	const t = Math.min(1, Math.max(0, ((x - d.a[0]) * ux + (z - d.a[1]) * uz) / (ux * ux + uz * uz)));
	return Math.hypot(d.a[0] + ux * t - x, d.a[1] + uz * t - z);
}

export interface EvacuationWallChecks {
	readonly cities: readonly CityLayout[];
	/** The fewest things the check must have met, so it never passes on nothing. */
	readonly minThings: number;
}

export function evacuationWallChecks({ cities, minThings }: EvacuationWallChecks): void {
	it('leaves no roller shutter, nor anything else, over a shopfront’s glass or doors (#950)', () => {
		const offenders: string[] = [];
		let things = 0;
		for (const city of cities) {
			const panes = new Panes(city);
			const doors = new Map<number, readonly StreetDoor[]>();
			const doorsOf = (id: number) => {
				let d = doors.get(id);
				if (!d) doors.set(id, (d = streetDoorsOf(city, id)));
				return d;
			};
			for (const lowPower of [false, true]) {
				const placed = dressCity(city, { lowPower });
				// With the shops' things (#1212) and the old kinds alone: their spots are the same.
				const shops = evacuate(city, { lowPower }, placed);
				const old = evacuate(city, { lowPower, things: 'old' }, placed);
				// An old thing a shop's took the place of has its own reach to hold.
				const swapped = old.things.filter((o, i) => o.kind !== shops.things[i]?.kind);
				for (const t of [...shops.things, ...swapped]) {
					things++;
					const at = `seed ${city.seed} ${t.kind} at ${t.x.toFixed(1)},${t.z.toFixed(1)}`;
					if (!KINDS.includes(t.kind)) offenders.push(`${at}: not a pavement thing`);
					// Its foot on the ground: the pavement's top, at street level.
					if (t.y !== PAVEMENT + groundAt(city, t.x, t.z)) offenders.push(`${at}: off the ground`);
					const reach = THING_REACH[t.kind];
					// Clear of every pane, from the pavement to its own height.
					for (const { pane } of panes.near({ x: t.x, y: t.y + 1, z: t.z }, reach + 0.05))
						offenders.push(`${at}: over pane ${pane.id}`);
					// And of every street door.
					city.buildings.forEach((b, id) => {
						const p = b.parts[0]!;
						const far = Math.hypot(
							Math.max(p.x0 - t.x, 0, t.x - p.x1),
							Math.max(p.z0 - t.z, 0, t.z - p.z1)
						);
						if (far > reach + 1) return;
						for (const d of doorsOf(id))
							if (toDoor(d, t.x, t.z) < reach) offenders.push(`${at}: in a door of building ${id}`);
					});
				}
			}
		}
		expect(offenders.slice(0, 10)).toEqual([]);
		expect(things).toBeGreaterThanOrEqual(minThings);
	});
}
