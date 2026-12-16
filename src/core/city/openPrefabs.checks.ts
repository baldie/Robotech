// The pre-built buildings you can walk into (#1381, core/city/prefabs OPEN_PREFABS),
// checked a city at a time: shared by the seeded sample (openPrefabs.test.ts) and
// every seed (openPrefabs.sweep.test.ts). Plain checks gathered into a list, one
// expect each at the end (#472).
//  - Every walk-in prefab has a floor for every storey its body holds, each in
//    its body, so no view asks for a floor that is not there (#1380).
//  - Its street doors are our rule's, on its body's front where the model's
//    doorways are, inside the model's opening; its one back door (#1706) one of
//    the model's own doorways, as the city chose it; and no other door.
//  - Nothing solid stands in a doorway: none of its parts (the portico's columns
//    and canopy) in the way out to the street (WAY_OUT), and every floor's doors reach the
//    stair furnished as every office use (core/city/floorUses.checks).
import { checkFloorUses, newUseTally, OFFICE_USES, type UseTally } from './floorUses.checks';
import { GROUND, STOREY, STREET_DOOR, type Interior } from './interior';
import type { OpenPrefabId } from './kits';
import type { CityLayout } from './layout';
import { OPEN_PREFABS, placedDoorways, placeRect } from './prefabs';

/**
 * Each walk-in prefab's doorways in its model, one per street door, in its own
 * frame at its scale (measured from the source, tools/assets/kits.ts): the
 * opening each door stands in, across its front and up from the ground. The
 * bank's head is 2.9 m, our door's 3.0 m over its 0.3 m step: 0.1 m into the
 * lintel (prefabs.ts says why). The shops row's, the flats' and city hall's are
 * cut to our size at bake (tools/assets/kits.ts OPEN_CUTS).
 */
export const DOORWAYS: Readonly<
	Record<OpenPrefabId, readonly { x0: number; x1: number; y1: number }[]>
> = {
	bank: [{ x0: -1.3, x1: 1.3, y1: 2.9 }],
	cafe_pavilion: [{ x0: -1.2, x1: 1.2, y1: 3.12 }],
	shops_row: [-20.75, -7.25, 6.25, 18.85, 25.9].map((u) => ({ x0: u - 1.25, x1: u + 1.25, y1: 3 })),
	apartments: [{ x0: -1.25, x1: 1.25, y1: 3 }],
	city_hall: [{ x0: -1.3, x1: 1.3, y1: 3 }]
};

/** The way out of a door that nothing solid may stand in (m): its width this deep, then a lane this wide on to `reach` (a portico's middle bay). */
export const WAY_OUT = { deep: 2.5, lane: 1.5, reach: 6 } as const;

/** How far into the model's lintel our door's head may stand (m). */
export const HEAD_SLACK = 0.11;

export interface OpenTally extends UseTally {
	buildings: number;
	floors: number;
	kinds: Set<string>;
}

export const newOpenTally = (): OpenTally => ({
	...newUseTally(),
	buildings: 0,
	floors: 0,
	kinds: new Set()
});

/** Every walk-in prefab of `layout`; problems pushed onto `bad`. */
export function checkOpenPrefabs(
	layout: CityLayout,
	interior: (id: number) => Interior,
	bad: string[],
	tally: OpenTally,
	uses = OFFICE_USES
): void {
	layout.buildings.forEach((b, id) => {
		const place = b.prefab;
		if (!place?.open) return;
		const kind = place.id as OpenPrefabId;
		const p = OPEN_PREFABS[kind];
		const at = `seed ${layout.seed} building ${id} (${kind})`;
		tally.buildings++;
		tally.kinds.add(kind);
		const inside = interior(id);
		const bodyIndex = b.parts.length - 1;
		const body = b.parts[bodyIndex]!;
		// A floor for every storey its body holds, each in the body (#1380).
		const storeys = Math.floor(body.y1 / STOREY + 1e-9);
		if (inside.floors.length !== storeys)
			bad.push(`${at}: ${inside.floors.length} floors, its body holds ${storeys}`);
		inside.floors.forEach((f, k) => {
			tally.floors++;
			if (f.level !== k) bad.push(`${at}: floor ${k} is level ${f.level}`);
			if (f.part !== bodyIndex) bad.push(`${at}: floor ${k} in part ${f.part}, not its body`);
			if (f.ceiling > body.y1 - 0.2) bad.push(`${at}: floor ${k}'s ceiling over its roof`);
		});
		if (inside.roof) bad.push(`${at}: a way onto the roof, which its model has no headhouse for`);
		// Its back door (#1706): the one the city chose of its model's own doorways, that size.
		const backs = inside.doors.filter((d) => d.back);
		const chosen = place.open.back ?? [];
		if (backs.length !== chosen.length || backs.length > 1)
			bad.push(`${at}: ${backs.length} back doors, the city chose ${chosen.length}`);
		// Every walk-in with doorways of its own opens exactly one (#1742): none is a dead end.
		const doorways = placedDoorways(b).length;
		if (doorways && chosen.length !== 1)
			bad.push(`${at}: ${chosen.length} of its model's ${doorways} doorways opened, not one`);
		for (const [k, d] of backs.entries()) {
			const c = chosen[k];
			if (!c) break;
			const w = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]);
			const mid = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2];
			if (
				Math.abs(w - c.width) > 1e-6 ||
				Math.hypot(mid[0]! - c.at[0], mid[1]! - c.at[1]) > 1e-3 ||
				Math.abs(d.y1 - c.top) > 1e-6 ||
				!d.street
			)
				bad.push(`${at}: a back door not its model's doorway ${c.index}`);
		}
		// Its street doors: the model's doorways, our rule's size, nothing else.
		const doors = inside.doors.filter((d) => !d.back);
		if (doors.length !== p.enter!.doors.length)
			bad.push(`${at}: ${doors.length} doors, its model has ${p.enter!.doors.length}`);
		const { x, z, yaw } = place;
		const front = placeRect({ x0: 0, x1: 0, z0: 0, z1: 1 }, 0, 0, yaw);
		const out = [front.x1 + front.x0, front.z1 + front.z0];
		const ways = DOORWAYS[kind].map((w) => ({
			...w,
			opening: placeRect({ x0: w.x0, x1: w.x1, z0: 0, z1: 0 }, x, z, yaw)
		}));
		const across = Math.abs(out[0]!) > 0.5;
		for (const d of doors) {
			const w = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]);
			if (Math.abs(w - STREET_DOOR.width) > 1e-6) bad.push(`${at}: a door ${w.toFixed(2)} m wide`);
			if (Math.abs(d.y1 - d.y0 - STREET_DOOR.height) > 1e-6 || Math.abs(d.y0 - GROUND) > 1e-6)
				bad.push(`${at}: a door ${d.y0}..${d.y1} m`);
			if (!d.street || d.back || d.party !== undefined || d.onto)
				bad.push(`${at}: not a street door`);
			if (Math.abs(d.out[0] - out[0]!) > 1e-6 || Math.abs(d.out[1] - out[1]!) > 1e-6)
				bad.push(`${at}: a door facing (${d.out}), its front (${out})`);
			// Inside one of the model's openings, across its front, under its head.
			const sides = [d.a, d.b].map((e) => (across ? e[1] : e[0]));
			const way = ways.find(({ opening: o }) => {
				const [lo, hi] = across ? [o.z0, o.z1] : [o.x0, o.x1];
				return sides.every((v) => v >= lo - 1e-3 && v <= hi + 1e-3);
			});
			if (!way)
				bad.push(`${at}: a door at ${sides.map((v) => v.toFixed(2))}, in none of its doorways`);
			else if (d.y1 > way.y1 + HEAD_SLACK) bad.push(`${at}: its door's head over the model's`);
			// Nothing solid in the way out, under its head: none of its parts across the door's
			// width WAY_OUT.deep out, nor in a lane WAY_OUT.lane wide on to WAY_OUT.reach.
			const mx = (d.a[0] + d.b[0]) / 2,
				mz = (d.a[1] + d.b[1]) / 2;
			const ux = -out[1]!,
				uz = out[0]!;
			const box = (half: number, from: number, to: number) => {
				const xs = [-half, half].flatMap((h) => [from, to].map((r) => mx + ux * h + out[0]! * r));
				const zs = [-half, half].flatMap((h) => [from, to].map((r) => mz + uz * h + out[1]! * r));
				return {
					x0: Math.min(...xs),
					x1: Math.max(...xs),
					z0: Math.min(...zs),
					z1: Math.max(...zs)
				};
			};
			const lanes = [
				box(STREET_DOOR.width / 2 - 0.05, 0, WAY_OUT.deep),
				box(WAY_OUT.lane / 2, WAY_OUT.deep, WAY_OUT.reach)
			];
			b.parts.forEach((q, i) => {
				if (i === bodyIndex || q.y0 > d.y1) return;
				for (const lane of lanes)
					if (q.x0 < lane.x1 && q.x1 > lane.x0 && q.z0 < lane.z1 && q.z1 > lane.z0) {
						bad.push(`${at}: part ${i} in the way out of a door`);
						return;
					}
			});
		}
		// Every floor's doors reach the stair, furnished as every office use, nothing in a doorway.
		checkFloorUses(
			layout,
			inside,
			b.archetype,
			bad,
			tally,
			inside.floors.map((_, k) => k),
			uses
		);
	});
}
