// The open-roof rule for the beacon's plant (#1096), shared by two test files (#472):
//
//   roofs.test.ts         one building of each kind, in `npm run ci:fast`;
//   roofs.sweep.test.ts   every building with a roof exit, over many cities.
//
// Every roof the stair comes out on has a headhouse over the stair's head
// and the lift's R stop (#409, #465): the city's only way up, as there are no
// ladders. Inside it the pilot has a ceiling overhead, and planting is
// refused; one step out of its door onto the roof, it is allowed.
//
// Not a test file itself: it only registers tests when one of those calls it.
import { expect, it } from 'vitest';
import { interiorFor } from '../city/interior';
import type { CityLayout } from '../city/layout';
import { liftFor } from '../city/lifts';
import { inRoofRoom, roofRooms } from '../city/roofRooms';
import type { Vec3 } from '../math';
import { beaconOffer, createBeacon, type Beacon, type BeaconSite } from './beacon';
import { roofParts } from './site';

const carried: Beacon = { ...createBeacon(), phase: 'carried' };
const site: BeaconSite = { building: 0, at: { x: 0, y: 0, z: 0 }, yaw: 0 };

/** What a building is, for the sample: its shape, its roof, its parapet or rail. */
export function kindOf(city: CityLayout, id: number): string {
	const b = city.buildings[id]!;
	return `${b.archetype}/${b.roof}/${b.parts.at(-1)!.shape}/${b.parapet ? 'parapet' : 'rail'}`;
}

/** The buildings of `city` with a roof exit, one of each kind (`kindOf`) or every one. */
export function roofExits(city: CityLayout, everyOne: boolean): number[] {
	const seen = new Set<string>();
	const out: number[] = [];
	for (const r of roofRooms(city)) {
		const k = kindOf(city, r.building);
		if (!everyOne && seen.has(k)) continue;
		seen.add(k);
		out.push(r.building);
	}
	return out;
}

export function openRoofChecks(label: string, city: CityLayout, ids: readonly number[]) {
	const roofs = roofParts(city);
	const rooms = roofRooms(city);
	it(`${label}: refused in every headhouse at roof level, allowed a step out (${ids.length} buildings)`, () => {
		expect(ids.length).toBeGreaterThan(0);
		const bad: string[] = [];
		for (const id of ids) {
			const inside = interiorFor(city, id);
			const roof = inside.roof;
			const kind = `${id} (${kindOf(city, id)})`;
			if (!roof) {
				bad.push(`${kind}: a headhouse but no roof exit`);
				continue;
			}
			const top = city.buildings[id]!.parts.at(-1)!.y1;
			const d = roof.door;
			const ol = Math.hypot(d.out[0], d.out[1]) || 1;
			const ox = d.out[0] / ol,
				oz = d.out[1] / ol;
			const mx = (d.a[0] + d.b[0]) / 2,
				mz = (d.a[1] + d.b[1]) / 2;
			const r = roof.house;
			const head = inside.stair.flights.at(-1)!;
			const stopR = liftFor(city, inside)?.stops.find((s) => s.label === 'R');
			const refused: [string, Vec3][] = [
				['the headhouse floor', { x: (r.x0 + r.x1) / 2, y: roof.y, z: (r.z0 + r.z1) / 2 }],
				['inside its door', { x: mx - ox * 0.4, y: roof.y, z: mz - oz * 0.4 }],
				['the top step', { x: head.to[0], y: head.y1, z: head.to[1] }],
				...(stopR
					? ([['the lift at R', { x: stopR.stand[0], y: stopR.y, z: stopR.stand[1] }]] as [
							string,
							Vec3
						][])
					: [])
			];
			for (const [what, p] of refused) {
				const offer = beaconOffer(carried, site, p, roofs);
				if (offer !== 'roof') bad.push(`${kind}: ${what} offers ${offer}`);
			}
			// One step out of the door, onto the open roof.
			const out = { x: mx + ox * 0.8, y: top, z: mz + oz * 0.8 };
			const offer = beaconOffer(carried, site, out, roofs);
			if (offer !== 'plant') bad.push(`${kind}: a step out offers ${offer}`);
			if (inRoofRoom(rooms, out)) bad.push(`${kind}: a step out is still in the headhouse`);
		}
		expect(bad).toEqual([]);
	});
}
