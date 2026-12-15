import { describe, expect, it } from 'vitest';
import {
	TRAIL,
	clearTrail,
	createTrail,
	crumbAt,
	crumbFade,
	crumbTime,
	dropCrumb,
	liveCrumbs,
	layWake,
	leadFlying,
	beginsWake,
	wakeLine,
	WAKE_GAPS
} from './trail';
import type { Lead } from './lead';

/** Flies a straight line along x at `speed` m/s for `ms`, a crumb attempt every 1/60 s. */
function fly(trail = createTrail(), speed = 150, ms = 3000, from = 0) {
	for (let t = 0; t <= ms; t += 1000 / 60) dropCrumb(trail, (speed * t) / 1000, 40, 0, from + t);
	return trail;
}

describe('the intruder trail (#226)', () => {
	it('drops a crumb every `spacing` metres, not every frame', () => {
		const trail = fly(createTrail(), 150, 1000);
		// 150 m in a second: about one crumb per 12 m.
		expect(trail.count).toBeGreaterThanOrEqual(Math.floor(150 / TRAIL.spacing) - 1);
		expect(trail.count).toBeLessThanOrEqual(Math.ceil(150 / TRAIL.spacing) + 1);
		const a = { x: 0, y: 0, z: 0 };
		const b = { x: 0, y: 0, z: 0 };
		crumbAt(trail, 0, a);
		crumbAt(trail, 1, b);
		expect(a.x - b.x).toBeGreaterThanOrEqual(TRAIL.spacing);
	});

	it('lingers after the intruder has gone, then fades out', () => {
		const trail = fly(createTrail(), 150, 2000);
		const dropped = trail.count;
		// The intruder holds still: no new crumbs. Half the life on, all are still there.
		expect(liveCrumbs(trail, 2000 + TRAIL.lifeMs / 2 - 2000)).toBe(dropped);
		// The oldest go first; past the life of the newest, none is left.
		const later = liveCrumbs(trail, 1000 + TRAIL.lifeMs);
		expect(later).toBeGreaterThan(0);
		expect(later).toBeLessThan(dropped);
		expect(liveCrumbs(trail, 2000 + TRAIL.lifeMs)).toBe(0);
	});

	it('keeps the newest crumbs when the ring is full', () => {
		const trail = fly(createTrail(16), 150, 4000);
		expect(trail.count).toBe(16);
		expect(crumbTime(trail, 0)).toBeGreaterThan(crumbTime(trail, 15));
		const newest = { x: 0, y: 0, z: 0 };
		crumbAt(trail, 0, newest);
		expect(newest.x).toBeGreaterThan(150 * 3.9 - TRAIL.spacing);
	});

	it('fades each crumb from full to nothing over its life', () => {
		expect(crumbFade(0)).toBe(1);
		expect(crumbFade(TRAIL.lifeMs / 2)).toBeGreaterThan(0);
		expect(crumbFade(TRAIL.lifeMs / 2)).toBeLessThan(0.5);
		expect(crumbFade(TRAIL.lifeMs)).toBe(0);
	});

	it('forgets everything on a clear', () => {
		const trail = fly();
		clearTrail(trail);
		expect(trail.count).toBe(0);
		expect(liveCrumbs(trail, 0)).toBe(0);
		dropCrumb(trail, 1, 2, 3, 10);
		expect(trail.count).toBe(1);
	});
});

describe('the wake only in flight (#1475)', () => {
	const foot = (feet: 'air' | 'landing' | 'afoot' | 'lifting') =>
		({ boss: { feet } }) as unknown as Lead;
	const NOW = 0;

	it('lays no crumb on a step where the foe is grounded or walking, and lays them again after lift-off', () => {
		const trail = createTrail();
		// Seeded flight: air, descend, walk, stand, lift, air; one step is 1/60 s at 150 m/s.
		const phases = ['air', 'landing', 'afoot', 'afoot', 'lifting', 'air'] as const;
		const grounded = (feet: string) => feet === 'afoot';
		let t = NOW;
		let x = 0;
		for (const feet of phases) {
			const before = trail.count;
			const foe = foot(feet);
			for (let k = 0; k < 120; k++, t += 1000 / 60, x += 2.5) {
				const was = trail.head;
				const n = trail.count;
				layWake(trail, foe, x, 40, 0, t);
				const laid = trail.head !== was || trail.count !== n;
				expect(laid && grounded(feet)).toBe(false);
			}
			if (grounded(feet)) expect(trail.count).toBe(before);
			else expect(trail.count).toBeGreaterThan(before);
		}
	});

	it('the old crumbs fade as ever, and a take-off starts a fresh wake beside them', () => {
		const trail = createTrail();
		for (let k = 0; k < 60; k++) layWake(trail, foot('air'), k * 2.5, 40, 0, k * 16);
		const flown = trail.count;
		const lastOld = crumbTime(trail, 0);
		layWake(trail, foot('afoot'), 500, 0, 0, 1000);
		expect(trail.laying).toBe(false);
		expect(trail.count).toBe(flown);
		expect(liveCrumbs(trail, 2000)).toBe(flown);
		layWake(trail, foot('air'), 900, 40, 0, 3000);
		layWake(trail, foot('air'), 920, 40, 0, 3016);
		// The first flight's crumbs, laid 0-944 ms, keep fading by time after the take-off.
		expect(liveCrumbs(trail, 3100)).toBe(flown + 2);
		expect(liveCrumbs(trail, lastOld + TRAIL.lifeMs - 1)).toBe(3);
		expect(liveCrumbs(trail, lastOld + TRAIL.lifeMs)).toBe(2);
		// The view reads: asking how many are alive lets nothing go.
		expect(trail.count).toBe(flown + 2);
		// The new wake is its own: its oldest crumb begins it, so the ribbon breaks there.
		expect(beginsWake(trail, 0)).toBe(false);
		expect(beginsWake(trail, 1)).toBe(true);
		expect(beginsWake(trail, 2)).toBe(false);
	});

	it('the ribbon breaks between two flights: no strip joins them', () => {
		const trail = createTrail();
		for (let k = 0; k < 3; k++) layWake(trail, foot('air'), k * 20, 40, 0, k * 100);
		layWake(trail, foot('afoot'), 60, 0, 0, 300);
		for (let k = 0; k < 2; k++) layWake(trail, foot('air'), 200 + k * 20, 40, 0, 400 + k * 100);
		const line = new Float64Array((trail.capacity + 1 + 2 * WAKE_GAPS) * 4);
		const n = wakeLine(trail, { x: 230, y: 40, z: 0 }, 600, line);
		// Head, two new crumbs, a hidden bridge of two points, three old crumbs.
		expect(n).toBe(1 + 2 + 2 + 3);
		const fade = (i: number) => line[i * 4 + 3]!;
		const x = (i: number) => line[i * 4]!;
		expect(fade(2)).toBeGreaterThan(0);
		// The bridge sits on the ends it joins and shows nothing: no ribbon across the gap.
		expect([x(3), fade(3)]).toEqual([x(2), 0]);
		expect([x(4), fade(4)]).toEqual([x(5), 0]);
		expect(x(5)).toBe(40);
		expect(fade(5)).toBeGreaterThan(0);
	});

	it('the wake runs on through the descent and stops at touchdown', () => {
		expect(leadFlying(foot('landing'))).toBe(true);
		expect(leadFlying(foot('lifting'))).toBe(true);
		expect(leadFlying(foot('afoot'))).toBe(false);
		expect(leadFlying({ drop: { stage: 'down' } } as unknown as Lead)).toBe(true);
	});

	it('a walker on its legs does not fly; a hovering one does; a raid’s landed hold does not', () => {
		expect(leadFlying({} as Lead)).toBe(true);
		expect(leadFlying({ walker: { hovering: false } } as unknown as Lead)).toBe(false);
		expect(leadFlying({ walker: { hovering: true } } as unknown as Lead)).toBe(true);
		expect(leadFlying({ drop: { stage: 'landed' } } as unknown as Lead)).toBe(false);
		expect(leadFlying({ drop: { stage: 'lift' } } as unknown as Lead)).toBe(true);
		// A hop is its legs, not flight; off its legs, flying to join the grid, it flies.
		const hop = { grounded: false, hovering: false };
		expect(leadFlying({ walker: hop } as unknown as Lead)).toBe(false);
		expect(leadFlying({ walker: { ...hop, aloft: true } } as unknown as Lead)).toBe(true);
		expect(leadFlying({ walker: { grounded: true, aloft: true } } as unknown as Lead)).toBe(false);
	});
});
