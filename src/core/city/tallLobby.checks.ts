// Every high-rise gets the double-height ground floor (#1095), shared by
// tallLobby.test.ts (a seeded sample) and tallLobby.sweep.test.ts (every
// high-rise of several cities, #472).
import { expect, it } from 'vitest';
import { interiorFor, STOREY } from './interior';
import type { CityLayout } from './layout';
import { liftFor } from './lifts';
import {
	canHaveTallLobby,
	hasTallLobby,
	isHighRise,
	TALL_LOBBY,
	whyNoTallLobby
} from './tallLobby';

/** What may keep a high-rise from a tall lobby: only the structure, never its width or a draw. */
const STRUCTURAL = new Set(['depot', 'no ground part', 'ground part under two storeys']);

export interface TallLobbyCase {
	readonly city: CityLayout;
	/** The buildings whose insides to walk: a sample in the fast test, every high-rise in the sweep. */
	readonly inside: readonly number[];
}

export function tallLobbyChecks({ city, inside }: TallLobbyCase): void {
	it('gives every high-rise that can hold one a tall lobby; any without one, for its structure only', () => {
		let high = 0;
		for (const [id, b] of city.buildings.entries()) {
			if (!isHighRise(b)) continue;
			high++;
			if (canHaveTallLobby(b)) expect(hasTallLobby(b), `building ${id}`).toBe(true);
			else
				expect(STRUCTURAL.has(whyNoTallLobby(b)!), `building ${id}: ${whyNoTallLobby(b)}`).toBe(
					true
				);
		}
		expect(high).toBeGreaterThan(0);
	});

	it('keeps a low or narrow mid-rise without one', () => {
		for (const [id, b] of city.buildings.entries()) {
			if (isHighRise(b) || !hasTallLobby(b)) continue;
			const g = b.parts[0]!;
			expect(Math.min(g.x1 - g.x0, g.z1 - g.z0), `building ${id}`).toBeGreaterThanOrEqual(
				TALL_LOBBY.minWidth
			);
		}
	});

	it('climbs from the lobby to storey 3 by stair and lift, with no floor left half there', () => {
		let seen = 0;
		for (const id of inside) {
			const b = city.buildings[id]!;
			if (!hasTallLobby(b)) continue;
			seen++;
			const where = `building ${id}`;
			const it = interiorFor(city, id);
			const [lobby, next] = it.floors;
			// The lobby is two storeys tall and nothing stands where storey 2 would.
			expect(lobby!.level, where).toBe(0);
			expect(lobby!.ceiling - lobby!.y, where).toBeGreaterThan(2 * STOREY - 1);
			expect(
				it.floors.some((f) => f.level === 1),
				where
			).toBe(false);
			if (!next) continue;
			expect(next.level, where).toBe(2);
			// The stair goes on from the street to the floor over the lobby, turning on a landing between.
			const { stair } = it;
			expect(stair.levels, where).toContain(next.y);
			expect(stair.landings.length, where).toBeGreaterThan(0);
			for (const l of stair.landings) {
				expect(l.y, where).toBeGreaterThan(lobby!.y);
				expect(l.y, where).toBeLessThan(next.y);
			}
			const tops = new Set(stair.flights.map((f) => f.y1));
			expect(tops.has(next.y), `${where}: a flight reaches storey 3`).toBe(true);
			// Every flight lands on a floor or a landing: none climbs to a floor left out.
			const stands = new Set([...it.floors.map((f) => f.y), ...stair.landings.map((l) => l.y)]);
			const roofs = stair.holes.map((h) => h.y);
			for (const f of stair.flights)
				expect(stands.has(f.y1) || roofs.includes(f.y1), `${where}: a flight to ${f.y1}`).toBe(
					true
				);
			// The lift stops at the street, then at the floor over the lobby: no stop in mid-air.
			const lift = liftFor(city, it);
			if (lift) {
				expect(lift.stops[0]!.y, where).toBe(lobby!.y);
				expect(lift.stops[1]!.y, where).toBe(next.y);
				for (const s of lift.stops)
					if (s.label !== 'R') expect(stands.has(s.y), `${where}: a stop at ${s.y}`).toBe(true);
			}
		}
		expect(seen).toBeGreaterThan(0);
	});
}
