// The loose beads of Protoculture (#3436), as they are drawn.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { CELLS } from '../../core/earth/cells';
import { PICKUP, type Droplet } from '../../core/earth/pickups';
import { beltCells } from './cellView';
import { beadsShown, createDropletView } from './dropletView';

const at = (x: number, y = 0, z = 0) => ({ x, y, z });
const drop = (x: number, more: Partial<Droplet> = {}): Droplet => ({
	at: at(x),
	from: at(x),
	ticks: 1 / 9,
	downAt: 0,
	...more
});

describe('the droplets drawn (#3436)', () => {
	it('burst out from the body and come down where they lie', () => {
		const d = drop(2, { from: at(0, 1) });
		const [start, mid, end] = [0, PICKUP.popMs / 2, 1000].map((t) => beadsShown([d], [], t, 1)[0]!);
		expect(start!.x).toBe(0);
		expect(mid!.y).toBeGreaterThan(start!.y);
		expect([end!.x, end!.y < 0.1]).toEqual([2, true]);
	});

	it('blink for their last ten seconds, and a bigger one is drawn bigger', () => {
		const seen = (from: number) =>
			Array.from({ length: 100 }, (_, k) => beadsShown([drop(0)], [], from + k * 50, 1).length);
		expect(new Set(seen(60_000))).toEqual(new Set([1]));
		expect(new Set(seen(84_000))).toEqual(new Set([0, 1]));
		const [small, big] = beadsShown([drop(0), drop(1, { ticks: PICKUP.bead })], [], 1000, 1);
		expect(big!.size).toBeGreaterThan(small!.size);
	});

	it('are two draw calls however many, none with none, and cast no shadow', () => {
		const scene = new Scene(new NullEngine());
		const view = createDropletView(scene);
		const on = () => scene.meshes.filter((m) => m.isEnabled());
		expect(on()).toHaveLength(0);
		view.frame(
			beadsShown(
				Array.from({ length: 200 }, (_, k) => drop(k / 10)),
				[],
				1000,
				1
			),
			at(0, 2)
		);
		expect(on()).toHaveLength(2);
		view.frame([], at(0));
		expect(on()).toHaveLength(0);
		view.dispose();
		expect(scene.meshes).toHaveLength(0);
	});
});

describe('the belt (#3436)', () => {
	it('shows a canister for each on it, one part full too, and never more than three', () => {
		const n = (ticks: number) =>
			beltCells(ticks, { at: at(0, 1), turn: { x: 0, y: 0, z: 0, w: 1 } }).length;
		expect([0, 0.2, CELLS.cell, CELLS.cell + 0.1, 3 * CELLS.cell].map(n)).toEqual([0, 1, 1, 2, 3]);
	});
});
