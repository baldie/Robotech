import policy from './regultPolicy.json';
import { ALERT, createAlert } from './alert';
import { describe, expect, it } from 'vitest';
import { cityWorld } from '../world/city';
import { macrossCity } from '../city/levels';
import { createShield, type ShieldState } from '../collision/shield';
import { createHealth } from '../combat/damage';
import { FOE_SHIELDS } from '../combat/foeShield';
import { STEP_MS } from '../loop';
import { rotateVector } from '../math';
import { GLAUG_BOOSTERS } from '../mind/boosters';
import { REGULT } from '../mind/regult';
import { lookRotation } from '../mission/sequencer';
import type { Role } from '../waves/waves';
import type { Lead } from './lead';
import {
	FALLBACK,
	createRetreat,
	fallOf,
	fallbackEnabled,
	shieldNow,
	stepRetreat,
	type Fall,
	type RetreatInput
} from './fallback';
import {
	ROAM,
	roamRules,
	roamWorld,
	startRoam,
	stepRoam,
	type Quarry,
	type RoamRules
} from './roam';

const layout = macrossCity(7);
const world = roamWorld(layout, cityWorld(layout));
/** #411's rules: it always knows where you are, so a Veritech is charged at once. */
const standard: RoamRules = { ...roamRules(world), learned: null };
const off: RoamRules = { ...standard, fallback: null };
const tuning = FOE_SHIELDS.shield;
const officer = FALLBACK.officer!;
const grunt = FALLBACK.tactical!;

/** A two-hit shield beaten flat, its last hit at `hitAt` ms. */
const broken = (hitAt = 1000): ShieldState => ({
	...createShield(),
	capacity: 2,
	spent: 2,
	down: true,
	hitAt
});

const at = { x: world.xs[3]!, y: REGULT.stand, z: world.zs[3]! };
function foe(role: Role, rules: RoamRules, shield: ShieldState | null, seed = 0): Lead {
	const walks = role !== 'boss';
	const start = walks ? at : { ...at, y: ROAM.height.hunt };
	return startRoam(
		{
			travelled: 0,
			position: start,
			before: start,
			orientation: lookRotation({ x: 0, y: 0, z: 1 }),
			moving: true,
			health: createHealth(role === 'tactical' ? 'grunt' : 'heavy'),
			role,
			...(shield ? { shield } : {}),
			...(walks
				? {
						walker: {
							stand: REGULT.stand,
							grounded: true,
							stride: 0,
							hopMs: 0,
							...(role === 'officer' ? { boosters: GLAUG_BOOSTERS, hover: 1 } : {})
						}
					}
				: {})
		},
		rules,
		seed
	);
}

/** A Veritech on its legs `d` m up the foe's street, its nose on the foe. */
const machine = (d: number): Quarry => ({
	position: { x: at.x, y: 8, z: at.z + d },
	afoot: false,
	forward: { x: 0, y: 0, z: -1 }
});

/** `seconds` of steps; `hitEvery` ms, another hit on its shield. */
function run(lead: Lead, rules: RoamRules, quarry: Quarry, seconds: number, hitEvery = 0) {
	let l = lead;
	let shots = 0;
	let facing = 1;
	let back = 0;
	let hide = 0;
	const phases = new Set<string>();
	for (let k = 0; k < Math.round((seconds * 1000) / STEP_MS); k++) {
		if (hitEvery && l.shield && k % Math.round(hitEvery / STEP_MS) === 0)
			l = {
				...l,
				shield: { ...l.shield, hitAt: l.shield.hitAt === null ? null : l.shield.hitAt + 1 }
			};
		const out = stepRoam(l, rules, quarry, STEP_MS);
		l = out.lead;
		const phase = l.roam!.retreat?.phase ?? 'none';
		phases.add(phase);
		if (phase === 'back') {
			back++;
			shots += out.shots.length;
			const f = rotateVector(l.orientation, { x: 0, y: 0, z: 1 });
			const to = { x: quarry.position.x - l.position.x, z: quarry.position.z - l.position.z };
			const d = Math.hypot(to.x, to.z) * Math.hypot(f.x, f.z);
			if (back > 90) facing = Math.min(facing, (f.x * to.x + f.z * to.z) / d);
		}
		if (phase === 'hide') hide++;
	}
	const gap = Math.hypot(l.position.x - quarry.position.x, l.position.z - quarry.position.z);
	return { lead: l, shots, facing, gap, phases, back, hide };
}

describe('falling back on low shields (#1150)', () => {
	it('is standard, and `?fallback=off` is its kill switch', () => {
		expect(fallbackEnabled('')).toBe(true);
		expect(fallbackEnabled('?fallback=off')).toBe(false);
		expect(roamRules(world).fallback).toBe(FALLBACK);
	});

	it('gives each unit type its own: the grunt runs, the officer withdraws, the boss never', () => {
		expect(grunt.style).toBe('run');
		expect(grunt.chance).toBeLessThan(1);
		expect(officer.style).toBe('withdraw');
		expect(officer.chance).toBe(1);
		expect(grunt.ready).toBeLessThan(officer.ready);
		expect(grunt.maxMs).toBeLessThan(officer.maxMs);
		expect(FALLBACK.boss).toBeNull();
		expect(fallOf(FALLBACK, undefined)).toBeNull();
	});

	it('reads its shield with no clock: flat when hit, refilling once left alone', () => {
		expect(shieldNow(null, 0, tuning)).toBe(1);
		expect(shieldNow(createShield(), 5000, tuning)).toBe(1);
		expect(shieldNow(broken(), 0, tuning)).toBe(0);
		expect(shieldNow(broken(), tuning.regenDelayMs, tuning)).toBe(0);
		expect(shieldNow(broken(), tuning.regenDelayMs + tuning.regenMs / 2, tuning)).toBeCloseTo(0.5);
		expect(shieldNow(broken(), tuning.regenDelayMs + tuning.regenMs, tuning)).toBe(1);
	});

	describe('stepRetreat', () => {
		const base: RetreatInput = {
			fall: officer,
			shield: broken(),
			tuning,
			fighting: true,
			inLine: () => true,
			dtMs: STEP_MS,
			r: () => 0.99
		};
		const stepped = (was = createRetreat(), i: Partial<RetreatInput> = {}, n = 1) => {
			let s = was;
			for (let k = 0; k < n; k++) s = stepRetreat(s, { ...base, ...i });
			return s;
		};
		it('with its shield up, or none, it does nothing and rolls nothing', () => {
			const r = () => {
				throw new Error('rolled');
			};
			expect(stepped(undefined, { shield: null, r }).phase).toBe('none');
			expect(stepped(undefined, { shield: createShield(), r }).phase).toBe('none');
		});
		it('the officer falls back when its shield is beaten down in a fight, and only in one', () => {
			expect(stepped().phase).toBe('back');
			expect(stepped(undefined, { fighting: false }).phase).toBe('none');
		});
		it('out of the machine’s line it waits; hit there, it moves on', () => {
			const hid = stepped(stepped(), { inLine: () => false });
			expect(hid.phase).toBe('hide');
			expect(stepped(hid, { inLine: () => false }).phase).toBe('hide');
			expect(stepped(hid, { shield: broken(2000) }).phase).toBe('back');
		});
		it('comes back when its shield is nearly full, and stands its ground a while', () => {
			const ms = tuning.regenDelayMs + officer.ready * tuning.regenMs;
			const n = Math.ceil(ms / STEP_MS) + 2;
			const back = stepped(undefined, { inLine: () => false }, n);
			expect(back.phase).toBe('none');
			expect(back.coolMs).toBeGreaterThan(officer.againMs - 100);
			// Beaten down again at once: not yet.
			expect(stepped(back, { shield: broken(9000) }, 60).phase).toBe('none');
			// ...and once it has stood long enough, again.
			const stood = stepped(back, { shield: null }, Math.ceil(officer.againMs / STEP_MS) + 2);
			const later = stepped(stood, { shield: broken(9000) });
			expect(later.phase).not.toBe('none');
		});
		it('pressed without a break, it gives up falling back after its longest', () => {
			let s = createRetreat();
			let k = 0;
			const seen: string[] = [];
			for (; k < Math.ceil(officer.maxMs / STEP_MS) + 5; k++) {
				s = stepRetreat(s, { ...base, shield: broken(1000 + k) });
				seen.push(s.phase);
			}
			expect(seen[0]).toBe('back');
			expect(s.phase).toBe('none');
			expect(seen.filter((p) => p !== 'none').length * STEP_MS).toBeLessThanOrEqual(
				officer.maxMs + STEP_MS + 1
			);
		});
		it('the grunt rolls once for each broken shield', () => {
			let rolls = 0;
			const stay = () => (rolls++, 0.9);
			const held = stepped(undefined, { fall: grunt, r: stay }, 30);
			expect(held.phase).toBe('none');
			expect(rolls).toBe(1);
			expect(stepped(undefined, { fall: grunt, r: () => 0.1 }).phase).toBe('back');
			// A run never hides: it runs till its shield is half up, or its time.
			const ran = stepped(undefined, { fall: grunt, r: () => 0.1, inLine: () => false }, 20);
			expect(ran.phase).toBe('back');
		});
	});

	it('the officer backs away firing, its nose on the machine, and waits out of its line', () => {
		const out = run(foe('officer', standard, broken()), standard, machine(150), 12, 400);
		expect(out.phases.has('back')).toBe(true);
		expect(out.gap).toBeGreaterThan(190);
		expect(out.facing).toBeGreaterThan(0.9);
		expect(out.shots).toBeGreaterThan(0);
		// Without it, it stands where it was.
		const stood = run(foe('officer', off, broken()), off, machine(150), 12, 400);
		expect(stood.gap).toBeLessThan(160);
		expect(stood.lead.roam!.retreat).toBeUndefined();
	});

	it('left alone, the officer is back in the fight once its shield has refilled', () => {
		const out = run(foe('officer', standard, broken()), standard, machine(150), 9);
		expect(out.phases.has('back')).toBe(true);
		expect(out.lead.roam!.retreat!.phase).toBe('none');
		expect(out.lead.roam!.retreat!.coolMs).toBeGreaterThan(0);
		expect((out.back + out.hide) * STEP_MS).toBeLessThan(
			tuning.regenDelayMs + officer.ready * tuning.regenMs + 200
		);
	});

	it('a grunt that breaks turns its back and runs, holding its fire', () => {
		const always: Fall = { ...grunt, chance: 1 };
		const rules: RoamRules = { ...standard, fallback: { ...FALLBACK, tactical: always } };
		const out = run(foe('tactical', rules, broken()), rules, machine(150), 5, 400);
		expect(out.phases.has('back')).toBe(true);
		expect(out.facing).toBeLessThan(0);
		expect(out.shots).toBe(0);
		expect(out.gap).toBeGreaterThan(200);
	});

	it('the boss fights on, exactly as without it', () => {
		const a = run(foe('boss', standard, broken()), standard, machine(150), 8, 400);
		const b = run(foe('boss', off, broken()), off, machine(150), 8, 400);
		expect(a.lead.position).toEqual(b.lead.position);
		expect(a.phases).toEqual(new Set(['none']));
	});

	it('a foe whose shield holds moves exactly as without it', () => {
		for (const role of ['tactical', 'officer'] as const) {
			const a = run(foe(role, standard, null, 2), standard, machine(120), 8);
			const b = run(foe(role, off, null, 2), off, machine(120), 8);
			expect(a.lead.position).toEqual(b.lead.position);
			expect(a.lead.roam!.seed).toBe(b.lead.roam!.seed);
		}
	});

	it('is deterministic', () => {
		const a = run(foe('officer', standard, broken(), 5), standard, machine(130), 10, 700);
		const b = run(foe('officer', standard, broken(), 5), standard, machine(130), 10, 700);
		expect(a.lead).toEqual(b.lead);
	});
});

describe('committed disengagement (#2162)', () => {
	const lab = { policy, alarms: () => [] };
	const trial = { ...standard, alert: ALERT, lab };
	const target = machine(80);
	it('keeps a flying officer committed across lost sight without following a hidden player', () => {
		const rules = { ...standard, alert: ALERT };
		const { walker, ...air } = foe('officer', rules, broken());
		expect(walker).toBeDefined();
		const airborne = {
			...air,
			position: { ...at, y: 44 },
			roam: {
				...air.roam!,
				joined: true,
				alert: { ...createAlert(), state: 'spotted' as const, sees: true, at: target.position }
			}
		};
		const first = stepRoam(airborne, rules, target, STEP_MS).lead;
		expect(first.roam?.retreat?.phase).toBe('back');
		const blind = {
			...first,
			roam: {
				...first.roam!,
				alert: { ...first.roam!.alert!, sees: false, lookMs: 0 },
				brain: { ...first.roam!.brain, action: 'havoc' as const, untilTickMs: 1000 }
			}
		};
		const escape = (x: number) =>
			stepRoam(blind, rules, { ...machine(-150), position: { x, y: 9, z: at.z - 150 } }, STEP_MS);
		const a = escape(at.x + 10);
		expect(a.lead.walker).toBeUndefined();
		expect(a.lead.roam?.retreat?.phase).not.toBe('none');
		expect(a.shots).toHaveLength(0);
		expect(a).toEqual(escape(at.x - 20));
	});
	it('ends a reset on its deadline even under sustained pressure', () => {
		let state = createRetreat();
		const input: RetreatInput = {
			fall: grunt,
			shield: broken(),
			tuning,
			fighting: true,
			request: 'reset',
			inLine: () => true,
			dtMs: STEP_MS,
			r: () => 0.99
		};
		for (let n = 0; n < 430; n++) {
			state = stepRetreat(state, { ...input, shield: broken(n) });
			if (n === 60) expect(state.intent).toBe('reset');
		}
		expect(state.phase).toBe('none');
		expect(state.coolMs).toBeGreaterThan(0);
	});

	function contact(critical = false) {
		const l = foe('tactical', trial, broken());
		return {
			...l,
			walker: { ...l.walker!, hopMs: 30000 },
			health: critical ? { ...l.health, left: l.health.max * 0.35 } : l.health,
			roam: {
				...l.roam!,
				joined: true,
				node: { i: 3, j: 2 },
				from: { i: 3, j: 3 },
				alert: { ...createAlert(), state: 'spotted' as const, at: target.position, sees: true }
			}
		};
	}
	it('opens distance under fire without losing sight and resumes engagement', () => {
		let l: Lead = contact();
		let fired = 0,
			withdrawals = 0,
			lost = 0,
			opening = 0;
		for (let k = 0; k < 480; k++) {
			const s = stepRoam(l, trial, target, STEP_MS);
			l = s.lead;
			if (l.roam!.retreat?.phase === 'back') {
				withdrawals++;
				if (!l.roam!.alert!.sees) lost++;
				if (l.position.z < at.z - 1) opening++;
				fired += s.shots.length;
			}
		}
		expect(withdrawals).toBeGreaterThan(60);
		expect(lost).toBe(0);
		expect(opening).toBeGreaterThan(0);
		expect(fired).toBeGreaterThan(0);
		expect(l.roam!.retreat?.phase).toBe('none');
	});
	it('re-engages at 89% shields despite permanent hull damage', () => {
		const damaged = contact(true);
		const recovered = { ...damaged, shield: { ...broken(), spent: 0.22, down: false } };
		const s = stepRoam(recovered, trial, target, STEP_MS);
		expect(s.lead.roam?.trial?.choice).toBe('withdraw');
		expect(s.lead.roam?.acted).toBe('hunt');
		expect(s.lead.roam?.retreat?.phase).toBe('none');
	});
	it('breaks contact once at critical hull, never rearming on permanent damage alone', () => {
		let l: Lead = contact(true);
		let starts = 0,
			silent = 0;
		for (let k = 0; k < 1200; k++) {
			const before = l.roam!.retreat?.phase;
			const s = stepRoam(l, trial, target, STEP_MS);
			l = s.lead;
			if (l.roam!.retreat?.phase === 'back') {
				if (before !== 'back') starts++;
				expect(s.shots).toHaveLength(0);
				if (!l.roam!.alert!.sees) silent++;
			}
		}
		expect(starts).toBe(1);
		expect(silent).toBeGreaterThan(15);
		expect(l.roam!.retreat?.phase).toBe('none');
		expect(l.roam!.acted).not.toBe('wary');
	});
});
