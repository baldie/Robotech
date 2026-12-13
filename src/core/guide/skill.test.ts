import { describe, expect, it } from 'vitest';
import { cityWorld } from '../world/city';
import { defaultBrainTuning } from '../ai/brain';
import { macrossCity } from '../city/levels';
import { createHealth } from '../combat/damage';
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
import { FULL, GRUNT, SKILLS, skilled, skillEnabled, skillOf } from './skill';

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
