// What the lobbies round the pilot cost on the heaviest cities (#410), shared
// by two test files (#472): lobbies.test.ts stands the pilot at every eighth
// street door, in ci:fast; lobbies.sweep.test.ts at every one, in `npm test`,
// `npm run ci` and CI's `ci` job.
//
// Not a test file itself: it only registers tests when one of those calls it.
import { expect, it } from 'vitest';
import { streetDoorsOf, interiorFor, type StreetDoor } from '../../core/city/interior';
import { macrossCity } from '../../core/city/levels';
import {
	distanceToDoor,
	LOBBIES,
	fitLobbies,
	pickLobbies,
	type NearDoor
} from '../../core/city/stream';
import { SHUTTERS } from '../../core/city/shutters';
import { LIFTS } from '../../core/city/lifts';
import { buildInterior } from './interior';
import { CASSETTE_TRIANGLES } from './cassetteView';

/**
 * The shutters' triangles (#420) and the lift's doors, car and lamp (#465),
 * drawn with the lobbies and taken out of their cap.
 */
const shutterTriangles = (lowPower: boolean) =>
	(lowPower ? SHUTTERS.maxLowPower : SHUTTERS.max) * SHUTTERS.triangles +
	LIFTS.slots * LIFTS.trianglesPerSlot +
	// Minmei's cassette (#450), with its toggle on: the tape, stereo and signs, near.
	CASSETTE_TRIANGLES;

/**
 * What the lobbies round the pilot (#410) cost, on the heaviest cities of
 * build.test.ts (29 on a desktop, 11 on low power): the pilot stood at every
 * street door in the city (or every `stride`th), every lobby the hysteresis could
 * keep drawn at once.
 */
function worstLobbies(seed: number, lowPower: boolean, stride: number) {
	const layout = macrossCity(seed);
	const doors: { id: number; door: StreetDoor }[] = [];
	layout.buildings.forEach((_, id) => {
		for (const door of streetDoorsOf(layout, id)) if (door.street) doors.push({ id, door });
	});
	const stream = {
		doorsNear(x: number, z: number, reach: number): NearDoor[] {
			return doors
				.map(({ id, door }) => ({ id, door, d: distanceToDoor(door, x, z) }))
				.filter((n) => n.d <= reach)
				.sort((p, q) => p.d - q.d);
		}
	};
	const cost = new Map<number, number>();
	const lobby = (id: number) => {
		let n = cost.get(id);
		if (n === undefined) {
			const g = buildInterior(interiorFor(layout, id), layout.buildings[id]!, {
				leaves: false,
				floors: [0],
				lite: true
			});
			cost.set(id, (n = g.solid.triangleCount + g.glass.triangleCount));
		}
		return n;
	};
	const every = layout.buildings.map((_, id) => id);
	let worst = { triangles: 0, lobbies: 0 };
	for (const { id, door } of doors.filter((_, n) => n % stride === 0)) {
		const x = (door.a[0] + door.b[0]) / 2 + door.out[0] * 2;
		const z = (door.a[1] + door.b[1]) / 2 + door.out[1] * 2;
		// `before` every building: what the hysteresis could hold, the most there can be.
		const near = pickLobbies(stream, x, door.y0, z, id, every, lowPower);
		const cap =
			(lowPower ? LOBBIES.triangles.lowPower : LOBBIES.triangles.desktop) -
			shutterTriangles(lowPower);
		const ids = fitLobbies(near, lobby, cap);
		const triangles = ids.reduce((n, i) => n + lobby(i), 0);
		if (triangles > worst.triangles) worst = { triangles, lobbies: ids.length };
	}
	return worst;
}

/** Registers the budget tests, the pilot at every `stride`th street door. */
export function lobbyBudgets(stride: number) {
	// render/city/build.test: the heaviest of seeds 0-39 is 436,079 (desktop) and 231,343 (low power);
	// core/city/glass.test: the broken glass at its cap is 11,912 and 5,256. All three at once.
	it('fit under the desktop line with the broken glass at its cap, on the heaviest city', () => {
		const desktop = worstLobbies(29, false, stride);
		expect(desktop.lobbies).toBeLessThanOrEqual(LOBBIES.max);
		// The shutters (#420) come out of the same cap: lobbies and shutters together under it.
		const shutters = shutterTriangles(false);
		expect(desktop.triangles + shutters).toBeLessThanOrEqual(LOBBIES.triangles.desktop);
		expect(436_079 + 11_912 + desktop.triangles + shutters).toBeLessThan(450_000);
		// The cap's own room: 450,000 less the city and the glass.
		expect(436_079 + 11_912 + LOBBIES.triangles.desktop).toBeLessThan(450_000);
		console.info(
			`lobbies, desktop: ${desktop.triangles} (${desktop.lobbies}) + shutters ${shutters}`
		);
	}, 120_000);

	it('fit under the low-power line with the broken glass at its cap, on the heaviest city', () => {
		const low = worstLobbies(11, true, stride);
		expect(low.lobbies).toBeLessThanOrEqual(LOBBIES.maxLowPower);
		const shutters = shutterTriangles(true);
		expect(low.triangles + shutters).toBeLessThanOrEqual(LOBBIES.triangles.lowPower);
		expect(231_343 + 5_256 + low.triangles + shutters).toBeLessThan(300_000);
		expect(231_343 + 5_256 + LOBBIES.triangles.lowPower).toBeLessThan(300_000);
		console.info(`lobbies, low power: ${low.triangles} (${low.lobbies}) + shutters ${shutters}`);
	}, 120_000);
}
