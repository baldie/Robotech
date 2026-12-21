import { describe, expect, it } from 'vitest';
import { cityProxies } from '../city/biome';
import { cityLayout } from '../city/layout';
import { createHealth } from '../combat/damage';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { REGULT } from '../mind/regult';
import { lookRotation } from '../mission/sequencer';
import type { Role } from '../waves/waves';
import type { Lead } from './lead';
import { RETELL, retellEnabled, retellOf, tellOf } from './retell';
import {
	ROAM,
	roamRules,
	roamWorld,
	sheltered,
	startRoam,
	stepRoam,
	type Quarry,
	type RoamRules
} from './roam';
import { GRUNT, MIRIYA } from './skill';

const layout = cityLayout(7);
const world = roamWorld(layout, cityProxies(layout));
const standard: RoamRules = { ...roamRules(world), learned: null };
const off: RoamRules = { ...standard, retell: null };
const boulevard = layout.streets.find((s) => s.median > 0)!.at;
const onBoulevard = { x: world.xs[Math.floor(world.xs.length / 2)]!, y: 0, z: boulevard };

/** A foe on the boulevard, in the mood to hunt and staying in it. */
function foe(role: Role | undefined, rules: RoamRules): Lead {
	const walks = role === 'tactical' || role === 'officer';
	const at = { ...onBoulevard, y: walks ? REGULT.stand : ROAM.height.wander };
	const made = startRoam(
		{
			travelled: 0,
			position: at,
			before: at,
			orientation: lookRotation({ x: -1, y: 0, z: 0 }),
			moving: true,
			health: createHealth(role === 'tactical' ? 'grunt' : 'heavy'),
			...(role ? { role } : {}),
			...(walks ? { walker: { stand: REGULT.stand, grounded: true, stride: 0, hopMs: 0 } } : {})
		},
		rules
	);
	return { ...made, roam: { ...made.roam!, whim: 0.9, whimTarget: 0.9, whimMs: 1e9 } };
}

// A pilot on the boulevard's sidewalk, out in the open; and the same pilot under a roof.
const open: Vec3 = { x: onBoulevard.x - 120, y: 0, z: boulevard + 22 };
const den = world.buildings.find((b) => b.top > 20)!;
const inside: Vec3 = {
	x: (den.lot.x0 + den.lot.x1) / 2,
	y: 4,
	z: (den.lot.z0 + den.lot.z1) / 2
};
const afoot = (position: Vec3): Quarry => ({ position, afoot: true, forward: null });

/**
 * Steps till its first round of a hunt, at most `seconds`: the foe then, and
 * the ms from the hunt's start (its action turning to hunt) to the burst that
 * round opens. The burst opens when it picks its line: since #1241 its first
 * round then waits on its torso turning onto the line, the turn's time, not
 * the telegraph's.
 */
function firstBurst(lead: Lead, rules: RoamRules, quarry: Quarry, seconds = 30) {
	let l = lead;
	let began: number | null = l.roam!.brain.action === 'hunt' ? 0 : null;
	let opened: number | null = null;
	for (let ms = 0; ms < seconds * 1000; ms += STEP_MS) {
		const out = stepRoam(l, rules, quarry, STEP_MS);
		l = out.lead;
		if (l.roam!.brain.action !== 'hunt') began = opened = null;
		else began ??= ms;
		if (began !== null && l.roam!.left > 0) opened ??= ms;
		if (began !== null && out.shots.length) return { lead: l, stood: (opened ?? ms) - began };
	}
	throw new Error('it never fired');
}

/** Steps `seconds` with the pilot under a roof: the hunt is given up. */
function lose(lead: Lead, rules: RoamRules, seconds: number): Lead {
	let l = lead;
	for (let ms = 0; ms < seconds * 1000; ms += STEP_MS)
		l = stepRoam(l, rules, afoot(inside), STEP_MS).lead;
	return l;
}

describe('the second look (#1150): a foe that has just had you fires sooner', () => {
	it('is standard, and `?retell=off` is its kill switch', () => {
		expect(retellEnabled('')).toBe(true);
		expect(retellEnabled('?retell=off')).toBe(false);
		expect(roamRules(world).retell).toBe(RETELL);
	});

	it('gives each unit type its own: the grunt still dithers and soon forgets, the boss hardly pauses', () => {
		const { tactical, officer, boss } = RETELL;
		expect(tactical.share).toBeGreaterThan(officer.share);
		expect(officer.share).toBeGreaterThan(boss.share);
		expect(tactical.memoryMs).toBeLessThan(officer.memoryMs);
		expect(officer.memoryMs).toBeLessThan(boss.memoryMs);
		// Even its second look is slower than the officer's first.
		expect(GRUNT.telegraphMs * tactical.share).toBeGreaterThan(ROAM.telegraphMs);
		// No role (a run without waves): the power armour's, the boss's.
		expect(retellOf(RETELL, undefined)).toBe(boss);
	});

	it('tellOf: the whole telegraph the first time and long after, a share of it soon after', () => {
		const r = RETELL.officer;
		expect(tellOf(1600, r, undefined)).toBe(1600);
		expect(tellOf(1600, r, 0)).toBe(1600 * r.share);
		expect(tellOf(1600, r, r.memoryMs)).toBe(1600 * r.share);
		expect(tellOf(1600, r, r.memoryMs + 1)).toBe(1600);
	});

	describe('in the city', () => {
		it('the pilot is under a roof and in the open, as the test needs', () => {
			expect(sheltered(world, open)).toBe(false);
			expect(sheltered(world, inside)).toBe(true);
		});

		for (const role of ['tactical', 'officer', 'boss', undefined] as const) {
			const name = role ?? 'the power armour (no role)';
			// A boss that is no ace is red Miriya, at her own quicker telegraph (#2200, #2252).
			const full =
				role === 'tactical'
					? GRUNT.telegraphMs
					: role === 'boss'
						? MIRIYA.telegraphMs
						: ROAM.telegraphMs;
			const share = retellOf(RETELL, role).share;

			it(`${name}: the first time it stands its whole telegraph; having just had you, a share of it`, () => {
				const first = firstBurst(foe(role, standard), standard, afoot(open));
				expect(first.stood).toBeGreaterThanOrEqual(full - STEP_MS);
				// The pilot ducks under a roof for a moment, and comes out again.
				const lost = lose(first.lead, standard, 3);
				expect(lost.roam!.brain.action).not.toBe('hunt');
				const second = firstBurst(lost, standard, afoot(open));
				expect(second.stood).toBeGreaterThanOrEqual(full * share - STEP_MS);
				expect(second.stood).toBeLessThan(full * share + 400);
				expect(second.stood).toBeLessThan(first.stood);
			});

			it(`${name}: long after, it has forgotten: the whole telegraph again`, () => {
				const first = firstBurst(foe(role, standard), standard, afoot(open));
				const lost = lose(first.lead, standard, retellOf(RETELL, role).memoryMs / 1000 + 2);
				// Long after, it may have roamed blocks off (further since #1391: a grunt or an
				// officer no longer stops to shoot up a street), so the pilot steps out on its street.
				const street = { x: lost.position.x + 40, y: 0, z: lost.position.z };
				const there = sheltered(world, street) ? open : street;
				const again = firstBurst(lost, standard, afoot(there), 60);
				expect(again.stood).toBeGreaterThanOrEqual(full - STEP_MS);
			});
		}

		it('with `?retell=off` every hunt stands its whole telegraph', () => {
			const first = firstBurst(foe('officer', off), off, afoot(open));
			const second = firstBurst(lose(first.lead, off, 3), off, afoot(open));
			expect(second.stood).toBeGreaterThanOrEqual(ROAM.telegraphMs - STEP_MS);
			expect(second.lead.roam!.firedMs).toBeUndefined();
		});

		it('a first hunt is exactly as with it off: the same steps, the same rolls', () => {
			let a = foe('officer', standard);
			let b = foe('officer', off);
			for (let ms = 0; ms < 8000; ms += STEP_MS) {
				a = stepRoam(a, standard, afoot(open), STEP_MS).lead;
				b = stepRoam(b, off, afoot(open), STEP_MS).lead;
			}
			expect(a.position).toEqual(b.position);
			expect(a.roam!.seed).toBe(b.roam!.seed);
			expect(a.roam!.bursts).toBe(b.roam!.bursts);
		});

		it('the second look is quicker, not deadlier: its fire still walks in from wide', () => {
			const first = firstBurst(foe('officer', standard), standard, afoot(open));
			const lost = lose(first.lead, standard, 3);
			let l = lost;
			for (let ms = 0; ms < 10000; ms += STEP_MS) {
				const out = stepRoam(l, standard, afoot(open), STEP_MS);
				l = out.lead;
				const shot = out.shots[0];
				if (shot) {
					expect(Math.hypot(shot.to.x - open.x, shot.to.z - open.z)).toBeGreaterThan(15);
					return;
				}
			}
			throw new Error('it never fired');
		});
	});
});
