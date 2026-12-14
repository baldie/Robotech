// The hold join's checks (#1217), shared by holdJoin.test.ts (one city) and
// holdJoin.sweep.test.ts (every seed of a range), as interior.checks.ts is.
import { expect } from 'vitest';
import { WALL_BREACH, wallBreach } from '../arrival/wall';
import { reachOf } from './budget';
import { END_DOOR, endDoors, frameOf } from './endDoors';
import { holdDress, keepClear, onWall } from './holdDress';
import {
	HOLD_JOIN,
	HOLD_JOIN_BUDGET,
	holdJoin,
	holdJoinTrianglesNear,
	type JoinPiece
} from './holdJoin';
import { HOLD_JOIN_ITEMS, type ItemRef } from './kits';
import { PILASTER, pilasters, type CityLayout } from './layout';
import { groundAt } from './levels';

const overlap = (
	a: { s0: number; s1: number; y0: number; y1: number },
	b: { s0: number; s1: number; y0: number; y1: number }
) => a.s1 > b.s0 + 1e-6 && a.s0 < b.s1 - 1e-6 && a.y1 > b.y0 + 1e-6 && a.y0 < b.y1 - 1e-6;

/** Every check on one city's join, desktop and low power. */
export function checkHoldJoin(layout: CityLayout): void {
	const dress = holdDress(layout);
	const walls = dress.walls;
	const doors = endDoors(layout, walls);
	const kinds = new Set<ItemRef>(HOLD_JOIN_ITEMS.map((i) => `holdjoin/${i}` as ItemRef));
	for (const lowPower of [false, true]) {
		const pieces = holdJoin(layout, dress, { lowPower });
		const tag = `seed ${layout.seed} ${lowPower ? 'low power' : 'desktop'}`;
		expect(pieces.length, tag).toBeGreaterThan(50);
		// The same seed, the same join.
		expect(holdJoin(layout, dress, { lowPower }), tag).toEqual(pieces);
		const byWall = new Map<number, JoinPiece[]>();
		for (const p of pieces) {
			expect(kinds.has(p.placement.item), p.placement.item).toBe(true);
			const w = walls[p.wall]!;
			// On its wall, inside the run.
			expect(p.s0, tag).toBeGreaterThanOrEqual(-1e-6);
			expect(p.s1, tag).toBeLessThanOrEqual(w.length + 1e-6);
			// Relief, never solid: shallow, shallower still within a pilot's reach of the ground.
			const pipe = p.placement.item === 'holdjoin/pipe';
			expect(p.depth, tag).toBeLessThanOrEqual(
				(pipe ? 0.51 * HOLD_JOIN.pipeScale + 0.05 : HOLD_JOIN.deep) + 0.03
			);
			const mid = onWall(w, (p.s0 + p.s1) / 2, 3);
			if (p.y0 - groundAt(layout, mid.x, mid.z) < HOLD_JOIN.footHeight - 1e-6)
				expect(p.depth, tag).toBeLessThanOrEqual(HOLD_JOIN.footDepth + 0.03);
			// In nothing #670 stood on the wall.
			for (const b of dress.wallBoxes)
				if (b.wall === p.wall)
					expect(overlap(p, b), `${tag} ${p.placement.item} in a ${b.kind}`).toBe(false);
			for (const q of dress.wallPipes)
				if (q.wall === p.wall) {
					const e = {
						s0: q.s0 - q.r,
						s1: q.s1 + q.r,
						y0: q.upright ? q.y0 : q.y0 - q.r,
						y1: q.upright ? q.y1 : q.y0 + q.r
					};
					expect(overlap(p, e), `${tag} ${p.placement.item} in a pipe`).toBe(false);
				}
			// Off every door's frame and opening.
			for (const d of doors)
				if (d.wall === p.wall) {
					const { a0, a1 } = frameOf(w, d);
					const frame = { s0: a0, s1: a1, y0: d.y0 - d.foot, y1: d.y1 + END_DOOR.lintel };
					expect(overlap(p, frame), `${tag} ${p.placement.item} over a door`).toBe(false);
				}
			// Off the pilasters.
			if (w.name !== 'end')
				for (const x of pilasters()) {
					const s = (x - w.a.x) * w.along.x + (w.a.z - w.a.z) * w.along.z;
					expect(p.s1 <= s - PILASTER.half || p.s0 >= s + PILASTER.half, tag).toBe(true);
				}
			const list = byWall.get(p.wall) ?? [];
			list.push(p);
			byWall.set(p.wall, list);
		}
		// Out of the way in's air (#594).
		const door = wallBreach(layout);
		const end = walls.findIndex((w) => w.name === 'end');
		for (const p of byWall.get(end) ?? []) {
			const s =
				(door.hole.x - walls[end]!.a.x) * walls[end]!.along.x +
				(door.hole.z - walls[end]!.a.z) * walls[end]!.along.z;
			const keep = {
				s0: s - WALL_BREACH.half.z - 34,
				s1: s + WALL_BREACH.half.z + 34,
				y0: door.hole.y - WALL_BREACH.half.y - 40,
				y1: Infinity
			};
			expect(overlap(p, keep), tag).toBe(false);
		}
		// Not in each other.
		for (const list of byWall.values())
			for (let i = 0; i < list.length; i++)
				for (let j = i + 1; j < list.length; j++)
					expect(
						overlap(list[i]!, list[j]!),
						`${tag} ${list[i]!.placement.item} in ${list[j]!.placement.item}`
					).toBe(false);
		// Every door framed, its pistons over the lintel at the least: all but one the tram runs out
		// over (#297), whose beam meets the wall there.
		const keeps = keepClear(layout, walls);
		for (const d of doors) {
			const { a0, a1 } = frameOf(walls[d.wall]!, d);
			const top = d.y1 + END_DOOR.lintel;
			if (
				keeps[d.wall]!.some(
					(k) => !k.highway && !k.pilaster && k.s1 > a0 && k.s0 < a1 && k.y1 > top && k.y0 < top + 6
				)
			)
				continue;
			const framed = pieces.filter(
				(p) =>
					p.wall === d.wall &&
					p.placement.item === 'holdjoin/piston' &&
					Math.abs((p.s0 + p.s1) / 2 - d.s) < d.half + 10
			);
			expect(framed.length, `${tag} door at ${Math.round(d.s)}`).toBeGreaterThan(0);
		}
		// In budget at the worst eye: along every wall, at a pilot's and a Guardian's height.
		const reach = reachOf('holdjoin/plate', lowPower);
		const line = lowPower ? HOLD_JOIN_BUDGET.lowPower : HOLD_JOIN_BUDGET.desktop;
		for (const w of walls)
			for (let s = 0; s <= w.length; s += 10) {
				const at = onWall(w, s, 6);
				for (const y of [2, 30])
					expect(holdJoinTrianglesNear(pieces, at.x, y, at.z, reach), tag).toBeLessThanOrEqual(
						line
					);
			}
	}
}
