// Nothing stands over the Destroid's open shaft (#3077): every kind of street prop on the
// hatch leaves the street with its cars, drawn and solid. City 13, the bug's own.
import { describe, expect, it } from 'vitest';
import { breakKindOf } from '../city/breakables';
import type { Placement } from '../city/dressing';
import { obbDistance, obbOverlap } from '../city/evacuation';
import { itemSize } from '../city/kits';
import { citySim } from '../city/simCity';
import { cityStreet } from '../city/street';
import { defaultGrazeTuning } from '../collision/graze';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import type { FootWorld } from '../onfoot/world';
import type { Run, RunRules, RunStep } from '../run';
import { footBoxes } from '../world/city';
import { LAYER } from '../world/layers';
import { isGone } from '../world/world';
import { HATCH, hatchSites, pickHatch, type HatchSite } from './hatch';

const sim = citySim('', 13, { lowPower: false, graze: defaultGrazeTuning });
const street = cityStreet(sim, '', false, [])!;
const sites = hatchSites(sim.layout);
/** Building 25's roof, where the beacon was planted, and the hatch it picks. */
const ROOF = { x: -1144.05, y: 32.05, z: 425.25 };
const hatch = pickHatch(sites, ROOF)!;

const footprint = (p: Placement) => {
	const [w, , d] = itemSize(p.item);
	return { x: p.x, z: p.z, yaw: p.yaw, hw: (w * p.scale) / 2, hd: (d * p.scale) / 2 };
};
/**
 * Whether a prop's box reaches over the opening, where its two doors slide to
 * (half its length out past either end), or onto the lift's footprint round it.
 */
const over = (site: HatchSite) => (p: Placement) => {
	const hole = { ...site.at, yaw: site.yaw, hw: HATCH.wide / 2, hd: HATCH.long };
	const box = footprint(p);
	// A highway's own signal, on its deck overhead, is not on the street.
	if (p.y > site.at.y + 4) return false;
	return obbOverlap(hole, box) || obbDistance(box, site.at.x, site.at.z) < HATCH.clear;
};
const heapOn = (site: HatchSite) =>
	street.placements.filter(over(site)).find((p) => breakKindOf(p.item) === 'heap');
/** Whether a box stands in the middle of `site`'s opening, on the street. */
const inHole =
	({ at: { x, z } }: HatchSite) =>
	({ center: c }: { center: Vec3 }) =>
		c.y < 4 && Math.abs(c.x - x) < HATCH.wide / 2 && Math.abs(c.z - z) < HATCH.wide / 2;
/** A site with a crate or a carton on it, one with solid furniture in its opening, and a sample of them all. */
const heapSite = sites.find(heapOn)!;
const furnished = sites.find((s) =>
	sim.world.boxes.some((e) => e.layers & LAYER.DRESSING && inHole(s)(e.box))
)!;
const sample = [...sites.filter((_, i) => i % 16 === 0), heapSite, furnished];
const names = (ps: readonly Placement[]) => ps.map((p) => `${p.item} ${p.x},${p.z}`);

const rules = {} as RunRules;
const step = (was: Run, said: Partial<RunStep> = {}): RunStep =>
	street.step(
		was,
		{ contact: null, hit: null, ...said, run: { ...was, clock: was.clock + STEP_MS } },
		rules
	);
const fresh = {
	clock: 1000,
	craft: { position: { x: 0, y: 150, z: 0 }, speed: 0 },
	foot: { position: { x: 0, y: 150, z: 0 } }
} as unknown as Run;
/** `run` with its beacon planted and the strike coming up through `site`. */
const struck = (site: HatchSite, run: Run = fresh) =>
	({
		...run,
		beacon: {
			phase: 'planted',
			planted: { clock: 5, building: 25, at: ROOF },
			strike: { from: site.at, post: site.at, cut: { at: 9e9, yaw: site.yaw, turn: 0 } }
		}
	}) as unknown as Run;
/** The props of the street, as `run` left them, that have not been taken away. */
const left = (run: Run) =>
	street.placements.filter((_, i) => run.street?.breaks.gone[i] !== 'cleared');

describe('nothing stands over the open hatch (#3077)', () => {
	it('city 13: the trees over the shaft and its open doors are taken away with the cars', () => {
		expect(hatch.at.x).toBeCloseTo(-870, 1);
		expect(hatch.at.z).toBeCloseTo(30.96, 1);
		const trees = street.placements
			.filter(over(hatch))
			.filter((p) => breakKindOf(p.item) === 'tree');
		expect(trees.length).toBeGreaterThanOrEqual(3);
		const { run, street: said } = step(struck(hatch));
		expect(names(left(run).filter(over(hatch)))).toEqual([]);
		// Silently: nothing broke, popped or fell.
		expect(said).toBeUndefined();
	});

	it('every kind of street prop goes, at a sample of the sites, and nothing off them', () => {
		const kinds = new Set<string>();
		const bad: string[] = [];
		for (const site of sample) {
			const on = street.placements.filter(over(site));
			for (const p of on) kinds.add(breakKindOf(p.item) ?? 'furniture');
			const kept = left(step(struck(site)).run);
			bad.push(...names(kept.filter(over(site))));
			if (kept.length !== street.placements.length - on.length)
				bad.push(`site ${site.at.x},${site.at.z}: took others`);
		}
		expect(bad).toEqual([]);
		expect([...kinds].sort()).toEqual(['car', 'furniture', 'heap', 'pole', 'tree']);
	});

	it('their boxes leave with them: nothing unseen is left to walk into or stop a ray', () => {
		const boxes = footBoxes(sim.world);
		const bad: string[] = [];
		let furniture = 0;
		for (const site of sample) {
			const { x, z } = site.at;
			const { run } = step(struck(site));
			street.stand(run.street, run.clock);
			const solid = sim.world.boxes.filter(
				(e) => e.layers & (LAYER.POST | LAYER.DRESSING) && inHole(site)(e.box)
			);
			furniture += solid.filter((e) => e.layers & LAYER.DRESSING).length;
			for (const e of solid)
				if (!isGone(sim.world, e)) bad.push(`a ray meets ${e.placement?.item} at ${x},${z}`);
			const mine = new Set(solid.map((e) => e.box));
			const world = { near: () => boxes.filter((b) => mine.has(b)) } as unknown as FootWorld;
			for (const b of street.standing(world).near(x, z, 20, 0, 4))
				bad.push(`a box at ${b.center.x},${b.center.z}`);
		}
		street.stand(undefined, 0);
		expect(bad).toEqual([]);
		expect(furniture).toBeGreaterThan(0);
	});

	it('what was broken there goes too: a felled tree, a broken crate, a crate about to break', () => {
		for (const site of [hatch, heapSite]) {
			const at = heapOn(site) ?? site.at;
			const hit = { intruderFire: { shots: [], blasts: [{ ...at, y: 1 }] } } as never;
			const on = street.placements.filter(over(site));
			for (const wait of [0, 60]) {
				let { run } = step(fresh, hit);
				expect(on.some((p) => run.street?.breaks.down[street.placements.indexOf(p)])).toBe(true);
				for (let t = 0; t < wait; t++) run = step(run).run;
				run = step(struck(site, run)).run;
				expect(names(left(run).filter(over(site)))).toEqual([]);
				// And the street steps on without them.
				for (let t = 0; t < 30; t++) run = step(run).run;
				for (const p of on)
					expect(run.street?.breaks.down[street.placements.indexOf(p)]).toBeUndefined();
			}
		}
	});

	it('a round flies on through where a tree was', () => {
		const tree = street.placements.filter(over(hatch)).find((p) => breakKindOf(p.item) === 'tree')!;
		const y = tree.y + 2;
		const from = { x: tree.x - 6, y, z: tree.z };
		const to = { x: tree.x + 6, y, z: tree.z };
		const shot = [{ to, travelMs: 10, lands: 'world' as const }];
		street.stand(undefined, 0);
		expect(street.shootTrees(from, shot)[0]).toMatchObject({ tree: true });
		const { run } = step(struck(hatch));
		street.stand(run.street, run.clock);
		expect(street.shootTrees(from, shot)).toBe(shot);
		street.stand(undefined, 0);
	});
});
