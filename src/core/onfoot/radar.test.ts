import { describe, expect, it } from 'vitest';
import { interiorFor } from '../city/interior';
import { cityLayout } from '../city/layout';
import type { Pickup } from '../city/protoculture';
import { pickupFloors, pickupGuess } from '../city/protoculture';
import { craftInterval, createRadar as create, pingAt, RADAR, type RadarFrame } from './radar';

const city = cityLayout(1);
const lotHolds = (id: number, x: number, z: number, m: number) => {
	const l = city.buildings[id]!.lot;
	return x >= l.x0 - m && x <= l.x1 + m && z >= l.z0 - m && z <= l.z1 + m;
};
const world = {
	layout: city,
	at: (x: number, z: number, m: number) =>
		city.buildings.flatMap((_, i) => (lotHolds(i, x, z, m) ? [i] : []))
};
const guess = (id: number) => pickupGuess(city, id);
const createRadar = (
	p: Parameters<typeof create>[0],
	w: Parameters<typeof create>[1],
	g: Parameters<typeof create>[2] = guess
) => create(p, w, g);
const center = (id: number) => {
	const l = city.buildings[id]!.lot;
	return { x: (l.x0 + l.x1) / 2, z: (l.z0 + l.z1) / 2 };
};

/** A building with protoculture, by the roll, and where its pickups are placed for the test. */
const hiding = city.buildings.findIndex(
	(_, i) => pickupFloors(city, interiorFor(city, i)).length > 0
);
const c = center(hiding);
const pickup = (floor: number, dx: number, dz: number, y = 0): Pickup => ({
	id: `${hiding}.${floor}`,
	kind: 'crystal',
	building: hiding,
	floor,
	x: c.x + dx,
	y,
	z: c.z + dz
});

/** A protoculture whose `hiding` building is placed with `list`, the rest unplaced (or empty). */
function placed(list: Pickup[], collected = new Set<string>(), others: Pickup[] | null = null) {
	return { known: (id: number) => (id === hiding ? list : others), collected };
}

/** Steps the scope for `ms` in frames of `dt`, returning every frame. */
function run(
	radar: ReturnType<typeof create>,
	at: { x: number; y: number; z: number },
	yaw: number,
	ms: number,
	dt = 16
): RadarFrame[] {
	const out: RadarFrame[] = [];
	for (let t = 0; t < ms; t += dt) out.push(radar.foot(at, yaw, dt));
	return out;
}
const mine = (f: RadarFrame) => f.contacts.filter((k) => !k.id.endsWith('.guess'));

describe('the on-foot scope (#415)', () => {
	it('is heading-up: a pickup straight ahead is up the scope, whichever way the pilot faces', () => {
		const p = pickup(0, 0, 20);
		const radar = createRadar(placed([p]), world);
		const north = mine(radar.foot({ x: c.x, y: 0, z: c.z }, 0, 16))[0]!;
		expect(north.ahead).toBeCloseTo(20 / RADAR.range);
		expect(north.right).toBeCloseTo(0);
		// Facing +x, the pickup at +z is on the left.
		const east = mine(radar.foot({ x: c.x, y: 0, z: c.z }, Math.PI / 2, 16))[0]!;
		expect(east.ahead).toBeCloseTo(0);
		expect(east.right).toBeCloseTo(-20 / RADAR.range);
	});

	it('shows a pickup a storey over as an up chevron, one under as a down chevron, the same floor as neither', () => {
		const radar = createRadar(
			placed([pickup(0, 5, 0, 0), pickup(1, -5, 0, 3.2), pickup(2, 0, 5, -3.2)]),
			world
		);
		const levels = Object.fromEntries(
			mine(radar.foot({ x: c.x, y: 0.2, z: c.z }, 0, 16)).map((k) => [k.id, k.level])
		);
		expect(levels).toEqual({
			[`${hiding}.0`]: 0,
			[`${hiding}.1`]: 1,
			[`${hiding}.2`]: -1
		});
	});

	it('pings each pickup in range once a period, the nearer first, and blips with each', () => {
		const near = pickup(0, 0, 8);
		const far = pickup(1, 0, 32);
		const radar = createRadar(placed([near, far]), world);
		const frames = run(radar, { x: c.x, y: 0, z: c.z }, 0, RADAR.period * 3);
		const litAt = (id: string) =>
			frames.flatMap((f, i) => (mine(f).find((k) => k.id === id)?.lit === 1 ? [i] : []));
		const a = litAt(near.id),
			b = litAt(far.id);
		expect(a).toHaveLength(3);
		expect(b).toHaveLength(3);
		expect(a[0]!).toBeLessThan(b[0]!);
		// Two pickups, three periods: six blips at most, from these two (a guessed neighbour may add its own).
		const blips = frames.flatMap((f, i) => (f.blip ? [i] : []));
		for (const i of [...a, ...b]) expect(blips).toContain(i);
	});

	it('fades a contact between pings, and never faster than the ping', () => {
		const radar = createRadar(placed([pickup(0, 0, 10)]), world);
		const frames = run(radar, { x: c.x, y: 0, z: c.z }, 0, RADAR.period);
		const lit = frames.map((f) => mine(f)[0]!.lit);
		const top = lit.indexOf(1);
		expect(top).toBeGreaterThanOrEqual(0);
		expect(lit[top + 30]!).toBeLessThan(1);
		expect(lit[top + 30]!).toBeGreaterThan(0);
	});

	it('puts a pickup past the range on the edge as a pip that never pings', () => {
		const radar = createRadar(placed([pickup(0, 0, RADAR.range + 30)]), world);
		const frames = run(radar, { x: c.x, y: 0, z: c.z }, 0, RADAR.period * 2);
		const k = mine(frames.at(-1)!)[0]!;
		expect(k.rim).toBe(true);
		expect(Math.hypot(k.right, k.ahead)).toBeCloseTo(1);
		expect(frames.some((f) => mine(f)[0]!.lit > 0)).toBe(false);
	});

	it('forgets a pickup once it is collected', () => {
		const p = pickup(0, 0, 10);
		const collected = new Set<string>();
		const radar = createRadar(placed([p], collected), world);
		expect(mine(radar.foot({ x: c.x, y: 0, z: c.z }, 0, 16))).toHaveLength(1);
		collected.add(p.id);
		expect(mine(radar.foot({ x: c.x, y: 0, z: c.z }, 0, 16))).toHaveLength(0);
	});

	it('guesses the buildings it has not placed, one a frame, nearest first, from the roll alone', () => {
		let built = 0;
		const radar = createRadar({ known: () => null, collected: new Set() }, world, (id) => {
			built++;
			return guess(id);
		});
		radar.foot({ x: c.x, y: 0, z: c.z }, 0, 16);
		expect(radar.guessed).toBe(1);
		expect(built).toBe(1);
		const frames = run(radar, { x: c.x, y: 0, z: c.z }, 0, 16 * 40);
		expect(radar.guessed).toBeGreaterThan(1);
		// The building the pilot stands on is guessed first: one contact, on its lot's middle.
		const own = frames.at(-1)!.contacts.find((k) => k.id === `${hiding}.guess`)!;
		expect(Math.hypot(own.right, own.ahead)).toBeCloseTo(0);
	});
});

describe('the ping', () => {
	it('reaches a contact by distance: the nearer first', () => {
		expect(pingAt(0, 0)).toBe(0);
		expect(pingAt(0, 1)).toBeCloseTo(RADAR.travel / RADAR.period);
		expect(pingAt(0.3, 0)).toBeLessThan(pingAt(0, 0.6));
	});
});

describe('the Veritech blip (#415)', () => {
	it('quickens as the hiding building nears', () => {
		expect(craftInterval(RADAR.craftRange)).toBe(RADAR.craftSlow);
		expect(craftInterval(0)).toBe(RADAR.craftFast);
		expect(craftInterval(10)).toBeLessThan(craftInterval(40));
	});

	it('blips at once on coming near, then on the interval, and not at all far off', () => {
		const radar = createRadar(placed([pickup(0, 0, 0, 0)], new Set(), []), world);
		const lot = city.buildings[hiding]!.lot;
		const at = { x: lot.x1 + 20, y: 0, z: c.z };
		const blips: number[] = [];
		for (let t = 0; t < 6000; t += 16) if (radar.craft(at, 16)) blips.push(t);
		expect(blips[0]).toBe(0);
		const gap = blips[1]! - blips[0]!;
		expect(gap).toBeGreaterThanOrEqual(craftInterval(20) - 16);
		expect(gap).toBeLessThanOrEqual(craftInterval(20) + 32);

		const close = createRadar(placed([pickup(0, 0, 0, 0)], new Set(), []), world);
		const near: number[] = [];
		for (let t = 0; t < 6000; t += 16)
			if (close.craft({ x: lot.x1 + 2, y: 0, z: c.z }, 16)) near.push(t);
		expect(near.length).toBeGreaterThan(blips.length);

		const none = createRadar({ known: () => [], collected: new Set() }, world);
		expect(none.craft({ x: c.x, y: 500, z: c.z }, 16)).toBe(false);
	});
});

describe('every pickup on the scope (#556)', () => {
	const nothing = { known: () => [] as Pickup[], collected: new Set<string>() };
	const at = { x: c.x, y: 0, z: c.z };
	const fuel = { id: 'supply.0', kind: 'fuel' as const, x: c.x, y: 0, z: c.z + 20 };
	const kit = { id: 'rack.3', kind: 'toolkit' as const, x: c.x + 90, y: 0, z: c.z };

	it('marks the supplies and the toolkits by kind, the near on the scope, the far on its edge', () => {
		const radar = create(
			nothing,
			world,
			guess,
			() => [],
			() => [fuel, kit]
		);
		const f = radar.foot(at, 0, 16);
		const byId = new Map(f.contacts.map((k) => [k.id, k]));
		expect(byId.get('supply.0')).toMatchObject({ kind: 'fuel', rim: false, level: 0 });
		expect(byId.get('supply.0')!.ahead).toBeCloseTo(20 / RADAR.range);
		expect(byId.get('rack.3')).toMatchObject({ kind: 'toolkit', rim: true });
	});

	it('lights them with the ping, but only protoculture and the tape blip', () => {
		const radar = create(
			nothing,
			world,
			guess,
			() => [],
			() => [fuel]
		);
		const frames = run(radar, at, 0, 3 * RADAR.period);
		expect(frames.some((f) => f.blip)).toBe(false);
		expect(Math.max(...frames.map((f) => f.contacts[0]?.lit ?? 0))).toBe(1);

		const tape = { ...fuel, id: 'cassette.tape', building: hiding, kind: 'cassette' as const };
		const withTape = create(nothing, world, guess, () => [{ ...tape, guess: false }]);
		expect(run(withTape, at, 0, RADAR.period).some((f) => f.blip)).toBe(true);
	});

	it('is protoculture by default, and gone once taken', () => {
		const radar = createRadar(placed([pickup(0, 0, 10)]), world);
		expect(radar.foot(at, 0, 16).contacts.find((k) => k.id === `${hiding}.0`)?.kind).toBe(
			'protoculture'
		);
		let list = [fuel];
		const taking = create(
			nothing,
			world,
			guess,
			() => [],
			() => list
		);
		expect(taking.foot(at, 0, 16).contacts).toHaveLength(1);
		list = [];
		expect(taking.foot(at, 0, 16).contacts).toHaveLength(0);
	});

	it('never sounds them from the Veritech', () => {
		const radar = create(
			nothing,
			world,
			guess,
			() => [],
			() => [fuel]
		);
		expect(radar.craft(at, 16)).toBe(false);
	});
});
