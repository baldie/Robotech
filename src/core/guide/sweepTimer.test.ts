/**
 * #3638: a sweep order's timer ran on from the order before it, so a sweep
 * laid after one that was cut short was given up early, or on its first step.
 */
import { describe, expect, it } from 'vitest';
import { FAR, foeAt, rulesFor } from '../foes/unstick.checks';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { createAlert, type Alert } from './alert';
import type { Lead } from './lead';
import { TACTICS, command, createTactic, stepTactic, type Tactic } from './tactics';

const rules = rulesFor(7);
const w = rules.world;
const mid = { x: w.xs[w.xs.length >> 1]!, y: 0, z: w.zs[w.zs.length >> 1]! };
const lead1 = { x: mid.x + 80, y: 0, z: mid.z + 40 };
const lead2 = { x: mid.x - 80, y: 0, z: mid.z - 40 };
const heardAt = (at: Vec3): Alert => ({ ...createAlert(), state: 'heard', at });
const seenAt = (at: Vec3): Alert => ({ ...createAlert(), state: 'spotted', at, sees: true });

type Pair = [boss: Lead, escort: Lead];

/** The boss searches round `at` and lays its sweep; the escort, with no lead of its own, gets a lane. */
function lay([boss, escort]: Pair, at: Vec3): Pair {
	const out = command(
		[
			{ ...boss, roam: { ...boss.roam!, alert: heardAt(at) } },
			{ ...escort, roam: { ...escort.roam!, alert: createAlert() } }
		],
		w,
		TACTICS
	) as Pair;
	for (const f of out) expect(f.roam!.tactic!.order).not.toBeNull();
	return out;
}

/** Both foes' tactics stepped for `ms`, standing where they are. */
function hold(pair: Pair, ms: number, alert?: Alert, with_: Partial<Tactic> = {}): Pair {
	return pair.map((f) => {
		let tactic: Tactic = { ...f.roam!.tactic!, ...with_ };
		for (let t = 0; t < ms; t += STEP_MS)
			tactic = stepTactic(tactic, {
				role: f.role,
				world: w,
				eye: f.position,
				quarry: alert?.at ? { ...FAR, position: alert.at, afoot: false } : FAR,
				alert: alert ?? f.roam!.alert,
				raised: null,
				ear: 1,
				dtMs: STEP_MS
			}).tactic;
		return { ...f, roam: { ...f.roam!, tactic } };
	}) as Pair;
}

/** A first sweep, all but the last tenth of a second of its hold spent. */
function nearlySpent(): Pair {
	const fresh = (f: Lead): Lead => ({ ...f, roam: { ...f.roam!, tactic: createTactic() } });
	const pair = lay(
		[fresh(foeAt('boss', mid, rules)), fresh(foeAt('officer', mid, rules, 3))],
		lead1
	);
	return hold(pair, TACTICS.sweep.holdMs - 100);
}

const orders = (pair: Pair) => pair.map((f) => f.roam!.tactic!.order);

describe('each sweep gets its whole hold (#3638)', () => {
	it('after you showed yourself and slipped away again', () => {
		const cut = hold(nearlySpent(), STEP_MS, seenAt(lead2));
		expect(orders(cut)).toEqual([null, null]);
		const again = lay(cut, lead2);
		expect(orders(hold(again, 1000))).toEqual(orders(again));
	});

	it('when a sweep still under way is laid anew round a fresh lead', () => {
		const again = lay(nearlySpent(), lead2);
		expect(orders(hold(again, 1000))).toEqual(orders(again));
	});

	it('after the boss broke off to bring a building down', () => {
		const building = w.buildings.findIndex((b) => !b.bunker);
		const hunch = { building, door: mid, certainty: 1, ms: 0 };
		const [boss, escort] = nearlySpent();
		const [sieging] = hold([boss, escort], STEP_MS, undefined, { hunch });
		expect(sieging.roam!.tactic!.order).toBeNull();
		const lost = { ...sieging.roam!.tactic!, hunch: null };
		const again = lay([{ ...sieging, roam: { ...sieging.roam!, tactic: lost } }, escort], lead2);
		expect(orders(hold(again, 1000))).toEqual(orders(again));
	});

	it('and no more: it is still given up once that is spent', () => {
		const again = lay(nearlySpent(), lead2);
		expect(orders(hold(again, TACTICS.sweep.holdMs))).toEqual([null, null]);
	});
});
