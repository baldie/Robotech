import { describe, expect, it } from 'vitest';
import { CITY_BEHAVIOUR } from '../ai/behaviour';
import { defaultBrainTuning } from '../ai/brain';
import { macrossCity } from '../city/levels';
import { createHealth } from '../combat/damage';
import { STEP_MS } from '../loop';
import { GLAUG_BOOSTERS } from '../mind/boosters';
import { REGULT } from '../mind/regult';
import { lookRotation } from '../mission/sequencer';
import type { Role } from '../waves/waves';
import { cityWorld } from '../world/city';
import { createAlert } from './alert';
import { cityRoam } from './cityRoam';
import type { Lead } from './lead';
import { roamWorld, startRoam, stepRoam, type Quarry, type RoamRules } from './roam';

// A foe already fighting your Veritech, badly hurt (#2940), under the shipped rules.
const layout = macrossCity(7);
const world = roamWorld(layout, cityWorld(layout));
const shipped = cityRoam(world, CITY_BEHAVIOUR, '')!;
const at = { x: world.xs[3]!, z: world.zs[3]! };
const TIER = {
	tactical: 'grunt',
	officer: 'heavy',
	armour: 'heavy',
	siege: 'siege',
	boss: 'leader'
} as const satisfies Record<Role, string>;

function foe(role: Role): Lead {
	const flies = role === 'boss' || role === 'armour';
	const position = { ...at, y: flies ? 48 : REGULT.stand };
	return startRoam(
		{
			travelled: 0,
			position,
			before: position,
			orientation: lookRotation({ x: 0, y: 0, z: 1 }),
			moving: true,
			health: createHealth(TIER[role]),
			role,
			...(flies
				? {}
				: {
						walker: {
							stand: REGULT.stand,
							grounded: true,
							stride: 0,
							hopMs: 0,
							...(role === 'officer' ? { boosters: GLAUG_BOOSTERS, hover: 1 } : {})
						}
					})
		},
		shipped
	);
}

/** A Veritech on its legs `d` m up the foe's street, its nose on the foe. */
const machine = (d: number): Quarry => ({
	position: { x: at.x, y: 8, z: at.z + d },
	afoot: false,
	forward: { x: 0, y: 0, z: -1 }
});

const hurt = (l: Lead, share: number): Lead => ({
	...l,
	health: { ...l.health, left: l.health.max * share }
});

/** It has spotted the machine: steps it till it hunts it, then past the hold. */
function fighting(role: Role, quarry: Quarry, rules: RoamRules): Lead {
	const start = foe(role);
	const alert = { ...createAlert(), state: 'spotted' as const, at: quarry.position, sees: true };
	let l: Lead = { ...start, roam: { ...start.roam!, alert } };
	for (let ms = 0; ms < 10000 && l.roam!.brain.action !== 'hunt'; ms += STEP_MS)
		l = stepRoam(l, rules, quarry, STEP_MS).lead;
	for (let ms = 0; ms <= defaultBrainTuning.holdMs; ms += STEP_MS)
		l = stepRoam(l, rules, quarry, STEP_MS).lead;
	expect(l.roam!.brain.action).toBe('hunt');
	expect(l.roam!.alert!.state).toBe('spotted');
	return l;
}

/** What it does over the next `seconds`: its actions, and its rounds once it is `wary`. */
function next(start: Lead, quarry: Quarry, seconds: number, rules: RoamRules) {
	let l = start;
	let waryShots = 0;
	const actions = new Set<string>();
	for (let ms = 0; ms < seconds * 1000; ms += STEP_MS) {
		const out = stepRoam(l, rules, quarry, STEP_MS);
		l = out.lead;
		const action = l.roam!.brain.action!;
		actions.add(action);
		if (action === 'wary') waryShots += out.shots.length;
	}
	return { lead: l, actions, waryShots };
}

describe('a badly hurt foe already fighting your Veritech (#2940)', () => {
	for (const role of ['tactical', 'officer'] as const)
		for (const d of [170, 280])
			it(`${role} at 5% breaks off from ${d} m, its guns quiet`, () => {
				const quarry = machine(d);
				const out = next(hurt(fighting(role, quarry, shipped), 0.05), quarry, 3, shipped);
				expect(out.lead.roam!.brain.action).toBe('wary');
				expect(out.waryShots).toBe(0);
			});

	it('keeps away once it has broken off, and puts ground between you', () => {
		for (const role of ['tactical', 'officer'] as const) {
			const quarry = machine(170);
			const start = fighting(role, quarry, shipped);
			const gone = next(hurt(start, 0.05), quarry, 3, shipped).lead;
			const out = next(gone, quarry, 20, shipped);
			expect(out.actions).not.toContain('hunt');
			const gap = (l: Lead) =>
				Math.hypot(l.position.x - quarry.position.x, l.position.z - quarry.position.z);
			expect(gap(out.lead)).toBeGreaterThan(gap(start) + 100);
		}
	});

	it('with ?fallback=off, fights on', () => {
		const old = cityRoam(world, CITY_BEHAVIOUR, '?fallback=off')!;
		const quarry = machine(170);
		const out = next(hurt(fighting('officer', quarry, old), 0.05), quarry, 6, old);
		expect([...out.actions]).toEqual(['hunt']);
	});

	for (const role of ['tactical', 'officer'] as const)
		it(`${role} at half health fights on`, () => {
			const quarry = machine(170);
			const out = next(hurt(fighting(role, quarry, shipped), 0.5), quarry, 6, shipped);
			expect([...out.actions]).toEqual(['hunt']);
		});

	for (const role of ['boss', 'armour', 'siege'] as const)
		it(`${role} at 5% fights on (#910, #1150)`, () => {
			const quarry = machine(170);
			const out = next(hurt(fighting(role, quarry, shipped), 0.05), quarry, 6, shipped);
			expect([...out.actions]).toEqual(['hunt']);
		});
});
