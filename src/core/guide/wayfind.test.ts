import { describe, expect, it } from 'vitest';
import { cityWorld } from '../world/city';
import { macrossCity } from '../city/levels';
import { edgeKey } from '../city/ways';
import { createHealth } from '../combat/damage';
import { STEP_MS } from '../loop';
import { REGULT } from '../mind/regult';
import { lookRotation } from '../mission/sequencer';
import { ALERT } from './alert';
import { roamRules, roamWorld, startRoam, stepRoam, type Quarry, type RoamRules } from './roam';
import { routesEnabled, streetField, streetsTo, type Streets } from './wayfind';

describe('street routes (#1150): a foe finds its way by the streets', () => {
	it('is standard, and `?foepath=off` is its kill switch', () => {
		expect(routesEnabled('')).toBe(true);
		expect(routesEnabled('?foepath=off')).toBe(false);
	});

	describe('streetField', () => {
		/** A 4 by 3 grid, 100 m between streets. */
		const open: Streets = { xs: [0, 100, 200, 300], zs: [0, 100, 200] };
		it('on an open grid is the walk round the blocks', () => {
			const f = streetField(open, 0, 0);
			expect(streetsTo(open, f, 0, 0)).toBe(0);
			expect(streetsTo(open, f, 3, 2)).toBe(500);
			expect(streetsTo(open, f, 1, 0)).toBe(100);
		});
		it('goes round a run of street built over', () => {
			// The run from (1,1) to (2,1) is closed, and so is (1,0) to (2,0).
			const closed = new Set([edgeKey(1, 1, 2, 1), edgeKey(1, 0, 2, 0)]);
			const g: Streets = { ...open, closed };
			const f = streetField(g, 2, 0);
			// (1,0) is 100 m off as the crow flies: by street, up, along and back down.
			expect(streetsTo(g, f, 1, 0)).toBe(500);
			expect(streetsTo(g, f, 1, 2)).toBe(300);
		});
		it('is Infinity where no street leads, and is kept once made', () => {
			const closed = new Set([edgeKey(0, 0, 1, 0), edgeKey(0, 0, 0, 1)]);
			const g: Streets = { ...open, closed };
			const f = streetField(g, 3, 2);
			expect(streetsTo(g, f, 0, 0)).toBe(Infinity);
			expect(streetField(g, 3, 2)).toBe(f);
			expect(streetField(g, 3, 1)).not.toBe(f);
		});
	});

	describe('in Macross City', () => {
		const layout = macrossCity(7);
		const world = roamWorld(layout, cityWorld(layout));
		const on: RoamRules = { ...roamRules(world, undefined, null, ALERT), learned: null };
		const off: RoamRules = { ...on, routes: false };

		/** Seconds for an officer at intersection `from` to reach a sound at `to`; Infinity past `limit`. */
		function reach(rules: RoamRules, from: [number, number], to: [number, number], limit = 80) {
			const at = { x: world.xs[from[0]]!, y: REGULT.stand, z: world.zs[from[1]]! };
			const goal = { x: world.xs[to[0]]!, y: 0, z: world.zs[to[1]]! };
			let l = startRoam(
				{
					travelled: 0,
					position: at,
					before: at,
					orientation: lookRotation({ x: 0, y: 0, z: 1 }),
					moving: true,
					health: createHealth('heavy'),
					role: 'officer',
					walker: { stand: REGULT.stand, grounded: true, stride: 0, hopMs: 0 }
				},
				rules
			);
			// The pilot is nowhere it can see; the sound carries to it wherever it is.
			const quarry: Quarry = {
				position: { x: 1e5, y: 0, z: 1e5 },
				afoot: true,
				forward: null,
				noise: [{ at: goal, reach: 1e7 }]
			};
			for (let k = 0; k < (limit * 1000) / STEP_MS; k++) {
				l = stepRoam(l, rules, quarry, STEP_MS).lead;
				if (Math.hypot(l.position.x - goal.x, l.position.z - goal.z) < 12)
					return (k * STEP_MS) / 1000;
			}
			return Infinity;
		}

		it('has runs of street built over, so the crow’s way is not always a way', () => {
			expect(world.closed?.size).toBeGreaterThan(0);
			const f = streetField(world, 10, 4);
			const crow = Math.abs(world.zs[6]! - world.zs[4]!);
			expect(streetsTo(world, f, 10, 6)).toBeGreaterThan(crow + 100);
		});

		it('reaches a sound the other side of a closed run, which the crow’s way never did', () => {
			expect(reach(on, [10, 6], [10, 4])).toBeLessThan(30);
			expect(reach(off, [10, 6], [10, 4])).toBe(Infinity);
			expect(reach(on, [10, 2], [10, 7])).toBeLessThan(45);
			expect(reach(off, [10, 2], [10, 7])).toBe(Infinity);
		});

		it('where the streets run straight there, it goes as it did', () => {
			const a = reach(on, [3, 3], [5, 3]);
			const b = reach(off, [3, 3], [5, 3]);
			expect(a).toBeLessThan(30);
			expect(a).toBe(b);
		});
	});
});
