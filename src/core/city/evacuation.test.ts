import { describe, expect, it } from 'vitest';
import { carOverlaps, deckCars, dressCity, entryAprons, parkedCars } from './dressing';
import {
	evacuate,
	MAX_THINGS_PER_BLOCK,
	MAX_THINGS_PER_BLOCK_LOW,
	obbOverlap,
	SMOKE_TOP,
	type Evacuation
} from './evacuation';
import { isCar, itemSize } from './kits';
import { CITY, cityLayout } from './layout';
import { levelsOf, macrossCity } from './levels';

// One run per seed and power, shared by every test: the city is built once.
const SEEDS = [5, 9, 29] as const;
const runs = SEEDS.map((seed) => {
	const layout = macrossCity(seed);
	const full = evacuate(layout, { lowPower: false }, dressCity(layout, { lowPower: false }));
	const lite = evacuate(layout, { lowPower: true }, dressCity(layout, { lowPower: true }));
	return { seed, layout, full, lite };
});

const box = (c: { item: string; x: number; z: number; yaw: number }) => ({
	x: c.x,
	z: c.z,
	yaw: c.yaw,
	hw: itemSize(c.item as never)[0] / 2,
	hd: itemSize(c.item as never)[2] / 2
});

describe('evacuate (#336)', () => {
	it('is the same every time, on a random stream of its own', () => {
		const layout = macrossCity(5);
		const placed = dressCity(layout, { lowPower: false });
		const again = evacuate(layout, { lowPower: false }, placed);
		expect(again).toEqual(runs[0]!.full);
		// Another seed is another evacuation, and the layout is never touched by it.
		expect(runs[1]!.full.smokes[0]!.x).not.toBe(runs[0]!.full.smokes[0]!.x);
		expect(macrossCity(5)).toEqual(layout);
	});

	it('lights two to four columns, fewer on a phone, each at the foot of a fire', () => {
		for (const { seed, full, lite } of runs) {
			expect(full.smokes.length, `seed ${seed}`).toBeGreaterThanOrEqual(2);
			expect(full.smokes.length, `seed ${seed}`).toBeLessThanOrEqual(4);
			expect(lite.smokes.length, `seed ${seed}`).toBeGreaterThanOrEqual(2);
			expect(lite.smokes.length).toBeLessThanOrEqual(full.smokes.length);
			expect(lite.smokes.reduce((n, s) => n + s.puffs.length, 0)).toBeLessThan(
				full.smokes.reduce((n, s) => n + s.puffs.length, 0)
			);
		}
	});

	it('keeps every puff inside the hold and under the ceiling’s girders', () => {
		const offenders: string[] = [];
		for (const { seed, full, lite } of runs)
			for (const e of [full, lite])
				for (const s of e.smokes)
					for (const p of s.puffs) {
						const bad =
							p.y - p.ry < 0 ||
							p.y + p.ry > SMOKE_TOP ||
							p.x - p.rx < CITY.x0 ||
							p.x + p.rx > CITY.x1 ||
							p.z - p.rx < CITY.z0 ||
							p.z + p.rx > CITY.z1;
						if (bad)
							offenders.push(`${seed}: ${p.x.toFixed(0)},${p.y.toFixed(0)},${p.z.toFixed(0)}`);
					}
		expect(offenders).toEqual([]);
	});

	it('lays out jams, and fewer cars on a phone', () => {
		for (const { seed, full, lite } of runs) {
			expect(full.cars.length, `seed ${seed}`).toBeGreaterThanOrEqual(12);
			expect(lite.cars.length).toBeLessThan(full.cars.length);
			expect(full.cars.some((c) => c.y > 1)).toBe(true);
			expect(full.cars.every((c) => isCar(c.item) && c.prop === -1)).toBe(true);
		}
	});

	it('keeps the ways up clear, and puts no car in a building, on another car or on a lamp', () => {
		const offenders: string[] = [];
		for (const { seed, layout, full, lite } of runs) {
			const aprons = entryAprons(layout);
			const others = [...parkedCars(layout), ...dressCity(layout, { lowPower: false })].filter(
				(p) => isCar(p.item)
			);
			for (const e of [full, lite])
				e.cars.forEach((c, i) => {
					if (aprons.some((a) => carOverlaps(c, a))) offenders.push(`${seed}: apron ${c.x},${c.z}`);
					if (c.y < 1) {
						for (const b of layout.buildings)
							for (const p of b.parts)
								if (carOverlaps(c, p)) offenders.push(`${seed}: building ${c.x},${c.z}`);
						for (const lamp of layout.props)
							if (lamp.kind === 'lamp' && Math.hypot(lamp.x - c.x, lamp.z - c.z) < 4) {
								// A lamp inside the car's footprint, a hand's width of paint allowed.
								const r = {
									x0: lamp.x - 0.3,
									x1: lamp.x + 0.3,
									z0: lamp.z - 0.3,
									z1: lamp.z + 0.3
								};
								if (carOverlaps(c, r)) offenders.push(`${seed}: lamp ${lamp.x},${lamp.z}`);
							}
					}
					e.cars.forEach((o, j) => {
						if (j > i && Math.abs(o.y - c.y) < 1 && obbOverlap(box(c), box(o)))
							offenders.push(`${seed}: car on car ${c.x},${c.z}`);
					});
					for (const o of others)
						if (Math.abs(o.y - c.y) < 1 && obbOverlap(box(c), box(o)))
							offenders.push(`${seed}: car on parked ${c.x},${c.z}`);
				});
		}
		expect(offenders).toEqual([]);
	});

	it('keeps the deck cars inside their lane, never at the road’s edge', () => {
		const offenders: string[] = [];
		let onDeck = 0;
		for (const { seed, layout, full } of runs) {
			const hw = layout.highway!;
			const placed = dressCity(layout, { lowPower: false });
			const existing = new Set(placed.map((p) => `${p.x},${p.z}`));
			for (const c of full.cars) {
				if (Math.abs(c.y - hw.y) > 0.01 || existing.has(`${c.x},${c.z}`)) continue;
				onDeck++;
				const span = hw.spans.find((s) => {
					const dx = c.x - s.x,
						dz = c.z - s.z;
					return Math.abs(dx * Math.sin(s.yaw) + dz * Math.cos(s.yaw)) <= s.length / 2 + 0.01;
				});
				if (!span) {
					offenders.push(`${seed}: off the spans`);
					continue;
				}
				const dx = c.x - span.x,
					dz = c.z - span.z;
				const across = Math.abs(dx * Math.cos(span.yaw) - dz * Math.sin(span.yaw));
				// Half its width and its turn, and a metre to spare, from the barrier.
				const [w, , d] = itemSize(c.item);
				const turn = Math.abs(Math.sin(c.yaw - span.yaw));
				if (
					across + (w / 2) * Math.abs(Math.cos(c.yaw - span.yaw)) + (d / 2) * turn >
					hw.width / 2 - 1
				)
					offenders.push(`${seed}: deck edge ${c.x},${c.z}`);
			}
		}
		expect(onDeck).toBeGreaterThan(0);
		expect(offenders).toEqual([]);
	});

	it('faces the highway’s jam the way the abandoned cars on its side of the road face (#2545)', () => {
		for (const { seed, layout, full, lite } of runs) {
			const hw = layout.highway!;
			// The side of the road each car on the deck keeps to, looking the way it faces.
			const sides = (cars: readonly { x: number; y: number; z: number; yaw: number }[]) =>
				cars
					.filter((c) => Math.abs(c.y - hw.y) < 0.01)
					.map((c) => {
						const s = hw.spans.find((q) => {
							const dx = c.x - q.x,
								dz = c.z - q.z;
							const along = dx * Math.sin(q.yaw) + dz * Math.cos(q.yaw);
							const across = dx * Math.cos(q.yaw) - dz * Math.sin(q.yaw);
							return Math.abs(along) <= q.length / 2 + 0.01 && Math.abs(across) <= hw.width / 2;
						})!;
						const across = (c.x - s.x) * Math.cos(s.yaw) - (c.z - s.z) * Math.sin(s.yaw);
						return across * Math.cos(c.yaw - s.yaw) > 0 ? 'right' : 'left';
					});
			const abandoned = new Set(sides(deckCars(layout)));
			expect(abandoned.size, `seed ${seed}: the abandoned cars keep to one side`).toBe(1);
			for (const e of [full, lite]) {
				const jam = sides(e.cars);
				expect(jam.length, `seed ${seed}`).toBeGreaterThanOrEqual(3);
				expect(new Set(jam), `seed ${seed}: the jam keeps to theirs`).toEqual(abandoned);
			}
		}
	});

	it('leaves a few things a block, none in a building, on a ramp or on a lamp, and fewer on a phone', () => {
		const offenders: string[] = [];
		for (const { seed, layout, full, lite } of runs) {
			const ramps = levelsOf(layout).ramps;
			for (const [e, cap] of [
				[full, MAX_THINGS_PER_BLOCK],
				[lite, MAX_THINGS_PER_BLOCK_LOW]
			] as const) {
				const perBlock = new Map<number, number>();
				for (const t of e.things) {
					perBlock.set(t.block, (perBlock.get(t.block) ?? 0) + 1);
					for (const b of layout.buildings)
						for (const p of b.parts)
							if (t.x > p.x0 && t.x < p.x1 && t.z > p.z0 && t.z < p.z1)
								offenders.push(`${seed}: ${t.kind} in a building`);
					if (
						ramps.some((r) => t.x > r.x0 - 8 && t.x < r.x1 + 8 && t.z > r.z0 - 8 && t.z < r.z1 + 8)
					)
						offenders.push(`${seed}: ${t.kind} on a ramp`);
					for (const p of layout.props)
						if (p.kind === 'lamp' && Math.hypot(p.x - t.x, p.z - t.z) < 0.6)
							offenders.push(`${seed}: ${t.kind} on a lamp`);
				}
				for (const [block, n] of perBlock)
					if (n > cap) offenders.push(`${seed}: block ${block} has ${n}`);
			}
			expect(full.things.length, `seed ${seed}`).toBeGreaterThan(10);
			expect(lite.things.length).toBeLessThan(full.things.length);
		}
		expect(offenders).toEqual([]);
	});

	it('scatters rubble and glass only round the fires', () => {
		const offenders: string[] = [];
		for (const { seed, full } of runs) {
			const near = (e: Evacuation) =>
				e.debris.every((d) => {
					const s = e.smokes[d.smoke]!;
					return Math.hypot(d.x - s.x, d.z - s.z) <= 8.5;
				});
			if (!near(full)) offenders.push(`${seed}: debris far from its fire`);
			expect(full.debris.length).toBeGreaterThan(0);
		}
		expect(offenders).toEqual([]);
	});

	it('does the same on a flat city', () => {
		const layout = cityLayout(5);
		const e = evacuate(layout, { lowPower: false }, dressCity(layout, { lowPower: false }));
		expect(e.smokes.length).toBeGreaterThanOrEqual(2);
	});
});
