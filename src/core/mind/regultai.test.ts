import { describe, expect, it } from 'vitest';
import { cityProxies } from '../city/biome';
import { macrossCity } from '../city/levels';
import { createHealth } from '../combat/damage';
import { ALERT } from '../guide/alert';
import type { Lead } from '../guide/lead';
import {
	roamRules,
	roamWorld,
	startRoam,
	stepRoam,
	type Quarry,
	type RoamRules
} from '../guide/roam';
import { STEP_MS } from '../loop';
import { lookRotation } from '../mission/sequencer';
import { GLAUG_BOOSTERS } from './boosters';
import { camp } from './camp.checks';
import { dither, PER_SECOND, WORST_SECOND } from './dither.checks';
import { learnedDrives, learnedEnabled, regultAiEnabled } from './enabled';
import { createLearned } from './learned';
import { netFromFile, type NetFile } from './net';
import file from './regult-mind.json';
import { REGULT } from './regult';

const net = netFromFile(file as NetFile);
const layout = macrossCity(7);
const world = roamWorld(layout, cityProxies(layout));
/** The city's roam as main.ts builds it (roamFor): the Glaug's mind, and the Regult's since #898. */
const standard: RoamRules = { ...roamRules(world, undefined, null, ALERT), learned: null };
/** With `?regultai=off`: the learned mind asked first, as before #898. */
const old: RoamRules = { ...standard, learned: createLearned(net, layout, () => []) };

const at = { x: world.xs[3]!, y: REGULT.stand, z: world.zs[3]! };
function pod(role: 'tactical' | 'officer', boosters: boolean, seed = 0, rules = standard): Lead {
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
				...(boosters ? { boosters: GLAUG_BOOSTERS, fuel: 1 } : {})
			}
		},
		rules,
		seed
	);
}
/**
 * The pilot on foot in the street 30 m ahead of `at`, in the open, and loud
 * (firing): even a grunt (#909: slower to spot, a narrower eye) turns to look and has them.
 */
const near: Quarry = {
	position: { x: at.x, y: 0, z: at.z + 30 },
	afoot: true,
	forward: null,
	noise: [{ at: { x: at.x, y: 0, z: at.z + 30 }, reach: 150 }]
};
/** `?skill=off` (#909): every unit the officer's kit, the mind as #898 shipped it. */
const unskilled: RoamRules = { ...standard, skill: null };

describe('the Regult on the Glaug’s mind (#898)', () => {
	it('is standard; ?regultai=off brings the learned mind back', () => {
		expect(regultAiEnabled('')).toBe(true);
		expect(regultAiEnabled('?regultai=on')).toBe(true);
		expect(regultAiEnabled('?regultai=off')).toBe(false);
		expect(learnedDrives('')).toBe(false);
		expect(learnedDrives('?regultai=off')).toBe(true);
		// ?learned=off still means the rules, whatever ?regultai says.
		expect(learnedDrives('?regultai=off&learned=off')).toBe(false);
		expect(learnedDrives('?learned=off')).toBe(false);
		expect(learnedEnabled('')).toBe(true);
	});

	it('drives a Regult by the rules brain the Glaug runs: it spots the pilot, hunts and fires', () => {
		let lead = pod('tactical', false);
		let shots = 0;
		const seen = new Set<string>();
		for (let i = 0; i < 600; i++) {
			const step = stepRoam(lead, standard, near, STEP_MS);
			lead = step.lead;
			shots += step.shots.length;
			seen.add(lead.roam!.brain.action ?? 'wander');
			expect(lead.roam!.mind).toBeUndefined();
		}
		expect(lead.roam!.brain.decisions).toBeGreaterThan(0);
		expect(lead.roam!.alert?.state).toBe('spotted');
		expect(seen.has('hunt')).toBe(true);
		expect(shots).toBeGreaterThan(0);
		// Its own body: on its own legs, its soles on the street or in a hop, no boosters.
		expect(lead.walker?.boosters).toBeUndefined();
		expect(lead.position.y).toBeGreaterThanOrEqual(REGULT.stand - 1e-6);
	});

	it('with ?skill=off (#909), decides exactly as a Glaug does in its place; only the body differs', () => {
		const quarry: Quarry = {
			position: { x: at.x + 700, y: 0, z: at.z },
			afoot: true,
			forward: null
		};
		let regult = pod('tactical', false, 5, unskilled);
		// A Glaug without its boosters (and a Glaug's heavier hull): the same street, the same seed.
		let glaug = pod('officer', false, 5, unskilled);
		for (let i = 0; i < 1200; i++) {
			regult = stepRoam(regult, unskilled, quarry, STEP_MS).lead;
			glaug = stepRoam(glaug, unskilled, quarry, STEP_MS).lead;
			expect(regult.roam!.brain.action).toBe(glaug.roam!.brain.action);
		}
		expect(regult.position).toEqual(glaug.position);
	});

	it('?regultai=off: the learned mind drives the Regult again', () => {
		let lead = pod('tactical', false, 0, old);
		let minded = 0;
		for (let i = 0; i < 120; i++) {
			lead = stepRoam(lead, old, near, STEP_MS).lead;
			if (lead.roam!.mind && !lead.roam!.mind.ruled) minded++;
		}
		expect(minded).toBeGreaterThan(60);
	});

	it('leaves the Glaug, on its boosters, exactly as it was', () => {
		const quarry: Quarry = {
			position: { x: at.x + 300, y: 0, z: at.z + 200 },
			afoot: true,
			forward: null
		};
		let now = pod('officer', true, 3);
		let was = pod('officer', true, 3, old);
		for (let i = 0; i < 900; i++) {
			const a = stepRoam(now, standard, quarry, STEP_MS);
			const b = stepRoam(was, old, quarry, STEP_MS);
			expect(a.shots).toEqual(b.shots);
			now = a.lead;
			was = b.lead;
		}
		expect(now).toEqual(was);
		expect(now.walker?.boosters).toBe(GLAUG_BOOSTERS);
	});

	it('with no one to find, walks the city instead of camping (#697)', () => {
		const c = camp(7, 2, null);
		expect(c.cells).toBeGreaterThanOrEqual(8);
		expect(c.dwellMs).toBeLessThan(20000);
		expect(c.reach).toBeGreaterThan(300);
		expect(c.rounds).toBeLessThan(1400 * (2 / 5) * 0.75);
		expect(c.mindShare).toBe(0);
	});

	it('hunting, it never twitches (#790)', () => {
		for (const kind of ['pilot', 'veritech'] as const) {
			const d = dither(3, kind, 40, null);
			expect(d.mindShare).toBe(0);
			expect(d.worstSecond).toBeLessThanOrEqual(WORST_SECOND);
			expect(d.perSecond).toBeLessThan(PER_SECOND);
		}
	});
});
