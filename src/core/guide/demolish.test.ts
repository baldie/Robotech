import { describe, expect, it } from 'vitest';
import { cityWorld } from '../world/city';
import { macrossCity } from '../city/levels';
import { createHealth } from '../combat/damage';
import { STEP_MS } from '../loop';
import { REGULT } from '../mind/regult';
import { lookRotation } from '../mission/sequencer';
import type { Role } from '../waves/waves';
import { ALERT } from './alert';
import type { Lead } from './lead';
import {
	roamRules,
	roamWorld,
	shelterOf,
	startRoam,
	stepRoam,
	type Quarry,
	type RoamRules
} from './roam';
import { createTactic, doorOf, toRect } from './tactics';

/**
 * Only the boss brings a building down (#1391). David, 2026-12-14: "Only the
 * boss tries to bring the whole building down on purpose." A seeded fight in
 * Macross City: a grunt, an officer and the boss loose for a minute, every
 * step on the fixed tick. A foe targets a building when it aims a burst at
 * one (`roam.target`, havoc's wall or the boss's mark) or its plan marks one.
 */
const layout = macrossCity(7);
const world = roamWorld(layout, cityWorld(layout));
const rules: RoamRules = { ...roamRules(world, undefined, null, ALERT), learned: null };
const before: RoamRules = { ...rules, foeGlass: false };

/** A building of fair size near the middle of the city, with a street before its -x wall. */
const k = world.buildings.findIndex((b, i) => {
	const { lot } = b;
	if (lot.x1 - lot.x0 < 25 || lot.z1 - lot.z0 < 25 || b.top < 20 || b.top > 120) return false;
	const street = world.xs.some((x, j) => Math.abs(x + world.xw[j]! / 2 - lot.x0) < 10);
	const mid = { x: (lot.x0 + lot.x1) / 2, y: 1, z: (lot.z0 + lot.z1) / 2 };
	return (
		street &&
		Math.abs(lot.x0 - world.xs[Math.floor(world.xs.length / 2)]!) < 400 &&
		shelterOf(world, mid) === i
	);
});
const lot = world.buildings[k]!.lot;
const midZ = (lot.z0 + lot.z1) / 2;
const inside = { x: (lot.x0 + lot.x1) / 2, y: 1, z: midZ };
/** The street before its -x wall, nearest it. */
const streetX = world.xs.reduce((a, x) => (Math.abs(x - lot.x0) < Math.abs(a - lot.x0) ? x : a));

const hidden = (position: { x: number; y: number; z: number }): Quarry => ({
	position,
	afoot: true,
	forward: null
});

function foe(role: Role, position: { x: number; y: number; z: number }, r: RoamRules): Lead {
	return startRoam(
		{
			travelled: 0,
			position,
			before: position,
			orientation: lookRotation({ x: 0, y: 0, z: 1 }),
			moving: true,
			health: createHealth(role === 'tactical' ? 'grunt' : role === 'boss' ? 'leader' : 'heavy'),
			role,
			...(role === 'boss'
				? {}
				: { walker: { stand: REGULT.stand, grounded: true, stride: 0, hopMs: 0 } })
		},
		r,
		7
	);
}

/** Each foe's steps over `ms`: what it aimed at, and how many of its rounds landed on building `k`. */
function fight(foes: readonly Lead[], quarry: Quarry, r: RoamRules, ms = 60000) {
	let now = [...foes];
	const targets = now.map(() => new Set<number>());
	const onIt = now.map(() => 0);
	for (let t = 0; t < ms; t += STEP_MS) {
		now = now.map((f, n) => {
			const out = stepRoam(f, r, quarry, STEP_MS);
			const roam = out.lead.roam!;
			if (roam.target >= 0) targets[n]!.add(roam.target);
			for (const s of out.shots) if (toRect(lot, s.to) < 1.5) onIt[n]!++;
			return out.lead;
		});
	}
	return { targets, onIt };
}

describe('only the boss brings a building down (#1391)', () => {
	it('finds a building to fight round', () => {
		expect(k).toBeGreaterThanOrEqual(0);
	});

	it('over a seeded fight, no grunt or officer ever targets a building', () => {
		// The pilot far off and unheard: nothing to hunt, every chance to shoot up a street.
		const far = hidden({ x: inside.x + 5000, y: 0, z: inside.z });
		const foes = [
			foe('tactical', { x: streetX, y: REGULT.stand, z: midZ - 60 }, rules),
			foe('officer', { x: streetX, y: REGULT.stand, z: midZ + 60 }, rules)
		];
		const { targets, onIt } = fight(foes, far, rules);
		expect(targets.map((t) => t.size)).toEqual([0, 0]);
		expect(onIt).toEqual([0, 0]);
	});

	it('they did before (?foeglass=off): the same fight has them shoot up the street', () => {
		const far = hidden({ x: inside.x + 5000, y: 0, z: inside.z });
		const foes = [
			foe('tactical', { x: streetX, y: REGULT.stand, z: midZ - 60 }, before),
			foe('officer', { x: streetX, y: REGULT.stand, z: midZ + 60 }, before)
		];
		const { targets } = fight(foes, far, before);
		expect(targets.some((t) => t.size > 0)).toBe(true);
	});

	it('the boss still brings down the building it is sure you are in', () => {
		const sure = {
			...createTactic(),
			hunch: {
				building: k,
				door: doorOf(lot, { x: lot.x0 - 4, y: 0, z: midZ }),
				certainty: 1,
				ms: 0
			}
		};
		let boss = foe('boss', { x: streetX, y: 60, z: midZ - 150 }, rules);
		boss = { ...boss, roam: { ...boss.roam!, tactic: sure } };
		const { targets, onIt } = fight([boss], hidden(inside), rules, 20000);
		expect(targets[0]!.has(k)).toBe(true);
		expect(onIt[0]).toBeGreaterThan(40);
	});
});
