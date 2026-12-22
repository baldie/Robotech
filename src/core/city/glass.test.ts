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
import { cityLayout, SIDEWALK, type Building, type CityLayout, type Part } from './layout';
import { pickGlass } from './pick';
import { glassDoorChecks } from './glassDoors.checks';
import { macrossCity } from './levels';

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
	// No streets: lots with no street doors (#732), so every shopfront pane is glass to break.
	return { buildings: [shops, raised], streets: [] } as unknown as CityLayout;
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

/** The wall's real top at (x, z) on a wedge: the roof falls linearly toward its slope side. */
function wedgeTop(p: Part, x: number, z: number): number {
	const { side, drop } = p.slope!;
	const t =
		side === 'x0'
			? (p.x1 - x) / (p.x1 - p.x0)
			: side === 'x1'
				? (x - p.x0) / (p.x1 - p.x0)
				: side === 'z0'
					? (p.z1 - z) / (p.z1 - p.z0)
					: (z - p.z0) / (p.z1 - p.z0);
	return p.y1 - drop * t;
}

/** Every pane on a part's walls: one wide hit from just out of each wall's middle. */
function panesOn(panes: Panes, building: number, index: number, p: Part) {
	const cx = (p.x0 + p.x1) / 2,
		cz = (p.z0 + p.z1) / 2;
	const y = (p.y0 + p.y1) / 2;
	const reach = Math.hypot(p.x1 - p.x0, p.z1 - p.z0, p.y1 - p.y0) + 2;
	const fronts = [
		{ x: cx, y, z: p.z0 - 1 },
		{ x: cx, y, z: p.z1 + 1 },
		{ x: p.x0 - 1, y, z: cz },
		{ x: p.x1 + 1, y, z: cz }
	];
	const found = new Map<string, ReturnType<Panes['near']>[number]['pane']>();
	for (const at of fronts)
		for (const { pane } of panes.near(at, reach))
			if (pane.id.startsWith(`${building}.${index}.`)) found.set(pane.id, pane);
	return [...found.values()];
}

/** The panes whose glass pokes above a wedge's real outline. */
function overTheRoof(panes: Panes, building: number, index: number, p: Part): string[] {
	const out: string[] = [];
	for (const pane of panesOn(panes, building, index, p)) {
		const top = pane.y + pane.height / 2;
		for (const s of [-1, 1]) {
			const x = pane.x + (pane.along[0] * pane.width * s) / 2,
				z = pane.z + (pane.along[1] * pane.width * s) / 2;
			const roof = wedgeTop(p, x, z);
			if (top > roof + 1e-6) out.push(`${pane.id}: top ${top.toFixed(2)} over ${roof.toFixed(2)}`);
		}
	}
	return out;
}

describe('the panes under a sloped roof (#437)', () => {
	it('stop under the slope on a gable end, and the glass under it still breaks', () => {
		const wedge = part({
			x0: 0,
			x1: 40,
			z0: 0,
			z1: 30,
			y1: 60,
			shape: 'wedge',
			facade: 'curtain',
			slope: { side: 'x1', drop: 20 }
		});
		const b = {
			lot: { x0: 0, x1: 40, z0: 0, z1: 30 },
			archetype: 'wedge',
			roof: 'glass',
			parapet: false,
			parts: [wedge]
		} as unknown as Building;
		const panes = new Panes({ buildings: [b] } as unknown as CityLayout);
		expect(overTheRoof(panes, 0, 0, wedge)).toEqual([]);
		// The -z gable end: glass right up under its slope at both ends.
		const gable = panesOn(panes, 0, 0, wedge).filter((q) => q.out[1] === -1);
		const highest = (x0: number, x1: number) =>
			Math.max(...gable.filter((q) => q.x > x0 && q.x < x1).map((q) => q.y + q.height / 2));
		expect(highest(0, 5)).toBeGreaterThan(55);
		expect(highest(35, 40)).toBeGreaterThan(36);
		expect(highest(35, 40)).toBeLessThan(42);
	});

	it('never poke above a wedge’s outline, over many cities', () => {
		const offenders: string[] = [];
		let wedges = 0;
		for (let seed = 0; seed < 12; seed++) {
			const city = cityLayout(seed);
			// The roofs' test, not the doors' (#732, glassDoors.checks): no doors, so no ground floors planned.
			const panes = new Panes(city, () => []);
			city.buildings.forEach((b, bi) =>
				b.parts.forEach((p, pi) => {
					if (p.shape !== 'wedge' || !p.slope) return;
					if (p.facade === 'plain' && !p.shops) return;
					wedges++;
					for (const o of overTheRoof(panes, bi, pi, p)) offenders.push(`seed ${seed} ${o}`);
				})
			);
		}
		expect(wedges).toBeGreaterThan(10);
		expect(offenders.slice(0, 10)).toEqual([]);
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

	it('lets a dumbfire break glass for blocks around, up to its own cap, never past the run’s (#445)', () => {
		const city = cityLayout(7);
		const b = city.buildings.find((x) => x.parts.some((p) => p.facade !== 'plain'))!;
		const p = b.parts.find((x) => x.facade !== 'plain')!;
		const at = { x: (p.x0 + p.x1) / 2, y: 6, z: p.z0 - 12 };
		const missile = new Glass(city, { lowPower: false }).hit('missile', at, 0, 1);
		const desk = new Glass(city, { lowPower: false });
		const blast = desk.hit('dumbfire', at, 0, 1);
		expect(blast).toBeGreaterThan(missile * 4);
		expect(blast).toBeLessThanOrEqual(GLASS.blastPerHit.desktop);
		const low = new Glass(city, { lowPower: true });
		expect(low.hit('dumbfire', at, 0, 1)).toBeLessThanOrEqual(GLASS.blastPerHit.lowPower);
		// Fired again and again, the run's cap holds.
		for (let i = 0; i < 40; i++) low.hit('dumbfire', { ...at, x: at.x + i * 90 }, 0, 1);
		expect(low.count).toBeLessThanOrEqual(GLASS.maxBroken.lowPower);
		expect(GLASS.blastPerHit.desktop).toBeLessThan(GLASS.maxBroken.desktop);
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
	const breaks = (): readonly Break[] => {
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
		// render/city/build.test: the heaviest of seeds 0-39 is 436,175 (desktop) and 232,561 (low power), with #670's hold dressing.
		expect(436_175 + worstTriangles(false)).toBeLessThan(450_000);
		expect(232_561 + worstTriangles(true)).toBeLessThan(300_000);
		expect(worstTriangles(false)).toBe(8_988); // 64 glitter flakes to the loot beams (#556), 136 to the hold (#670), 48 to the wreck scorch (#788), 64 to the hop cracks (#804), 16 to the ceiling dust (#806), 24 to the car exhaust (#1334), 96 to the damaged cars’ smoke (#1497), 192 to the damaged buildings' stages (#1632), 128 to the smoke inside them (#1709), 28 to the last leg's soot (#1710), 48 to the underground ceilings' dust (#2460), 80 to the air rushing out of a raid's hole (#2583)
		expect(worstTriangles(true)).toBe(5_134); // 26 glitter flakes to the damaged buildings' stages (#1632), 48 to the smoke inside them (#1709), 12 to the last leg's soot (#1710), 20 to the underground ceilings' dust (#2460), 16 to the air rushing out of a raid's hole (#2583)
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

// #732: a door is never covered by a broken pane. A sample here; every
// building of several cities in glassDoors.sweep.test.ts.
describe('no broken pane over a door, a sample', () => {
	const city = macrossCity(1);
	glassDoorChecks({
		cases: [{ city, ids: city.buildings.map((_, id) => id).filter((id) => id % 6 === 0) }],
		minGlazedDoors: 5
	});
});
