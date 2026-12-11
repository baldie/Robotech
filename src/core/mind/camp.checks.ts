/**
 * How a city intruder spreads itself while the player is nowhere it can find
 * them (#697): the learned Regult (#627) or the rules intruder (guide/roam),
 * let loose for some simulated minutes with the pilot on foot indoors, 900
 * to 1,800 m off, out of sight and earshot. Shared by camp.test.ts (one city,
 * a short run) and camp.sweep.test.ts (the issue's table: cities 7, 3, 11,
 * five minutes).
 *
 * David (#691): "sitting in the same place spinning around and destroying
 * all buildings until you come and find it." Found with the learned mind on
 * in #697: it walked kilometres in a block or two and fired five rounds a
 * second at nothing.
 */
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
	type LearnedRules,
	type Quarry,
	type RoamRules
} from '../guide/roam';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import type { Net } from './net';
import { createLearned } from './learned';
import { REGULT } from './regult';

/** The grid the visits are counted on, metres: about a block. */
export const CAMP_CELL = 150;
/** A spot: within this many metres of one point. */
export const CAMP_SPOT = 60;

export interface Camp {
	/** Metres covered over the ground. */
	readonly travelled: number;
	/** `CAMP_CELL` cells it stood in. */
	readonly cells: number;
	/** The widest of its per-minute boxes, metres (x by z), and their median area, m². */
	readonly widestBox: readonly [number, number];
	readonly medianBoxArea: number;
	/** Each minute's box, metres (x by z). */
	readonly boxes: readonly (readonly [number, number])[];
	/** The longest it stayed inside `CAMP_SPOT` metres of one point, ms. */
	readonly dwellMs: number;
	/** Rounds and shells it fired. */
	readonly rounds: number;
	/** How far it ended from where it started, metres. */
	readonly reach: number;
	/** The share of its steps the learned mind drove, not the rules' roam (#697). */
	readonly mindShare: number;
}

/** The pilot's hiding place: a building's middle, between 900 and 1,800 m off `from`. */
function hideout(rules: RoamRules, from: Vec3, salt: number): Vec3 {
	const lots = rules.world.buildings
		.map((b) => ({ x: (b.lot.x0 + b.lot.x1) / 2, y: 2, z: (b.lot.z0 + b.lot.z1) / 2 }))
		.filter((p) => {
			const d = Math.hypot(p.x - from.x, p.z - from.z);
			return d >= 900 && d <= 1800;
		});
	return lots[salt % Math.max(1, lots.length)] ?? { x: from.x + 1200, y: 2, z: from.z };
}

/**
 * Lets a walking Regult loose in city `seed` for `minutes`, driven by `net`
 * (the learned mind) or, null, by the rules, and measures how it spreads.
 */
export function camp(seed: number, minutes: number, net: Net | null, salt = 0): Camp {
	const layout = macrossCity(seed);
	// The player hides indoors to be absent: without window sight (#731), so no window shows them.
	const world = roamWorld(layout, cityProxies(layout), false);
	const learned: LearnedRules | null = net ? createLearned(net, layout, () => [], false) : null;
	const rules: RoamRules = { ...roamRules(world, undefined, null, ALERT), learned };
	const n = world.xs.length;
	const m = world.zs.length;
	const start: Vec3 = {
		x: world.xs[((seed * 3 + salt) % (n - 2)) + 1]!,
		y: REGULT.stand,
		z: world.zs[((seed * 5 + salt) % (m - 2)) + 1]!
	};
	const quarry: Quarry = {
		position: hideout(rules, start, seed + salt),
		afoot: true,
		forward: null
	};
	let lead: Lead = startRoam(
		{
			travelled: 0,
			position: start,
			before: start,
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			moving: true,
			health: createHealth('grunt'),
			role: 'tactical',
			walker: { stand: REGULT.stand, grounded: true, stride: 0, hopMs: 0 }
		},
		rules,
		salt
	);
	const steps = Math.round((minutes * 60000) / STEP_MS);
	const perMinute = Math.round(60000 / STEP_MS);
	const cells = new Set<string>();
	const boxes: [number, number][] = [];
	let box = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
	let anchor = start;
	let inSpot = 0;
	let dwellMs = 0;
	let travelled = 0;
	let rounds = 0;
	let minded = 0;
	for (let k = 0; k < steps; k++) {
		const before = lead.position;
		const step = stepRoam(lead, rules, quarry, STEP_MS);
		lead = step.lead;
		rounds += step.shots.length;
		if (lead.roam?.mind && !lead.roam.mind.ruled) minded++;
		const p = lead.position;
		travelled += Math.hypot(p.x - before.x, p.z - before.z);
		cells.add(`${Math.floor(p.x / CAMP_CELL)},${Math.floor(p.z / CAMP_CELL)}`);
		box = {
			x0: Math.min(box.x0, p.x),
			x1: Math.max(box.x1, p.x),
			z0: Math.min(box.z0, p.z),
			z1: Math.max(box.z1, p.z)
		};
		if ((k + 1) % perMinute === 0) {
			boxes.push([box.x1 - box.x0, box.z1 - box.z0]);
			box = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
		}
		if (Math.hypot(p.x - anchor.x, p.z - anchor.z) > CAMP_SPOT) {
			anchor = p;
			inSpot = 0;
		} else {
			inSpot += STEP_MS;
			dwellMs = Math.max(dwellMs, inSpot);
		}
	}
	const areas = boxes.map(([a, b]) => a * b).sort((a, b) => a - b);
	const widest = boxes.reduce((w, b) => (b[0] * b[1] > w[0] * w[1] ? b : w), [0, 0] as [
		number,
		number
	]);
	return {
		travelled,
		cells: cells.size,
		widestBox: widest,
		medianBoxArea: areas[Math.floor(areas.length / 2)] ?? 0,
		boxes,
		dwellMs,
		rounds,
		reach: Math.hypot(lead.position.x - start.x, lead.position.z - start.z),
		mindShare: minded / steps
	};
}
