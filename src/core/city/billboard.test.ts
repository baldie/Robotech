import { describe, expect, it } from 'vitest';
import { BILLBOARD, missMacross, POSTER } from './billboard';
import { cityLayout as buildLayout, SIDEWALK } from './layout';
import { streetDoorsOf } from './interior';
import { pickBillboard } from './pick';
import { cityLayout } from './city.fixtures';

const SEEDS = Array.from({ length: 8 }, (_, i) => i * 7919 + 3);
// A city takes a while to lay out: each seed's once for the whole file.
const cities = new Map<number, ReturnType<typeof cityLayout>>();
const city = (seed: number) => {
	let layout = cities.get(seed);
	if (!layout) cities.set(seed, (layout = cityLayout(seed)));
	return layout;
};

describe('the Miss Macross billboard (#271)', () => {
	it('stands on every city, exactly one, and the same for the same seed', () => {
		for (const seed of SEEDS) {
			const layout = city(seed);
			const a = missMacross(layout);
			expect(a.billboard, `seed ${seed}`).not.toBeNull();
			expect(missMacross(buildLayout(seed))).toEqual(a);
		}
	});

	it('stands on legs on a flat roof beside the boulevard, facing the approach over the roofs in front', () => {
		for (const seed of SEEDS) {
			const layout = city(seed);
			const board = missMacross(layout).billboard!;
			const boulevard = layout.streets.find((s) => s.median > 0)!;
			const b = layout.buildings[board.building]!;
			const base = b.parts[0]!;
			const top = b.parts.at(-1)!;
			expect(board.yaw).toBe(-Math.PI / 2);
			expect(top.shape).toBe('box');
			// On the roof, whole, its legs under it.
			expect(board.x).toBeGreaterThan(top.x0);
			expect(board.x).toBeLessThan(top.x1);
			expect(board.z - board.width / 2).toBeGreaterThanOrEqual(top.z0);
			expect(board.z + board.width / 2).toBeLessThanOrEqual(top.z1);
			expect(board.y).toBe(top.y1 + BILLBOARD.legs);
			// The building is on the boulevard's building line.
			const line = boulevard.width / 2 + SIDEWALK;
			const near = Math.min(
				Math.abs(base.z0 - (boulevard.at + line)),
				Math.abs(base.z1 - (boulevard.at - line))
			);
			expect(near).toBeLessThan(0.5);
			// Nothing in front for `sight` metres stands above its bottom edge.
			for (const [i, other] of layout.buildings.entries()) {
				if (i === board.building) continue;
				for (const p of other.parts) {
					const inFront =
						p.x1 >= board.x - BILLBOARD.sight &&
						p.x0 <= board.x &&
						p.z1 >= board.z - board.width / 2 &&
						p.z0 <= board.z + board.width / 2;
					if (inFront) expect(p.y1, `seed ${seed}`).toBeLessThanOrEqual(board.y);
				}
			}
		}
	});

	it('is down the boulevard from where the fighter comes in, most cities past fromX', () => {
		let past = 0;
		for (const seed of SEEDS) {
			const board = missMacross(city(seed)).billboard!;
			if (board.x >= BILLBOARD.fromX) past++;
		}
		expect(past).toBeGreaterThanOrEqual(SEEDS.length - 1);
		// Never behind where the fighter comes in.
		for (const seed of SEEDS)
			expect(missMacross(city(seed)).billboard!.x).toBeGreaterThanOrEqual(BILLBOARD.minX);
	});

	it('pastes up to three posters on blank walls along the boulevard, clear of the doors', () => {
		let total = 0;
		for (const seed of SEEDS) {
			const layout = city(seed);
			const { posters } = missMacross(layout);
			expect(posters.length).toBeLessThanOrEqual(POSTER.count);
			total += posters.length;
			for (const p of posters) {
				const base = layout.buildings[p.building]!.parts[0]!;
				expect(base.shops).toBe(false);
				expect(p.x - p.width / 2).toBeGreaterThan(base.x0);
				expect(p.x + p.width / 2).toBeLessThan(base.x1);
				for (const d of streetDoorsOf(layout, p.building)) {
					if (Math.abs(d.a[1] - p.z) > 0.5) continue;
					const lo = Math.min(d.a[0], d.b[0]),
						hi = Math.max(d.a[0], d.b[0]);
					expect(p.x + p.width / 2 < lo || p.x - p.width / 2 > hi).toBe(true);
				}
			}
		}
		// Most cities have a blank wall or two near it.
		expect(total).toBeGreaterThan(SEEDS.length);
	});
});

describe('pickBillboard (#271): standard since David kept it', () => {
	it('is on by default, and `?billboard=off` is a kill switch', () => {
		expect(pickBillboard('')).toBe(true);
		expect(pickBillboard('?biome=city')).toBe(true);
		expect(pickBillboard('?billboard=on')).toBe(true);
		expect(pickBillboard('?billboard=off')).toBe(false);
		expect(pickBillboard('?billboard=0')).toBe(false);
		expect(pickBillboard('?billboard=false')).toBe(false);
	});
});
