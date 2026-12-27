// What debris.test.ts (a few seeds) and debris.sweep.test.ts (many) both hold
// the Earth town's barricades (#3270) to.
import { expect } from 'vitest';
import { itemSize } from '../city/kits';
import { SIDEWALK } from '../city/layout';
import { citySim } from '../city/simCity';
import type { Placement } from '../city/dressing';
import { reachOf } from '../collision/reach';
import type { Box } from '../collision/proxy';
import { CYCLONE_SIZE, DRIVE } from '../drive';
import { chaseStart } from './invidWaves';
import { sandAt } from './land';
import { atMesa, YARD_START } from './mesa';
import { OPEN_GROUND } from './openGround';
import { dataOf } from './scout.checks';
import { townSpawn } from './town';

export const town = (seed: number, more = '') => {
	const data = dataOf(seed, more);
	return citySim(data.search, seed, { lowPower: false, graze: data.graze });
};
export type Town = ReturnType<typeof town>;

/** The barricades of `sim`, each its pieces. */
export function barricadesOf(sim: Town): Placement[][] {
	const out = new Map<number, Placement[]>();
	for (const p of sim.dressing) {
		if (!p.barricade) continue;
		const list = out.get(p.barricade.id);
		if (list) list.push(p);
		else out.set(p.barricade.id, [p]);
	}
	return [...out.values()];
}
export const middle = (pieces: readonly Placement[]) => ({
	x: pieces.reduce((s, p) => s + p.x, 0) / pieces.length,
	z: pieces.reduce((s, p) => s + p.z, 0) / pieces.length
});

/** Whether (x, z) is within `by` of `b` on plan. */
function touches(b: Box, x: number, z: number, by: number): boolean {
	const { y, w } = b.orientation ?? { y: 0, w: 1 };
	const yaw = 2 * Math.atan2(y, w);
	const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
	const [dx, dz] = [x - b.center.x, z - b.center.z];
	return Math.abs(dx * c - dz * s) < b.half.x + by && Math.abs(dx * s + dz * c) < b.half.z + by;
}

const CELL = 0.5;
const REACH = 24;
/** The Cyclone's half width with room to steer (m). */
const ROOM = CYCLONE_SIZE.hw + 0.75;

/** Whether the Cyclone gets from one side of the barricade to the other round its end, off the world's own boxes. */
function waysRound(sim: Town, pieces: readonly Placement[]): boolean {
	const at = middle(pieces);
	const [a] = pieces;
	// Across the row: the way it lies in the way of.
	const over = { x: Math.sin(a!.yaw), z: Math.cos(a!.yaw) };
	const solid = sim.world.boxes
		.map((e) => e.box)
		.filter((b) => {
			const r = reachOf(b);
			return (
				b.center.y + r.y > DRIVE.kerb &&
				b.center.y - r.y < CYCLONE_SIZE.h &&
				Math.abs(b.center.x - at.x) < r.x + REACH + 1 &&
				Math.abs(b.center.z - at.z) < r.z + REACH + 1
			);
		});
	const n = Math.round(REACH / CELL);
	const key = (i: number, k: number) => (i + n) * (2 * n + 1) + k + n;
	const free = (i: number, k: number) =>
		!solid.some((b) => touches(b, at.x + i * CELL, at.z + k * CELL, ROOM));
	const cell = (v: number) => Math.round((v * 11) / CELL);
	const [from, to] = [
		[cell(over.x), cell(over.z)],
		[cell(-over.x), cell(-over.z)]
	] as const;
	if (!free(from[0], from[1]) || !free(to[0], to[1])) return false;
	const seen = new Set([key(from[0], from[1])]);
	const next: (readonly [number, number])[] = [from];
	for (let spot = next.pop(); spot; spot = next.pop()) {
		const [i, k] = spot;
		if (i === to[0] && k === to[1]) return true;
		for (const [di, dk] of [
			[1, 0],
			[-1, 0],
			[0, 1],
			[0, -1]
		] as const) {
			const [p, q] = [i + di, k + dk];
			if (Math.abs(p) > n || Math.abs(q) > n || seen.has(key(p, q)) || !free(p, q)) continue;
			seen.add(key(p, q));
			next.push([p, q]);
		}
	}
	return false;
}

/** The barricades of `seed`'s town: some in its streets and some in its ruins, each in the way and none a locked door. */
export function checkBarricades(seed: number): void {
	const sim = town(seed);
	const all = barricadesOf(sim);
	const { streets } = sim.layout;
	const onStreet = (p: { x: number; z: number }) =>
		streets.some((s) => {
			const [along, across] = s.axis === 'x' ? [p.x, p.z] : [p.z, p.x];
			return along > s.from && along < s.to && Math.abs(across - s.at) < s.width / 2 + SIDEWALK;
		});
	const middles = all.map(middle);
	expect(middles.filter(onStreet).length, `seed ${seed}, in the streets`).toBeGreaterThan(1);
	expect(middles.filter((p) => !onStreet(p)).length, `seed ${seed}, in the ruins`).toBeGreaterThan(
		0
	);
	all.forEach((pieces, k) => {
		const at = `seed ${seed}, barricade ${k}`;
		const { x, z } = middles[k]!;
		const [{ shots }] = [pieces[0]!.barricade!];
		expect([1, 2, 3], `${at}, shots`).toContain(shots);
		expect(new Set(pieces.map((p) => p.barricade!.shots)).size, `${at}, one number`).toBe(1);
		expect(sandAt(x, z), `${at}, on the sand`).toBeLessThan(0.05);
		const { position } = townSpawn();
		for (const from of [position, chaseStart(), YARD_START])
			expect(Math.hypot(x - from.x, z - from.z), `${at}, too soon`).toBeGreaterThan(60);
		expect(atMesa(x, z, 5), `${at}, in the mesa`).toBe(false);
		for (const p of pieces) {
			const [, h] = itemSize(p.item);
			const top = p.y + h * p.scale;
			if (p.y < 0.3) expect(top, `${at}, ridden over`).toBeGreaterThan(DRIVE.kerb + 0.3);
			expect(top, `${at}, too tall for an Invid`).toBeLessThan(OPEN_GROUND.climb);
		}
		expect(waysRound(sim, pieces), `${at}, no way round at ${x.toFixed(0)}, ${z.toFixed(0)}`).toBe(
			true
		);
	});
}
