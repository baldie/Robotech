import { endDoors, endDoorSolids } from './endDoors';
import { holdDress, holdDressSolids, holdWalls } from './holdDress';
import { describe, expect, it } from 'vitest';
import { rotateVector } from '../math';
import { defaultGrazeTuning } from '../collision/graze';
import { heightAbove } from '../gear/gear';
import { defaultGuardianTuning } from '../guardian/guardian';
import {
	BARRIER,
	carBoxes,
	cityCollider,
	cityProxies,
	citySpawn,
	createCityGraze,
	hullBoxes,
	pilasterHidden
} from './biome';
import { parkedCars } from './dressing';
import { pickBiome, pickCitySeed } from './pick';
import { CITY, cityLayout, pilasters, WINDOW_DEPTH } from './layout';

const city = cityLayout(7);

describe('pickBiome', () => {
	it('is space unless the URL asks for the city', () => {
		expect(pickBiome('')).toBe('space');
		expect(pickBiome('?biome=space')).toBe('space');
		expect(pickBiome('?biome=nonsense')).toBe('space');
		expect(pickBiome('?biome=city')).toBe('city');
		expect(pickBiome('?intro=0&biome=CITY')).toBe('city');
	});
	it('opens in the city to look inside a building (#217): the interior is there, not in space', () => {
		expect(pickBiome('?at=inside')).toBe('city');
		expect(pickBiome('?interior=3')).toBe('city');
		expect(pickBiome('?at=breach')).toBe('space');
		// The chase test start (#392) opens in the city too.
		expect(pickBiome('?at=chase')).toBe('city');
	});
});

describe('pickCitySeed', () => {
	it('takes ?cityseed=, else the fallback', () => {
		expect(pickCitySeed('?cityseed=42', () => 9)).toBe(42);
		expect(pickCitySeed('', () => 9)).toBe(9);
		expect(pickCitySeed('?cityseed=abc', () => 9)).toBe(9);
	});
});

describe('citySpawn', () => {
	it('starts over the boulevard at the far end, high above the roofs, nose on the window wall', () => {
		const pose = citySpawn(city);
		const boulevard = city.streets.find((s) => s.median > 0)!;
		expect(pose.position.z).toBeCloseTo(boulevard.at, 6);
		expect(pose.position.x).toBeLessThan(CITY.x0 + 300);
		expect(pose.position.y).toBeGreaterThan(180);
		expect(pose.position.y).toBeLessThan(CITY.ceiling - CITY.girderDepth - 60);
		const nose = rotateVector(pose.orientation, { x: 0, y: 0, z: 1 });
		expect(nose.x).toBeCloseTo(1, 6);
	});

	it("has a Guardian stood in the street pose's lane (#983)", () => {
		const street = citySpawn(city, '?at=street');
		const pose = citySpawn(city, '?at=guardianstreet');
		expect(pose.stood).toBe('guardian');
		expect(pose.position.x).toBe(street.position.x);
		expect(pose.position.z).toBe(street.position.z);
		expect(pose.position.y).toBeCloseTo(defaultGuardianTuning.footHeight, 6);
		expect(pose.orientation).toEqual(street.orientation);
	});

	it('has a capture pose looking at the highway, above its deck', () => {
		const hw = city.highway!;
		const pose = citySpawn(city, '?at=highway');
		expect(pose.position.y).toBeGreaterThan(hw.y + 10);
		const nose = rotateVector(pose.orientation, { x: 0, y: 0, z: 1 });
		const near = hw.spans.some((s) => {
			const dx = s.x - pose.position.x,
				dz = s.z - pose.position.z;
			const d = Math.hypot(dx, dz);
			return d < 300 && (dx * nose.x + dz * nose.z) / d > 0.9;
		});
		expect(near).toBe(true);
	});

	it('has a capture pose over the roofs, in the open air over the boulevard (#337)', () => {
		const p = citySpawn(city, '?at=roofline').position;
		const boulevard = city.streets.find((s) => s.median > 0)!;
		expect(Math.abs(p.z - boulevard.at)).toBeLessThan(boulevard.width / 2);
		expect(city.buildings.some((b) => b.parts.some((q) => q.y1 > p.y))).toBe(true);
		expect(
			city.buildings.some((b) =>
				b.parts.some((q) => p.x > q.x0 && p.x < q.x1 && p.z > q.z0 && p.z < q.z1 && q.y1 > p.y)
			)
		).toBe(false);
	});

	it('has capture poses facing the hold walls, inside the hold (#359)', () => {
		for (const at of ['wall', 'wallnear']) {
			const p = citySpawn(city, `?at=${at}`).position;
			expect(p.x, at).toBeGreaterThan(CITY.x0);
			expect(p.x, at).toBeLessThan(CITY.x1);
			expect(Math.abs(p.z), at).toBeLessThan(CITY.z1);
		}
	});

	it('has debug poses down in the street and by the window wall', () => {
		const street = citySpawn(city, '?at=street').position;
		expect(street.y).toBeLessThan(25);
		const boulevard = city.streets.find((s) => s.median > 0)!;
		expect(Math.abs(street.z - boulevard.at)).toBeLessThan(boulevard.width / 2 - 4);
		expect(Math.abs(street.z - boulevard.at)).toBeGreaterThan(boulevard.median / 2 + 3);
		// Never right under a signal gantry, which would fill the chase camera's view.
		for (const g of city.gantries) expect(Math.abs(g.x0 - street.x)).toBeGreaterThan(30);
		const window = citySpawn(city, '?at=window').position;
		expect(window.x).toBeGreaterThan(CITY.x1 - CITY.esplanade - 300);
		expect(window.x).toBeLessThan(CITY.x1 - 100);
	});
});

describe('the city collision', () => {
	const proxies = cityProxies(city);
	const graze = createCityGraze(city, defaultGrazeTuning);
	const state = (x: number, y: number, z: number) => ({
		position: { x, y, z },
		orientation: { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 },
		speed: 100
	});

	it('has a box for every building part, the walkways, the highway, the gantries, the pilasters and the hold', () => {
		const parts = city.buildings.reduce((n, b) => n + b.parts.length, 0);
		const hw = city.highway!;
		const gantries = city.gantries.reduce((n, g) => n + 1 + g.posts.length, 0);
		expect(proxies.length).toBe(
			parts +
				city.bridges.length +
				hw.spans.length +
				hw.pylons.length +
				hw.spans.length * 2 +
				gantries +
				// The pilasters but those inside the hull (#672), and the hull's own boxes.
				pilasters().filter((x) => !pilasterHidden(city.hull, 'south', x)).length +
				pilasters().filter((x) => !pilasterHidden(city.hull, 'north', x)).length +
				(city.hull ? hullBoxes(city.hull).length : 0) +
				parkedCars(city).length +
				// The hold's dressing (#670): what stands out of the walls and hangs deep.
				holdDressSolids(holdDress(city)).length +
				// The roads' closed doors in the walls (#863).
				endDoorSolids(holdWalls(), endDoors(city, holdWalls())).length +
				6
		);
	});

	it('boxes every abandoned car, on the street and up on the highway, as tall as it is drawn (#322)', () => {
		const cars = parkedCars(city);
		const boxes = carBoxes(city);
		expect(boxes).toHaveLength(cars.length);
		expect(cars.some((c) => c.y === city.highway!.y)).toBe(true);
		cars.forEach((c, i) => {
			const b = boxes[i]!;
			expect(b.center.x).toBe(c.x);
			expect(b.center.z).toBe(c.z);
			expect(b.center.y - b.half.y).toBeCloseTo(c.y, 6);
			// Taller than a Guardian's step: it walks into one, not over it.
			expect(2 * b.half.y).toBeGreaterThan(defaultGuardianTuning.stepUp);
		});
		// The fighter flying the street at 16 m clears every one.
		const graze = createCityGraze(city, defaultGrazeTuning);
		const street = cars.find((c) => c.y === 0)!;
		const pass = graze(state(street.x - 30, 16, street.z), state(street.x + 30, 16, street.z), 16);
		const near = proxies.some(
			(b) =>
				b.center.y + b.half.y > 8 && Math.hypot(b.center.x - street.x, b.center.z - street.z) < 40
		);
		if (!near) expect(pass.contact).toBeNull();
	});

	it("stops a craft at the highway's pylons and deck, and lets it fly under the deck", () => {
		const hw = city.highway!;
		const p = hw.pylons[2]!;
		const hitPylon = graze(state(p.x - 20, 8, p.z), state(p.x + 2, 8, p.z), 16);
		expect(hitPylon.contact).not.toBeNull();
		const s = hw.spans[3]!;
		const down = graze(state(s.x, hw.y + 20, s.z), state(s.x, hw.y - 1, s.z), 16);
		expect(down.contact).not.toBeNull();
		expect(down.state.position.y).toBeGreaterThan(hw.y);
		// Under the deck at street height, between the pylons: clear.
		const under = graze(state(s.x, 16, s.z - 0.5), state(s.x, 16, s.z + 0.5), 16);
		const nearPylon = hw.pylons.some((q) => Math.hypot(q.x - s.x, q.z - s.z) < 12);
		if (!nearPylon) expect(under.contact).toBeNull();
	});

	it('lets a walker stand on the road at deck height, and still walls the road in at the barriers', () => {
		const hw = city.highway!;
		for (const s of hw.spans) {
			// Standing on the road: the nearest ground under a foot above the deck is the deck.
			expect(heightAbove(proxies, { x: s.x, y: hw.y + 5, z: s.z })).toBeCloseTo(5, 5);
		}
		// Walking in from the side at deck height meets a barrier box.
		const s = hw.spans[3]!;
		const side = (across: number) => ({
			x: s.x + across * Math.cos(s.yaw),
			z: s.z - across * Math.sin(s.yaw)
		});
		const edge = side(hw.width / 2 - 0.1);
		const hit = proxies.some((b) => {
			const lo = b.center.y - b.half.y,
				hi = b.center.y + b.half.y;
			return (
				lo <= hw.y + 0.5 &&
				hi >= hw.y + BARRIER - 0.01 &&
				Math.abs(b.center.x - edge.x) < 2 &&
				Math.abs(b.center.z - edge.z) < 2
			);
		});
		expect(hit).toBe(true);
	});

	it('has a capture pose low over the highway, short of a car left on it and clear of every box (#322)', () => {
		const hw = city.highway!;
		const p = citySpawn(city, '?at=deck').position;
		expect(p.y).toBeCloseTo(hw.y + 9, 6);
		expect(heightAbove(proxies, p)).toBeCloseTo(9, 6);
		const clear = proxies.every((b) => {
			const local = rotateVector(
				{ x: -b.orientation.x, y: -b.orientation.y, z: -b.orientation.z, w: b.orientation.w },
				{ x: p.x - b.center.x, y: p.y - b.center.y, z: p.z - b.center.z }
			);
			const d = Math.hypot(
				Math.max(0, Math.abs(local.x) - b.half.x),
				Math.max(0, Math.abs(local.y) - b.half.y),
				Math.max(0, Math.abs(local.z) - b.half.z)
			);
			return d >= defaultGrazeTuning.radius;
		});
		expect(clear).toBe(true);
	});

	it("stops a craft at a gantry's beam, and a Guardian's sphere passes under it", () => {
		const g = city.gantries[0]!;
		const x = (g.x0 + g.x1) / 2;
		const lane = g.posts[0]! + 10;
		const hit = graze(
			state(x - 20, (g.y0 + g.y1) / 2, lane),
			state(x + 2, (g.y0 + g.y1) / 2, lane),
			16
		);
		expect(hit.contact).not.toBeNull();
		const low = graze(state(x - 20, 16, lane), state(x + 20, 16, lane), 16);
		expect(low.contact).toBeNull();
	});

	it('grazes the pilasters down the long walls', () => {
		const px = pilasters()[1]!;
		const result = graze(state(px - 20, 200, CITY.z0 + 10), state(px + 20, 200, CITY.z0 + 9), 16);
		expect(result.contact).not.toBeNull();
	});

	it("grazes the window wall's frame, not the glass behind it", () => {
		const y = 200;
		const result = graze(
			state(CITY.x1 - WINDOW_DEPTH - 12, y, 0),
			state(CITY.x1 - WINDOW_DEPTH - 2, y, 0),
			16
		);
		expect(result.contact).not.toBeNull();
		expect(result.state.position.x).toBeLessThanOrEqual(
			CITY.x1 - WINDOW_DEPTH - defaultGrazeTuning.radius + 1e-6
		);
	});

	it('reuses one graze per grid cell instead of building one a step', () => {
		const collider = cityCollider(city, defaultGrazeTuning);
		const a = collider.near({ x: 10, y: 100, z: 10 });
		expect(collider.near({ x: 30, y: 300, z: 40 })).toBe(a);
		expect(collider.near({ x: 510, y: 100, z: 10 })).not.toBe(a);
	});

	it('slides a craft off a building it flies into', () => {
		const tall = city.buildings.find((b) => b.parts[0]!.y1 > 40)!.parts[0]!;
		const cz = (tall.z0 + tall.z1) / 2;
		const before = state(tall.x0 - 20, 20, cz);
		const into = state(tall.x0 + 2, 20, cz);
		const result = graze(before, into, 16);
		expect(result.contact).not.toBeNull();
		expect(result.state.position.x).toBeLessThanOrEqual(tall.x0 - defaultGrazeTuning.radius + 1e-6);
	});

	it('lets a craft fly free through the airspace', () => {
		const y = CITY.ceiling - CITY.girderDepth - 100;
		const result = graze(state(0, y, 0), state(3, y, 0), 16);
		expect(result.contact).toBeNull();
	});

	it('keeps the craft under the ceiling and above the street', () => {
		const high = graze(state(0, 400, 0), state(0, CITY.ceiling + 5, 0), 16);
		expect(high.state.position.y).toBeLessThan(CITY.ceiling - CITY.girderDepth);
		const boulevard = city.streets.find((s) => s.median > 0)!;
		const low = graze(state(0, 10, boulevard.at + 14), state(0, -3, boulevard.at + 14), 16);
		expect(low.state.position.y).toBeGreaterThanOrEqual(defaultGrazeTuning.radius - 1e-6);
	});
});

describe('the reference-still poses (#419)', () => {
	it('stand in the open city, out of every building, and look where asked', () => {
		const roofs = citySpawn(city, '');
		for (const at of ['canyon', 'lobby', 'vanish', 'lookup', 'aerial']) {
			const pose = citySpawn(city, `?at=${at}`);
			expect(pose, at).not.toEqual(roofs);
			const p = pose.position;
			expect(p.x).toBeGreaterThan(CITY.x0);
			expect(p.x).toBeLessThan(CITY.x1);
			expect(p.z).toBeGreaterThan(CITY.z0);
			expect(p.z).toBeLessThan(CITY.z1);
			const inside = city.buildings.some(
				(b) =>
					p.x > b.lot.x0 &&
					p.x < b.lot.x1 &&
					p.z > b.lot.z0 &&
					p.z < b.lot.z1 &&
					p.y < b.parts.at(-1)!.y1
			);
			expect(inside, at).toBe(false);
		}
		// Nose up from the street, nose down over the roofs.
		const nose = (at: string) =>
			rotateVector(citySpawn(city, `?at=${at}`).orientation, { x: 0, y: 0, z: 1 });
		expect(nose('lookup').y).toBeGreaterThan(0.4);
		expect(nose('aerial').y).toBeLessThan(-0.3);
	});
});
