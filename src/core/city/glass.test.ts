import { describe, expect, it } from 'vitest';
import { facadeGlass } from './facade';
import {
	Debris,
	GLASS,
	Glass,
	Glitter,
	Panes,
	reachOf,
	VARIANTS,
	worstTriangles,
	type Break
} from './glass';
import { SIDEWALK, type Building, type CityLayout, type Part } from './layout';
import { pickGlass } from './pick';

const part = (over: Partial<Part>): Part => ({
	x0: 0,
	x1: 60,
	z0: 0,
	z1: 30,
	y0: 0,
	y1: 4.4,
	shape: 'box',
	facade: 'plain',
	color: 0,
	shops: false,
	...over
});

/** One block: a shop storey, a curtain-walled tower over it; and one more on a raised terrace. */
function layout(): CityLayout {
	const shops: Building = {
		lot: { x0: 0, x1: 60, z0: 0, z1: 30 },
		archetype: 'podium',
		roof: 'bare',
		parapet: false,
		parts: [part({ shops: true }), part({ y0: 4.4, y1: 80, facade: 'curtain' })]
	};
	const raised: Building = {
		lot: { x0: 200, x1: 240, z0: 0, z1: 30 },
		archetype: 'block',
		roof: 'bare',
		parapet: false,
		parts: [part({ x0: 200, x1: 240, y0: 6, y1: 40, facade: 'grid', shops: true })]
	};
	return { buildings: [shops, raised] } as unknown as CityLayout;
}

/** In front of the shops' -z wall, at a Guardian's knee. */
const SHOPFRONT = { x: 33, y: 2, z: -3 };

describe('the panes near a hit', () => {
	const panes = new Panes(layout());

	it('finds whole panes, nearest first, all of them glass where the shader paints glass', () => {
		const near = panes.near(SHOPFRONT, 14);
		expect(near.length).toBeGreaterThan(4);
		const offenders: string[] = [];
		for (let i = 1; i < near.length; i++)
			if (near[i]!.distance < near[i - 1]!.distance) offenders.push(`order at ${i}`);
		for (const { pane } of near) {
			// The -z wall runs +x from (0, 0): u is x, its outward normal -z.
			if (pane.out[1] !== -1) offenders.push(`${pane.id} faces ${pane.out.join(',')}`);
			if (!facadeGlass('plain', true, pane.x, pane.y, 4.4) && pane.y < 4.4)
				offenders.push(`${pane.id} centre is not shop glass`);
			if (pane.y > 4.4 && !facadeGlass('curtain', false, pane.x, pane.y, 80))
				offenders.push(`${pane.id} centre is not curtain glass`);
			if (pane.variant < 0 || pane.variant >= VARIANTS) offenders.push(`${pane.id} variant`);
		}
		expect(offenders).toEqual([]);
		// The nearest is the shopfront right in front.
		expect(near[0]!.pane.shop).toBe(true);
		expect(near[0]!.distance).toBeCloseTo(3, 5);
		// A shopfront pane is 5.2 m by 3 m (facade.ts SHOP).
		expect(near[0]!.pane.width).toBeCloseTo(5.2, 5);
		expect(near[0]!.pane.height).toBeCloseTo(3, 5);
	});

	it('never reaches through a building to the wall behind', () => {
		// Just inside the far (+z) wall's reach, but behind the -z wall.
		const near = panes.near({ x: 30, y: 2, z: 2 }, 6);
		expect(near.filter((n) => n.pane.out[1] === 1)).toEqual([]);
	});

	it('counts a raised building’s heights from its own street', () => {
		const near = panes.near({ x: 220, y: 6 + 2, z: -2 }, 3);
		expect(near.length).toBeGreaterThan(0);
		for (const { pane } of near) {
			expect(pane.shop).toBe(true);
			expect(pane.ground).toBe(6);
			expect(pane.y).toBeCloseTo(6 + 1.8, 5);
		}
	});

	it('gives a pane the same id and look from any hit', () => {
		const a = panes.near(SHOPFRONT, 10).map((n) => n.pane);
		const b = panes.near({ ...SHOPFRONT, x: 37 }, 10).map((n) => n.pane);
		const shared = a.filter((p) => b.some((q) => q.id === p.id));
		expect(shared.length).toBeGreaterThan(2);
		for (const p of shared) expect(b.find((q) => q.id === p.id)).toEqual(p);
	});
});

describe('a hit', () => {
	it('ripples outward: nearest first, never sooner than a nearer pane', () => {
		const glass = new Glass(layout(), { lowPower: false });
		const n = glass.hit('slam', SHOPFRONT, 1000, 1);
		expect(n).toBeGreaterThan(8);
		const order: { at: number; d: number }[] = [];
		for (let t = 1000; t <= 2000; t += 16)
			for (const b of glass.due(t)) order.push({ at: t, d: b.distance });
		expect(order).toHaveLength(n);
		const offenders = order.filter((o, i) => i > 0 && o.d < order[i - 1]!.d - 1e-9);
		expect(offenders).toEqual([]);
		// It takes time to run out: the last pane goes well after the first.
		expect(order.at(-1)!.at - order[0]!.at).toBeGreaterThanOrEqual(
			((order.at(-1)!.d - order[0]!.d) / GLASS.rippleSpeed) * 1000 - 16
		);
		expect(order[0]!.at).toBeLessThanOrEqual(
			1000 + 16 + (3 / GLASS.rippleSpeed) * 1000 + GLASS.jitterMs
		);
	});

	it('breaks at most its cap, fewer on low power', () => {
		const desk = new Glass(layout(), { lowPower: false });
		const low = new Glass(layout(), { lowPower: true });
		const at = { x: 30, y: 20, z: -2 };
		expect(desk.hit('missile', at, 0, 1)).toBe(GLASS.perHit.desktop);
		expect(low.hit('missile', at, 0, 1)).toBe(GLASS.perHit.lowPower);
	});

	it('leaves broken glass broken for the run, and a new run mends it', () => {
		const glass = new Glass(layout(), { lowPower: false });
		const first = glass.hit('stomp', SHOPFRONT, 0, 1);
		expect(first).toBeGreaterThan(0);
		const gone = glass.due(10_000);
		expect(gone).toHaveLength(first);
		// The same hit again finds nothing left to break, however long after.
		expect(glass.hit('stomp', SHOPFRONT, 50_000, 1)).toBe(0);
		expect(gone.every((b) => glass.isBroken(b.pane.id))).toBe(true);
		// A bigger one only takes what is still whole.
		const more = glass.hit('slam', SHOPFRONT, 60_000, 1);
		const next = glass.due(70_000);
		expect(next).toHaveLength(more);
		expect(next.filter((b) => gone.some((g) => g.pane.id === b.pane.id))).toEqual([]);
		glass.reset();
		expect(glass.count).toBe(0);
		expect(glass.hit('stomp', SHOPFRONT, 0, 1)).toBe(first);
	});

	it('reaches further the harder it is', () => {
		expect(reachOf('slam', 1)).toBeGreaterThan(reachOf('slam', 0));
		expect(reachOf('round')).toBeLessThan(1);
		expect(reachOf('scrape')).toBeLessThan(reachOf('slam', 0));
	});
});

describe('the falling glass and the glitter', () => {
	const breaks = (): Break[] => {
		const glass = new Glass(layout(), { lowPower: false });
		glass.hit('missile', { x: 30, y: 20, z: -2 }, 0, 1);
		return glass.due(10_000);
	};

	it('holds its caps, and low power throws fewer that fall for less long', () => {
		const offenders: string[] = [];
		for (const lowPower of [false, true]) {
			const power = lowPower ? 'lowPower' : 'desktop';
			const debris = new Debris({ lowPower });
			for (let round = 0; round < 6; round++) {
				for (const b of breaks()) debris.burst(b);
				if (debris.shards.count > GLASS.shards[power]) offenders.push(`${power} shards`);
				for (let t = 0; t < 4000; t += 16) debris.step(16);
				if (debris.glitter.count > GLASS.glitter[power]) offenders.push(`${power} glitter`);
			}
			debris.step(GLASS.shardLifeMs[power]);
			if (debris.shards.count !== 0) offenders.push(`${power}: shards outlive their life`);
		}
		expect(offenders).toEqual([]);
		const desk = new Debris({ lowPower: false });
		const low = new Debris({ lowPower: true });
		const pane = breaks()[0]!.pane;
		expect(low.shardsFor(pane)).toBeLessThan(desk.shardsFor(pane));
		expect(low.shardsFor(pane)).toBeGreaterThan(0);
		expect(GLASS.shardLifeMs.lowPower).toBeLessThan(GLASS.shardLifeMs.desktop);
	});

	it('lands shards on the street under their pane as glitter', () => {
		const debris = new Debris({ lowPower: false });
		const b = breaks()[0]!;
		debris.burst(b);
		for (let t = 0; t < 5000; t += 16) debris.step(16);
		expect(debris.shards.count).toBe(0);
		const g = debris.glitter;
		expect(g.count).toBeGreaterThan(0);
		const slots = g.take();
		expect(slots).toHaveLength(g.count);
		for (const i of slots) {
			// On the kerb near the wall, on the street past the sidewalk.
			const kerb = -g.z[i]! < SIDEWALK;
			expect(g.y[i]).toBeCloseTo((kerb ? GLASS.kerb : 0) + GLASS.lift, 3);
			// Out in front of the wall, not inside the building.
			expect(g.z[i]).toBeLessThan(0);
		}
		expect(g.take()).toEqual([]);
	});
});

describe('the cost', () => {
	it('fits the worst case under the city budget’s headroom on the heaviest city', () => {
		// render/city/build.test: the heaviest of seeds 0-39 is 436,079 (desktop) and 231,343 (low power), with #419's cornices and #409's headhouses.
		expect(436_079 + worstTriangles(false)).toBeLessThan(450_000);
		expect(231_343 + worstTriangles(true)).toBeLessThan(300_000);
		expect(worstTriangles(false)).toBe(11_912);
		expect(worstTriangles(true)).toBe(5_256);
	});
});

describe('the toggle', () => {
	it('is standard (David kept it, 2026-12-09); ?glass=off is the kill switch', () => {
		expect(pickGlass('')).toBe(true);
		expect(pickGlass('?biome=city')).toBe(true);
		expect(pickGlass('?glass=on')).toBe(true);
		expect(pickGlass('?glass=off')).toBe(false);
		expect(pickGlass('?glass=0')).toBe(false);
		expect(pickGlass('?glass=false')).toBe(false);
	});
});

describe('the glitter underfoot (#416)', () => {
	it('is found within reach on plan, at the foot’s height, and not otherwise', () => {
		const g = new Glitter(8);
		expect(g.near({ x: 0, y: 0, z: 0 }, 1)).toBe(false);
		g.add(10, 0.28, 5, 0.1, 0.5);
		expect(g.near({ x: 10.4, y: 0.25, z: 5.3 }, 0.6)).toBe(true);
		expect(g.near({ x: 11, y: 0.25, z: 5 }, 0.6)).toBe(false);
		// On a roof over it: not underfoot.
		expect(g.near({ x: 10, y: 12, z: 5 }, 0.6)).toBe(false);
		g.clear();
		expect(g.near({ x: 10, y: 0.25, z: 5 }, 0.6)).toBe(false);
	});
});
