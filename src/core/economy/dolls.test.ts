// The Endless economy's dolls (#1822): worth, size, and arriving over time.
import { describe, expect, it } from 'vitest';
import { macrossCity } from '../city/levels';
import { protocultureCounts } from '../city/protoculture';
import { isRoofDollId, roofDolls, ROOF_DOLLS } from '../city/roofDolls';
import { roofAccess } from '../city/stairFrame';
import {
	DOLLS,
	dollFresh,
	dollOrder,
	dollOut,
	dollScale,
	dollsDown,
	dollWorth,
	startDolls,
	waveDolls,
	type DollOrder
} from './dolls';

/** A made-up city: ten indoor buildings holding 1 or 2, eight roofs. */
const order: DollOrder = {
	indoor: Array.from({ length: 40 }, (_, i) => ({ building: i, count: (i % 2) + 1 })),
	roofs: [100, 101, 102, 103, 104, 105, 106, 107, 108, 109],
	spots: []
};

/** Protoculture out in `d` for `o`: indoor dolls by their counts, 4 a roof. */
const worthOut = (d: ReturnType<typeof startDolls>, o = order) =>
	d.indoor.reduce((n, b) => n + 2 * o.indoor.find((h) => h.building === b)!.count, 0) +
	4 * d.roofs.length;

describe('what a doll is worth, and how big it stands (#1822)', () => {
	it('is worth 2 indoors, 4 on a roof or behind a window', () => {
		expect(dollWorth('12.0')).toBe(2);
		expect(dollWorth('12.3')).toBe(2);
		expect(dollWorth('12.r')).toBe(4);
		expect(dollWorth('12.w')).toBe(4);
	});

	it('stands half again as tall when worth 4, only with the economy', () => {
		expect(dollScale('12.r', true)).toBe(1.5);
		expect(dollScale('12.w', true)).toBe(1.5);
		expect(dollScale('12.2', true)).toBe(1);
		expect(dollScale('12.r', false)).toBe(1);
	});
});

describe('the dolls arrive over time (#1822)', () => {
	it('starts with about 30 indoor dolls and 6 rooftop ones', () => {
		const d = startDolls(order);
		const indoor = d.indoor.reduce((n, b) => n + order.indoor[b]!.count, 0);
		expect(indoor).toBeGreaterThanOrEqual(DOLLS.startIndoor);
		expect(indoor).toBeLessThan(DOLLS.startIndoor + 2);
		expect(d.roofs).toEqual(order.roofs.slice(0, 6));
	});

	it('brings about 10 Protoculture a cleared wave, a roof among it, glinting', () => {
		const start = startDolls(order);
		const next = waveDolls(start, order, 5000);
		const brought = worthOut(next) - worthOut(start);
		expect(brought).toBeGreaterThanOrEqual(DOLLS.waveWorth);
		expect(brought).toBeLessThanOrEqual(DOLLS.waveWorth + 3);
		expect(next.roofs.length).toBe(start.roofs.length + 1);
		expect(next.freshAt).toBe(5000);
		const roof = next.roofs.at(-1)!;
		expect(dollFresh(next, { id: `${roof}.r`, building: roof })).toBe(true);
		const room = next.indoor.at(-1)!;
		expect(dollFresh(next, { id: `${room}.0`, building: room })).toBe(true);
		expect(dollFresh(next, { id: '0.0', building: 0 })).toBe(false);
	});

	it('brings about 10 for each active player', () => {
		const start = startDolls(order);
		const two = waveDolls(start, order, 0, 2);
		expect(worthOut(two) - worthOut(start)).toBeGreaterThanOrEqual(2 * DOLLS.waveWorth);
		expect(two.roofs.length).toBe(start.roofs.length + 2);
	});

	it('never brings one to a building that is down; one out already stays out', () => {
		const start = startDolls(order);
		const nextRoof = order.roofs[6]!;
		const down = dollsDown(dollsDown(start, nextRoof), start.indoor[0]!);
		const next = waveDolls(down, order, 0);
		expect(next.roofs).not.toContain(nextRoof);
		expect(next.roofs).toContain(order.roofs[7]);
		expect(next.indoor).toContain(start.indoor[0]);
	});

	it('runs on when the roofs run out, and stops with nothing left', () => {
		let d = startDolls(order);
		for (let k = 0; k < 60; k++) d = waveDolls(d, order, k);
		expect(d.roofs.length).toBe(order.roofs.length);
		expect(d.indoor.length).toBe(order.indoor.length);
		expect(waveDolls(d, order, 99).fresh).toEqual([]);
	});

	it('shows a window doll always, an indoor or rooftop one once its building’s have come', () => {
		const d = startDolls(order);
		expect(dollOut(d, { id: '39.w', building: 39 })).toBe(true);
		expect(dollOut(d, { id: '0.2', building: 0 })).toBe(true);
		expect(dollOut(d, { id: '39.2', building: 39 })).toBe(false);
		expect(dollOut(d, { id: '100.r', building: 100 })).toBe(true);
		expect(dollOut(d, { id: '109.r', building: 109 })).toBe(false);
	});

	it('puts about a third of a real city’s dolls out at the start, about 90 Protoculture', () => {
		const layout = macrossCity(7);
		const o = dollOrder(layout);
		const all = [...protocultureCounts(layout).values()].reduce((a, b) => a + b, 0);
		const start = startDolls(o);
		const indoor = start.indoor.reduce((n, b) => n + protocultureCounts(layout).get(b)!, 0);
		expect(indoor / all).toBeGreaterThan(0.15);
		expect(indoor / all).toBeLessThan(0.3);
		expect(worthOut(start, o)).toBeGreaterThan(75);
		expect(worthOut(start, o)).toBeLessThan(100);
		expect(dollOrder(layout)).toBe(o);
	});
});

describe('rooftop dolls (#1822)', () => {
	const layout = macrossCity(7);
	const dolls = roofDolls(layout);

	it('stand on roofs a stair comes out on, in the apron before the headhouse door', () => {
		expect(dolls.length).toBeGreaterThan(40);
		for (const d of dolls) {
			expect(isRoofDollId(d.id)).toBe(true);
			const a = roofAccess(layout.seed, d.building, layout.buildings[d.building]!)!;
			expect(a).not.toBeNull();
			expect(d.y).toBe(a.y);
			const { apron } = a;
			expect(d.x).toBeGreaterThanOrEqual(apron.x0 - 1e-6);
			expect(d.x).toBeLessThanOrEqual(apron.x1 + 1e-6);
			expect(d.z).toBeGreaterThanOrEqual(apron.z0 - 1e-6);
			expect(d.z).toBeLessThanOrEqual(apron.z1 + 1e-6);
		}
	});

	it('keep their roofs’ lots apart (#439 rule 1), the same for the same city', () => {
		const lot = (b: number) => layout.buildings[b]!.lot;
		const gap = (a: number, b: number) => {
			const p = lot(a),
				q = lot(b);
			return Math.hypot(
				Math.max(0, p.x0 - q.x1, q.x0 - p.x1),
				Math.max(0, p.z0 - q.z1, q.z0 - p.z1)
			);
		};
		for (let i = 0; i < dolls.length; i++)
			for (let j = i + 1; j < dolls.length; j++)
				expect(gap(dolls[i]!.building, dolls[j]!.building)).toBeGreaterThanOrEqual(
					ROOF_DOLLS.spacing - 1e-6
				);
		expect(roofDolls(layout)).toBe(dolls);
	});
});
