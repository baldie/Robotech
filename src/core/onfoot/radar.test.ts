import { describe, expect, it } from 'vitest';
import { interiorFor } from '../city/interior';
import { cityLayout } from '../city/layout';
import type { Pickup } from '../city/protoculture';
import { pickupFloors, pickupGuess } from '../city/protoculture';
import {
	ALWAYS_SHOWN,
	ALWAYS_SHOWN_KINDS,
	CYCLONE_LOOK,
	LOOT_KINDS,
	radarLook,
	type LootKind,
	type RadarKind
} from './loot';
import {
	createRadar as create,
	heldKind,
	pickRadarFoes,
	pickSpareRadar,
	pingAt,
	RADAR,
	veritechOnRadar,
	type RadarFrame
} from './radar';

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

	it('pings each pickup in range once a period, the nearer first', () => {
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

	it('guesses nothing in a building whose dolls have not come yet (#1822)', () => {
		const at = { x: c.x, y: 0, z: c.z };
		const shownIn = (out: boolean) =>
			run(
				createRadar(
					{ known: () => null, collected: new Set(), shown: (p) => out || p.building !== hiding },
					world
				),
				at,
				0,
				16 * 40
			)
				.at(-1)!
				.contacts.some((k) => k.id === `${hiding}.guess`);
		expect(shownIn(true)).toBe(true);
		expect(shownIn(false)).toBe(false);
	});
});

describe('the ping', () => {
	it('reaches a contact by distance: the nearer first', () => {
		expect(pingAt(0, 0)).toBe(0);
		expect(pingAt(0, 1)).toBeCloseTo(RADAR.travel / RADAR.period);
		expect(pingAt(0.3, 0)).toBeLessThan(pingAt(0, 0.6));
	});
});

describe('the Veritech blip (#415, sparing since #654)', () => {
	const lot = city.buildings[hiding]!.lot;
	const blipsAt = (
		radar: ReturnType<typeof create>,
		at: () => { x: number; y: number; z: number },
		ms: number
	) => {
		const out: number[] = [];
		for (let t = 0; t < ms; t += 16) if (radar.craft(at(), 16)) out.push(t);
		return out;
	};

	it('blips once on coming near a hiding building, however long it stays, and not at all far off', () => {
		const radar = createRadar(placed([pickup(0, 0, 0, 0)], new Set(), []), world);
		const at = { x: lot.x1 + 20, y: 0, z: c.z };
		expect(blipsAt(radar, () => at, 30000)).toEqual([0]);

		const none = createRadar({ known: () => [], collected: new Set() }, world);
		expect(none.craft({ x: c.x, y: 500, z: c.z }, 16)).toBe(false);
	});

	it('blips for it again only once the craft has been well away', () => {
		const radar = createRadar(placed([pickup(0, 0, 0, 0)], new Set(), []), world);
		const near = { x: lot.x1 + 20, y: 0, z: c.z };
		// Just past the range, not past the forgetting: still heard.
		const edge = { x: lot.x1 + RADAR.craftRange + RADAR.forget / 2, y: 0, z: c.z };
		const away = { x: lot.x1 + RADAR.craftRange + RADAR.forget + 10, y: 0, z: c.z };
		let at = near;
		const step = (where: typeof near, ms: number) => {
			at = where;
			return blipsAt(radar, () => at, ms).length;
		};
		expect(step(near, 1000)).toBe(1);
		expect(step(edge, RADAR.quiet + 1000)).toBe(0);
		expect(step(near, 1000)).toBe(0);
		expect(step(away, RADAR.quiet + 1000)).toBe(0);
		expect(step(near, 1000)).toBe(1);
	});
});

describe('a sparing blip (#654)', () => {
	const at = { x: c.x, y: 0, z: c.z };

	it('sounds for a new contact once, not with every ping', () => {
		const radar = createRadar(placed([pickup(0, 0, 8)], new Set(), []), world);
		const frames = run(radar, at, 0, RADAR.period * 10);
		expect(frames.filter((f) => f.blip)).toHaveLength(1);
		// ...though every ping still lights it.
		expect(frames.filter((f) => mine(f)[0]!.lit === 1).length).toBeGreaterThanOrEqual(10);
	});

	it('hears a building, not a pickup: its floors are one blip, and its guess becoming placed is not new', () => {
		const radar = createRadar(
			placed([pickup(0, 0, 8), pickup(1, 0, 20, 3.2), pickup(2, 5, 0, 6.4)], new Set(), []),
			world
		);
		expect(run(radar, at, 0, RADAR.period * 6).filter((f) => f.blip)).toHaveLength(1);

		let list: Pickup[] | null = null;
		const later = createRadar(
			{ known: (id: number) => (id === hiding ? list : []), collected: new Set<string>() },
			world
		);
		expect(run(later, at, 0, RADAR.period * 2).filter((f) => f.blip)).toHaveLength(1);
		list = [pickup(0, 0, 8)];
		expect(run(later, at, 0, RADAR.quiet * 2).filter((f) => f.blip)).toHaveLength(0);
	});

	it('keeps two blips at least the quiet apart, the nearer new contact first', () => {
		const contact = (id: string, dz: number) => ({
			id,
			building: -1,
			kind: 'protoculture' as const,
			x: c.x,
			y: 0,
			z: c.z + dz,
			guess: false
		});
		const radar = create({ known: () => [], collected: new Set() }, world, guess, () => [
			contact('far', 40),
			contact('near', 10)
		]);
		const frames = run(radar, at, 0, RADAR.quiet * 2 + RADAR.period);
		const blips = frames.flatMap((f, i) => (f.blip ? [i * 16] : []));
		expect(blips).toHaveLength(2);
		expect(blips[1]! - blips[0]!).toBeGreaterThanOrEqual(RADAR.quiet);
		// The first was the near one: it was lit that frame, the far not yet.
		const first = frames[blips[0]! / 16]!;
		expect(first.contacts.find((k) => k.id === 'near')!.lit).toBe(1);
		expect(first.contacts.find((k) => k.id === 'far')!.lit).toBeLessThan(1);
	});

	it('is new again once the pilot has gone well past the range, and after a rest', () => {
		const p = pickup(0, 0, 8);
		const radar = createRadar(placed([p], new Set(), []), world);
		expect(run(radar, at, 0, RADAR.period).filter((f) => f.blip)).toHaveLength(1);
		const away = { x: c.x, y: 0, z: c.z - (RADAR.range + RADAR.forget + 20) };
		run(radar, away, 0, RADAR.quiet);
		expect(run(radar, at, 0, RADAR.period).filter((f) => f.blip)).toHaveLength(1);
		radar.rest();
		expect(run(radar, at, 0, RADAR.period).filter((f) => f.blip)).toHaveLength(1);
	});
});

describe('the enemy on the scope (#654)', () => {
	const nothing = { known: () => [] as Pickup[], collected: new Set<string>() };
	const at = { x: c.x, y: 0, z: c.z };

	it('marks each foe standing as a foe: on the scope within range, on its edge out to foeRim', () => {
		const radar = create(nothing, world, guess);
		const f = radar.foot(at, 0, 16, [
			{ x: c.x, y: 13, z: c.z + 30 },
			{ x: c.x + 300, y: 13, z: c.z },
			{ x: c.x, y: 13, z: c.z - RADAR.foeRim - 50 }
		]);
		const foes = f.contacts.filter((k) => k.kind === 'foe');
		expect(foes).toHaveLength(2);
		expect(foes[0]).toMatchObject({ id: 'foe.0', rim: false, level: 0 });
		expect(foes[0]!.ahead).toBeCloseTo(30 / RADAR.range);
		expect(foes[1]).toMatchObject({ id: 'foe.1', rim: true });
		expect(foes[1]!.right).toBeCloseTo(1);
	});

	it('never makes a foe a chevron, however high its body rides, and never blips for one', () => {
		const radar = create(nothing, world, guess);
		let frames: RadarFrame[] = [];
		for (let t = 0; t < RADAR.period * 3; t += 16)
			frames.push(radar.foot(at, 0, 16, [{ x: c.x + 10, y: 25, z: c.z }]));
		frames = frames.filter((f) => f.contacts.some((k) => k.kind === 'foe'));
		expect(frames.length).toBeGreaterThan(0);
		expect(frames.every((f) => f.contacts.find((k) => k.kind === 'foe')!.level === 0)).toBe(true);
		expect(frames.some((f) => f.blip)).toBe(false);
		expect(Math.max(...frames.map((f) => f.contacts.find((k) => k.kind === 'foe')!.lit))).toBe(1);
	});

	it('shows none when none are handed in', () => {
		const radar = create(nothing, world, guess);
		expect(radar.foot(at, 0, 16).contacts.some((k) => k.kind === 'foe')).toBe(false);
	});

	it('ships standard, with ?radarfoes=off the kill switch', () => {
		expect(pickRadarFoes('')).toBe(true);
		expect(pickRadarFoes('?radarfoes=off')).toBe(false);
		expect(pickRadarFoes('?radarfoes=0')).toBe(false);
		expect(pickRadarFoes('?radarfoes=on')).toBe(true);
	});
});

describe('salvage points on the scope (#4098)', () => {
	const nothing = { known: () => [] as Pickup[], collected: new Set<string>() };
	const at = { x: c.x, y: 0, z: c.z };
	const salvageOf = (f: RadarFrame) => f.contacts.filter((k) => k.kind === 'salvage');
	const point = (dx: number, dz: number, y = 0) => ({ x: c.x + dx, y, z: c.z + dz });

	it('marks each point in range, ahead and to the right as the pilot faces', () => {
		const radar = createRadar(nothing, world);
		const s = salvageOf(radar.foot(at, 0, 16, [], null, RADAR.range, [point(30, 0), point(0, 20)]));
		expect(s).toHaveLength(2);
		const east = s.find((k) => k.id === 'salvage.0')!;
		expect(east.right).toBeCloseTo(30 / RADAR.range);
		expect(east.ahead).toBeCloseTo(0);
		expect(east).toMatchObject({ rim: false, level: 0, held: false });
		// Turned a quarter to the east, the point that was to the right is ahead.
		const turned = createRadar(nothing, world).foot(at, Math.PI / 2, 16, [], null, RADAR.range, [
			point(30, 0)
		]);
		const k = salvageOf(turned)[0]!;
		expect(k.ahead).toBeCloseTo(30 / RADAR.range);
		expect(k.right).toBeCloseTo(0);
	});

	it('is a chevron over or under the pilot, a rim pip beyond the scope, and nothing past the rim', () => {
		const radar = createRadar(nothing, world);
		const s = salvageOf(
			radar.foot(at, 0, 16, [], null, RADAR.range, [
				point(10, 0, 4),
				point(10, 10, -4),
				point(0, 100),
				point(0, RADAR.rim + 50)
			])
		);
		expect(s.map((k) => [k.level, k.rim])).toEqual([
			[1, false],
			[-1, false],
			[0, true]
		]);
	});

	it('drops the mark once the point is gone from the list, and never blips', () => {
		const radar = createRadar(nothing, world);
		const first = radar.foot(at, 0, 16, [], null, RADAR.range, [point(20, 0)]);
		expect(salvageOf(first)).toHaveLength(1);
		expect(first.blip).toBe(false);
		expect(salvageOf(radar.foot(at, 0, 16, [], null, RADAR.range, []))).toHaveLength(0);
		expect(salvageOf(radar.foot(at, 0, 16))).toHaveLength(0);
	});

	it('is not held on the edge at any distance', () => {
		expect(heldKind('salvage')).toBe(false);
		expect(radarLook('salvage').shape).toBe('nut');
	});
});

describe('the Alpha Fighter’s hangar on the scope (#4362)', () => {
	it('is a jet, steady, held on the edge however far, and nowhere before it is found', () => {
		const nothing = { known: () => [] as Pickup[], collected: new Set<string>() };
		const at = { x: c.x, y: 0, z: c.z };
		const marks = (alpha: { x: number; y: number; z: number } | null) =>
			createRadar(nothing, world)
				.foot(at, 0, 16, [], null, RADAR.range, [], alpha)
				.contacts.filter((k) => k.kind === 'alpha');
		expect(marks({ x: c.x, y: 0, z: c.z + 400 })).toMatchObject([
			{ rim: true, lit: 1, held: true, level: 0 }
		]);
		expect(marks({ x: c.x, y: 0, z: c.z + 20 })).toMatchObject([{ rim: false, lit: 1 }]);
		expect(marks(null)).toEqual([]);
		expect(radarLook('alpha').shape).toBe('fighter');
	});
});

describe('the spare Veritech on the scope (#676)', () => {
	const nothing = { known: () => [] as Pickup[], collected: new Set<string>() };
	const at = { x: c.x, y: 0, z: c.z };
	const spareOf = (f: RadarFrame) => f.contacts.filter((k) => k.kind === 'spare');

	it('holds the spare on the edge in its direction however far its bay is', () => {
		const radar = create(nothing, world, guess);
		for (const d of [RADAR.range + 1, 450, 800, 2000]) {
			const s = spareOf(radar.foot(at, 0, 16, [], { x: c.x + d, y: -12, z: c.z }));
			expect(s, `${d} m`).toHaveLength(1);
			expect(s[0]).toMatchObject({ id: 'spare', rim: true, level: 0 });
			expect(s[0]!.right).toBeCloseTo(1);
			expect(s[0]!.ahead).toBeCloseTo(0);
		}
	});

	it('turns with the pilot: a spare behind is at the bottom of the edge', () => {
		const radar = create(nothing, world, guess);
		const s = spareOf(radar.foot(at, 0, 16, [], { x: c.x, y: 0, z: c.z - 600 }))[0]!;
		expect(s.ahead).toBeCloseTo(-1);
		expect(s.right).toBeCloseTo(0);
	});

	it('is on the scope itself within range, never a chevron, and never blips', () => {
		const radar = create(nothing, world, guess);
		const frames: RadarFrame[] = [];
		for (let t = 0; t < RADAR.period * 6; t += 16)
			frames.push(radar.foot(at, 0, 16, [], { x: c.x, y: 20, z: c.z + 30 }));
		const s = frames.map((f) => spareOf(f)[0]!);
		expect(s.every((k) => !k.rim && k.level === 0)).toBe(true);
		expect(s[0]!.ahead).toBeCloseTo(30 / RADAR.range);
		expect(frames.some((f) => f.blip)).toBe(false);
	});

	it('never blips while walking in from far off to the cockpit', () => {
		const radar = create(nothing, world, guess);
		const bay = { x: c.x + 700, y: -8, z: c.z };
		let blips = 0;
		for (let x = c.x; x < bay.x; x += 0.1)
			if (radar.foot({ x, y: 0, z: c.z }, Math.PI / 2, 16, [], bay).blip) blips++;
		expect(blips).toBe(0);
	});

	it('is gone once none is handed in: the pilot has boarded', () => {
		const radar = create(nothing, world, guess);
		expect(spareOf(radar.foot(at, 0, 16, [], { x: c.x + 500, y: 0, z: c.z }))).toHaveLength(1);
		expect(spareOf(radar.foot(at, 0, 16, [], null))).toHaveLength(0);
		expect(spareOf(radar.foot(at, 0, 16))).toHaveLength(0);
	});

	it('ships standard, with ?spareradar=off the kill switch', () => {
		expect(pickSpareRadar('')).toBe(true);
		expect(pickSpareRadar('?spareradar=off')).toBe(false);
		expect(pickSpareRadar('?spareradar=0')).toBe(false);
		expect(pickSpareRadar('?spareradar=on')).toBe(true);
	});
});

describe('the parked Veritech on the scope (#1507)', () => {
	const nothing = { known: () => [] as Pickup[], collected: new Set<string>() };
	const at = { x: c.x, y: 0, z: c.z };
	const parked = { x: c.x + 40, y: 0, z: c.z };
	const out = { enabled: true, onFoot: true, mia: false, craft: parked };
	const spareOf = (f: RadarFrame) => f.contacts.filter((k) => k.kind === 'spare');

	it('is a contact with the spare kind and mark once the pilot is out', () => {
		const radar = create(nothing, world, guess);
		const s = spareOf(radar.foot(at, 0, 16, [], veritechOnRadar(out)));
		expect(s).toHaveLength(1);
		expect(s[0]).toMatchObject({ id: 'spare', kind: 'spare', rim: false, level: 0 });
		expect(radarLook(s[0]!.kind).shape).toBe(radarLook('spare').shape);
	});

	it('is gone the moment the pilot is back in it', () => {
		const radar = create(nothing, world, guess);
		expect(spareOf(radar.foot(at, 0, 16, [], veritechOnRadar(out)))).toHaveLength(1);
		const back = veritechOnRadar({ ...out, onFoot: false });
		expect(back).toBeNull();
		expect(spareOf(radar.foot(at, 0, 16, [], back))).toHaveLength(0);
	});

	it('is held on the edge when far away', () => {
		const radar = create(nothing, world, guess);
		const far = veritechOnRadar({ ...out, craft: { x: c.x + 900, y: 0, z: c.z } });
		const s = spareOf(radar.foot(at, 0, 16, [], far));
		expect(s).toHaveLength(1);
		expect(s[0]).toMatchObject({ rim: true });
		expect(s[0]!.right).toBeCloseTo(1);
	});

	it('is gone once the parked Veritech is destroyed (the spare, if any, is the contact then)', () => {
		expect(veritechOnRadar({ ...out, craft: parked })).toEqual(parked);
		expect(veritechOnRadar({ ...out, mia: true })).toBeNull();
	});

	it('honours the ?spareradar=off kill switch', () => {
		expect(veritechOnRadar({ ...out, enabled: false })).toBeNull();
	});

	it('carries a spare override shape and colour (the parked Cyclone, #3730) on scope and rim, heading-up', () => {
		const radar = create(nothing, world, guess);
		const bike = { x: c.x, y: 12, z: c.z + 30, ...CYCLONE_LOOK };
		const north = spareOf(radar.foot(at, 0, 16, [], bike))[0]!;
		expect(north).toMatchObject({
			id: 'spare',
			kind: 'spare',
			shape: 'cyclone',
			colour: CYCLONE_LOOK.colour,
			rim: false,
			held: true,
			level: 0,
			lit: 1
		});
		expect(north.ahead).toBeCloseTo(30 / RADAR.range);
		expect(north.right).toBeCloseTo(0);
		// Turning east puts the bike on the left.
		const east = spareOf(radar.foot(at, Math.PI / 2, 16, [], bike))[0]!;
		expect(east.ahead).toBeCloseTo(0);
		expect(east.right).toBeCloseTo(-30 / RADAR.range);
		// Far away: held on the rim with its own shape and colour.
		const far = spareOf(
			radar.foot(at, 0, 16, [], { x: c.x + 250, y: 0, z: c.z, ...CYCLONE_LOOK })
		)[0]!;
		expect(far).toMatchObject({
			rim: true,
			held: true,
			shape: 'cyclone',
			colour: CYCLONE_LOOK.colour,
			lit: 1
		});
		expect(far.right).toBeCloseTo(1);
	});
});

describe('every pickup on the scope (#556)', () => {
	const nothing = { known: () => [] as Pickup[], collected: new Set<string>() };
	const at = { x: c.x, y: 0, z: c.z };
	const ammo = { id: 'supply.0', kind: 'ordnance' as const, x: c.x, y: 0, z: c.z + 20 };
	const kit = { id: 'rack.3', kind: 'toolkit' as const, x: c.x + 90, y: 0, z: c.z };

	it('marks the supplies and the toolkits by kind, the near on the scope, the far on its edge', () => {
		const radar = create(
			nothing,
			world,
			guess,
			() => [],
			() => [ammo, kit]
		);
		const f = radar.foot(at, 0, 16);
		const byId = new Map(f.contacts.map((k) => [k.id, k]));
		expect(byId.get('supply.0')).toMatchObject({ kind: 'ordnance', rim: false, level: 0 });
		expect(byId.get('supply.0')!.ahead).toBeCloseTo(20 / RADAR.range);
		expect(byId.get('rack.3')).toMatchObject({ kind: 'toolkit', rim: true });
	});

	it('lights them with the ping, but only protoculture blips', () => {
		const radar = create(
			nothing,
			world,
			guess,
			() => [],
			() => [ammo]
		);
		const frames = run(radar, at, 0, 3 * RADAR.period);
		expect(frames.some((f) => f.blip)).toBe(false);
		expect(Math.max(...frames.map((f) => f.contacts[0]?.lit ?? 0))).toBe(1);
	});

	it('is protoculture by default, and gone once taken', () => {
		const radar = createRadar(placed([pickup(0, 0, 10)]), world);
		expect(radar.foot(at, 0, 16).contacts.find((k) => k.id === `${hiding}.0`)?.kind).toBe(
			'protoculture'
		);
		let list = [ammo];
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
			() => [ammo]
		);
		expect(radar.craft(at, 16)).toBe(false);
	});
});

describe('only the nearest protoculture, the disc and the stereo always (#690)', () => {
	const at = { x: c.x, y: 0, z: c.z };
	/** Five buildings near the pilot, each hiding one pickup 8, 16, 24, 32 and 40 m ahead. */
	const five = world.at(c.x, c.z, 60).slice(0, 5);
	const spots = new Map(
		five.map((b, i): [number, Pickup] => [
			b,
			{ id: `${b}.0`, kind: 'crystal', building: b, floor: 0, x: c.x, y: 0, z: c.z + 8 * (i + 1) }
		])
	);
	const many = {
		known: (id: number) => {
			const p = spots.get(id);
			return p ? [p] : [];
		},
		collected: new Set<string>()
	};
	const buildingsOn = (f: RadarFrame) =>
		new Set(
			f.contacts.filter((k) => k.kind === 'protoculture').map((k) => Number(k.id.split('.')[0]))
		);
	const steady = (kind: 'cassette' | 'stereo', id: string, x: number, z: number) => ({
		id,
		building: -1,
		kind,
		x,
		y: 0,
		z,
		guess: false
	});

	it('draws only the nearest 3 buildings that hide protoculture, no others', () => {
		expect(five).toHaveLength(5);
		const radar = create(many, world, guess);
		const frames = run(radar, at, 0, RADAR.period * 2);
		for (const f of frames) expect(buildingsOn(f).size).toBeLessThanOrEqual(RADAR.nearest);
		expect([...buildingsOn(frames.at(-1)!)].sort()).toEqual(five.slice(0, 3).sort());
	});

	it('blips only for those 3, however long the pilot stands among the five', () => {
		const radar = create(many, world, guess);
		expect(run(radar, at, 0, RADAR.quiet * 7).filter((f) => f.blip)).toHaveLength(3);
	});

	it('brings the next one on once one of the 3 is taken', () => {
		const collected = new Set<string>();
		const radar = create({ ...many, collected }, world, guess);
		run(radar, at, 0, 100);
		collected.add(`${five[0]}.0`);
		expect([...buildingsOn(run(radar, at, 0, 100).at(-1)!)].sort()).toEqual(
			five.slice(1, 4).sort()
		);
	});

	it('holds the disc and the stereo on the edge in their direction at any distance', () => {
		for (const d of [RADAR.range + 1, RADAR.rim + 1, 900, 3000]) {
			const radar = create({ known: () => [], collected: new Set() }, world, guess, () => [
				steady('cassette', 'cassette.tape', c.x, c.z + d),
				steady('stereo', 'cassette.stereo', c.x + d, c.z)
			]);
			const f = radar.foot(at, 0, 16);
			const disc = f.contacts.find((k) => k.kind === 'cassette');
			const stereo = f.contacts.find((k) => k.kind === 'stereo');
			expect(disc, `${d} m`).toMatchObject({ rim: true, held: true });
			expect(stereo, `${d} m`).toMatchObject({ rim: true, held: true });
			expect(disc!.ahead).toBeCloseTo(1);
			expect(stereo!.right).toBeCloseTo(1);
		}
	});

	it('shows them steady and silent: on the scope within range, lit and never blinking, never a blip', () => {
		const radar = create({ known: () => [], collected: new Set() }, world, guess, () => [
			steady('cassette', 'cassette.tape', c.x, c.z + 20),
			steady('stereo', 'cassette.stereo', c.x + 30, c.z)
		]);
		const frames = run(radar, at, 0, RADAR.period * 6);
		expect(frames.some((f) => f.blip)).toBe(false);
		for (const f of frames) {
			const marks = f.contacts.filter((k) => k.kind === 'cassette' || k.kind === 'stereo');
			expect(marks).toHaveLength(2);
			for (const k of marks) expect(k).toMatchObject({ rim: false, held: true, lit: 1 });
		}
	});

	it('marks them alongside the 3 nearest, which they never crowd out', () => {
		const radar = create(many, world, guess, () => [
			steady('cassette', 'cassette.tape', c.x, c.z + 4),
			steady('stereo', 'cassette.stereo', c.x, c.z + 5)
		]);
		const f = run(radar, at, 0, 100).at(-1)!;
		expect(buildingsOn(f).size).toBe(3);
		expect(f.contacts.filter((k) => k.held)).toHaveLength(2);
	});

	it('never sounds the disc or the stereo from the Veritech, and only the nearest 3 buildings', () => {
		const tape = create({ known: () => [], collected: new Set() }, world, guess, () => [
			steady('cassette', 'cassette.tape', c.x, c.z)
		]);
		let blips = 0;
		for (let t = 0; t < RADAR.quiet * 3; t += 16) if (tape.craft({ ...at, y: 10 }, 16)) blips++;
		expect(blips).toBe(0);

		const radar = create(many, world, guess);
		blips = 0;
		for (let t = 0; t < RADAR.quiet * 7; t += 16) if (radar.craft({ ...at, y: 10 }, 16)) blips++;
		expect(blips).toBeLessThanOrEqual(RADAR.nearest);
	});
});

describe('every kind always shown, held on the edge at any distance (#998)', () => {
	const nothing = { known: () => [] as Pickup[], collected: new Set<string>() };
	const at = { x: c.x, y: 0, z: c.z };
	const target = (kind: RadarKind, x: number, z: number, y = 0) => ({
		id: `held.${kind}`,
		building: -1,
		kind,
		x,
		y,
		z,
		guess: false
	});

	it('names the spare, the disc, the stereo and the targeting beacon, and nothing else', () => {
		// ...but the Alpha Fighter's hangar on Earth, once found (#4362).
		const kinds = ['alpha', 'beacon', 'cassette', 'spare', 'stereo'];
		expect([...ALWAYS_SHOWN_KINDS].sort()).toEqual(kinds);
	});

	it('holds each on the edge in its direction, solid and steady, however far off', () => {
		for (const kind of ALWAYS_SHOWN_KINDS)
			for (const d of [RADAR.range + 1, RADAR.rim + 1, RADAR.foeRim + 1, 900, 3000]) {
				const radar = create(nothing, world, guess, () => [target(kind, c.x + d, c.z, -20)]);
				const k = radar.foot(at, 0, 16).contacts.find((m) => m.kind === kind);
				expect(k, `${kind} at ${d} m`).toMatchObject({ rim: true, held: true, lit: 1 });
				expect(k!.right, `${kind} at ${d} m`).toBeCloseTo(1);
				expect(k!.ahead).toBeCloseTo(0);
			}
	});

	it('holds each the same whichever way it reaches the radar: a placed target, a pickup, the spare', () => {
		const far = 2000;
		const lootKinds = ALWAYS_SHOWN_KINDS.filter((k): k is LootKind =>
			(LOOT_KINDS as readonly string[]).includes(k)
		);
		expect(lootKinds).toContain('beacon');
		for (const kind of lootKinds) {
			const radar = create(
				nothing,
				world,
				guess,
				() => [],
				() => [{ id: kind, kind, x: c.x, y: 0, z: c.z - far }]
			);
			const k = radar.foot(at, 0, 16).contacts.find((m) => m.kind === kind);
			expect(k, kind).toMatchObject({ rim: true, held: true, lit: 1 });
			expect(k!.ahead).toBeCloseTo(-1);
		}
		const radar = create(nothing, world, guess);
		const spare = radar
			.foot(at, 0, 16, [], { x: c.x - far, y: 0, z: c.z })
			.contacts.find((m) => m.kind === 'spare');
		expect(spare).toMatchObject({ rim: true, held: true, lit: 1 });
	});

	it('shows each on the scope within range, always lit, and never blips for one, on foot or flying', () => {
		for (const kind of ALWAYS_SHOWN_KINDS) {
			const radar = create(nothing, world, guess, () => [target(kind, c.x, c.z + 25)]);
			const frames = run(radar, at, 0, RADAR.period * 6);
			expect(
				frames.some((f) => f.blip),
				kind
			).toBe(false);
			for (const f of frames)
				expect(
					f.contacts.find((m) => m.kind === kind),
					kind
				).toMatchObject({ rim: false, held: true, lit: 1 });
			let blips = 0;
			for (let t = 0; t < RADAR.quiet * 3; t += 16) if (radar.craft({ ...at, y: 10 }, 16)) blips++;
			expect(blips, kind).toBe(0);
		}
	});

	it('holds no other kind: far off, each is gone from the scope', () => {
		const kinds = (Object.keys(ALWAYS_SHOWN) as RadarKind[]).filter((k) => !ALWAYS_SHOWN[k]);
		expect(kinds.length).toBeGreaterThan(0);
		for (const kind of kinds) {
			const radar = create(nothing, world, guess, () => [target(kind, c.x + 3000, c.z)]);
			expect(
				radar.foot(at, 0, 16).contacts.filter((m) => m.kind === kind),
				kind
			).toHaveLength(0);
			expect(heldKind(kind)).toBe(false);
		}
	});
});

describe('the enlarged scope reaches further (#1236)', () => {
	const none = { known: () => null, collected: new Set<string>() } as unknown as Parameters<
		typeof create
	>[0];
	const bare = { layout: city, at: () => [] };
	const foeAhead = (d: number) => [{ x: 0, y: 0, z: d }];

	it('puts a foe beyond the default range on the scope once the range covers it', () => {
		const r = createRadar(none, bare);
		const small = r.foot({ x: 0, y: 0, z: 0 }, 0, 16, foeAhead(100));
		expect(small.contacts[0]).toMatchObject({ rim: true, ahead: 1 });
		const big = r.foot({ x: 0, y: 0, z: 0 }, 0, 16, foeAhead(100), null, 200);
		expect(big.contacts[0]!.rim).toBe(false);
		expect(big.contacts[0]!.ahead).toBeCloseTo(0.5, 9);
	});

	it('keeps a contact within both ranges at the same metres, in radii of each', () => {
		const r = createRadar(none, bare);
		const small = r.foot({ x: 0, y: 0, z: 0 }, 0, 16, foeAhead(30));
		const big = r.foot({ x: 0, y: 0, z: 0 }, 0, 16, foeAhead(30), null, 3 * RADAR.range);
		expect(big.contacts[0]!.ahead * 3 * RADAR.range).toBeCloseTo(
			small.contacts[0]!.ahead * RADAR.range,
			9
		);
	});

	it('pushes the edge out as far as the range grows', () => {
		const r = createRadar(none, bare);
		const d = RADAR.foeRim + 50;
		expect(r.foot({ x: 0, y: 0, z: 0 }, 0, 16, foeAhead(d)).contacts).toHaveLength(0);
		const big = r.foot({ x: 0, y: 0, z: 0 }, 0, 16, foeAhead(d), null, RADAR.range + 100);
		expect(big.contacts[0]).toMatchObject({ rim: true });
	});

	it('never reaches less than the default', () => {
		const r = createRadar(none, bare);
		const tiny = r.foot({ x: 0, y: 0, z: 0 }, 0, 16, foeAhead(30), null, 10);
		expect(tiny.contacts[0]!.ahead).toBeCloseTo(30 / RADAR.range, 9);
	});

	it('has no map without a planner', () => {
		expect(createRadar(none, bare).plan?.({ x: 0, z: 0 }, 0, 60) ?? null).toBeNull();
	});
});
