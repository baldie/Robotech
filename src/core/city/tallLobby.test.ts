// Double-height ground floors (#633). David, 2026-12-10: "for some building
// interiors, the first floor could be 2 stories tall inside." The city
// chooses them from its seed, and the inside, the facade, the breaking glass
// and the lift all agree on which.
import { describe, expect, it } from 'vitest';
import { facadeGlass, windowRects } from './facade';
import { interiorFor, SLAB, STOREY } from './interior';
import { type Archetype, CITY, cityLayout } from './layout';
import { macrossCity } from './levels';
import { liftFor } from './lifts';
import { Panes } from './glass';
import {
	canHaveTallLobby,
	hasTallLobby,
	STOREY_HEIGHT,
	TALL_LOBBY,
	isHighRise,
	tallLobbyChance,
	withoutTallLobbies,
	withTallLobbies
} from './tallLobby';
import { tallLobbyChecks } from './tallLobby.checks';

const city = macrossCity(1);
const tall = city.buildings.map((b, id) => ({ b, id })).filter(({ b }) => hasTallLobby(b));
const short = city.buildings.map((b, id) => ({ b, id })).filter(({ b }) => !hasTallLobby(b));

describe('which buildings have a double-height ground floor (#633)', () => {
	it('is the city storey', () => {
		expect(STOREY_HEIGHT).toBe(CITY.floor);
	});

	it('is chosen from the city seed: the same city every visit, another on another seed', () => {
		const ids = (seed: number) =>
			cityLayout(seed)
				.buildings.map((b, id) => (b.tallLobby ? id : -1))
				.filter((id) => id >= 0);
		expect(ids(1)).toEqual(ids(1));
		expect(ids(1)).not.toEqual(ids(2));
		// Choosing them twice changes nothing.
		expect(withTallLobbies(city)).toEqual(city);
	});

	it('gives every high-rise one (#1095), and some mid-rises', () => {
		for (const seed of [1, 2, 3]) {
			const l = macrossCity(seed);
			const high = l.buildings.filter(isHighRise);
			expect(high.length, `city ${seed}`).toBeGreaterThan(100);
			expect(high.every(hasTallLobby), `city ${seed}`).toBe(true);
			const mid = l.buildings.filter((b) => !isHighRise(b) && canHaveTallLobby(b));
			const share = mid.filter(hasTallLobby).length / mid.length;
			expect(share, `city ${seed}`).toBeGreaterThan(0.1);
			expect(share, `city ${seed}`).toBeLessThan(0.5);
		}
	});

	it('gives a slender high-rise one too, never a narrow mid-rise (#1095)', () => {
		const slender = city.buildings.find((b) => {
			const g = b.parts[0]!;
			return isHighRise(b) && Math.min(g.x1 - g.x0, g.z1 - g.z0) < TALL_LOBBY.minWidth;
		});
		expect(slender && hasTallLobby(slender)).toBe(true);
		const g = slender!.parts[0]!;
		// The same ground, four storeys tall: a mid-rise, too narrow for one.
		const mid = { ...slender!, parts: [{ ...g, y1: g.y0 + 4 * STOREY_HEIGHT }] };
		expect(isHighRise(mid)).toBe(false);
		expect(canHaveTallLobby(mid)).toBe(false);
	});

	it('never gives a low building one; among mid-rises likelier in a lobby or podium than a wedge', () => {
		for (const { b } of tall) expect(canHaveTallLobby(b)).toBe(true);
		// A mid-rise's odds by archetype (too few mid-rise podiums in a city to count them).
		const block = city.buildings.find((b) => !isHighRise(b) && canHaveTallLobby(b))!;
		const chance = (archetype: Archetype) => tallLobbyChance({ ...block, archetype });
		expect(chance('lobby')).toBeGreaterThan(chance('wedge'));
		expect(chance('podium')).toBeGreaterThan(chance('wedge'));
		expect(chance('lobby')).toBeLessThan(1);
		// A high-rise's are 1 whatever its archetype.
		const tower = city.buildings.find((b) => isHighRise(b) && canHaveTallLobby(b))!;
		expect(tallLobbyChance({ ...tower, archetype: 'wedge' })).toBe(1);
	});

	it('counts a wedge to its eaves, not its ridge: a stair would climb to a floor left out (#664)', () => {
		// A 16 m wedge dropping 6.4 m is two storeys inside: no lobby to spend one on.
		const wedge = {
			...city.buildings.find((b) => b.archetype === 'wedge')!,
			parts: [
				{
					...city.buildings.find((b) => b.archetype === 'wedge')!.parts[0]!,
					x0: 0,
					x1: 40,
					z0: 0,
					z1: 40,
					y0: 0,
					y1: 16,
					shape: 'wedge' as const,
					slope: { side: 'x1' as const, drop: 6.4 }
				}
			]
		};
		expect(canHaveTallLobby(wedge)).toBe(false);
	});

	it('is gone with the kill switch, and never on a depot', () => {
		expect(withoutTallLobbies(city).buildings.some(hasTallLobby)).toBe(false);
		expect(hasTallLobby({ ...tall[0]!.b, depot: true })).toBe(false);
	});
});

describe('every high-rise has one, a sample of city 1 (#1095)', () => {
	tallLobbyChecks({
		city,
		inside: tall
			.filter(({ b }) => isHighRise(b))
			.filter((_, i) => i % 25 === 0)
			.map(({ id }) => id)
	});
});

describe('a double-height ground floor, inside and out (#633)', () => {
	const sample = tall.filter((_, i) => i % 6 === 0);

	it('opens the lobby two storeys up, the floor between left out', () => {
		expect(sample.length).toBeGreaterThan(10);
		for (const { id } of sample) {
			const inside = interiorFor(city, id);
			const [ground, next] = inside.floors;
			expect(ground!.ceiling - ground!.y, `building ${id}`).toBeGreaterThan(2 * STOREY - 1);
			expect(inside.floors.some((f) => f.level === 1)).toBe(false);
			if (next) expect(next.level).toBe(2);
			// The stair turns on a landing where the missing floor would be.
			if (next) expect(inside.stair.landings.length).toBeGreaterThan(0);
		}
		for (const { id } of short.filter((_, i) => i % 20 === 0)) {
			const ground = interiorFor(city, id).floors[0]!;
			expect(ground.ceiling - ground.y, `building ${id}`).toBeLessThan(STOREY);
		}
	});

	it('numbers the lift from the street up, one a floor it stops at', () => {
		let seen = 0;
		for (const { id } of tall) {
			const inside = interiorFor(city, id);
			const lift = liftFor(city, inside);
			if (!lift) continue;
			const numbers = lift.stops.filter((s) => s.label !== 'R').map((s) => s.label);
			expect(numbers).toEqual(numbers.map((_, k) => String(k + 1)));
			if (++seen >= 6) break;
		}
		expect(seen).toBeGreaterThan(0);
	});

	it('glazes the two storeys as one tall pane a bay, where the facade is not shopfronts', () => {
		// One stretch of wall, street to the third storey: one pane a bay, nothing between the storeys.
		const panes = windowRects('grid', false, 0, 9, 0, 12, 40, true);
		const low = panes.filter((p) => p.y0 < 2 * STOREY);
		expect(low).toHaveLength(2);
		for (const p of low) expect(p.y1 - p.y0).toBeGreaterThan(6);
		expect(panes.filter((p) => p.y0 >= 2 * STOREY).length).toBe(2);
		// Without it, the storey over the street has its own windows and the street storey none.
		const plain = windowRects('grid', false, 0, 9, 0, 12, 40);
		expect(plain.every((p) => p.y0 >= 4)).toBe(true);
		// The shader's table and the panes agree.
		for (const p of low) {
			expect(facadeGlass('grid', false, (p.u0 + p.u1) / 2, (p.y0 + p.y1) / 2, 40, true)).toBe(true);
			expect(facadeGlass('grid', false, (p.u0 + p.u1) / 2, (p.y0 + p.y1) / 2, 40)).toBe(false);
		}
		// A shop part keeps its shopfronts.
		expect(windowRects('grid', true, 0, 12, 0, 8, 40, true)).toEqual(
			windowRects('grid', true, 0, 12, 0, 8, 40)
		);
	});

	it('cuts the tall panes through the lobby wall, as the city paints them', () => {
		const { id, b } = tall.find(({ b }) => !b.parts[0]!.shops && b.parts[0]!.facade !== 'curtain')!;
		const ground = interiorFor(city, id).floors[0]!;
		const tallest = Math.max(...ground.perimeter.flatMap((w) => w.glass.map((g) => g.y1 - g.y0)));
		expect(tallest, `building ${id} (${b.parts[0]!.facade})`).toBeGreaterThan(STOREY);
		// The ceiling stands a slab under the next floor.
		expect(ground.ceiling).toBeCloseTo(2 * STOREY + 0.05 - SLAB, 6);
	});

	it('breaks the tall panes the city paints', () => {
		const { id } = tall.find(({ b }) => !b.parts[0]!.shops)!;
		const panes = new Panes(city).ofBuilding(id);
		expect(panes.some((p) => p.height > STOREY)).toBe(true);
		// None on a building without one: its tallest pane is a storey's window.
		const other = short.find(({ b }) => !b.parts[0]!.shops && b.parts[0]!.facade === 'grid')!;
		expect(new Panes(city).ofBuilding(other.id).every((p) => p.height < STOREY)).toBe(true);
	});
});
