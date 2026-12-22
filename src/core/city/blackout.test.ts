import { describe, expect, it } from 'vitest';
import {
	BLACKOUT,
	Blackout,
	feedsOf,
	isStreetLamp,
	isTransformerPole,
	lampLight,
	TRANSFORMER_POLES,
	transformerAt
} from './blackout';
import { Breakables, breakKindOf } from './breakables';
import { dressCity, type Placement } from './dressing';
import { itemSize, type ItemRef } from './kits';
import { macrossCity } from './levels';
import { LAMP_ITEMS, UTILITY_POLE_ITEM } from './streetProps';

const at = (item: ItemRef, x: number, z: number, yaw = 0, y = 0): Placement => ({
	item,
	x,
	y,
	z,
	yaw,
	scale: 1,
	prop: -1
});

/** A street along x: a utility pole at 0, lamps every 30 m both kerbs, one across the block. */
function street() {
	const pole = at(UTILITY_POLE_ITEM, 0, 0);
	const sameKerb = [30, 60, 90, -35].map((x) => at('jsprops/light', x, 0));
	const farKerb = at('megaprops/lamp', 15, 12, Math.PI);
	const nextStreet = at('jsprops/light', 10, 60);
	const crossStreet = at('jsprops/light', 0, 8, Math.PI / 2);
	const terrace = at('jsprops/light', 20, 0, 0, 4);
	const bench = at('jsprops/bench', 5, 0);
	return {
		pole,
		sameKerb,
		farKerb,
		nextStreet,
		crossStreet,
		terrace,
		all: [pole, ...sameKerb, farKerb, nextStreet, crossStreet, terrace, bench]
	};
}

describe('transformer pops (#1055): which lamps a pole feeds', () => {
	it('every transformer pole topples as a pole and is a street lamp itself', () => {
		for (const item of TRANSFORMER_POLES) {
			expect(breakKindOf(item), item).toBe('pole');
			expect(isStreetLamp(item), item).toBe(true);
		}
	});

	it('every street lamp kind topples as a pole, and only the utility pole carries a transformer', () => {
		for (const item of LAMP_ITEMS) {
			expect(isStreetLamp(item), item).toBe(true);
			expect(breakKindOf(item), item).toBe('pole');
			expect(isTransformerPole(item), item).toBe(item === UTILITY_POLE_ITEM);
		}
		expect(isStreetLamp('jsprops/bench')).toBe(false);
	});

	it('its own lamp at once, then its street within reach, nearest first, 0.12 s apart', () => {
		const s = street();
		const feeds = feedsOf(s.pole, s.all);
		expect(feeds.map((f) => f.lamp)).toEqual([
			s.pole,
			s.farKerb, // 19.2 m
			s.sameKerb[0], // 30 m, then x -35
			s.sameKerb[3],
			s.sameKerb[1] // 60 m: on the edge of reach
		]);
		expect(feeds.map((f) => f.delayMs)).toEqual([0, 120, 240, 360, 480]);
	});

	it('leaves out the next street over, a cross street, a terrace and anything past reach', () => {
		const s = street();
		const lamps = feedsOf(s.pole, s.all).map((f) => f.lamp);
		for (const p of [s.nextStreet, s.crossStreet, s.terrace, s.sameKerb[2]!])
			expect(lamps).not.toContain(p);
	});

	it('works the same along z', () => {
		const pole = at(UTILITY_POLE_ITEM, 0, 0, Math.PI / 2);
		const lamp = at('jsprops/light', 0, 40, -Math.PI / 2);
		const aside = at('jsprops/light', 40, 0, Math.PI / 2);
		expect(feedsOf(pole, [pole, lamp, aside]).map((f) => f.lamp)).toEqual([pole, lamp]);
	});

	it('pops high on the pole', () => {
		const p = at(UTILITY_POLE_ITEM, 3, 4);
		const t = transformerAt(p);
		expect([t.x, t.z]).toEqual([3, 4]);
		expect(t.y).toBeCloseTo(itemSize(UTILITY_POLE_ITEM)[1] * BLACKOUT.transformerAt, 6);
	});

	it('in a real city, utility poles stand on shotengai streets and each feeds a lamp or more', () => {
		const placements = dressCity(macrossCity(5), { lowPower: false });
		const poles = placements.filter((p) => isTransformerPole(p.item));
		expect(poles.length).toBeGreaterThan(0);
		const fed = poles.map((p) => feedsOf(p, placements).length - 1);
		// Most poles have a neighbour lamp on their street; none feeds the whole city.
		expect(fed.filter((n) => n > 0).length / fed.length).toBeGreaterThan(0.5);
		const lamps = placements.filter((p) => isStreetLamp(p.item)).length;
		for (const n of fed) expect(n).toBeLessThan(Math.min(12, lamps));
	});
});

describe('a dying lamp (#1055)', () => {
	it('is lit before, flickers twice, then is out for good', () => {
		const seen = [-1, 0, 49, 50, 109, 110, 159, 160, 229, 230, 5000].map((t) => lampLight(t));
		expect(seen).toEqual([1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0]);
	});

	it('on low power goes straight out', () => {
		expect([-1, 0, 50, 170, 5000].map((t) => lampLight(t, true))).toEqual([1, 0, 0, 0, 0]);
	});
});

describe('the blackout over a run (#1055)', () => {
	it('a trip sets its lamps dying in turn and they stay dark', () => {
		const s = street();
		const b = new Blackout(s.all);
		expect(b.trip(s.pole, 1000)).toBe(true);
		expect(b.light(s.pole, 999)).toBe(1);
		expect(b.light(s.pole, 1000)).toBe(0);
		expect(b.light(s.sameKerb[0]!, 1100)).toBe(1); // its turn is 1240
		expect(b.light(s.sameKerb[0]!, 1240)).toBe(0);
		for (const p of feedsOf(s.pole, s.all)) expect(b.light(p.lamp, 60_000)).toBe(0);
		expect(b.light(s.nextStreet, 60_000)).toBe(1);
	});

	it('a pole pops once; a lamp two poles feed dies at the first one to reach it', () => {
		const s = street();
		const other = at(UTILITY_POLE_ITEM, 70, 0);
		const b = new Blackout([...s.all, other]);
		b.trip(s.pole, 0);
		expect(b.trip(s.pole, 500)).toBe(false);
		b.trip(other, 100);
		// The lamp at x 90, out of the first pole's reach, is 20 m from the second: 100 + 240 ms.
		expect(b.light(s.sameKerb[2]!, 339)).toBe(1);
		expect(b.light(s.sameKerb[2]!, 340)).toBe(0);
	});

	it('a second pole the first one fed still darkens its own stretch (#2543)', () => {
		const pole = at(UTILITY_POLE_ITEM, 0, 0);
		const second = at(UTILITY_POLE_ITEM, 40, 0);
		const far = at('jsprops/light', 80, 0); // out of the first pole's reach
		const b = new Blackout([pole, second, far]);
		b.trip(pole, 0);
		expect(b.light(second, 4000)).toBe(0); // its lamp died with the first pole's block
		expect(b.light(far, 4000)).toBe(1);
		b.trip(second, 5000);
		expect(b.light(far, 60_000)).toBe(0);
		expect(b.light(second, 5060)).toBe(0); // dead already: it does not flicker again
		expect(b.trip(second, 6000)).toBe(false);
	});

	it('a pole felled before its fed lamp died is left to its pop: no fizz after it (#2543)', () => {
		const pole = at(UTILITY_POLE_ITEM, 0, 0);
		const second = at(UTILITY_POLE_ITEM, 40, 0);
		const b = new Blackout([pole, second]);
		b.trip(pole, 0); // the second's lamp is due at 120
		b.trip(second, 50);
		expect(b.light(second, 50)).toBe(0);
		expect(b.dying(10_000)).toEqual([]);
	});

	it("tells the ear of each lamp as it starts to die, once, the pole's own left to its pop", () => {
		const s = street();
		const b = new Blackout(s.all);
		b.trip(s.pole, 0);
		expect(b.dying(0)).toEqual([]);
		expect(b.dying(130)).toEqual([s.farKerb]);
		expect(b.dying(130)).toEqual([]);
		expect(b.dying(10_000)).toEqual([s.sameKerb[0], s.sameKerb[3], s.sameKerb[1]]);
		b.reset();
		expect(b.dying(10_000)).toEqual([]);
	});

	it('only a transformer pole trips', () => {
		const s = street();
		const b = new Blackout(s.all);
		expect(b.trip(s.sameKerb[0]!, 0)).toBe(false);
		expect(b.any).toBe(false);
	});

	it('names the items to write while they flicker, once more as they settle, then nothing', () => {
		const s = street();
		const b = new Blackout(s.all);
		expect(b.changed(0).size).toBe(0);
		b.trip(s.pole, 0);
		const items = new Set([UTILITY_POLE_ITEM, 'jsprops/light', 'megaprops/lamp']);
		expect(b.changed(10)).toEqual(items);
		expect(b.changed(400)).toEqual(items);
		expect(b.changed(10_000)).toEqual(items); // settled: written this once more
		expect(b.changed(10_016)).toEqual(items); // the frame after
		expect(b.changed(10_032).size).toBe(0);
	});

	it('a new run lights them all again', () => {
		const s = street();
		const b = new Blackout(s.all);
		b.trip(s.pole, 0);
		expect(b.reset().has('jsprops/light')).toBe(true);
		expect(b.light(s.pole, 9999)).toBe(1);
		expect(b.trip(s.pole, 10)).toBe(true);
	});

	it('a felled pole trips at the moment the breakables start it', () => {
		const s = street();
		const core = new Breakables(s.all, { lowPower: false });
		const b = new Blackout(s.all);
		core.hit('stomp', { x: 0, y: 0, z: 0 }, 0);
		let tripped = false;
		for (let now = 0; now < 500 && !tripped; now += 16)
			for (const { placement: p } of core.started(now))
				if (isTransformerPole(p.item)) tripped = b.trip(p, core.stateOf(p)!.at);
		expect(tripped).toBe(true);
	});
});
