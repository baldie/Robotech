import { describe, expect, it } from 'vitest';
import { box } from '../collision/proxy';
import { ALERT, clearLine, sees, sightLine } from '../guide/alert';
import { roamWorld, sheltered } from '../guide/roam';
import { lookRotation } from '../mission/sequencer';
import { createBody, look, onTarget, REGULT, type Actor } from '../mind/regult';
import { clearLine as mindClear, mindWorld, sightLine as mindSight } from '../mind/world';
import { cityLayout, type Building, type CityLayout, type Part } from './layout';
import { facadeGlass } from './facade';
import { glazingOf, holds, intoWindow, windowSightEnabled } from './windowSight';

/**
 * One office block on its own, 30 m square and six storeys, punched windows
 * ('grid': 2 m of glass every 4.5 m along, from 1.2 m to 2.9 m up each 4 m
 * storey). Its south wall is z = 0, and along it u = x: glass at x = 2, wall
 * at x = 3.75.
 */
const part: Part = {
	x0: 0,
	x1: 30,
	z0: 0,
	z1: 30,
	y0: 0,
	y1: 24,
	shape: 'box',
	facade: 'grid',
	color: 0,
	shops: false
};
const block: Building = {
	lot: { x0: 0, x1: 30, z0: 0, z1: 30 },
	archetype: 'block',
	roof: 'flat' as Building['roof'],
	parts: [part],
	parapet: false
};
const layout: CityLayout = { ...cityLayout(7), buildings: [block] };
const proxies = [box({ x: 15, y: 12, z: 15 }, { x: 15, y: 12, z: 15 })];
const roam = roamWorld(layout, proxies);
const solid = roamWorld(layout, proxies, false);
const mind = mindWorld(layout);
const mindSolid = mindWorld(layout, false);

/** A pilot's chest on storey 3 (floor 12.05 m), 3 m in from the south wall. */
const GLASS_X = 2;
const WALL_X = 3.75;
const chest = (x: number, z = 3, storey = 3) => ({ x, y: storey * 4 + 0.05 + 1.4, z });
/** Out on the street to the south, about level with it. */
const street = (x: number) => ({ x, y: 13.5, z: -40 });

describe('the block itself', () => {
	it('is glass where the test says, and wall beside it', () => {
		expect(facadeGlass('grid', false, GLASS_X, 13.5, 24)).toBe(true);
		expect(facadeGlass('grid', false, WALL_X, 13.5, 24)).toBe(false);
		// Between storeys: the spandrel over the slab.
		expect(facadeGlass('grid', false, GLASS_X, 12, 24)).toBe(false);
	});

	it('a pilot inside is under its roof', () => {
		expect(sheltered(roam, { ...chest(GLASS_X), y: 12.05 })).toBe(true);
		expect(holds(glazingOf(layout)[0]![0]!, GLASS_X, 13.45, 3)).toBe(true);
		expect(holds(glazingOf(layout)[0]![0]!, GLASS_X, 13.45, -3)).toBe(false);
	});
});

describe('sight through windows (#731)', () => {
	const g = glazingOf(layout)[0]![0]!;
	const into = (e: { x: number; y: number; z: number }, t: { x: number; y: number; z: number }) =>
		intoWindow(g, e.x, e.y, e.z, t.x, t.y, t.z);

	it('sees in through a window', () => {
		expect(into(street(GLASS_X), chest(GLASS_X))).toBe(true);
		expect(sightLine(roam, street(GLASS_X), chest(GLASS_X))).toBe('window');
	});

	it('not through the wall beside it', () => {
		expect(into(street(WALL_X), chest(WALL_X))).toBe(false);
		expect(sightLine(roam, street(WALL_X), chest(WALL_X))).toBe('blocked');
	});

	it('not through a floor: in at the window of the storey above, down to the pilot', () => {
		// The line meets the wall at 14 m (storey 3's glass is 13.2-14.9 m), and the
		// pilot is on storey 2, 10 m in: it would cross storey 3's floor.
		const t = chest(GLASS_X, 10, 2);
		const e = { x: GLASS_X, y: 14 + (40 * (14 - t.y)) / 10, z: -40 };
		expect(facadeGlass('grid', false, GLASS_X, 14, 24)).toBe(true);
		expect(into(e, t)).toBe(false);
		expect(sightLine(roam, e, t)).toBe('blocked');
		// The same pilot, from level with storey 2's own window, is seen.
		expect(sightLine(roam, { x: GLASS_X, y: t.y, z: -40 }, t)).toBe('window');
	});

	it('not through the roof', () => {
		expect(sightLine(roam, { x: GLASS_X, y: 60, z: 3 }, chest(GLASS_X))).toBe('blocked');
		expect(sightLine(roam, { x: 15, y: 60, z: 15 }, chest(15, 15))).toBe('blocked');
	});

	it('across the building, in at one window and out at another (#2353, reversing #731)', () => {
		const far = { x: GLASS_X, y: 13.5, z: 70 };
		expect(sightLine(roam, street(GLASS_X), far)).toBe('across');
		// ...never out through the wall beside it.
		expect(sightLine(roam, street(WALL_X), { ...far, x: WALL_X })).toBe('blocked');
	});

	it('a pilot at the foot of a wall inside is not seen through it', () => {
		// clearLine stops half a metre short of its end; through a wall that would show it.
		const t = chest(WALL_X, 0.3);
		expect(clearLine(roam, street(WALL_X), t)).toBe(true);
		expect(sightLine(roam, street(WALL_X), t)).toBe('blocked');
	});

	it('is clear in the open, as ever', () => {
		expect(sightLine(roam, street(GLASS_X), { x: 60, y: 1.4, z: -5 })).toBe('clear');
	});

	it('the rules AI spots a pilot at a window; not one behind a wall, nor any with ?windowsight=off', () => {
		const eye = street(GLASS_X);
		const facing = lookRotation({ x: 0, y: 0, z: 1 });
		const at = (x: number) => ({ position: { ...chest(x), y: 12.05 }, afoot: true });
		expect(sees(roam, eye, facing, at(GLASS_X))).toBe(true);
		expect(sees(roam, street(WALL_X), facing, at(WALL_X))).toBe(false);
		expect(sees(solid, eye, facing, at(GLASS_X))).toBe(false);
		expect(sightLine(solid, eye, chest(GLASS_X))).toBe('blocked');
		expect(ALERT.sight.foot).toBeGreaterThan(40);
	});
});

describe("the learned mind's eyes (#731)", () => {
	const pilot = (x: number, storey = 3, z = 3): Actor => ({
		x,
		y: storey * 4 + 0.05,
		z,
		height: 1.8,
		radius: 1,
		category: 'pilot'
	});
	/** A Regult on the street to the south, facing north at the block. */
	const regult = (x: number) => createBody(x, REGULT.stand, -40, 0);

	it('sees in through a window, not through the wall beside it, nor a floor', () => {
		const p = pilot(GLASS_X);
		const t = (a: Actor) => [a.x, a.y + a.height * 0.7, a.z] as const;
		expect(mindSight(mind, GLASS_X, 15, -40, ...t(p))).toBe(2);
		expect(mindSight(mind, WALL_X, 15, -40, ...t(pilot(WALL_X)))).toBe(0);
		// From high over the street, in at storey 3's window, down to storey 2.
		const low = pilot(GLASS_X, 2, 10);
		const [lx, ly, lz] = t(low);
		expect(mindSight(mind, GLASS_X, 14 + (40 * (14 - ly)) / 10, -40, lx, ly, lz)).toBe(0);
		expect(mindSight(mindSolid, GLASS_X, 15, -40, ...t(p))).toBe(0);
	});

	it('its look takes in a pilot at a window, and not one behind a wall', () => {
		expect(look(regult(GLASS_X), mind, [pilot(GLASS_X)], []).saw?.category).toBe('pilot');
		expect(look(regult(WALL_X), mind, [pilot(WALL_X)], []).saw).toBeNull();
		expect(look(regult(GLASS_X), mindSolid, [pilot(GLASS_X)], []).saw).toBeNull();
	});

	it('its rounds still meet the wall: sight only', () => {
		const p = pilot(GLASS_X);
		expect(mindClear(mind, GLASS_X, 15, -40, p.x, p.y + 1.26, p.z)).toBe(false);
		expect(onTarget(regult(GLASS_X), mind, p)).toBe(false);
	});
});

describe('the kill switch', () => {
	it('is on unless ?windowsight=off', () => {
		expect(windowSightEnabled('')).toBe(true);
		expect(windowSightEnabled('?windowsight=on')).toBe(true);
		expect(windowSightEnabled('?windowsight=off')).toBe(false);
	});
});
