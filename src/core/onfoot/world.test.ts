import { describe, expect, it } from 'vitest';
import { cityProxies } from '../city/biome';
import { KERB } from '../city/ground';
import { levelsOf, macrossCity, TERRACE_RISE } from '../city/levels';
import { createFootWorld, pickBuilding } from './world';
import { LIFT } from '../city/interior';
import { createPilot, PILOT } from './pilot';
import { upFlight, walkTo, type Waypoint } from './walk';
import { bunkerCity } from '../depot/bunker.checks';

/**
 * The pilot walks the city as a player would (#222): in through a street door,
 * up the stair to the next floor, back down and out, and up a flight of
 * the city's stairs onto a terrace, never through a floor.
 */
// The straight walls: its hand-picked building came from that city (#672 cut it back).
const layout = macrossCity(1, { hull: false });
const proxies = cityProxies(layout);
const world = createFootWorld(layout, proxies);

describe('the city on foot (#222)', () => {
	it('lists the buildings by their part boxes first, as the shells it opens', () => {
		let k = 0;
		const off: string[] = [];
		for (const b of layout.buildings)
			for (const p of b.parts) {
				const box = proxies[k++]!;
				const dx = box.center.x - (p.x0 + p.x1) / 2;
				const dz = box.center.z - (p.z0 + p.z1) / 2;
				if (Math.hypot(dx, dz) > 1e-6) off.push(`box ${k - 1}: off by ${dx}, ${dz}`);
			}
		expect(off).toEqual([]);
	});

	for (const id of [0, 14, 23]) {
		it(`goes in at building ${id}'s door, up its stair a floor, and back out`, () => {
			const inside = world.interior(id);
			const d =
				inside.doors.find((d) => d.street && !d.shop) ?? inside.doors.find((d) => d.street)!;
			const m = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2] as const;
			const street = { x: m[0] + d.out[0] * 4, z: m[1] + d.out[1] * 4 };
			const st = inside.stair;
			// The open stair (#533): along the spine to its foot's landing, up the one flight.
			const up: Waypoint[] = [
				{ x: m[0] - d.out[0] * 1.5, z: m[1] - d.out[1] * 1.5 },
				...upFlight(st.door, st.flights[0]!)
			];
			const start = createPilot({ x: street.x, y: 0, z: street.z }, 0);
			const climbed = walkTo(start, up, world, PILOT);
			expect(climbed.reached).toBe(up.length);
			expect(climbed.pilot.position.y).toBeCloseTo(st.levels[1]!, 3);
			expect(climbed.lowest).toBeGreaterThanOrEqual(-1e-9);

			const down = [...up].reverse().slice(1).concat([street]);
			const back = walkTo(climbed.pilot, down, world, PILOT);
			expect(back.reached).toBe(down.length);
			// Out on the sidewalk, up at the kerb (#592).
			expect(back.pilot.position.y).toBeCloseTo(KERB, 3);
			expect(back.lowest).toBeGreaterThanOrEqual(-1e-9);
		});
	}

	it('is stopped by a building where it has no door', () => {
		const b = layout.buildings[0]!;
		const inside = world.interior(0);
		// Square on to the middle of a wall with no street door in reach.
		const lot = b.lot;
		const z = (lot.z0 + lot.z1) / 2;
		const doorNear = inside.doors.some((d) => Math.abs((d.a[1] + d.b[1]) / 2 - z) < 3);
		if (doorNear) return;
		const start = createPilot({ x: lot.x0 - 5, y: 0, z }, Math.PI / 2);
		const out = walkTo(start, [{ x: lot.x0 + 5, z }], world, PILOT, { seconds: 4 });
		expect(out.pilot.position.x).toBeLessThan(lot.x0);
	});

	it('stops at a roof’s edge: 30 s run at it every way, still on the roof', () => {
		// Seed 7's arrival can set Guardian down on this roof, 37.5 m up: walking
		// off it would strand the pilot, with no way back up to board.
		// Every footbridge #866 laid (#996's `landings` off): the spot is on one dropped since.
		const roofLayout = macrossCity(7, { avenue: false, hull: false, landings: false });
		const roof = createFootWorld(roofLayout, cityProxies(roofLayout));
		const at = { x: 209.75, y: 37.5, z: 21.01 };
		const heights: number[] = [];
		for (const [dx, dz] of [
			[1, 0],
			[-1, 0],
			[0, 1],
			[0, -1],
			[1, 1]
		] as const) {
			const start = createPilot(at, 0);
			const far = { x: at.x + dx * 200, z: at.z + dz * 200 };
			heights.push(walkTo(start, [far], roof, PILOT, { seconds: 30 }).pilot.position.y);
		}
		// Still up there, or in through the door at the bridge's end (#996) onto the floor
		// inside, on the deck's storey line: never down in the street.
		expect(heights.every((y) => Math.abs(y - at.y) < 0.5 || Math.abs(y - (36 + LIFT)) < 0.05)).toBe(
			true
		);
		expect(heights.filter((y) => Math.abs(y - at.y) < 0.5).length).toBeGreaterThanOrEqual(4);
	});

	it('climbs a flight of the city stairs onto its terrace', () => {
		const s = levelsOf(layout).ramps.find((r) => r.kind === 'stairs' && r.y1 === TERRACE_RISE)!;
		const alongX = s.high[0] === 'x';
		const up = s.high[1] === '1' ? 1 : -1;
		const across = alongX ? (s.z0 + s.z1) / 2 : (s.x0 + s.x1) / 2;
		const low = alongX ? (up > 0 ? s.x0 : s.x1) : up > 0 ? s.z0 : s.z1;
		const high = alongX ? (up > 0 ? s.x1 : s.x0) : up > 0 ? s.z1 : s.z0;
		const at = (along: number) => (alongX ? { x: along, z: across } : { x: across, z: along });
		const from = at(low - up * 4);
		const start = createPilot({ ...from, y: 0 } as { x: number; y: number; z: number }, 0);
		const out = walkTo(start, [at(high - up * 1)], world, PILOT, { seconds: 30 });
		expect(out.reached).toBe(1);
		expect(out.pilot.position.y).toBeGreaterThan(s.y1 - s.riser - 1e-6);
	});
});

describe('the building the pilot is at (#1516)', () => {
	it('is found anywhere on its lot, not only over its shell', () => {
		// A depot's bunker room runs under its apron, past its blockhouse: found
		// only by the shell's grid cells, the room was nobody's, and its inside went undrawn.
		const city = bunkerCity(1);
		const world = createFootWorld(city, cityProxies(city));
		const missed: string[] = [];
		city.buildings.forEach((b, id) => {
			const l = b.lot;
			for (let x = l.x0 + 0.25; x < l.x1; x += 4)
				for (let z = l.z0 + 0.25; z < l.z1; z += 4)
					if (!world.at(x, z).includes(id) && !world.interiors.isClosed(id))
						missed.push(`building ${id} at ${x.toFixed(1)}, ${z.toFixed(1)}`);
		});
		expect(missed.slice(0, 5), `${missed.length} spots`).toEqual([]);
	});

	it('picks the building whose door is near among those, else the first, else the door’s', () => {
		expect(pickBuilding([4, 9], 9)).toBe(9);
		expect(pickBuilding([4, 9], 2)).toBe(4);
		expect(pickBuilding([], 2)).toBe(2);
		expect(pickBuilding([], null)).toBe(-1);
	});
});
