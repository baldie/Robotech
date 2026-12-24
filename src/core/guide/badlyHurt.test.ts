import { describe, expect, it } from 'vitest';
import { CITY_BEHAVIOUR } from '../ai/behaviour';
import { defaultBrainTuning } from '../ai/brain';
import { macrossCity } from '../city/levels';
import { createHealth } from '../combat/damage';
import { STEP_MS } from '../loop';
import { rotateVector } from '../math';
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

function foe(role: Role, seed?: number): Lead {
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
		shipped,
		seed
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

/** Out of its sight and hearing. */
const away: Quarry = { position: { x: at.x + 6000, y: 8, z: at.z }, afoot: false, forward: null };

/**
 * It fights the machine, is hurt to `share` of its hull, loses the machine, and
 * spots it afresh 170 m up the way it faces: through its own senses throughout.
 */
function spotsAgain(role: Role, share: number, rules: RoamRules) {
	const step = (l: Lead, q: Quarry) => stepRoam(l, rules, q, STEP_MS).lead;
	let l = hurt(fighting(role, machine(170), rules), share);
	for (let ms = 0; ms < 120000 && l.roam!.alert!.state !== 'unaware'; ms += STEP_MS)
		l = step(l, away);
	expect(l.roam!.alert!.state).toBe('unaware');
	expect(l.roam!.brain.action).not.toBe('hunt');
	let quarry = away;
	for (let ms = 0; ms < 30000 && l.roam!.alert!.state !== 'spotted'; ms += STEP_MS) {
		const f = rotateVector(l.orientation, { x: 0, y: 0, z: 1 });
		const n = Math.hypot(f.x, f.z);
		quarry = {
			position: { x: l.position.x + (f.x / n) * 170, y: 8, z: l.position.z + (f.z / n) * 170 },
			afoot: false,
			forward: { x: -f.x / n, y: 0, z: -f.z / n }
		};
		l = step(l, quarry);
	}
	expect(l.roam!.alert!.state).toBe('spotted');
	return { lead: l, quarry };
}

describe('a nearly dead foe that loses your Veritech and spots it again (#2988)', () => {
	for (const role of ['boss', 'armour', 'siege'] as const)
		for (const search of ['', '?fallback=off'])
			it(`${role} at 5% fights on, never runs (${search || 'shipped'})`, () => {
				const rules = cityRoam(world, CITY_BEHAVIOUR, search)!;
				const { lead, quarry } = spotsAgain(role, 0.05, rules);
				const out = next(lead, quarry, 6, rules);
				expect(out.actions).not.toContain('wary');
				expect(out.lead.roam!.brain.action).toBe('hunt');
			});

	for (const role of ['tactical', 'officer'] as const) {
		it(`${role} at 10% runs, its guns quiet`, () => {
			const { lead, quarry } = spotsAgain(role, 0.1, shipped);
			const out = next(lead, quarry, 3, shipped);
			expect(out.lead.roam!.brain.action).toBe('wary');
			expect(out.waryShots).toBe(0);
		});

		it(`${role} at 12% fights on`, () => {
			const { lead, quarry } = spotsAgain(role, 0.12, shipped);
			expect(next(lead, quarry, 3, shipped).actions).not.toContain('wary');
		});
	}
});

/** A foe of `role` hunting a machine (`dx`, `dz`) m from its intersection (`i`, `j`), then nearly dead. */
function broken(role: Role, seed: number, [i, j]: number[], [dx, dz]: number[]) {
	const p = { x: world.xs[i!]!, z: world.zs[j!]! };
	const d = Math.hypot(dx!, dz!);
	const quarry: Quarry = {
		position: { x: p.x + dx!, y: 8, z: p.z + dz! },
		afoot: false,
		forward: { x: -dx! / d, y: 0, z: -dz! / d }
	};
	const base = foe(role, seed);
	const position = { ...base.position, ...p };
	const alert = { ...createAlert(), state: 'spotted' as const, at: quarry.position, sees: true };
	const placed = startRoam(
		{
			...base,
			position,
			before: position,
			orientation: lookRotation({ x: dx! / d, y: 0, z: dz! / d })
		},
		shipped,
		seed
	);
	const roam = placed.roam!;
	const brain = { ...roam.brain, action: 'hunt' as const };
	return { quarry, lead: hurt({ ...placed, roam: { ...roam, joined: true, alert, brain } }, 0.05) };
}

/** Its run for `seconds`: how often it turns round mid-street, the ground the last half covers, its nearest. */
function watch(start: Lead, quarry: Quarry, seconds: number) {
	let l = start;
	let turns = 0;
	let nearest = Infinity;
	const xs: number[] = [];
	const zs: number[] = [];
	for (let ms = 0; ms < seconds * 1000; ms += STEP_MS) {
		const { from, node: was } = l.roam!;
		l = stepRoam(l, shipped, quarry, STEP_MS).lead;
		const { node, from: left } = l.roam!;
		const moved = node.i !== was.i || node.j !== was.j;
		// Turned back, or turned back at the intersection it had just left and sent on another way.
		const back = node.i === from.i && node.j === from.j;
		if (moved && (back || (left.i === from.i && left.j === from.j))) turns++;
		const p = l.position;
		nearest = Math.min(nearest, Math.hypot(p.x - quarry.position.x, p.z - quarry.position.z));
		if (ms >= seconds * 500) {
			xs.push(p.x);
			zs.push(p.z);
		}
	}
	const span = (a: number[]) => Math.max(...a) - Math.min(...a);
	return { turns, covered: Math.hypot(span(xs), span(zs)), nearest };
}

describe('its run does not shuttle on the spot (#2947)', () => {
	// Before the fix, the Glaug turned round 200 times or more a minute on some 20 m of street.
	for (const role of ['officer', 'tactical'] as const)
		for (const [name, node, off] of [
			['run to the edge of the grid', [3, 3], [0, 170]],
			['caught in a corner of the grid', [0, 0], [150, 150]]
		] as const)
			it(`${role}, ${name}: keeps moving, over a good stretch of street`, () => {
				for (const seed of [1, 2, 3]) {
					const { lead, quarry } = broken(role, seed, [...node], [...off]);
					const run = watch(lead, quarry, 60);
					expect(run.turns).toBeLessThan(20);
					expect(run.covered).toBeGreaterThan(60);
				}
			});

	it('nor does it run past a machine close by to get to the far end of the street', () => {
		for (const role of ['officer', 'tactical'] as const)
			for (const seed of [1, 2, 3]) {
				const { lead, quarry } = broken(role, seed, [8, 4], [0, 55]);
				expect(watch(lead, quarry, 8).nearest).toBeGreaterThan(40);
			}
	});
});
