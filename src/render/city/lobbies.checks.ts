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
import { LIFT_BUTTON_TRIANGLES } from './liftButtonsView';
import { cityLine, FX_BUDGET, HEAVIEST_CITY, LINE } from '../../core/city/fxBudget';
import { worstTriangles } from '../../core/city/glass';
import { buildInterior } from './interior';
import { CASSETTE_TRIANGLES } from './cassetteView';
import { DEPOT_TRIANGLES } from './depotView';

/**
 * The shutters' triangles (#420) and the lift's doors and floor indicators
 * (#465, #571) and its buttons on the car's wall (#577), drawn with the
 * lobbies and taken out of their cap.
 */
const shutterTriangles = (lowPower: boolean) =>
	(lowPower ? SHUTTERS.maxLowPower : SHUTTERS.max) * SHUTTERS.triangles +
	LIFTS.slots * LIFTS.trianglesPerSlot +
	LIFT_BUTTON_TRIANGLES +
	// Minmei's cassette (#450, standard since #623): the tape, stereo and signs, near.
	CASSETTE_TRIANGLES +
	// The depots' doors, racks and roof marks and the carried toolkit (#446), with Repair on.
	DEPOT_TRIANGLES;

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
	// The heaviest city (render/city/build.checks), the broken glass at its cap
	// (core/city/glass) and the effects' slice (core/city/fxBudget, #519): all at once.
	it('fit under the desktop line with the glass and the effects at their caps, on the heaviest city', () => {
		const desktop = worstLobbies(29, false, stride);
		expect(desktop.lobbies).toBeLessThanOrEqual(LOBBIES.max);
		// The shutters (#420) come out of the same cap: lobbies and shutters together under it.
		const shutters = shutterTriangles(false);
		expect(desktop.triangles + shutters).toBeLessThanOrEqual(LOBBIES.triangles.desktop);
		const rest = HEAVIEST_CITY.desktop + worstTriangles(false) + FX_BUDGET.desktop;
		expect(rest + desktop.triangles + shutters).toBeLessThan(LINE.desktop);
		// The cap's own room: the line less the city, the glass and the effects.
		expect(cityLine(false).total).toBeLessThan(LINE.desktop);
		console.info(
			`lobbies, desktop: ${desktop.triangles} (${desktop.lobbies}) + shutters ${shutters}`
		);
	}, 120_000);

	it('fit under the low-power line with the glass and the effects at their caps, on the heaviest city', () => {
		const low = worstLobbies(11, true, stride);
		expect(low.lobbies).toBeLessThanOrEqual(LOBBIES.maxLowPower);
		const shutters = shutterTriangles(true);
		expect(low.triangles + shutters).toBeLessThanOrEqual(LOBBIES.triangles.lowPower);
		const rest = HEAVIEST_CITY.lowPower + worstTriangles(true) + FX_BUDGET.lowPower;
		expect(rest + low.triangles + shutters).toBeLessThan(LINE.lowPower);
		expect(cityLine(true).total).toBeLessThan(LINE.lowPower);
		console.info(`lobbies, low power: ${low.triangles} (${low.lobbies}) + shutters ${shutters}`);
	}, 120_000);
}
