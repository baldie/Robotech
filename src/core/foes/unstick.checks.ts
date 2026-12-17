/**
 * The stuck watchdog's harness (#1104): a city foe stepped as run.ts steps it
 * (its watchdog, its roam, a nudge's shove, then the contact step pushing it
 * out of the world and standing it on its floor), and the spots in a city
 * that snag. Shared by unstick.test.ts (a seeded sample) and
 * unstick.sweep.test.ts (every snag spot, every kind, a few seeds).
 */
import { cityWorld } from '../world/city';
import { macrossCity } from '../city/levels';
import { createHealth } from '../combat/damage';
import { ALERT } from '../guide/alert';
import { settleFoe, type Lead } from '../guide/lead';
import {
	roamRules,
	roamWorld,
	startRoam,
	stepRoam,
	type Quarry,
	type RoamRules
} from '../guide/roam';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { lookRotation } from '../mission/sequencer';
import type { Role } from '../waves/waves';
import { CONTACT, clearAt, resolve, type BodyKind } from '../world/contact';
import { foeBody } from './bodies';
import { asWalker, foeModel, PODS } from './pods';
import {
	nudged,
	onStreet,
	UNSTICK,
	watchStuck,
	type UnstickTier,
	type UnstickTuning,
	type UnstickWorld
} from './unstick';

/** Every foe kind, by the role that wears it: the Regult, the Glaug, the power armour, the Torrak. */
export const ROLES: readonly Role[] = ['tactical', 'officer', 'boss', 'siege'];

const cache = new Map<number, RoamRules>();
/** City `seed`'s roam rules, as the game builds them: hearing and sight on. */
export function rulesFor(seed: number): RoamRules {
	let rules = cache.get(seed);
	if (!rules) {
		const layout = macrossCity(seed);
		rules = roamRules(roamWorld(layout, cityWorld(layout)), undefined, null, ALERT);
		cache.set(seed, rules);
	}
	return rules;
}

/** A foe of `role` let loose at `at` (its feet there, for a walker), facing +z. */
export function foeAt(role: Role, at: { x: number; z: number }, rules: RoamRules, salt = 0): Lead {
	const pod = asWalker(
		{
			travelled: 0,
			position: { x: at.x, y: 40, z: at.z },
			before: { x: at.x, y: 40, z: at.z },
			orientation: lookRotation({ x: 0, y: 0, z: 1 }),
			moving: true,
			health: createHealth('grunt'),
			role
		},
		PODS
	);
	const w = pod.walker;
	const p = w ? { x: at.x, y: w.stand, z: at.z } : { x: at.x, y: 40, z: at.z };
	const placed: Lead = {
		...pod,
		position: p,
		before: p,
		...(w ? { walker: { ...w, grounded: true, ground: 0 } } : {})
	};
	return startRoam(placed, rules, salt);
}

export const kindOf = (foe: Lead): BodyKind => foeModel(foe.role, PODS);

/**
 * Whether a foe of `role` could be standing at `at` in the game: its body
 * clear of the world there (a foe is never put inside a wall; the contact
 * step cannot settle one that is).
 */
export function fits(role: Role, at: { x: number; z: number }, rules: RoamRules): boolean {
	const foe = foeAt(role, at, rules);
	const stand = foe.walker?.stand ?? 0;
	return clearAt(rules.world.occluders, kindOf(foe), foe.position, foe.position.y - stand);
}

/** What the watchdog needs of city `rules` for `foe`. */
export function worldFor(foe: Lead, rules: RoamRules, quarry: Quarry): UnstickWorld {
	return {
		roam: rules.world,
		world: rules.world.occluders,
		table: CONTACT,
		kind: kindOf(foe),
		stand: foe.walker?.stand ?? 0,
		quarry
	};
}

/** The contact step for one foe, as run.ts `contactStep` meets it with the world. */
export function contact(foe: Lead, rules: RoamRules): Lead {
	const stand = foe.walker?.stand ?? 0;
	const out = resolve(
		[
			{
				kind: kindOf(foe),
				at: foe.position,
				from: foe.before,
				boxes: foeBody(foe, PODS),
				base: foe.position.y - stand,
				grounded: !!foe.walker?.grounded
			}
		],
		rules.world.occluders,
		{ table: CONTACT }
	);
	const { position, walker } = settleFoe(
		foe.position,
		foe.walker,
		out.push[0]!,
		out.floor[0] ?? null
	);
	return { ...foe, position, ...(walker ? { walker } : {}) };
}

/** A step of its own instead of its roam: straight for `goal` at `speed`, as if its mind would not let up. */
export function drive(goal: Vec3, speed: number): (foe: Lead) => Lead {
	return (foe) => {
		const dx = goal.x - foe.position.x;
		const dz = goal.z - foe.position.z;
		const l = Math.hypot(dx, dz) || 1;
		const v = { x: (dx / l) * speed, y: 0, z: (dz / l) * speed };
		const dt = STEP_MS / 1000;
		return {
			...foe,
			before: foe.position,
			position: { x: foe.position.x + v.x * dt, y: foe.position.y, z: foe.position.z + v.z * dt },
			roam: { ...foe.roam!, velocity: v }
		};
	};
}

/** The player, far off where no foe hears or sees them. */
export const FAR: Quarry = { position: { x: 1e5, y: 0, z: 1e5 }, afoot: true, forward: null };

export interface Trace {
	readonly foe: Lead;
	/** Each recovery, and the ms it came at. */
	readonly took: readonly { readonly tier: UnstickTier; readonly atMs: number }[];
	/**
	 * The longest it asked to move (over `UNSTICK.floor`) and stayed within
	 * `STILL` m of one spot, ms: stuck as anyone watching would call it.
	 */
	readonly stuckMs: number;
	/** Every spot it was snapped to, with its kind's clearance there. */
	readonly snaps: readonly Vec3[];
}

/** Stuck to the eye: within this many metres of one spot (dither.checks STUCK, #790). */
export const STILL = 3;

/**
 * Steps `foe` in city `rules` for `seconds` as run.ts does: its watchdog
 * (none with `t` null), its roam (or `step`), a nudge's shove, the contact step.
 */
export function play(
	foe: Lead,
	rules: RoamRules,
	seconds: number,
	{
		t = UNSTICK,
		quarry = FAR,
		step
	}: { t?: UnstickTuning | null; quarry?: Quarry; step?: (foe: Lead) => Lead } = {}
): Trace {
	const steps = Math.round((seconds * 1000) / STEP_MS);
	const took: { tier: UnstickTier; atMs: number }[] = [];
	const snaps: Vec3[] = [];
	let lead = foe;
	let anchor = lead.position;
	let still = 0;
	let stuckMs = 0;
	for (let k = 0; k < steps; k++) {
		// Retired, run.ts steps it no more.
		if (lead.health.left <= 0) break;
		if (t) {
			const watched = watchStuck(lead, worldFor(lead, rules, quarry), t, STEP_MS, k);
			lead = watched.lead;
			if (watched.took) {
				took.push({ tier: watched.took, atMs: k * STEP_MS });
				if (watched.took === 'snap') snaps.push(lead.position);
			}
		}
		lead = step ? step(lead) : stepRoam(lead, rules, quarry, STEP_MS).lead;
		if (t) lead = nudged(lead, t, STEP_MS);
		lead = contact(lead, rules);
		const v = lead.roam!.velocity;
		const asking = lead.walker ? Math.hypot(v.x, v.z) : Math.hypot(v.x, v.y, v.z);
		const p = lead.position;
		if (asking <= UNSTICK.floor || Math.hypot(p.x - anchor.x, p.z - anchor.z) > STILL) {
			anchor = p;
			still = 0;
		} else stuckMs = Math.max(stuckMs, (still += STEP_MS));
	}
	return { foe: lead, took, stuckMs, snaps };
}

/**
 * The longest a foe may stay stuck with the watchdog on (#1104): the window's
 * lag (its smoothed motion falling under `share` of what it asks), each
 * tier's `stuckAfter`, the nudge's shove, and a second's slack.
 */
export const WORST_MS =
	Math.log(1 / UNSTICK.share) * UNSTICK.window * 1000 +
	3 * UNSTICK.stuckAfterMs +
	UNSTICK.nudgeMs +
	1000;

/**
 * The spots in city `rules` that snag (#1104), on the street where a foe
 * would be: tight in each building's corners, against the low things (the
 * kerbs, the medians, the parked cars, the tram's stops), and under the decks
 * (the rail viaduct, the bridges). `every` thins them: one in `every`.
 */
export function snagSpots(rules: RoamRules, every = 1): Vec3[] {
	const w = rules.world;
	const out: Vec3[] = [];
	const add = (x: number, z: number) => {
		if (onStreet(w, x, z, 0)) out.push({ x, y: 0, z });
	};
	const off = 5;
	for (const b of w.buildings) {
		const { x0, x1, z0, z1 } = b.lot;
		for (const [x, z, sx, sz] of [
			[x0, z0, -1, -1],
			[x1, z0, 1, -1],
			[x0, z1, -1, 1],
			[x1, z1, 1, 1]
		] as const) {
			add(x + sx * off, z);
			add(x, z + sz * off);
		}
	}
	for (const r of w.lows?.rects ?? []) {
		add((r.x0 + r.x1) / 2, r.z0 - off);
		add((r.x0 + r.x1) / 2, r.z1 + off);
		add(r.x0 - off, (r.z0 + r.z1) / 2);
		add(r.x1 + off, (r.z0 + r.z1) / 2);
	}
	for (const b of w.decks?.boxes ?? []) add(b.center.x, b.center.z);
	return out.filter((_, k) => k % every === 0);
}
