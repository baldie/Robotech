// The pre-built buildings you can walk into (#1381, core/city/prefabs OPEN_PREFABS),
// checked a city at a time: shared by the seeded sample (openPrefabs.test.ts) and
// every seed (openPrefabs.sweep.test.ts). Plain checks gathered into a list, one
// expect each at the end (#472).
//  - Every walk-in prefab has a floor for every storey its body holds, each in
//    its body, so no view asks for a floor that is not there (#1380).
//  - Its street doors are our rule's, on its body's front where the model's
//    doorways are, inside the model's opening, and no other door.
//  - Nothing solid stands in a doorway: none of its parts (the portico's columns
//    and canopy) in the way out to the street, and every floor's doors reach the
//    stair furnished as every office use (core/city/floorUses.checks).
import { checkFloorUses, newUseTally, OFFICE_USES, type UseTally } from './floorUses.checks';
import { GROUND, STOREY, STREET_DOOR, type Interior } from './interior';
import type { OpenPrefabId } from './kits';
import type { CityLayout } from './layout';
import { OPEN_PREFABS, placeRect } from './prefabs';

/**
 * Each walk-in prefab's doorway in its model, in its own frame at its scale
 * (measured from the source, tools/assets/kits.ts): the opening its door stands
 * in, across its front and up from the ground. The bank's head is 2.9 m, our
 * door's 3.0 m over its 0.3 m step: 0.1 m into the lintel (prefabs.ts says why).
 */
export const DOORWAYS: Readonly<Record<OpenPrefabId, { x0: number; x1: number; y1: number }>> = {
	bank: { x0: -1.3, x1: 1.3, y1: 2.9 },
	cafe_pavilion: { x0: -1.2, x1: 1.2, y1: 3.12 }
};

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
		// Its top floor's ceiling the model's own, where the model is seated (#1500).
		const top = inside.floors.at(-1);
		if (
			top &&
			p.enter!.ceiling !== undefined &&
			Math.abs(top.ceiling - (place.y + p.enter!.ceiling)) > 1e-6
		)
			bad.push(
				`${at}: its top ceiling at ${top.ceiling}, the model's at ${place.y + p.enter!.ceiling}`
			);
		if (inside.roof) bad.push(`${at}: a way onto the roof, which its model has no headhouse for`);
		// Its doors: the model's doorways, our rule's size, nothing else.
		const doors = inside.doors;
		if (doors.length !== p.enter!.doors.length)
			bad.push(`${at}: ${doors.length} doors, its model has ${p.enter!.doors.length}`);
		const { x, z, yaw } = place;
		const front = placeRect({ x0: 0, x1: 0, z0: 0, z1: 1 }, 0, 0, yaw);
		const out = [front.x1 + front.x0, front.z1 + front.z0];
		const way = DOORWAYS[kind];
		const opening = placeRect({ x0: way.x0, x1: way.x1, z0: 0, z1: 0 }, x, z, yaw);
		for (const d of doors) {
			const w = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]);
			if (Math.abs(w - STREET_DOOR.width) > 1e-6) bad.push(`${at}: a door ${w.toFixed(2)} m wide`);
			if (Math.abs(d.y1 - d.y0 - STREET_DOOR.height) > 1e-6 || Math.abs(d.y0 - GROUND) > 1e-6)
				bad.push(`${at}: a door ${d.y0}..${d.y1} m`);
			if (!d.street || d.back || d.party !== undefined || d.onto)
				bad.push(`${at}: not a street door`);
			if (Math.abs(d.out[0] - out[0]!) > 1e-6 || Math.abs(d.out[1] - out[1]!) > 1e-6)
				bad.push(`${at}: a door facing (${d.out}), its front (${out})`);
			// The model's doorway's head where it is seated (#1500).
			if (d.y1 > place.y + way.y1 + HEAD_SLACK) bad.push(`${at}: its door's head over the model's`);
			// Inside the model's opening, across its front.
			for (const e of [d.a, d.b]) {
				const along = Math.abs(out[0]!) > 0.5 ? e[1] : e[0];
				const [lo, hi] =
					Math.abs(out[0]!) > 0.5 ? [opening.z0, opening.z1] : [opening.x0, opening.x1];
				if (along < lo - 1e-3 || along > hi + 1e-3)
					bad.push(`${at}: a door's side at ${along.toFixed(2)}, its doorway ${lo}..${hi}`);
			}
			// Nothing solid in the way out: none of its parts within 3 m of the door, under its head.
			const mx = (d.a[0] + d.b[0]) / 2,
				mz = (d.a[1] + d.b[1]) / 2;
			const half = STREET_DOOR.width / 2 - 0.05;
			const ux = -out[1]!,
				uz = out[0]!;
			const lane = {
				x0: Math.min(mx - ux * half, mx + ux * half, mx - ux * half + out[0]! * 3),
				x1: Math.max(mx - ux * half, mx + ux * half, mx + ux * half + out[0]! * 3),
				z0: Math.min(mz - uz * half, mz + uz * half, mz - uz * half + out[1]! * 3),
				z1: Math.max(mz - uz * half, mz + uz * half, mz + uz * half + out[1]! * 3)
			};
			b.parts.forEach((q, i) => {
				if (i === bodyIndex || q.y0 > d.y1) return;
				if (q.x0 < lane.x1 && q.x1 > lane.x0 && q.z0 < lane.z1 && q.z1 > lane.z0)
					bad.push(`${at}: part ${i} in the way out of a door`);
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
