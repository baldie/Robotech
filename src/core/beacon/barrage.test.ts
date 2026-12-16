// The Destroid barrage's warning (#1618): the zone, the warning window, the
// indoor alert, and who its rounds and fallen buildings hurt in a shared world.
import { describe, expect, it } from 'vitest';
import { DEATH } from '../death/death';
import {
	BARRAGE,
	barrageView,
	barrageWarn,
	barrageZone,
	caughtIn,
	fellHarms,
	firstLandAt,
	indoorAlert,
	pickBarrageWarn,
	warned,
	type BarrageZone
} from './barrage';
import {
	BEACON,
	createBeacon,
	plant,
	volley,
	type Beacon,
	type BeaconTuning,
	type RoofPart
} from './beacon';
import { cutFlight, DESTROID_CUT, withCut } from './cutscene';

const roof: RoofPart = { building: 4, x0: 0, x1: 40, z0: 0, z1: 40, y0: 0, y1: 20 };
// A hall 60 m off the beacon's roof, inside the ring, 12 m tall with nothing on top.
const hall: RoofPart = { building: 7, x0: 70, x1: 110, z0: 0, z1: 40, y0: 0, y1: 12 };
const roofs = [roof, hall];
const onRoof = { x: 20, y: 20, z: 20 };
const post = { from: { x: 400, y: 0, z: 20 }, post: { x: 358, y: 0, z: 20 } };
const carried: Beacon = { ...createBeacon(), phase: 'carried' };
const planted = (t: BeaconTuning = BEACON, clock = 10_000) =>
	plant(carried, onRoof, roofs, clock, post, t);

describe('the warning switch (#1618, Options > Experimental > Barrage warning)', () => {
	it('is off by default; alarm and wail turn it on, and give the rules its tuning', () => {
		expect(pickBarrageWarn('')).toBe('off');
		expect(pickBarrageWarn('?barragewarn=alarm')).toBe('alarm');
		expect(pickBarrageWarn('?barragewarn=WAIL')).toBe('wail');
		expect(pickBarrageWarn('?barragewarn=nonsense')).toBe('off');
		expect(barrageWarn('')).toBeNull();
		expect(barrageWarn('?barragewarn=alarm')).toEqual(BARRAGE);
		expect(barrageWarn('?barragewarn=wail')).toEqual(BARRAGE);
	});
});

describe('when the first round can land (#1618)', () => {
	it('before the volley leaves: its fire time plus the quickest flight, the cut rounds slower', () => {
		const s = planted().strike!;
		const quick = Math.min(BEACON.shellMs, BEACON.spacingMs + BEACON.missileMs);
		expect(firstLandAt(s)).toBe(s.fireAt + quick);
		const slow = cutFlight(BEACON, DESTROID_CUT);
		const cutQuick = Math.min(slow.shellMs, slow.spacingMs + slow.missileMs);
		const cut = withCut(planted(), { at: post.from, yaw: 0 }, DESTROID_CUT).strike!;
		expect(firstLandAt(cut, BEACON, DESTROID_CUT)).toBe(cut.fireAt + cutQuick);
	});

	it('once it has left: the first round down; a held fire never lands', () => {
		const s = planted().strike!;
		const rounds = volley(s.post, onRoof, [{ x: 150, y: 0, z: 20 }], s.fireAt, 3);
		const first = Math.min(...rounds.map((r) => r.landAt));
		expect(firstLandAt({ ...s, rounds })).toBe(first);
		expect(firstLandAt({ ...s, held: true })).toBe(Infinity);
	});
});

describe('the warning is never short (#1618)', () => {
	it('a strike that would land early is held back to warnMs after the plant', () => {
		const brisk: BeaconTuning = { ...BEACON, arriveMs: 0, walkSpeed: 1e6, aimMs: 0 };
		const b = planted(brisk);
		expect(firstLandAt(b.strike!, brisk) - b.planted!.clock).toBeLessThan(BARRAGE.warnMs);
		const w = warned(b, BARRAGE, brisk);
		expect(firstLandAt(w.strike!, brisk) - w.planted!.clock).toBe(BARRAGE.warnMs);
		expect(w.strike!.fireAt).toBeGreaterThan(b.strike!.fireAt);
	});

	it("today's strikes already warn longer, and are left as they are, walk-out or cut", () => {
		const b = planted();
		expect(firstLandAt(b.strike!) - 10_000).toBeGreaterThan(BARRAGE.warnMs);
		expect(warned(b)).toBe(b);
		const cut = withCut(b, { at: post.from, yaw: 0 }, DESTROID_CUT);
		expect(firstLandAt(cut.strike!, BEACON, DESTROID_CUT) - 10_000).toBeGreaterThan(BARRAGE.warnMs);
		expect(warned(cut, BARRAGE, BEACON, DESTROID_CUT)).toBe(cut);
		// Not planted: nothing to hold.
		expect(warned(carried)).toBe(carried);
	});
});

describe("the barrage's zone (#1618)", () => {
	it('from the plant, a warning ring round the beacon as wide as its marks', () => {
		const b = planted();
		const land = firstLandAt(b.strike!);
		const z = barrageZone(b, 10_000 + 1000)!;
		expect(z).toEqual({
			at: b.planted!.at,
			radius: BEACON.markRadius,
			warn: true,
			left: land - 11_000
		});
		expect(BARRAGE.radius).toBe(BEACON.markRadius);
	});

	it('the warning ends as the first round lands; the ring stays till the strike is spent', () => {
		const b = planted();
		const land = firstLandAt(b.strike!);
		const z = barrageZone(b, land);
		expect(z).not.toBeNull();
		expect(z!.warn).toBe(false);
		expect(z!.left).toBe(0);
		expect(barrageZone({ ...b, phase: 'spent' }, land + 1)).toBeNull();
		expect(barrageZone(carried, 0)).toBeNull();
		expect(barrageZone(null, 0)).toBeNull();
	});
});

describe('the indoor alert (#1618)', () => {
	const zone = (): BarrageZone | null => barrageZone(planted(), 11_000);

	it('a pilot inside a building in the ring is told the way out; on a roof, the street or past the ring, not', () => {
		const a = indoorAlert(zone(), { x: 90, y: 0, z: 20 }, roofs);
		expect(a?.building).toBe(hall.building);
		// 70 m from the beacon on plan, straight out along +x.
		expect(a!.clear).toBeCloseTo(BEACON.markRadius - 70, 6);
		expect(a!.away).toBeCloseTo(Math.PI / 2, 6);
		// An upper floor counts too.
		expect(indoorAlert(zone(), { x: 90, y: 8, z: 20 }, roofs)?.building).toBe(hall.building);
		// Out on a roof, on the street, past the ring, or with no barrage: no alert.
		expect(indoorAlert(zone(), { x: 90, y: 12, z: 20 }, roofs)).toBeNull();
		expect(indoorAlert(zone(), { x: 90, y: 0, z: 60 }, roofs)).toBeNull();
		const far: RoofPart = { ...hall, building: 8, x0: 300, x1: 340 };
		expect(indoorAlert(zone(), { x: 320, y: 0, z: 20 }, [...roofs, far])).toBeNull();
		expect(indoorAlert(null, { x: 90, y: 0, z: 20 }, roofs)).toBeNull();
		expect(indoorAlert(zone(), null, roofs)).toBeNull();
	});
});

describe("the step's view (#1618): plain data for the wire", () => {
	it('the siren starts the step the beacon is planted, then the zone goes on without it', () => {
		const b = planted();
		const first = barrageView(carried, b, 10_000, onRoof, roofs);
		expect(first?.siren).toBe(true);
		expect(first!.warn).toBe(true);
		expect(first!.alert).toBeNull();
		const next = barrageView(b, b, 10_100, { x: 90, y: 0, z: 20 }, roofs)!;
		expect(next.siren).toBeUndefined();
		expect(next.alert?.building).toBe(hall.building);
		expect(JSON.parse(JSON.stringify(next))).toEqual(next);
		expect(structuredClone(next)).toEqual(next);
		expect(barrageView(carried, carried, 0, onRoof, roofs)).toBeNull();
	});
});

describe('who the barrage hurts in a shared world (#1618, spec section 7.4)', () => {
	it('its rounds kill every player on foot in reach, teammates too; one in a machine or far off lives', () => {
		const landed = [{ x: 150, y: 0, z: 20 }];
		const killed = caughtIn(
			landed,
			[
				{ id: 1, soles: onRoof },
				{ id: 2, soles: { x: 153, y: 0, z: 22 } },
				{ id: 3, soles: { x: 260, y: 0, z: 20 } },
				{ id: 4, soles: null }
			],
			DEATH
		);
		expect(killed).toEqual([2]);
	});

	it('a building the barrage or a foe fells harms everyone; one a player fells, only that player', () => {
		expect(fellHarms({ kind: 'barrage' }, 1)).toBe(true);
		expect(fellHarms({ kind: 'barrage' }, 2)).toBe(true);
		expect(fellHarms({ kind: 'foe' }, 2)).toBe(true);
		expect(fellHarms({ kind: 'player', id: 1 }, 1)).toBe(true);
		expect(fellHarms({ kind: 'player', id: 1 }, 2)).toBe(false);
	});
});
