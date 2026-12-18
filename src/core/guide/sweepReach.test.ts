/**
 * #2084: an escort sent on the boss's sweep to a spot no open street reaches
 * hung 30-50 m off it for minutes, out of the fight. Played on the shipped
 * city (hull on), as run.ts steps a foe: its watchdog, its roam, the contact
 * step.
 */
import { describe, expect, it } from 'vitest';
import { edgeKey, openNode } from '../city/ways';
import { createAlert } from './alert';
import type { Lead } from './lead';
import { nearestNode, type RoamWorld } from './roam';
import { STEP_MS } from '../loop';
import { TACTICS, command, createTactic, stepTactic, sweepLanes, type Tactic } from './tactics';
import { FAR, foeAt, play, rulesFor } from '../foes/unstick.checks';
import type { Vec3 } from '../math';

const rules = rulesFor(7);
const w = rules.world;

/** Is `p` on a street run a foe can walk: on a grid line, between two intersections whose run is open? */
function onOpenRun(w: RoamWorld, p: { x: number; z: number }): boolean {
	const run = (lines: readonly number[], v: number) => {
		for (let k = 0; k + 1 < lines.length; k++)
			if (v >= lines[k]! - 0.01 && v <= lines[k + 1]! + 0.01) return k;
		return -1;
	};
	const zj = w.zs.findIndex((z) => Math.abs(z - p.z) < 0.01);
	if (zj >= 0) {
		const i = run(w.xs, p.x);
		if (
			i >= 0 &&
			!w.closed?.has(edgeKey(i, zj, i + 1, zj)) &&
			openNode(w.closed, w.xs, w.zs, i, zj) &&
			openNode(w.closed, w.xs, w.zs, i + 1, zj)
		)
			return true;
	}
	const xi = w.xs.findIndex((x) => Math.abs(x - p.x) < 0.01);
	if (xi >= 0) {
		const j = run(w.zs, p.z);
		if (
			j >= 0 &&
			!w.closed?.has(edgeKey(xi, j, xi, j + 1)) &&
			openNode(w.closed, w.xs, w.zs, xi, j) &&
			openNode(w.closed, w.xs, w.zs, xi, j + 1)
		)
			return true;
	}
	return false;
}

/** Boss and heard-spot pairs over the city, on the fixed grid: no roll. */
function pairs(): { boss: Vec3; at: Vec3 }[] {
	const out: { boss: Vec3; at: Vec3 }[] = [];
	for (let i = 0; i < w.xs.length; i += 3)
		for (let j = 0; j < w.zs.length; j += 3) {
			const boss = { x: w.xs[i]!, y: 50, z: w.zs[j]! };
			for (const [di, dj] of [
				[4, 1],
				[-4, 1],
				[1, 4],
				[1, -4]
			] as const) {
				const a = w.xs[i + di];
				const b = w.zs[j + dj];
				if (a === undefined || b === undefined) continue;
				const at = { x: a + 20, y: 0, z: b + 3 };
				if (openNode(w.closed, w.xs, w.zs, i + di, j + dj)) out.push({ boss, at });
			}
		}
	return out;
}

describe('the boss sweeps only where its escorts can go (#2084)', () => {
	it('lays every lane on an open street run', () => {
		const bad = pairs().flatMap(({ boss, at }) =>
			sweepLanes(w, boss, at, 4).filter((l) => !onOpenRun(w, l))
		);
		expect(bad).toEqual([]);
	});

	it('an escort handed a sweep lane is back in the fight within a minute and a half', () => {
		// A real sweep, laid by command(), whose escort lane is as far from open street as any.
		let worst: { boss: Vec3; at: Vec3; d: number } | null = null;
		for (const p of pairs()) {
			const lane = sweepLanes(w, p.boss, p.at, 2)[1];
			if (!lane || onOpenRun(w, lane)) continue;
			const n = nearestNode(w, lane);
			const d = Math.hypot(w.xs[n.i]! - lane.x, w.zs[n.j]! - lane.z);
			if (!worst || d > worst.d) worst = { ...p, d };
		}
		// Before the fix there is such a sweep; after it, take any and it must still clear.
		const { boss: bossAt, at } = worst ?? pairs()[0]!;
		const boss0 = foeAt('boss', bossAt, rules);
		const boss: Lead = {
			...boss0,
			roam: {
				...boss0.roam!,
				alert: { ...createAlert(), state: 'heard', at },
				tactic: createTactic()
			}
		};
		const start = nearestNode(w, at);
		const escort = foeAt('officer', { x: w.xs[start.i]!, z: w.zs[start.j]! }, rules, 3);
		const [, ordered] = command([boss, escort], w, rules.tactics!);
		const order = ordered!.roam!.tactic!.order;
		expect(order).not.toBeNull();
		// The boss is not stepped again: it is still searching, its sweep stands.
		const { foe } = play(ordered!, rules, 90);
		expect(foe.roam!.tactic?.order ?? null).toBeNull();
	});

	it('gives up an order it cannot reach once it has held it a minute', () => {
		// A spot it never gets near (a dead boss's old sweep, say): nothing re-lays it.
		const order = { x: 5000, y: 0, z: 5000 };
		const eye = { x: w.xs[3]!, y: 10, z: w.zs[3]! };
		let tactic: Tactic = { ...createTactic(), order };
		const step = () =>
			stepTactic(tactic, {
				role: 'officer',
				world: w,
				eye,
				quarry: FAR,
				alert: createAlert(),
				raised: null,
				ear: 1,
				dtMs: STEP_MS
			});
		for (let ms = STEP_MS; ms < TACTICS.sweep.holdMs; ms += STEP_MS) {
			const out = step();
			tactic = out.tactic;
			expect(out.plan?.goal).toEqual(order);
		}
		tactic = step().tactic;
		expect(tactic.order).toBeNull();
		expect(step().plan).toBeNull();
	});
});
