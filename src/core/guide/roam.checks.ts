/**
 * How the city intruder spreads itself over the city while the player is
 * nowhere it can find them (#691): shared by roam.test.ts (a seeded sample)
 * and roam.sweep.test.ts (every seed, flyer and walker, two moods).
 *
 * David, playtesting: "the intruder is behaving funny like sitting in the
 * same place spinning around and destroying all buildings until you come and
 * find it". Havoc is a short spell on the way somewhere, not a camp.
 */
import { CITY_BEHAVIOUR } from '../ai/behaviour';
import { cityProxies } from '../city/biome';
import { cityLayout } from '../city/layout';
import { createHealth } from '../combat/damage';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { ALERT } from './alert';
import type { Lead } from './lead';
import { roamRules, roamWorld, startRoam, stepRoam, type Quarry, type RoamRules } from './roam';

/** A spot: a circle about a block across. */
export const SPOT = 100;
/** The longest it may stay in one spot, ms, while the player is absent. */
export const DWELL_MS = 15000;
/** The streets it must have walked in five minutes: both ways, several each. */
export const STREETS = 6;
/** The share of its time it may spend shooting up the street. */
export const HAVOC_SHARE = 0.35;

export interface Spread {
	/** The longest it stayed inside `SPOT` metres of one point, ms. */
	readonly dwellMs: number;
	/** The streets it walked: those running along x, and along z. */
	readonly streets: number;
	readonly havocShare: number;
	/** It never knew the player was there: the player stayed absent. */
	readonly unaware: boolean;
	/** Metres it covered over the ground. */
	readonly travelled: number;
}

const cache = new Map<number, RoamRules>();
function rulesFor(seed: number): RoamRules {
	let rules = cache.get(seed);
	if (!rules) {
		const layout = cityLayout(seed);
		// Hearing and sight on, as in the game (#449, standard since #545). The player
		// hides indoors to be absent: without window sight (#731), so no window shows them.
		rules = roamRules(roamWorld(layout, cityProxies(layout), false), CITY_BEHAVIOUR, null, ALERT);
		cache.set(seed, rules);
	}
	return rules;
}

/**
 * Lets an intruder (a walking battle pod, or the power armour flying) loose
 * in city `seed` for `minutes`, with the player a pilot on foot indoors, out
 * of sight and earshot, and measures how it spreads itself.
 */
export function spread(seed: number, walker: boolean, salt: number, minutes: number): Spread {
	const rules = rulesFor(seed);
	const w = rules.world;
	const n = w.xs.length;
	const m = w.zs.length;
	const b = w.buildings[(seed * 37 + salt * 11) % w.buildings.length]!;
	const quarry: Quarry = {
		position: { x: (b.lot.x0 + b.lot.x1) / 2, y: 2, z: (b.lot.z0 + b.lot.z1) / 2 },
		afoot: true,
		forward: null
	};
	const start: Vec3 = {
		x: w.xs[(seed * 3 + salt) % n]!,
		y: walker ? 13 : 52,
		z: w.zs[(seed * 5 + salt) % m]!
	};
	let lead: Lead = startRoam(
		{
			travelled: 0,
			position: start,
			before: start,
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			moving: true,
			health: createHealth('leader'),
			...(walker ? { walker: { stand: 13, grounded: true, stride: 0, hopMs: 5000 } } : {})
		},
		rules,
		salt
	);
	let anchor = start;
	let inSpot = 0;
	let dwellMs = 0;
	let havoc = 0;
	let travelled = 0;
	let unaware = true;
	const along = new Set<string>();
	const steps = Math.round((minutes * 60000) / STEP_MS);
	for (let k = 0; k < steps; k++) {
		const before = lead.position;
		lead = stepRoam(lead, rules, quarry, STEP_MS).lead;
		const roam = lead.roam!;
		const p = lead.position;
		travelled += Math.hypot(p.x - before.x, p.z - before.z);
		if (roam.brain.action === 'havoc') havoc++;
		if (roam.alert && roam.alert.state !== 'unaware') unaware = false;
		const { node, from } = roam;
		along.add(from.i === node.i ? `z${node.i}` : `x${node.j}`);
		if (Math.hypot(p.x - anchor.x, p.z - anchor.z) > SPOT) {
			anchor = p;
			inSpot = 0;
		} else {
			inSpot += STEP_MS;
			dwellMs = Math.max(dwellMs, inSpot);
		}
	}
	return { dwellMs, streets: along.size, havocShare: havoc / steps, unaware, travelled };
}
