import { describe, expect, it } from 'vitest';
import { macrossCity } from '../../core/city/levels';
import { builtOn } from '../../core/city/ruin';
import { greenAt, landTop, RINGS } from '../../core/earth/land';
import { townLayout } from '../../core/earth/town';
import { buildCity } from './build';
import { P } from './geometry';
import { CLIMBED, facesOver, wildGrass } from './land';
import { cityFragment } from './shader';
import { shadowHulls } from './shadowHull';

/** The source as the compiler sees it with `name` not defined. */
function without(source: string, name: string): string {
	const out: string[] = [];
	let skip = 0;
	for (const line of source.split('\n')) {
		if (skip) {
			if (/^\s*#if/.test(line)) skip++;
			else if (/^\s*#endif/.test(line)) skip--;
		} else if (line.trim() === `#ifdef ${name}`) skip = 1;
		else out.push(line);
	}
	return out.join('\n');
}

const town = townLayout(5);
const bare = { ...town };
delete (bare as { land?: unknown }).land;

describe('the land, drawn (#2891)', () => {
	it("is compiled only where a place has land: nothing of it in the city's shader", () => {
		for (const mode of ['off', 'contact', 'full'] as const) {
			const source = cityFragment(mode);
			expect(source).toContain('landMatt');
			expect(source).toContain('ivyAt');
			expect(without(without(source, 'LAND'), 'OLD_ROAD')).not.toMatch(/land(Matt|Dust)/);
			expect(without(source, 'CREEPER')).not.toMatch(/ivy|creeper/i);
		}
	});

	it("draws the hive's own earth only where there is a hive (#4529)", () => {
		for (const mode of ['off', 'contact', 'full'] as const) {
			expect(cityFragment(mode)).toContain('hiveAt');
			expect(without(cityFragment(mode), 'HIVE')).not.toMatch(/hive(At|Off)|heaved/);
		}
	});

	it("draws the hive's rim on its solids, whole, level at its foot, and casting (#4529)", () => {
		const place = townLayout(5, false, true, true, false, true);
		const crater = place.land!.filter((m) => m.kind === 'crater');
		expect(crater.length).toBeGreaterThan(15);
		const alone = { ...place, land: crater };
		const geo = (layout: typeof place) => buildCity(layout, { lowPower: false }).hold;
		const [none, all] = [geo({ ...place, land: [] }), geo(alone)];
		const first = none.vertexCount;
		const tris = all.triangleCount - none.triangleCount;
		expect(tris).toBeGreaterThan(300);
		expect(tris).toBeLessThan(2000);
		let steps = 0;
		for (let i = first; i < all.vertexCount; i++) {
			const [x, y, z] = [0, 1, 2].map((k) => all.positions[i * 3 + k]!) as [number, number, number];
			const n = [0, 1, 2].map((k) => all.normals[i * 3 + k]!);
			expect(Math.hypot(...n)).toBeCloseTo(1, 3);
			if (y < 0.001) expect(n[1]).toBeCloseTo(1, 3);
			// On the top of a length, or down the step to the next: never over what is walked on.
			const tops = [-0.02, 0, 0.02].flatMap((u) =>
				[-0.02, 0, 0.02].map((v) => landTop(alone, x + u, z + v))
			);
			expect(y - Math.max(...tops)).toBeLessThan(0.05);
			if (Math.max(...tops) - y > 0.1) steps++;
		}
		// The ends show where the next is lower: without them you see through the rim.
		expect(steps).toBeGreaterThan(20);
		const hull = (layout: typeof place) =>
			shadowHulls(layout).reduce((sum, t) => sum + t.indices.length, 0);
		expect(hull(alone)).toBeGreaterThan(hull({ ...place, land: [] }));
	});

	it('has creepers up every facade the houses here have', () => {
		for (const b of town.buildings)
			for (const p of b.parts)
				expect(CLIMBED, p.facade).toContain(`abs(pattern - ${P[p.facade]}.0) < 0.5`);
	});

	it('is drawn where it stands: every corner of its solids on the height the feet find', () => {
		const alone = town.land!.filter((m) => m.kind === 'dune').slice(0, 20);
		for (const m of alone)
			for (const ring of facesOver(m.box))
				for (const [x, y, z] of ring)
					if (y > 0) expect(landTop({ land: [m] }, x, z)).toBeCloseTo(y, 3);
	});

	it('adds nothing to a city, and keeps to a budget here', () => {
		expect(wildGrass(macrossCity(5), true)).toEqual([]);
		for (const lowPower of [false, true]) {
			const count = (layout: typeof town) => {
				const c = buildCity(layout, { lowPower });
				return [c.hold, ...c.tiles].reduce((n, g) => n + g.triangleCount, 0);
			};
			expect(count(town) - count(bare)).toBeLessThan(75_000);
			const blades = wildGrass(town, lowPower).reduce((n, g) => n + g.positions.length / 9, 0);
			expect(blades).toBeLessThan(lowPower ? 60_000 : 230_000);
			expect(blades).toBeGreaterThan(20_000);
		}
	});

	it('draws no lump of rubble a step over what is solid under it', () => {
		const heaps = town.land!.filter((m) => m.kind === 'heap' || m.kind === 'plinth');
		const alone = { ...town, land: heaps, buildings: [], props: [] };
		for (const g of buildCity(alone, { lowPower: false }).tiles)
			for (let i = 0; i < g.positions.length; i += 3) {
				const [x, y, z] = [g.positions[i]!, g.positions[i + 1]!, g.positions[i + 2]!];
				// A solid's own corner lies on its very edge: ask a centimetre round it.
				const under = [-0.01, 0, 0.01].flatMap((u) =>
					[-0.01, 0, 0.01].map((v) => landTop(alone, x + u, z + v))
				);
				expect(y - Math.max(...under)).toBeLessThan(0.45);
			}
	});

	it('casts the rubble and never the dunes', () => {
		const tris = (l: typeof town) => shadowHulls(l).reduce((n, t) => n + t.indices.length / 3, 0);
		const dunes = { ...town, land: town.land!.filter((m) => m.kind === 'dune') };
		expect(tris(town)).toBeGreaterThan(tris(bare));
		expect(tris(dunes)).toBe(tris(bare));
	});
});

describe('the wild grass (#2891)', () => {
	const roots: [number, number, number][] = [];
	for (const { positions: p } of wildGrass(town, true))
		for (let i = 0; i < p.length; i += 9) roots.push([p[i]!, p[i + 1]!, p[i + 2]!]);

	it('is thick in the middle and gone among the ruins', () => {
		const out = (x: number, z: number) => Math.hypot(Math.max(Math.abs(x) - RINGS.spine, 0), z);
		const middle = roots.filter(([x, , z]) => out(x, z) < RINGS.green[0]).length;
		const edge = roots.filter(([x, , z]) => out(x, z) > RINGS.green[1] - 55).length;
		expect(middle).toBeGreaterThan(edge * 3);
		for (const [x, , z] of roots) expect(out(x, z)).toBeLessThan(RINGS.green[1] + 1);
	});

	it('grows out of the ground, in no house, and only a weed here and there on the road', () => {
		let onRoad = 0;
		let inTracks = 0;
		let onCrown = 0;
		// Its lot, but for the ground under a tree fallen on it (#3495).
		const built = town.buildings.map((b) => builtOn(b));
		const main = town.streets[0]!;
		const [p0, p1] = main.paved!;
		for (const [x, y, z] of roots) {
			expect(Math.abs(y - landTop(town, x, z))).toBeLessThan(0.3);
			expect(
				built.some(
					(lot) => x > lot.x0 + 0.2 && x < lot.x1 - 0.2 && z > lot.z0 + 0.2 && z < lot.z1 - 0.2
				)
			).toBe(false);
			if (Math.abs(z - main.at) < main.width / 2 - 1 && greenAt(x, z) > 0.5) onRoad++;
			// On unpaved dirt stretches of main street, tire tracks stay clear while crown patches grow between them.
			if (
				(x < p0 - 6 || x > p1 + 6) &&
				x > main.from + 4 &&
				x < main.to - 4 &&
				greenAt(x, z) > 0.3
			) {
				const az = Math.abs(z - main.at);
				if (Math.abs(az - 1.65) < 0.45) inTracks++;
				if (az < 0.7) onCrown++;
			}
		}
		expect(onRoad).toBeGreaterThan(0);
		expect(onRoad / roots.length).toBeLessThan(0.025);
		expect(inTracks).toBe(0);
		expect(onCrown).toBeGreaterThan(0);
	});
});
