// The sky is made again whenever anything in the town breaks (#3999): only what changed is
// worked out again, and it comes out as one made from nothing would.
import { describe, expect, it } from 'vitest';
import type { World } from '../world/world';
import { townOf } from './scout.checks';
import { skyOf } from './scoutFly';

const { layout, world: built } = townOf(5).sim;
/** The town's boxes as they stand in `world`, every one new: nothing worked out before is known of them. */
const copyOf = (world: World): World => ({
	...world,
	boxes: world.boxes.map((e) => ({ ...e, box: { ...e.box } })),
	gone: new Set(world.gone)
});

describe('the sky, made again as the town breaks (#3999)', () => {
	it('works out no box again but what went, when a car or a pole goes', () => {
		const world = copyOf(built);
		const before = skyOf(layout, world);
		const went = world.boxes.find((e) => e.placement)!.placement!;
		world.gone!.add(went);
		const after = skyOf(layout, world);
		expect(after).not.toBe(before);
		const had = new Set(before.solids);
		// What is on the roofs is no box: a few of them, made with each sky.
		const boxes = world.boxes.length;
		const again = after.solids.filter((s) => !had.has(s)).length;
		expect(after.solids.length).toBeLessThan(before.solids.length);
		expect(boxes).toBeGreaterThan(1000);
		expect(again).toBeLessThan(boxes / 10);
	});

	it.each([2.4, 0.5])('is as one made from nothing, whatever has moved (body %d m)', (body) => {
		const world = copyOf(built);
		const same = () =>
			expect(skyOf(layout, world, undefined, body).solids).toEqual(
				skyOf(layout, copyOf(world), undefined, body).solids
			);
		same();
		const first = skyOf(layout, world, undefined, body).solids;
		// A garage door opens, a house's wall sinks and shrinks where it stands, and a prop goes.
		const door = world.boxes.find((e) => e.garage !== undefined)!.box;
		door.center = { ...door.center, y: -5 };
		same();
		const wall = world.boxes.find((e) => e.building !== undefined)!.box;
		wall.center = { ...wall.center, y: wall.center.y - 2 };
		wall.half = { ...wall.half, x: wall.half.x / 2 };
		world.gone!.add(world.boxes.find((e) => e.placement)!.placement!);
		same();
		expect(skyOf(layout, world, undefined, body).solids).not.toEqual(first);
	});
});
