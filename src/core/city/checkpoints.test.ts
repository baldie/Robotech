import { describe, expect, it } from 'vitest';
import { box } from '../collision/proxy';
import { macrossCity } from './levels';
import { cityLayout } from './simCity';
import {
	CHECKPOINT,
	checkpointPlacements,
	checkpoints,
	checkpointSites,
	checkpointTriangles,
	pickCheckpoints
} from './checkpoints';
import { checkpointCity, clear, missing, movesNothing, wayPast, whole } from './checkpoints.checks';
import { reachOf, standInsOf } from './budget';
import { itemTriangles } from './kits';

// The UN Spacy's checkpoints at the road exits (#1211): a seeded sample here,
// every seed on both tiers in checkpoints.sweep.test.ts.
describe('the evacuation checkpoints (#1211)', () => {
	it('ship on, `?checkpoints=off` the kill switch', () => {
		expect(pickCheckpoints('')).toBe(true);
		expect(pickCheckpoints('?checkpoints=on')).toBe(true);
		for (const off of ['off', '0', 'false', 'OFF'])
			expect(pickCheckpoints(`?checkpoints=${off}`)).toBe(false);
	});

	for (const [seed, lowPower] of [[3, false]] as const)
		it(`stand at every road exit of city ${seed}${lowPower ? ' on low power' : ''}, whole, with a way past, moving nothing`, () => {
			const c = checkpointCity(seed, lowPower);
			expect(c.on.checkpoints.length).toBeGreaterThan(8);
			expect([...missing(c), ...whole(c), ...wayPast(c), ...clear(c), ...movesNothing(c)]).toEqual(
				[]
			);
			// Every site kind: the street doors, the highway's deck and both tunnel mouths.
			expect(new Set(c.on.checkpoints.map((k) => k.site))).toEqual(
				new Set(['door', 'highway', 'mouth'])
			);
		}, 60_000);

	it('are the same for the same seed, on their own stream', () => {
		const layout = macrossCity(7);
		const a = checkpointPlacements(checkpoints(layout, [], { lowPower: false, driving: false }));
		const b = checkpointPlacements(checkpoints(layout, [], { lowPower: false, driving: false }));
		expect(a.length).toBeGreaterThan(50);
		expect(b).toEqual(a);
	});

	it('open the tunnel mouths once the player can drive, moving no other checkpoint (#1246)', () => {
		const layout = cityLayout('', 7);
		expect(layout.tunnel).toBeTruthy();
		const closed = checkpoints(layout, [], { lowPower: false, driving: false });
		const open = checkpoints(layout, [], { lowPower: false, driving: true });
		expect(closed.filter((c) => c.site === 'mouth').length).toBe(2);
		expect(open.filter((c) => c.site === 'mouth')).toEqual([]);
		expect(open).toEqual(closed.filter((c) => c.site !== 'mouth'));
		// Nothing of the checkpoints stands across the trench's width at either ramp's top.
		const t = layout.tunnel!;
		for (const p of checkpointPlacements(open))
			for (const m of t.mouths) {
				const top = m.high === 'x0' ? m.x0 : m.x1;
				expect(Math.abs(p.x - top) < 12 && p.z > t.z0 && p.z < t.z1).toBe(false);
			}
	});

	it('leave out a piece that would stand in something, never the checkpoint around it', () => {
		const layout = macrossCity(7);
		const free = checkpoints(layout, [], { lowPower: false, driving: false });
		const k = free.find((c) => c.site === 'door')!;
		const cone = k.pieces.find((p) => p.item === 'checkposts/cone')!;
		// A box where one cone stands: that cone goes, the rest stay.
		const blocked = [box({ x: cone.x, y: cone.y + 0.3, z: cone.z }, { x: 0.1, y: 0.3, z: 0.1 })];
		const again = checkpoints(layout, blocked, { lowPower: false, driving: false }).find(
			(c) => c.x === k.x && c.z === k.z
		)!;
		expect(again.pieces.length).toBe(k.pieces.length - 1);
		expect(again.pieces).not.toContainEqual(cone);
	});

	it('keep each under its cap, the gate going first', () => {
		const layout = macrossCity(7);
		for (const k of checkpoints(layout, [], { lowPower: false, driving: false }))
			expect(checkpointTriangles(k.pieces)).toBeLessThanOrEqual(CHECKPOINT.triangles);
		expect(checkpointSites(layout).length).toBeGreaterThan(10);
	});

	it('draw their heavy pieces near the eye, then a coarse copy no heavier than 400 triangles', () => {
		for (const id of ['booth', 'floodlight', 'gate', 'sign'] as const) {
			const item = `checkposts/${id}` as const;
			const [far] = standInsOf(item, false);
			expect(far?.item).toBe(`${item}.far`);
			expect(far!.near).toBe(reachOf(item, false));
			expect(itemTriangles(far!.item)).toBeLessThanOrEqual(400);
			expect(itemTriangles(far!.item)).toBeLessThan(itemTriangles(item) / 3);
		}
		for (const id of ['jersey', 'cone', 'boom', 'twall'] as const)
			expect(standInsOf(`checkposts/${id}`, false)).toEqual([]);
	});
});
