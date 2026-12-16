import { describe, expect, it } from 'vitest';
import { offPlanter } from './median';
import { cityProxies, postBoxes, postsByBox, standingPosts } from './biome';
import { Breakables, breakKindOf } from './breakables';
import {
	BREAK_THROUGH,
	breakThrough,
	breakThroughAll,
	FIGHTER_BODY,
	joltOf,
	legsBody,
	massOf,
	slowLead
} from './breakThrough';
import { dressCity, MODELLED_KINDS, parkedCars, plantedTrees, shellLayout } from './dressing';
import { isLampItem, UTILITY_POLE_ITEM } from './streetProps';
import type { Placement } from './dressing';
import { macrossCity } from './levels';
import { createHealth } from '../combat/damage';
import type { Path } from '../mission/path';
import type { Lead } from '../guide/lead';
import { box as makeBox } from '../collision/proxy';
import { STEP_MS } from '../loop';
import { createPilot, PILOT, stepPilot } from '../onfoot/pilot';
import type { FootWorld } from '../onfoot/world';

const at = (item: Placement['item'], x = 0, z = 0, yaw = 0, scale = 1): Placement => ({
	item,
	x,
	y: 0,
	z,
	yaw,
	scale,
	prop: -1
});

describe('breakThrough (#413): slowed, never stopped', () => {
	it('costs more the heavier the object, and more speed the faster you go', () => {
		const car = massOf('rivercars/hatch');
		const bin = massOf('street/bin');
		expect(breakThrough(car, 100)).toBeLessThan(breakThrough(bin, 100));
		const lostSlow = 20 - breakThrough(car, 20);
		const lostFast = 100 - breakThrough(car, 100);
		expect(lostFast).toBeGreaterThan(lostSlow);
		// A parked car costs a craft about a fifth of its speed.
		expect(breakThrough(car, 100)).toBeGreaterThan(70);
		expect(breakThrough(car, 100)).toBeLessThan(90);
	});

	it('never stops: at least minKept of the speed, however much is in the way', () => {
		const truck = massOf('rivercars/van');
		expect(breakThrough(truck * 100, 50)).toBeCloseTo(50 * BREAK_THROUGH.minKept);
		expect(breakThroughAll([truck, truck, truck, truck, truck], 50)).toBeGreaterThanOrEqual(
			50 * BREAK_THROUGH.minKept
		);
		expect(breakThroughAll([], 50)).toBe(50);
		expect(breakThrough(truck, 0)).toBe(0);
	});

	it('jolts by the speed lost, up to a cap', () => {
		expect(joltOf(0)).toBe(0);
		expect(joltOf(10)).toBeGreaterThan(joltOf(2));
		expect(joltOf(1000)).toBe(BREAK_THROUGH.joltMax);
	});

	it('weighs a tree by its height and scale, and nothing that does not break', () => {
		expect(massOf('trees/spruce', 1.4)).toBeGreaterThan(massOf('trees/spruce'));
		expect(massOf('trees/sapling')).toBeLessThan(massOf('trees/spruce'));
		expect(massOf('street/shelter')).toBe(0);
	});
});

describe('Breakables.crossed and knock (#413)', () => {
	it('finds a car driven through, not one passed by or flown over', () => {
		const car = at('rivercars/hatch', 0, 0, Math.PI / 2);
		const b = new Breakables([car], { lowPower: false });
		const legs = legsBody(4);
		expect(b.crossed({ x: -10, y: 4, z: 0 }, { x: 10, y: 4, z: 0 }, legs)).toEqual([car]);
		expect(b.crossed({ x: -10, y: 4, z: 6 }, { x: 10, y: 4, z: 6 }, legs)).toEqual([]);
		expect(b.crossed({ x: -10, y: 16, z: 0 }, { x: 10, y: 16, z: 0 }, FIGHTER_BODY)).toEqual([]);
	});

	it('runs into a tree by its trunk, not its canopy', () => {
		const tree = at('trees/spruce');
		const b = new Breakables([tree], { lowPower: false });
		const legs = legsBody(4);
		expect(b.crossed({ x: -5, y: 4, z: 1 }, { x: 5, y: 4, z: 1 }, legs)).toEqual([tree]);
		expect(b.crossed({ x: -5, y: 4, z: 3.5 }, { x: 5, y: 4, z: 3.5 }, legs)).toEqual([]);
	});

	it('meets them in order along the way, and knocks each over once, heard once', () => {
		const a = at('street/lamp', 2, 0),
			c = at('street/bin', 8, 0);
		const b = new Breakables([c, a], { lowPower: false });
		const hit = b.crossed({ x: 0, y: 4, z: 0 }, { x: 10, y: 4, z: 0 }, legsBody(4));
		expect(hit).toEqual([a, c]);
		expect(b.knock(a, { x: 0, y: 4, z: 0 }, 0)).toBe(true);
		expect(b.knock(a, { x: 0, y: 4, z: 0 }, 0)).toBe(false);
		expect(b.isBroken(a)).toBe(true);
		expect(b.started(1).map((s) => s.placement)).toEqual([a]);
		// Broken, it is not in the way any more.
		expect(b.crossed({ x: 0, y: 4, z: 0 }, { x: 10, y: 4, z: 0 }, legsBody(4))).toEqual([c]);
		// Away from the mover.
		expect(b.stateOf(a)!.dirX).toBeGreaterThan(0);
	});
});

describe('slowLead (#413): the intruder gives back part of its step', () => {
	it('slows along its route, never back past where it was', () => {
		const lead = {
			travelled: 110,
			position: { x: 0, y: 20, z: 110 },
			before: { x: 0, y: 20, z: 100 },
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			moving: true,
			health: createHealth('leader')
		} satisfies Lead;
		// pointAt on a straight route up z.
		const straight = makePath();
		const slowed = slowLead(lead, straight, 0.75);
		expect(slowed.travelled).toBeCloseTo(107.5);
		expect(slowed.position.z).toBeCloseTo(107.5);
		expect(slowLead(lead, straight, 1)).toBe(lead);
	});
});

function makePath(): Path {
	// A route straight up +z at 20 m, 1000 m long.
	return {
		samples: Array.from({ length: 11 }, (_, i) => ({ x: 0, y: 20, z: i * 100 })),
		lengths: Array.from({ length: 11 }, (_, i) => i * 100),
		knots: [0, 1000],
		total: 1000
	};
}

describe('one kind of street object, one behaviour (#412)', () => {
	const SEEDS = [5, 29];

	it('the shell bakes no kind a kit draws; lamps, signals, trees and benches are placements', () => {
		const bad: string[] = [];
		for (const seed of SEEDS) {
			const layout = macrossCity(seed);
			const shell = shellLayout(layout);
			for (const p of shell.props) if (MODELLED_KINDS.has(p.kind)) bad.push(`${seed}: ${p.kind}`);
			const placed = new Set(dressCity(layout, { lowPower: false }).map((p) => p.prop));
			// But a median tree off its planter (#1715): on the bare road, planted nowhere.
			const bare = offPlanter(layout);
			layout.props.forEach((p, i) => {
				if (p.kind === 'tree' && p.y === 0 && bare(p.x, p.z)) return;
				if (['lamp', 'signal', 'tree', 'bench'].includes(p.kind) && !placed.has(i))
					bad.push(`${seed}: ${p.kind} ${i} not placed`);
			});
		}
		expect(bad).toEqual([]);
	});

	it('every planter has a kit tree on its soil, and every placed tree breaks', () => {
		for (const seed of SEEDS) {
			const layout = macrossCity(seed);
			const planters = layout.props.filter((p) => p.kind === 'planter');
			const trees = plantedTrees(layout);
			expect(trees).toHaveLength(planters.length);
			trees.forEach((t, i) => {
				expect(t.x).toBe(planters[i]!.x);
				expect(t.y).toBeCloseTo(planters[i]!.y + planters[i]!.size);
				expect(breakKindOf(t.item)).toBe('tree');
			});
		}
	});

	it('with breakables on the craft has no car boxes; the pilot has a box per post and trunk', () => {
		const layout = macrossCity(5);
		const all = cityProxies(layout);
		const solid = cityProxies(layout, [], { cars: false });
		expect(all.length - solid.length).toBe(parkedCars(layout).length);
		const placed = dressCity(layout, { lowPower: false });
		const posts = placed.filter((p) => {
			const k = breakKindOf(p.item);
			return k === 'pole' || k === 'tree';
		});
		const boxes = postBoxes(placed);
		expect(boxes).toHaveLength(posts.length);
		// A lamp's post: thin, and as tall as the lamp (a pack's lamp, #1045; not the taller utility pole).
		const lamp = placed.findIndex((p) => isLampItem(p.item) && p.item !== UTILITY_POLE_ITEM);
		const box = boxes[posts.indexOf(placed[lamp]!)]!;
		expect(box.half.x).toBeLessThan(0.5);
		expect(box.half.y * 2).toBeCloseTo(7.5);
	});

	it('a knocked-down lamp or tree leaves no wall for the pilot: blocked before, through after (#412)', () => {
		const floor = makeBox({ x: 0, y: -1, z: 0 }, { x: 200, y: 1, z: 200 });
		const lamp: Placement = { item: 'street/lamp', x: 0, y: 0, z: 10, yaw: 0, scale: 1, prop: -1 };
		const tree: Placement = { item: 'trees/pine', x: 3, y: 0, z: 10, yaw: 0, scale: 1, prop: -1 };
		const posts = postsByBox([lamp, tree]);
		const world = {
			near: () => [floor, ...posts.keys()]
		} as unknown as FootWorld;
		const street = new Breakables([lamp, tree], { lowPower: false });
		const foot = standingPosts(world, posts, (p) => street.isBroken(p));
		// Straight up the street, through where each one stands, for 4 s at a jog.
		const runAt = (x: number) => {
			let pilot = createPilot({ x, y: 0, z: 0 }, 0);
			const go = { forward: 1, right: 0, turn: 0, tilt: 0, sprint: false };
			for (let t = 0; t < 4000; t += STEP_MS) {
				const p = pilot.position;
				pilot = stepPilot(pilot, go, STEP_MS, PILOT, foot.near(p.x, p.z, 3, p.y, p.y + 2)).pilot;
			}
			return pilot.position.z;
		};
		// Standing, each stops the pilot short of its spot.
		expect(runAt(0)).toBeLessThan(10);
		expect(runAt(3)).toBeLessThan(10);
		// Knocked down (by the craft running through, as #413), the pilot runs on past.
		expect(street.knock(lamp, { x: 0, y: 2, z: 0 }, 0)).toBe(true);
		expect(street.knock(tree, { x: 3, y: 2, z: 0 }, 0)).toBe(true);
		expect(runAt(0)).toBeGreaterThan(14);
		expect(runAt(3)).toBeGreaterThan(14);
		// A new run stands them up again, and they stop the pilot again.
		street.reset();
		expect(runAt(0)).toBeLessThan(10);
	});

	it('a fallen tree lies across the way where it fell, once it is down (#485)', () => {
		const floor = makeBox({ x: 0, y: -1, z: 0 }, { x: 200, y: 1, z: 200 });
		const tree: Placement = { item: 'trees/fir', x: 0, y: 0, z: 10, yaw: 0, scale: 1, prop: -1 };
		const posts = postsByBox([tree]);
		const world = { near: () => [floor, ...posts.keys()] } as unknown as FootWorld;
		const street = new Breakables([tree], { lowPower: false });
		let now = 0;
		const foot = standingPosts(
			world,
			posts,
			(p) => street.isBroken(p),
			(x, z, reach) => street.lyingNear(x, z, reach, now)
		);
		const runAt = (x: number) => {
			let pilot = createPilot({ x, y: 0, z: 0 }, 0);
			const go = { forward: 1, right: 0, turn: 0, tilt: 0, sprint: false };
			for (let t = 0; t < 4000; t += STEP_MS) {
				const p = pilot.position;
				pilot = stepPilot(pilot, go, STEP_MS, PILOT, foot.near(p.x, p.z, 3, p.y, p.y + 2)).pilot;
			}
			return pilot.position.z;
		};
		// Knocked from the west, it falls east, across the street at z = 10.
		street.knock(tree, { x: -5, y: 2, z: 10 }, 0);
		const s = street.stateOf(tree)!;
		// Falling, nothing is in the way yet: its stump is gone.
		expect(runAt(5)).toBeGreaterThan(14);
		now = s.at + s.durMs;
		// Down, its trunk stops the pilot short of it, along its length...
		expect(runAt(3)).toBeLessThan(10);
		expect(runAt(6)).toBeLessThan(10);
		// ...and the pilot walks on past its foot and its top.
		expect(runAt(-2)).toBeGreaterThan(14);
		expect(runAt(14)).toBeGreaterThan(14);
		// A new run: no log.
		street.reset();
		expect(street.lyingNear(3, 10, 3, now)).toEqual([]);
	});
});
