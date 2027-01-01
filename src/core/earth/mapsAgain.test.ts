// A sample of ./mapsAgain.sweep, and the turns that are no prop going.
import { describe, expect, it } from 'vitest';
import { breakUp, copyOf, mapsOf, sameAsNew } from './mapsAgain.checks';
import { openGroundOf } from './openGround';
import { townOf } from './scout.checks';

const whole = () => false;
const { layout, world: built } = townOf(5).sim;
const fresh = () => copyOf({ ...built, gone: new Set() });

describe('the maps of a town as it breaks (#4470)', () => {
	it('are as ones made from nothing, prop by prop and house by house', () => breakUp(5, 11, 12, 6));

	it('are made again when something else has happened too', () => {
		const world = fresh();
		const props = world.boxes.filter((e) => e.placement);
		const go = (k: number) => world.gone!.add(props[k]!.placement!);
		mapsOf(layout, world, whole);
		go(3);
		sameAsNew(layout, world, whole, [props[3]!], 1, 4);
		// A wall sinks, a garage door opens: neither on its own is a prop gone, and both show in the next map.
		const wall = world.boxes.find((e) => e.building !== undefined)!;
		wall.box.center = { ...wall.box.center, y: wall.box.center.y - 2 };
		const door = world.boxes.find((e) => e.garage !== undefined)!;
		door.box.center = { ...door.box.center, y: -5 };
		go(40);
		sameAsNew(layout, world, whole, [props[40]!, wall, door], 2, 4);
		// A new run: what had gone is back, and something else goes.
		world.gone!.clear();
		go(70);
		sameAsNew(layout, world, whole, [props[3]!, props[40]!, props[70]!], 3, 4);
	});

	it('leaves the one it was taken out of as it was', () => {
		const world = fresh();
		const was = openGroundOf(layout, world);
		const at = was.standing.find((s) => s.building === undefined)!;
		const p = { x: (at.x0 + at.x1) / 2, z: (at.z0 + at.z1) / 2 };
		const out = was.out(p);
		expect(out).not.toEqual(p);
		for (const e of world.boxes) if (e.placement) world.gone!.add(e.placement);
		openGroundOf(layout, world);
		expect(was.out(p)).toEqual(out);
		expect(was.standing).toContain(at);
	});
});
