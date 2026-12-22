import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import { clearAt } from '../world/contact';
import { onStreet, pickUnstick, safeSpot, UNSTICK, watchStuck } from './unstick';
import {
	drive,
	fits,
	FAR,
	foeAt,
	kindOf,
	play,
	ROLES,
	rulesFor,
	snagSpots,
	worldFor,
	WORST_MS
} from './unstick.checks';
import type { Lead } from '../guide/lead';
import type { Quarry } from '../guide/roam';

const rules = rulesFor(7);
const w = rules.world;
// A building with a street along its z0 side.
const lot = w.buildings.find(
	(b) =>
		onStreet(w, (b.lot.x0 + b.lot.x1) / 2, b.lot.z0 - 12, 0) &&
		b.lot.x1 - b.lot.x0 > 20 &&
		b.lot.z1 - b.lot.z0 > 20 &&
		// Taller than the power armour flies (40 m, its body 8 m either side), so it meets it too.
		b.top > 60
)!.lot;
const middle = { x: (lot.x0 + lot.x1) / 2, y: 0, z: (lot.z0 + lot.z1) / 2 };
const street = { x: middle.x, z: lot.z0 - 12 };

/** A step that leaves it where it is, asking `v` and turning `spin` rad a step. */
const onTheSpot =
	(v: (k: number) => { x: number; z: number }, spin = 0) =>
	(foe: Lead) => {
		const k = Math.round(foe.roam!.actionMs / STEP_MS);
		const want = v(k);
		const dt = STEP_MS / 1000;
		const q = foe.orientation;
		const s = Math.sin(spin / 2);
		const c = Math.cos(spin / 2);
		return {
			...foe,
			before: foe.position,
			position: {
				x: foe.position.x + want.x * dt,
				y: foe.position.y,
				z: foe.position.z + want.z * dt
			},
			orientation: {
				x: q.x * c + q.z * s,
				y: q.y * c + q.w * s,
				z: q.z * c - q.x * s,
				w: q.w * c - q.y * s
			},
			roam: {
				...foe.roam!,
				velocity: { x: want.x, y: 0, z: want.z },
				actionMs: foe.roam!.actionMs + STEP_MS
			}
		};
	};

describe('foes notice they are stuck and get out (#1104)', () => {
	it.each(ROLES)('a %s driven into a wall recovers in tier order', (role) => {
		const trace = play(foeAt(role, street, rules), rules, 10, { step: drive(middle, 15) });
		expect(trace.took.slice(0, 3).map((t) => t.tier)).toEqual(['replan', 'nudge', 'snap']);
		const [first, second, third] = trace.took;
		// It walks the 12 m into the wall, its smoothed motion falls under a quarter, then stuckAfter.
		expect(first!.atMs).toBeGreaterThanOrEqual(UNSTICK.stuckAfterMs);
		expect(first!.atMs).toBeLessThan((12 / 15) * 1000 + 1400 + UNSTICK.stuckAfterMs + 200);
		// Each tier waits stuckAfter again (the nudge its own shove first).
		expect(second!.atMs - first!.atMs).toBeGreaterThanOrEqual(UNSTICK.stuckAfterMs);
		expect(third!.atMs - second!.atMs).toBeGreaterThanOrEqual(
			UNSTICK.stuckAfterMs + UNSTICK.nudgeMs
		);
	});

	it('a foe left alone by the wall is never flagged with the watchdog off', () => {
		const trace = play(foeAt('tactical', street, rules), rules, 6, {
			t: null,
			step: drive(middle, 15)
		});
		expect(trace.took).toEqual([]);
		expect(trace.stuckMs).toBeGreaterThan(4000);
	});

	it.each([
		['holding still', onTheSpot(() => ({ x: 0, z: 0 }))],
		['turning in place', onTheSpot(() => ({ x: 0, z: 0 }), 0.05)],
		// Side to side across its way, half a second each way: covers ground, gets nowhere.
		['strafing on the spot', 'strafe']
	] as const)('a foe %s is never flagged', (_, how) => {
		for (const role of ROLES) {
			const foe = foeAt(role, street, rules);
			const n = foe.roam!.node;
			const to = { x: w.xs[n.i]! - street.x, z: w.zs[n.j]! - street.z };
			const l = Math.hypot(to.x, to.z) || 1;
			const side = { x: (-to.z / l) * 6, z: (to.x / l) * 6 };
			const step =
				how === 'strafe'
					? onTheSpot((k) => (Math.floor(k / 30) % 2 ? side : { x: -side.x, z: -side.z }))
					: how;
			const trace = play(foe, rules, 12, { step });
			expect(trace.took).toEqual([]);
		}
	});

	it.each(ROLES)(
		'a %s snapped lands where its body fits, on the street, clear of the player',
		(role) => {
			// Deep in a building, and the player just outside it.
			const quarry: Quarry = {
				position: { x: street.x, y: 0, z: street.z },
				afoot: true,
				forward: null
			};
			const foe = { ...foeAt(role, middle, rules), position: { ...middle, y: 13 } };
			const spot = safeSpot(foe, worldFor(foe, rules, quarry), UNSTICK)!;
			expect(spot).not.toBeNull();
			const stand = foe.walker?.stand ?? 0;
			const base = foe.walker ? spot.floor : spot.at.y;
			expect(clearAt(w.occluders, kindOf(foe), spot.at, base)).toBe(true);
			expect(onStreet(w, spot.at.x, spot.at.z, 0)).toBe(true);
			if (foe.walker) expect(spot.at.y).toBeCloseTo(spot.floor + stand);
			expect(
				Math.hypot(spot.at.x - quarry.position.x, spot.at.z - quarry.position.z)
			).toBeGreaterThanOrEqual(UNSTICK.clearOfQuarry);
			expect(Math.hypot(spot.at.x - middle.x, spot.at.z - middle.z)).toBeLessThanOrEqual(
				UNSTICK.reach
			);
		}
	);

	it('with nowhere within reach it is retired quietly', () => {
		const foe = { ...foeAt('tactical', middle, rules), position: { ...middle, y: 13 } };
		const t = { ...UNSTICK, reach: 0 };
		let lead: Lead = {
			...foe,
			stuck: {
				...watchStuck(foe, worldFor(foe, rules, FAR), t, STEP_MS).lead.stuck!,
				tier: 2,
				sinceMs: 0,
				ms: t.stuckAfterMs,
				asked: 15,
				made: 0
			}
		};
		lead = { ...lead, roam: { ...lead.roam!, velocity: { x: 15, y: 0, z: 0 } } };
		const out = watchStuck(lead, worldFor(lead, rules, FAR), t, STEP_MS);
		expect(out.took).toBe('retire');
		expect(out.lead.health.left).toBe(0);
	});

	it('a seeded sample of snag spots: no foe stays stuck past the tiers', () => {
		const spots = snagSpots(rules, 150);
		expect(spots.length).toBeGreaterThan(10);
		for (const role of ROLES)
			for (const s of spots) {
				if (!fits(role, s, rules)) continue;
				const trace = play(foeAt(role, s, rules), rules, 12);
				expect(
					trace.stuckMs,
					`${role} at ${s.x.toFixed(0)}, ${s.z.toFixed(0)}`
				).toBeLessThanOrEqual(WORST_MS);
			}
	});

	it('?unstick=off is the kill switch', () => {
		expect(pickUnstick('')).toBe(UNSTICK);
		expect(pickUnstick('?unstick=off')).toBeNull();
	});
});
