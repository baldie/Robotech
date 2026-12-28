// What the birds' tests share (#3239): a town with them in it, and what every
// seed's perches must keep to.
import { expect } from 'vitest';
import { isTreeItem, itemSize } from '../city/kits';
import { PARAPET } from '../city/roofs';
import { streetProps } from '../city/street';
import { BIRDS, birdPerches, flightMs, townTrees, type Perch } from './birds';
import { apart, townOf } from './scout.checks';

/** The perches of `seed`'s town: enough of them, on what stands there, spread out, and the same every time. */
export function checkPerches(seed: number): void {
	const { sim } = townOf(seed);
	const { layout } = sim;
	const perches = birdPerches(sim);
	expect(perches.length, `seed ${seed}, perches`).toBeGreaterThan(2 * BIRDS.flocks);
	expect(perches.length).toBeLessThanOrEqual(BIRDS.perches);
	expect(birdPerches(sim), `seed ${seed}, twice`).toEqual(perches);
	expect(new Set(perches.map((p) => p.kind)), `seed ${seed}, roofs and trees`).toEqual(
		new Set(['roof', 'tree'])
	);
	const trees = townTrees(sim);
	const props = streetProps(sim);
	perches.forEach((p, k) => {
		const it = `seed ${seed}, perch ${k}, a ${p.kind}`;
		for (const o of perches.slice(k + 1)) expect(apart(p, o), it).toBeGreaterThanOrEqual(25);
		if (p.kind === 'tree') {
			const prop = props[p.of]!;
			expect(isTreeItem(prop.item), it).toBe(true);
			// Its crown leans a little off its trunk.
			expect(apart(prop, p), it).toBeLessThan(2);
			expect(trees.some((t) => t.id === p.of)).toBe(true);
			expect(p.y, it).toBeCloseTo(prop.y + itemSize(prop.item)[1] * prop.scale);
			return;
		}
		const b = layout.buildings[p.of]!;
		// A pre-built home's (#2912) is its highest slant, up to the ridge, or with no roof left its
		// walls' top: never a chimney's cap (#3494).
		const slants = b.prefab ? b.parts.filter((q) => q.slope) : [];
		const top = slants.length ? slants.reduce((x, y) => (y.y1 > x.y1 ? y : x)) : b.parts.at(-1)!;
		expect(p.y, it).toBe(top.y1 + (b.parapet ? PARAPET.height : 0));
		// The whole line is on the roof, along its edge.
		for (const s of [-1, 1]) {
			const x = p.x + Math.cos(p.yaw) * p.half * s;
			const z = p.z - Math.sin(p.yaw) * p.half * s;
			const inside = Math.min(x - top.x0, top.x1 - x, z - top.z0, top.z1 - z);
			expect(inside, it).toBeGreaterThan(0.2);
			expect(inside, it).toBeLessThan(0.4);
		}
	});
	// The first is the one the Cyclone's first start answers to.
	const roofs = perches.filter((p) => p.kind === 'roof');
	const near = (p: Perch) => apart(p, sim.spawn.position);
	expect(near(perches[0]!)).toBe(Math.min(...roofs.map(near)));
	// ...and a flock is up for a few seconds, however far it goes.
	for (const a of perches)
		for (const b of perches) {
			expect(flightMs(a, b)).toBeGreaterThan(5000);
			expect(flightMs(a, b)).toBeLessThan(45_000);
		}
}
