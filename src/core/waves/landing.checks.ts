/**
 * Where a wave touches down (#1033): every spot `pickLanding` gives, with the
 * landable rule on, is clear street (`landingGround`): no car, planter, tram
 * beam, footbridge, deck or roof in its footprint or over its way down.
 * Shared by landing.test.ts (a seeded sample) and landing.sweep.test.ts
 * (every city seed, many runs).
 */
import { raidHall, wallBreach } from '../arrival/wall';
import { CITY, cityLayout } from '../city/layout';
import { roamWorld } from '../guide/roam';
import { cityWorld } from '../world/city';
import { landingGround, pickHole, pickLanding, RAID } from './raid';
import { WAVES } from './waves';

/** Every spot that is no place to land, in city `city` over runs `runs`: none, to pass. */
export function unlandable(city: number, runs: readonly number[]): string[] {
	const layout = cityLayout(city);
	const doors = wallBreach(layout);
	const world = roamWorld(layout, cityWorld(layout));
	const occ = world.occluders;
	const top = WAVES.settle + RAID.headroom;
	const landable = (x: number, z: number) => landingGround(occ, x, z, top) !== null;
	const players = [
		{ x: (CITY.x0 + CITY.x1) / 2, y: 40, z: (CITY.z0 + CITY.z1) / 2 },
		{ x: CITY.x1 - 200, y: 40, z: CITY.z0 + 300 }
	];
	const bad: string[] = [];
	for (const seed of runs)
		for (const [wave, count] of [
			[1, WAVES.lineup[1]!.length],
			[2, WAVES.lineup[2]!.length]
		] as const) {
			const hole = pickHole(raidHall(layout), doors, [], seed, wave);
			for (const player of players) {
				const spots = pickLanding(
					world,
					hole.hole,
					player,
					[],
					seed,
					wave,
					count,
					WAVES.settle,
					RAID,
					landable
				);
				spots.forEach((p, k) => {
					if (!landable(p.x, p.z))
						bad.push(`city ${city} run ${seed} wave ${wave} foe ${k} at ${p.x | 0},${p.z | 0}`);
				});
				if (new Set(spots.map((p) => `${p.x},${p.z}`)).size !== spots.length)
					bad.push(`city ${city} run ${seed} wave ${wave}: two foes on one spot`);
			}
		}
	return bad;
}
