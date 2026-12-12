import { describe, expect, it } from 'vitest';
import { PILOT, createPilot, STAND_STILL, stepPilot, type Pilot } from '../onfoot/pilot';
import { walkTo } from '../onfoot/walk';
import { createFootWorld } from '../onfoot/world';
import { STEP_MS } from '../loop';
import { footBoxes, groundBoxes } from '../world/city';
import { LAYER } from '../world/layers';
import { view } from '../world/world';
import { dressedCity, solidsSample, thingRows } from './solids.checks';
import { kitBoxes, kitSolidity, PLANTER } from './solids';
import { groundAt } from './levels';

/**
 * Every piece of city dressing and raised ground is solid to the pilot on
 * foot, or says why it is walk-through (#1012). A small seeded sample here;
 * solids.sweep.test.ts runs many more cities.
 */
describe('the city dressing is solid to the pilot (#1012)', () => {
	solidsSample(7);

	it('says why each evacuation thing is walk-through', thingRows);

	it('turns a placement’s box to its heading and drops one knocked over', () => {
		const p = {
			item: 'street/bench' as const,
			x: 10,
			y: 0.25,
			z: -4,
			yaw: Math.PI / 2,
			scale: 1,
			prop: -1
		};
		expect(kitSolidity(p.item)).toBe('dressing');
		const [b] = kitBoxes(p);
		expect(b!.center).toMatchObject({ x: 10, z: -4 });
		expect(b!.center.y - b!.half.y).toBeCloseTo(0.25, 6);
		expect(kitBoxes({ ...p, tip: Math.PI / 2 })).toEqual([]);
	});
});

describe('the playtest (#1012): a pilot at a planter', () => {
	const { layout, world } = dressedCity(7);
	const foot = createFootWorld(layout, footBoxes(world), { ground: groundBoxes(world) });
	// A street-level planter with open ground round it (nothing else of the pilot's within 4 m of its sides).
	const planter = layout.props.find((p) => {
		if (p.kind !== 'planter' || p.y !== 0 || Math.abs(Math.sin(p.yaw * 2)) > 1e-6) return false;
		const h = PLANTER.half * p.size;
		const ground = groundAt(layout, p.x, p.z);
		const others = view(world, LAYER.DRESSING | LAYER.POST | LAYER.CAR).filter(
			(b) =>
				Math.abs(b.center.x - p.x) < h + 4 + b.half.x &&
				Math.abs(b.center.z - p.z) < h + 4 + b.half.z &&
				Math.abs(b.center.x - p.x) + Math.abs(b.center.z - p.z) > 1e-6 &&
				b.center.y - b.half.y < ground + 3
		);
		return ground === 0 && others.length <= 1;
	})!;
	const h = PLANTER.half * planter.size;
	const top = PLANTER.top * planter.size;

	function settle(x: number, y: number, z: number): Pilot {
		let p = { ...createPilot({ x, y, z }, 0), grounded: false };
		for (let i = 0; i < 120; i++) {
			const at = p.position;
			const boxes = foot.near(at.x, at.z, 2.5, at.y - 3, at.y + PILOT.height + 3);
			p = stepPilot(p, STAND_STILL, STEP_MS, PILOT, boxes).pilot;
		}
		return p;
	}

	it('finds a planter to test on', () => expect(planter).toBeDefined());

	for (const [name, dx, dz] of [
		['west', -1, 0],
		['east', 1, 0],
		['south', 0, -1],
		['north', 0, 1]
	] as const)
		it(`walks into it from the ${name} and is stopped at its side, not sunk in it`, () => {
			const from = settle(planter.x + dx * (h + 2.5), 1, planter.z + dz * (h + 2.5));
			const walked = walkTo(from, [{ x: planter.x, z: planter.z, within: 0.2 }], foot, PILOT, {
				seconds: 4
			});
			const p = walked.pilot.position;
			expect(walked.reached).toBe(0);
			// Outside its box by the pilot's radius, give or take a hair.
			const gap = Math.max(Math.abs(p.x - planter.x), Math.abs(p.z - planter.z)) - h;
			expect(gap).toBeGreaterThan(PILOT.radius - 0.02);
			expect(p.y).toBeLessThan(top);
		});

	it('stands on its grass top when dropped onto it', () => {
		const p = settle(planter.x + h / 2, top + 1, planter.z);
		expect(p.grounded).toBe(true);
		expect(p.position.y).toBeCloseTo(top, 3);
	});
});
