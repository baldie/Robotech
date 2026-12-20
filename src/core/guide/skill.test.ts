import { describe, expect, it } from 'vitest';
import { cityWorld } from '../world/city';
import { defaultBrainTuning } from '../ai/brain';
import { macrossCity } from '../city/levels';
import { createHealth } from '../combat/damage';
import { DEATH, fireOnMachine } from '../death/death';
import { STEP_MS } from '../loop';
import { GLAUG_BOOSTERS } from '../mind/boosters';
import { REGULT } from '../mind/regult';
import { lookRotation } from '../mission/sequencer';
import type { Role } from '../waves/waves';
import { ALERT, createAlert, stepAlert } from './alert';
import type { Lead } from './lead';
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
import {
	CLIMB,
	climbEnabled,
	quickness,
	EDGE,
	FULL,
	GRUNT,
	sharpen,
	SIEGE,
	SHARPEST,
	SKILLS,
	skilled,
	skillEnabled,
	skillOf,
	type Skill
} from './skill';
import { PODS } from '../foes/pods';

const layout = macrossCity(7);
const world = roamWorld(layout, cityWorld(layout));
/** The city's roam as main.ts builds it: skills standard. */
const standard: RoamRules = { ...roamRules(world, undefined, null, ALERT), learned: null };
/** `?skill=off`: every unit the officer's kit. */
const off: RoamRules = { ...standard, skill: null };

const at = { x: world.xs[3]!, y: REGULT.stand, z: world.zs[3]! };
function pod(role: Role, rules: RoamRules, seed = 0, boosters = false): Lead {
	return startRoam(
		{
			travelled: 0,
			position: at,
			before: at,
			orientation: lookRotation({ x: 0, y: 0, z: 1 }),
			moving: true,
			health: createHealth(role === 'tactical' ? 'grunt' : 'heavy'),
			role,
			walker: {
				stand: REGULT.stand,
				grounded: true,
				stride: 0,
				hopMs: 0,
				...(boosters ? { boosters: GLAUG_BOOSTERS, hover: 1 } : {})
			}
		},
		rules,
		seed
	);
}
const ahead = (d: number): Quarry => ({
	position: { x: at.x, y: 0, z: at.z + d },
	afoot: true,
	forward: null
});
/** A pilot hidden indoors far off, making no sound: nothing to see or hear. */
const den = world.buildings
	.map((b) => ({ x: (b.lot.x0 + b.lot.x1) / 2, y: 2, z: (b.lot.z0 + b.lot.z1) / 2 }))
	.filter((p) => Math.hypot(p.x - at.x, p.z - at.z) > 1000)[0]!;
const hidden: Quarry = { position: den, afoot: true, forward: null };

/** Ms till its eyes, standing at `at` facing +z, have spotted `quarry`; Infinity inside `limitMs`. */
function spotTime(role: Role, quarry: Quarry, rules = standard, limitMs = 3000): number {
	const t = skilled(rules, role).rules.alert!;
	let alert = createAlert();
	const facing = lookRotation({ x: 0, y: 0, z: 1 });
	for (let ms = 0; ms < limitMs; ms += STEP_MS) {
		alert = stepAlert(alert, world, at, facing, quarry, STEP_MS, t).alert;
		if (alert.state === 'spotted') return ms;
	}
	return Infinity;
}
/** The pilot `d` m ahead in the open, and loud (firing), so it turns to look and keeps them. */
const loud = (d: number): Quarry => ({
	...ahead(d),
	noise: [{ at: ahead(d).position, reach: 150 }]
});

describe('instinct skill levels (#909)', () => {
	it('is standard; ?skill=off gives every unit the officer’s kit', () => {
		expect(skillEnabled('')).toBe(true);
		expect(skillEnabled('?skill=on')).toBe(true);
		expect(skillEnabled('?skill=off')).toBe(false);
		expect(skillOf(standard, 'tactical')).toBe(GRUNT);
		expect(skillOf(standard, 'officer')).toBe(FULL);
		expect(skillOf(standard, 'boss')).toBe(FULL);
		expect(skillOf(standard, undefined)).toBe(FULL);
		expect(skillOf(off, 'tactical')).toBe(FULL);
		// The full kit is the rules untouched.
		expect(skilled(standard, 'officer').rules).toBe(standard);
		expect(skilled(off, 'tactical').rules).toBe(off);
	});

	it('the full kit is today’s mind, value for value', () => {
		expect(FULL.hz).toBe(defaultBrainTuning.hz);
		expect(FULL.spotMs).toBe(ALERT.spotMs);
		expect(FULL.telegraphMs).toBe(ROAM.telegraphMs);
		expect(FULL.firstMiss).toBe(ROAM.firstMiss);
		expect(FULL.missStep).toBe(ROAM.missStep);
		expect(FULL.huntGapMs).toBe(ROAM.huntGapMs);
		expect(FULL.sight).toEqual(ALERT.sight);
		expect(FULL.cone).toBe(ALERT.cone);
		expect(FULL.ear).toBe(ALERT.ear);
		expect(FULL.lostMs).toBe(ALERT.lostMs);
		expect(FULL.heardMs).toBe(ALERT.heardMs);
		expect(FULL.spread).toBe(0);
		expect(FULL.tactics).toBe(1);
		expect(FULL.burstRounds).toBe(ROAM.burstRounds);
		expect(FULL.roundWeight).toBe(1);
		expect(FULL.track).toBe(0);
	});

	it('a grunt is less skilled on every lever', () => {
		expect(SKILLS.tactical).toBe(GRUNT);
		expect(SKILLS.officer).toBe(FULL);
		// Reaction.
		expect(GRUNT.hz).toBeLessThan(FULL.hz);
		expect(GRUNT.spotMs).toBeGreaterThan(FULL.spotMs);
		expect(GRUNT.telegraphMs).toBeGreaterThan(FULL.telegraphMs);
		// Aim.
		expect(GRUNT.firstMiss).toBeGreaterThan(FULL.firstMiss);
		expect(GRUNT.missStep).toBeLessThan(FULL.missStep);
		expect(GRUNT.spread).toBeGreaterThan(FULL.spread);
		// Rate of fire (#1241): it rests longer between a hunt's bursts.
		expect(GRUNT.huntGapMs).toBeGreaterThan(FULL.huntGapMs);
		// Awareness.
		expect(GRUNT.sight.foot).toBeLessThan(FULL.sight.foot);
		expect(GRUNT.sight.machine).toBeLessThan(FULL.sight.machine);
		expect(GRUNT.cone).toBeLessThan(FULL.cone);
		expect(GRUNT.ear).toBeLessThan(FULL.ear);
		// It gives up sooner.
		expect(GRUNT.lostMs + GRUNT.heardMs).toBeLessThan(FULL.lostMs + FULL.heardMs);
		// Tactics.
		expect(GRUNT.tactics).toBeLessThan(FULL.tactics);
	});

	it('a grunt is slower to spot a pilot in plain sight', () => {
		const grunt = spotTime('tactical', ahead(60));
		const officer = spotTime('officer', ahead(60));
		expect(officer).toBeLessThan(Infinity);
		expect(grunt).toBeLessThan(Infinity);
		expect(grunt).toBeGreaterThanOrEqual(officer + (GRUNT.spotMs - FULL.spotMs) - STEP_MS);
		// With ?skill=off it is as quick as the officer.
		expect(spotTime('tactical', ahead(60), off)).toBe(officer);
	});

	it('a grunt sees less far: a pilot the officer spots, it does not', () => {
		const d = (GRUNT.sight.foot + FULL.sight.foot) / 2;
		expect(sheltered(world, ahead(d).position)).toBe(false);
		expect(spotTime('officer', ahead(d))).toBeLessThan(Infinity);
		expect(spotTime('tactical', ahead(d))).toBe(Infinity);
	});

	it('a grunt hears less far', () => {
		const ear = { ...at, y: REGULT.stand };
		const noise = [{ at: { x: at.x + 200, y: 0, z: at.z }, reach: 260 }];
		const hears = (rules: RoamRules) => {
			let lead = pod('tactical', rules);
			lead = stepRoam(lead, rules, { ...hidden, noise }, STEP_MS).lead;
			return lead.roam!.alert?.state;
		};
		expect(Math.hypot(200, ear.y)).toBeLessThan(260);
		expect(hears(off)).toBe('heard');
		expect(hears(standard)).toBe('unaware');
	});

	it('a grunt’s fire scatters wider, and never inside `nearest` of the pilot', () => {
		const miss = (role: Role) => {
			let lead = pod(role, standard, 2);
			const q = loud(40);
			const off: number[] = [];
			for (let i = 0; i < 1800; i++) {
				const step = stepRoam(lead, standard, q, STEP_MS);
				lead = step.lead;
				if (lead.roam!.brain.action !== 'hunt') continue;
				for (const s of step.shots)
					if (s.kind === 'pulse')
						off.push(Math.hypot(s.to.x - q.position.x, s.to.z - q.position.z));
			}
			return off;
		};
		const grunt = miss('tactical');
		const officer = miss('officer');
		expect(grunt.length).toBeGreaterThan(10);
		expect(officer.length).toBeGreaterThan(10);
		const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
		expect(mean(grunt)).toBeGreaterThan(mean(officer));
		expect(Math.min(...grunt)).toBeGreaterThanOrEqual(ROAM.nearest - 1e-6);
	});

	it('a grunt that loses the pilot gives up sooner, and goes back to its patrol', () => {
		/** Spots the pilot near, then the pilot is gone: ms till it gives up, and how it roams after. */
		const loses = (role: Role) => {
			let lead = pod(role, standard, 4);
			for (let i = 0; i < 240 && lead.roam!.alert?.state !== 'spotted'; i++)
				lead = stepRoam(lead, standard, loud(30), STEP_MS).lead;
			expect(lead.roam!.alert?.state).toBe('spotted');
			let gaveUp = Infinity;
			for (let ms = 0; ms < 30000; ms += STEP_MS) {
				lead = stepRoam(lead, standard, hidden, STEP_MS).lead;
				if (lead.roam!.alert?.state === 'unaware') {
					gaveUp = ms;
					break;
				}
			}
			// Then it patrols: on the move, block to block, never camped on the spot.
			const from = lead.position;
			const cells = new Set<string>();
			let travelled = 0;
			for (let i = 0; i < 1800; i++) {
				const before = lead.position;
				lead = stepRoam(lead, standard, hidden, STEP_MS).lead;
				travelled += Math.hypot(lead.position.x - before.x, lead.position.z - before.z);
				cells.add(`${Math.floor(lead.position.x / 150)},${Math.floor(lead.position.z / 150)}`);
				expect(lead.roam!.alert?.at ?? null).toBeNull();
			}
			return {
				gaveUp,
				travelled,
				cells: cells.size,
				reach: Math.hypot(lead.position.x - from.x, lead.position.z - from.z)
			};
		};
		const grunt = loses('tactical');
		const officer = loses('officer');
		// Bounded: its give-up time, and a decision or two.
		expect(grunt.gaveUp).toBeLessThanOrEqual(GRUNT.lostMs + GRUNT.heardMs + 500);
		expect(grunt.gaveUp).toBeLessThan(officer.gaveUp);
		expect(grunt.travelled).toBeGreaterThan(300);
		expect(grunt.cells).toBeGreaterThanOrEqual(3);
		expect(grunt.reach).toBeGreaterThan(100);
	});

	it('leaves the Glaug exactly as it was', () => {
		const quarry: Quarry = {
			position: { x: at.x + 300, y: 0, z: at.z + 200 },
			afoot: true,
			forward: null
		};
		let now = pod('officer', standard, 3, true);
		let was = pod('officer', off, 3, true);
		for (let i = 0; i < 900; i++) {
			const a = stepRoam(now, standard, quarry, STEP_MS);
			const b = stepRoam(was, off, quarry, STEP_MS);
			expect(a.shots).toEqual(b.shots);
			now = a.lead;
			was = b.lead;
		}
		expect(now).toEqual(was);
	});
});

describe('the battle pod’s gun (#1390)', () => {
	/** Rounds a burst, burst by burst, from a pod of `role` hunting a loud pilot 40 m ahead. */
	const bursts = (role: Role): number[] => {
		let lead = pod(role, standard, 2);
		const out: number[] = [];
		for (let i = 0; i < 1800; i++) {
			const step = stepRoam(lead, standard, loud(40), STEP_MS);
			lead = step.lead;
			for (const s of step.shots) {
				if (s.kind !== 'pulse') continue;
				if (s.opens) out.push(0);
				if (out.length) out[out.length - 1]!++;
			}
		}
		// The last may be cut short by the run's end.
		return out.slice(0, -1);
	};

	it('a burst fires half the rounds it did: 5, not 10', () => {
		expect(GRUNT.burstRounds).toBe(5);
		expect(GRUNT.burstRounds).toBe(ROAM.burstRounds / 2);
		expect(skilled(standard, 'tactical').rules.tuning.burstRounds).toBe(5);
		const grunt = bursts('tactical');
		expect(grunt.length).toBeGreaterThan(2);
		for (const n of grunt) expect(n).toBe(5);
		// The Glaug keeps its 10.
		const officer = bursts('officer');
		expect(officer.length).toBeGreaterThan(2);
		for (const n of officer) expect(n).toBe(10);
	});

	it('each round drains 0.245 of a shield hit, not 0.35', () => {
		expect(DEATH.roundDamage).toBe(0.35);
		expect(GRUNT.roundWeight).toBe(0.7);
		const craft = { x: 0, y: 40, z: 0 };
		const round = {
			from: { x: 0, y: 40, z: -150 },
			to: { x: 0, y: 40, z: 150 },
			travelMs: 270,
			lands: 'world' as const,
			kind: 'pulse' as const
		};
		const was = fireOnMachine([round], [], craft, DEATH).damage;
		const now = fireOnMachine([{ ...round, weight: GRUNT.roundWeight }], [], craft, DEATH).damage;
		expect(was).toBeCloseTo(0.35, 9);
		expect(now).toBeCloseTo(0.245, 9);
		// A grunt's rounds carry the weight; an officer's carry none (full).
		let lead = pod('tactical', standard, 2);
		let seen = 0;
		for (let i = 0; i < 1800 && seen < 5; i++) {
			const step = stepRoam(lead, standard, loud(40), STEP_MS);
			lead = step.lead;
			for (const s of step.shots.filter((x) => x.kind === 'pulse')) {
				expect(s.weight).toBe(0.7);
				seen++;
			}
		}
		expect(seen).toBeGreaterThan(0);
	});

	it('more rounds hit a Veritech circling it steadily than before, at a fixed seed', () => {
		const withGrunt = (g: Skill): RoamRules => ({ ...standard, skill: { ...SKILLS, tactical: g } });
		/** Rounds that hit, and rounds fired, in 60 s at 40 m/s round a 120 m circle, 30 m up. */
		const hits = (rules: RoamRules) => {
			let lead = pod('tactical', rules, 1);
			let fired = 0;
			let hit = 0;
			for (let i = 0; i < 3600; i++) {
				const t = (i * STEP_MS) / 1000;
				const w = 40 / 120;
				const position = {
					x: at.x + Math.sin(t * w) * 120,
					y: 30,
					z: at.z + Math.cos(t * w) * 120
				};
				const q: Quarry = {
					position,
					afoot: false,
					forward: { x: 0, y: 0, z: -1 },
					noise: [{ at: position, reach: 400 }]
				};
				const step = stepRoam(lead, rules, q, STEP_MS);
				lead = step.lead;
				const rounds = step.shots
					.filter((s) => s.kind === 'pulse')
					.map((s) => ({ ...s, weight: 1 }));
				fired += rounds.length;
				hit += Math.round(fireOnMachine(rounds, [], position, DEATH).damage / DEATH.roundDamage);
			}
			return { hit, fired };
		};
		const now = hits(standard);
		// Before #1390: 10 rounds a burst, walking the line as laid.
		const before = hits(withGrunt({ ...GRUNT, burstRounds: 10, track: 0 }));
		// Half the burst, but no tracking: the aim fix alone.
		const untracked = hits(withGrunt({ ...GRUNT, track: 0 }));
		expect(now.fired).toBeGreaterThan(20);
		expect(now.hit).toBeGreaterThan(before.hit);
		expect(now.hit / now.fired).toBeGreaterThan(before.hit / before.fired);
		expect(now.hit).toBeGreaterThan(untracked.hit);
	});
});

describe('the Torrak siege walker (#1836)', () => {
	it('fires from its one eye, after a longer charge than a grunt, with heavy rounds', () => {
		const rules: RoamRules = { ...standard, pods: PODS };
		let lead = startRoam(
			{
				travelled: 0,
				position: { ...at, y: 11.1 },
				before: { ...at, y: 11.1 },
				orientation: lookRotation({ x: 0, y: 0, z: 1 }),
				moving: true,
				health: createHealth('siege'),
				role: 'siege',
				walker: { stand: 11.1, grounded: true, stride: 0, hopMs: 0, earthbound: true, pace: 0.55 }
			},
			rules,
			3
		);
		const pilot = { x: at.x, y: 0, z: at.z + 60 };
		const q: Quarry = {
			position: pilot,
			afoot: true,
			forward: { x: 0, y: 0, z: -1 },
			noise: [{ at: pilot, reach: 400 }]
		};
		const fired: {
			from: { x: number; y: number; z: number };
			body: { x: number; y: number; z: number };
			weight: number;
		}[] = [];
		for (let i = 0; i < 60 * 30 && fired.length < 4; i++) {
			const step = stepRoam(lead, rules, q, STEP_MS);
			for (const s of step.shots)
				if (s.kind === 'pulse')
					fired.push({ from: s.from, body: step.lead.position, weight: s.weight ?? 1 });
			lead = step.lead;
			expect(lead.walker?.grounded).toBe(true);
		}
		expect(fired.length).toBeGreaterThan(0);
		for (const f of fired) {
			// Its eye: 0.57 m over its body's centre, 5.37 m out in front.
			expect(f.from.y - f.body.y).toBeCloseTo(0.57, 1);
			expect(Math.hypot(f.from.x - f.body.x, f.from.z - f.body.z)).toBeCloseTo(5.37, 1);
			expect(f.weight).toBe(SIEGE.roundWeight);
		}
		expect(SIEGE.telegraphMs).toBeGreaterThan(GRUNT.telegraphMs);
		expect(SKILLS.siege).toBe(SIEGE);
	});
});

describe('the foes’ edge past the endless plateau (#1824)', () => {
	it('is the profile itself at edge 0', () => {
		expect(sharpen(FULL, 0)).toBe(FULL);
		expect(skillOf(standard, 'officer')).toBe(FULL);
	});

	it('each level is a step sharper and better armed, never worse, the mind capped at SHARPEST', () => {
		for (const base of [FULL, GRUNT]) {
			let last = base;
			for (let e = 1; e <= 40; e++) {
				const s = sharpen(base, e);
				expect(s.spotMs).toBeLessThanOrEqual(last.spotMs);
				expect(s.telegraphMs).toBeLessThanOrEqual(last.telegraphMs);
				expect(s.firstMiss).toBeLessThanOrEqual(last.firstMiss);
				expect(s.huntGapMs).toBeLessThanOrEqual(last.huntGapMs);
				expect(s.spread).toBeLessThanOrEqual(last.spread);
				expect(s.hz).toBeGreaterThanOrEqual(last.hz);
				expect(s.hz).toBeLessThanOrEqual(Math.max(base.hz, SHARPEST.hz));
				expect(s.track).toBeGreaterThanOrEqual(last.track);
				expect(s.sight.machine).toBeGreaterThanOrEqual(last.sight.machine);
				expect(s.burstRounds).toBeGreaterThanOrEqual(last.burstRounds);
				// Its rounds weigh more every level, without a ceiling.
				expect(s.roundWeight).toBeGreaterThan(last.roundWeight);
				last = s;
			}
			expect(sharpen(base, EDGE.steps).firstMiss).toBeCloseTo(SHARPEST.firstMiss);
			expect(sharpen(base, 2 * EDGE.steps).firstMiss).toBeCloseTo(SHARPEST.firstMiss);
		}
	});

	it('is made once per profile and level, so every step asks the same object', () => {
		expect(sharpen(FULL, 7)).toBe(sharpen(FULL, 7));
		const rules = standard;
		expect(skilled(rules, 'officer', 7)).toBe(skilled(rules, 'officer', 7));
		expect(skilled(rules, 'officer', 7).roundWeight).toBeCloseTo(1 + 7 * EDGE.weightStep);
		expect(skilled(rules, 'officer', 7).rules.tuning.firstMiss).toBeLessThan(
			skilled(rules, 'officer').rules.tuning.firstMiss
		);
	});
});

describe('the endless climb’s speed step (#1953)', () => {
	it('quickens from edge 3 to +25% at edge 8, then holds', () => {
		expect(quickness(0)).toBe(1);
		expect(quickness(2)).toBe(1);
		expect(quickness(3)).toBeGreaterThan(1);
		expect(quickness(CLIMB.full)).toBeCloseTo(1.25);
		expect(quickness(40)).toBeCloseTo(1.25);
		for (let e = 1; e < 20; e++) expect(quickness(e + 1)).toBeGreaterThanOrEqual(quickness(e));
	});

	it('moves and turns faster, its body’s speeds scaled, its turn lag shorter', () => {
		const at = (e: number) => skilled(standard, 'officer', e).rules.tuning;
		const t = at(CLIMB.full);
		expect(at(2).speed.hunt).toBe(ROAM.speed.hunt);
		expect(t.speed.hunt).toBeCloseTo(ROAM.speed.hunt * 1.25);
		expect(t.charge.speed).toBeCloseTo(ROAM.charge.speed * 1.25);
		expect(t.legs.speed.wander).toBeCloseTo(ROAM.legs.speed.wander * 1.25);
		expect(t.legs.charge).toBeCloseTo(ROAM.legs.charge * 1.25);
		expect(t.turnTau).toBeCloseTo(ROAM.turnTau / 1.25);
		expect(t.legs.gravity).toBe(ROAM.legs.gravity);
	});

	it('?climb=off is its kill switch: sharper, never quicker', () => {
		expect(climbEnabled('')).toBe(true);
		expect(climbEnabled('?climb=off')).toBe(false);
		const off = { ...standard, climb: false as const };
		const t = skilled(off, 'officer', CLIMB.full).rules.tuning;
		expect(t.speed.hunt).toBe(ROAM.speed.hunt);
		expect(t.firstMiss).toBe(skilled(standard, 'officer', CLIMB.full).rules.tuning.firstMiss);
	});
});

describe('fixed aim per type and red Miriya at SHARPEST (#2200)', () => {
	it('keeps aim, reaction and awareness fixed across edge levels while roundWeight and speed still climb', () => {
		const fixed = { ...standard, fixedAim: true as const };
		const grunt0 = skillOf(fixed, 'tactical', 0);
		const grunt10 = skillOf(fixed, 'tactical', 10);
		expect(grunt10.firstMiss).toBe(grunt0.firstMiss);
		expect(grunt10.spotMs).toBe(grunt0.spotMs);
		expect(grunt10.telegraphMs).toBe(grunt0.telegraphMs);
		expect(grunt10.spread).toBe(grunt0.spread);
		expect(grunt10.track).toBe(grunt0.track);
		expect(grunt10.roundWeight).toBeCloseTo(grunt0.roundWeight * (1 + 10 * EDGE.weightStep));
		expect(grunt10.quick).toBeCloseTo(quickness(10));
	});

	it('gives red Miriya SHARPEST from her first wave while the blue ace keeps FULL', () => {
		const fixed = { ...standard, fixedAim: true as const };
		const miriya = skillOf(fixed, 'boss', 0, false);
		expect(miriya.firstMiss).toBe(SHARPEST.firstMiss);
		expect(miriya.spotMs).toBe(SHARPEST.spotMs);
		expect(miriya.track).toBe(SHARPEST.track);
		const blueAce = skillOf(fixed, 'boss', 0, true);
		expect(blueAce.firstMiss).toBe(FULL.firstMiss);
		expect(blueAce.spotMs).toBe(FULL.spotMs);
		const blueAceEdge10 = skillOf(fixed, 'boss', 10, true);
		expect(blueAceEdge10.firstMiss).toBe(FULL.firstMiss);
	});
});
