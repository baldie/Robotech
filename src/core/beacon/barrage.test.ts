// The Destroid barrage's warning (#1618): the zone, the warning window, the
// pilot in the zone, and who its rounds and fallen buildings hurt in a shared world.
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
	inZone,
	pilotAt,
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

describe('the warning switch (#1618, #1727: on since card #1694)', () => {
	it('is on by default, giving the rules its tuning; `?barragewarn=off` is its kill switch', () => {
		expect(barrageWarn('')).toEqual(BARRAGE);
		expect(barrageWarn('?barragewarn=wail')).toEqual(BARRAGE);
		expect(barrageWarn('?barragewarn=off')).toBeNull();
		expect(barrageWarn('?barragewarn=OFF')).toBeNull();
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

describe('the pilot in the zone (#1727): the alert goes red', () => {
	const zone = (): BarrageZone | null => barrageZone(planted(), 11_000);
	const at = (d: number, y = 0) => ({ x: onRoof.x + d, y, z: onRoof.z });

	it('inside a building in the ring: in, with the building, how far out and the way out', () => {
		const a = inZone(zone(), { x: 90, y: 0, z: 20 }, roofs);
		expect(a?.building).toBe(hall.building);
		// 70 m from the beacon on plan, straight out along +x.
		expect(a!.clear).toBeCloseTo(BEACON.markRadius - 70, 6);
		expect(a!.away).toBeCloseTo(Math.PI / 2, 6);
		// An upper floor counts too.
		expect(inZone(zone(), { x: 90, y: 8, z: 20 }, roofs)?.building).toBe(hall.building);
	});

	it('outdoors in the ring (the street, a roof, the planter on theirs): in, with no building', () => {
		for (const p of [{ x: 90, y: 0, z: 60 }, { x: 90, y: 12, z: 20 }, onRoof]) {
			const a = inZone(zone(), p, roofs);
			expect(a).not.toBeNull();
			expect(a!.building).toBeNull();
		}
	});

	it('either side of the ring edge, indoors and out: in up to the edge, out past it', () => {
		const r = BEACON.markRadius;
		const edgeHall: RoofPart = {
			building: 8,
			x0: onRoof.x + r - 5,
			x1: onRoof.x + r + 5,
			z0: 0,
			z1: 40,
			y0: 0,
			y1: 12
		};
		const all = [...roofs, edgeHall];
		expect(inZone(zone(), at(r - 0.01), all)?.building).toBe(8);
		expect(inZone(zone(), at(r), all)?.clear).toBeCloseTo(0, 6);
		expect(inZone(zone(), at(r + 0.01), all)).toBeNull();
		expect(inZone(zone(), at(-(r - 0.01)), all)?.building).toBeNull();
		expect(inZone(zone(), at(-(r + 0.01)), all)).toBeNull();
		// High over the ring (a fighter overhead): still in; whatever the height, the zone is on plan.
		expect(inZone(zone(), at(r - 1, 300), all)).not.toBeNull();
	});

	it('no barrage or no pilot: never in', () => {
		expect(inZone(null, { x: 90, y: 0, z: 20 }, roofs)).toBeNull();
		expect(inZone(zone(), null, roofs)).toBeNull();
	});

	it('every kind of pilot is placed: on foot or at the wheel their soles, in the machine its position', () => {
		const soles = { x: 1, y: 2, z: 3 };
		const machine = { x: 9, y: 9, z: 9 };
		expect(pilotAt({ foot: { position: soles }, craft: { position: machine } })).toBe(soles);
		expect(pilotAt({ foot: null, craft: { position: machine } })).toBe(machine);
	});
});

describe("the step's view (#1618): plain data for the wire", () => {
	it('the siren starts the step the beacon is planted, then the zone goes on without it', () => {
		const b = planted();
		const first = barrageView(carried, b, 10_000, onRoof, roofs);
		expect(first?.siren).toBe(true);
		expect(first!.warn).toBe(true);
		expect(first!.inZone).toEqual({ clear: BEACON.markRadius, away: 0, building: null });
		const next = barrageView(b, b, 10_100, { x: 90, y: 0, z: 20 }, roofs)!;
		expect(next.siren).toBeUndefined();
		expect(next.inZone?.building).toBe(hall.building);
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
