/**
 * Foes that notice they are stuck on the city and get themselves out (#1104).
 *
 * David, 2026-12-12: "we need some way for the enemy to detect that it is
 * stuck on geometry for more than X seconds ... and take appropriate action,
 * like snapping to the nearest safe space." The pattern 3D games use (Unreal's
 * and Unity's agent watchdogs, Detour's crowd agents):
 *
 * - **Detect by progress, not by frames.** Each step compares what the foe
 *   asked to move (its roam velocity) with what it really moved once the
 *   contact step (core/world/contact) pushed it out of the world, both
 *   smoothed over about a second. Asking to move and getting under a quarter
 *   of it for `stuckAfter` is stuck. A foe standing to shoot, stalking, or
 *   turning on the spot asks for nothing, so it is never stuck. A backstop
 *   catches the jitter that covers ground but goes nowhere: no metres gained
 *   on the intersection it makes for in `goalMs`.
 * - **Recover in escalating tiers**, the clock reset after each: re-plan
 *   (turn back for the last intersection, its tactics' post dropped), nudge
 *   (a short shove off the blocker and sideways, a walker's hop), then snap to
 *   the nearest open street spot its body fits, out of the player's sight
 *   where one is near. With nowhere within `reach` (it should never happen)
 *   it is retired quietly so a wave can never stall.
 *
 * Every city foe steps through run.ts `stepFoe`, so every kind gets it:
 * walkers judged on plan, fliers in 3D. `?unstick=off` is the kill switch.
 *
 * Engine-free.
 */
import { decay, type Vec3 } from '../math';
import type { Lead } from '../guide/lead';
import { inLine, nearestNode, type Quarry, type RoamWorld } from '../guide/roam';
import { clearAt, floorUnder, type BodyKind, type ContactTable } from '../world/contact';
import type { Occluders } from '../world/occlusion';

/** The thresholds (#1104): a guess, logged in Taste.md (pacing). */
export const UNSTICK = {
	/** The window both motions are smoothed over, seconds (an exponential's tau). */
	window: 1,
	/** It asks to move only above this, m/s: `stepRoam` counts a foe under 3 m/s as standing. */
	floor: 3,
	/** Stuck while it makes under this share of what it asks. */
	share: 0.25,
	/** ...for this long, ms. */
	stuckAfterMs: 1500,
	/** The backstop: no `goalGain` metres won on its intersection in this long, ms. */
	goalMs: 4000,
	goalGain: 2,
	/** Free this long since its last recovery, ms, it starts again from the first tier. */
	calmMs: 6000,
	/** The nudge: this long, ms, at this speed, m/s. */
	nudgeMs: 400,
	nudgeSpeed: 12,
	/** The snap's search: rings this far apart, out to `reach`, m. */
	ring: 5,
	reach: 60,
	/** ...never nearer the player than this, m; a hidden spot up to `hideSlack` m further wins. */
	clearOfQuarry: 40,
	hideSlack: 15,
	/** A walker's spot is street or plaza level: its floor no higher than this, m. */
	streetLevel: 1.5
} as const;

export type UnstickTuning = { readonly [K in keyof typeof UNSTICK]: number };

/** The recoveries, in the order they escalate. */
export const TIERS = ['replan', 'nudge', 'snap', 'retire'] as const;
export type UnstickTier = (typeof TIERS)[number];

/** Its watchdog's state, on the foe. */
export interface Stuck {
	/** What it asked to move, smoothed, m/s. */
	readonly asked: number;
	/**
	 * What it moved, smoothed, m/s: a speed, not a velocity, so a foe that
	 * strafes on the spot (covering ground, getting nowhere) makes all it asks.
	 * Ground covered going nowhere is the backstop's.
	 */
	readonly made: number;
	/** How long it has made too little of what it asked, ms. */
	readonly ms: number;
	/** The intersection it is judged against (`i * 4096 + j`), its best distance to it (null: none yet), and ms since it bettered it. */
	readonly goal: number;
	readonly best: number | null;
	readonly goalMs: number;
	/** The next recovery's tier, 0 the re-plan. */
	readonly tier: number;
	/** Ms since its last recovery; null before any (#1979: JSON-safe). */
	readonly sinceMs: number | null;
	/** A nudge under way: which way, and ms left. */
	readonly nudge: { readonly dir: Vec3; readonly leftMs: number } | null;
	/** Its recoveries so far, by tier (`TIERS` order): what a playtest reads to find bad geometry. */
	readonly counts: readonly number[];
}

export function createStuck(): Stuck {
	return {
		asked: 0,
		made: 0,
		ms: 0,
		goal: -1,
		best: null,
		goalMs: 0,
		tier: 0,
		sinceMs: null,
		nudge: null,
		counts: [0, 0, 0, 0]
	};
}

/** `?unstick=off` (#1104): the kill switch. On by default. */
export function pickUnstick(search: string): UnstickTuning | null {
	const raw = new URLSearchParams(search).get('unstick')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return raw === 'off' || raw === '0' || raw === 'false' ? null : UNSTICK;
}

/** What a recovery needs of the world. */
export interface UnstickWorld {
	/** The city's street grid. */
	readonly roam: RoamWorld;
	/** The boxes the contact step pushes bodies out of. */
	readonly world: Occluders;
	readonly table?: ContactTable;
	/** Its body kind (core/world/contact). */
	readonly kind: BodyKind;
	/** A walker's centre over its soles, m; 0 for a flier. */
	readonly stand: number;
	/** The player, to keep clear of and out of sight of. */
	readonly quarry: Quarry;
}

/** What one watch did: the foe to step on, and the recovery it took, if any. */
export interface Watched {
	readonly lead: Lead;
	readonly took: UnstickTier | null;
}

const ZERO: Vec3 = { x: 0, y: 0, z: 0 };
const nodeKey = (i: number, j: number) => i * 4096 + j;

/**
 * Before its step: judge the last one (where the contact step left it, from
 * `before`, against the velocity it asked for), and recover if it is stuck.
 * `foe` is roaming and alive.
 */
export function watchStuck(
	foe: Lead,
	w: UnstickWorld,
	t: UnstickTuning,
	dtMs: number,
	salt = 0
): Watched {
	const roam = foe.roam!;
	const was = foe.stuck ?? createStuck();
	const flier = !foe.walker;
	const dt = dtMs / 1000;
	const v = roam.velocity;
	// Walkers on plan (a hop is not progress); fliers in 3D.
	const asking = flier ? Math.hypot(v.x, v.y, v.z) : Math.hypot(v.x, v.z);
	const p = foe.position;
	const b = foe.before;
	const moved = Math.hypot(p.x - b.x, flier ? p.y - b.y : 0, p.z - b.z) / dt;
	const k = 1 - decay(dtMs, t.window);
	const asked = was.asked + (asking - was.asked) * k;
	const made = was.made + (moved - was.made) * k;
	const wants = asked > t.floor && asking > t.floor;
	const short = wants && made < t.share * asked;
	// The backstop: metres won on the intersection it makes for, counted
	// while it asks to go that way (a strafe or a turn away is not trying).
	const gx = w.roam.xs[roam.node.i]!;
	const gz = w.roam.zs[roam.node.j]!;
	const dist = Math.hypot(p.x - gx, p.z - gz);
	const flatV = Math.hypot(v.x, v.z);
	const toward =
		wants && flatV > t.floor && (v.x * (gx - p.x) + v.z * (gz - p.z)) / (flatV * dist || 1) > 0.5;
	const goal = nodeKey(roam.node.i, roam.node.j);
	let best = was.best;
	let goalMs = was.goalMs;
	if (goal !== was.goal || dist < (best ?? Infinity) - t.goalGain) {
		best = goal !== was.goal ? dist : Math.min(best ?? Infinity, dist);
		goalMs = 0;
	} else if (toward) goalMs += dtMs;
	const sinceMs = was.sinceMs === null ? null : was.sinceMs + dtMs;
	const nudge =
		was.nudge && was.nudge.leftMs > dtMs ? { ...was.nudge, leftMs: was.nudge.leftMs - dtMs } : null;
	// Mid-nudge it is being moved for: no judging till it is over.
	const ms = nudge ? 0 : short ? was.ms + dtMs : 0;
	const tier = sinceMs === null || sinceMs >= t.calmMs ? 0 : was.tier;
	const next: Stuck = {
		...was,
		asked,
		made,
		ms,
		goal,
		best,
		goalMs: nudge ? 0 : goalMs,
		tier,
		sinceMs,
		nudge
	};
	if (ms < t.stuckAfterMs && next.goalMs < t.goalMs)
		return { lead: { ...foe, stuck: next }, took: null };
	return recover(foe, next, w, t, dtMs, salt);
}

/** The recovery its tier calls for, its clock reset. */
function recover(
	foe: Lead,
	s: Stuck,
	w: UnstickWorld,
	t: UnstickTuning,
	dtMs: number,
	salt: number
): Watched {
	const kind: UnstickTier = TIERS[Math.min(s.tier, 2)]!;
	const reset = (tier: number, took: UnstickTier, extra: Partial<Stuck> = {}): Stuck => ({
		...s,
		ms: 0,
		goalMs: 0,
		best: null,
		made: 0,
		asked: 0,
		tier,
		sinceMs: 0,
		counts: s.counts.map((c, k) => (k === TIERS.indexOf(took) ? c + 1 : c)),
		...extra
	});
	const roam = foe.roam!;
	if (kind === 'replan') {
		// Back for the intersection it came from, which it reached; its post or order dropped.
		const turn = roam.joined && (roam.node.i !== roam.from.i || roam.node.j !== roam.from.j);
		const node = turn ? roam.from : nearestNode(w.roam, foe.position);
		const from = turn ? roam.node : node;
		const tactic = roam.tactic && {
			...roam.tactic,
			post: null,
			door: null,
			postMs: 0,
			order: null,
			orderMs: 0,
			hunch: null
		};
		return {
			lead: {
				...foe,
				roam: { ...roam, node, from, joined: true, ...(tactic ? { tactic } : {}) },
				stuck: reset(1, 'replan')
			},
			took: 'replan'
		};
	}
	if (kind === 'nudge') {
		const dir = nudgeDir(foe, dtMs, salt);
		const walker = foe.walker && foe.walker.grounded ? { ...foe.walker, hopMs: 0 } : foe.walker;
		return {
			lead: {
				...foe,
				...(walker ? { walker } : {}),
				stuck: reset(2, 'nudge', { nudge: { dir, leftMs: t.nudgeMs } })
			},
			took: 'nudge'
		};
	}
	const spot = safeSpot(foe, w, t);
	if (!spot) {
		// Nowhere within reach (it should never happen): out of the fight, quietly.
		return {
			lead: { ...foe, health: { ...foe.health, left: 0 }, stuck: reset(0, 'retire') },
			took: 'retire'
		};
	}
	const node = nearestNode(w.roam, spot.at);
	return {
		lead: {
			...foe,
			position: spot.at,
			before: spot.at,
			moving: false,
			roam: { ...roam, velocity: ZERO, node, from: node, joined: true },
			...(foe.walker
				? { walker: { ...foe.walker, grounded: true, ground: spot.floor, hovering: false } }
				: {}),
			stuck: reset(0, 'snap')
		},
		took: 'snap'
	};
}

/**
 * Its nudge's way, on plan: off what blocked it (what the contact step took
 * back of last step's move) and to the side of its way, so it slides round
 * the corner rather than back into it. Head-on into nothing it can read, the
 * side alone, left or right by `salt`.
 */
export function nudgeDir(foe: Lead, dtMs: number, salt = 0): Vec3 {
	const v = foe.roam?.velocity ?? ZERO;
	const dt = dtMs / 1000;
	const speed = Math.hypot(v.x, v.z);
	const fx = speed > 1e-6 ? v.x / speed : 1;
	const fz = speed > 1e-6 ? v.z / speed : 0;
	// What it moved less what it asked: the push back, on plan.
	const nx = foe.position.x - foe.before.x - v.x * dt;
	const nz = foe.position.z - foe.before.z - v.z * dt;
	const back = Math.hypot(nx, nz);
	// Its side: toward the push's sideways part, else by salt.
	const lateral = -nx * fz + nz * fx;
	const sign =
		back > 1e-4 && Math.abs(lateral) > 0.1 * back ? Math.sign(lateral) : salt % 2 === 0 ? 1 : -1;
	let dx = -fz * sign;
	let dz = fx * sign;
	if (back > 1e-4) {
		dx += nx / back;
		dz += nz / back;
	} else {
		// Nothing to read: a little back, mostly sideways.
		dx -= fx * 0.5;
		dz -= fz * 0.5;
	}
	const l = Math.hypot(dx, dz) || 1;
	return { x: dx / l, y: 0, z: dz / l };
}

/** After its step: a nudge under way shoves it on. The contact step then keeps it out of the world. */
export function nudged(foe: Lead, t: UnstickTuning, dtMs: number): Lead {
	const n = foe.stuck?.nudge;
	if (!n) return foe;
	const by = (t.nudgeSpeed * dtMs) / 1000;
	return {
		...foe,
		position: {
			x: foe.position.x + n.dir.x * by,
			y: foe.position.y,
			z: foe.position.z + n.dir.z * by
		}
	};
}

/** Whether (x, z) is on a street of the grid, `margin` m in from its kerbs. */
export function onStreet(w: RoamWorld, x: number, z: number, margin: number): boolean {
	for (let i = 0; i < w.xs.length; i++)
		if (Math.abs(x - w.xs[i]!) <= w.xw[i]! / 2 - margin) return true;
	for (let j = 0; j < w.zs.length; j++)
		if (Math.abs(z - w.zs[j]!) <= w.zw[j]! / 2 - margin) return true;
	return false;
}

/** A spot its body fits: where its position goes, and the floor under a walker's soles. */
export interface SafeSpot {
	readonly at: Vec3;
	readonly floor: number;
}

/**
 * The nearest open spot to `foe` its body fits (#1104), searched outward in
 * rings: on a street of the grid (never in a lot, never on a roof or a deck),
 * a walker's soles at street level, clear of every wall the contact step
 * would push it out of, inside the world's bounds, and never within
 * `clearOfQuarry` of the player. Of the spots in the first ring that has one,
 * and up to `hideSlack` m further, the nearest out of the player's sight
 * wins; with none hidden, the nearest. Null with none within `reach`.
 */
export function safeSpot(foe: Lead, w: UnstickWorld, t: UnstickTuning): SafeSpot | null {
	const p = foe.position;
	const q = w.quarry.position;
	let first = -1;
	let nearest: SafeSpot | null = null;
	for (let r = 0; r <= t.reach + 1e-6; r += t.ring) {
		if (first >= 0 && r > first + t.hideSlack) break;
		const n = r === 0 ? 1 : Math.max(8, Math.ceil((2 * Math.PI * r) / t.ring));
		for (let a = 0; a < n; a++) {
			const ang = (a / n) * 2 * Math.PI;
			const x = p.x + r * Math.sin(ang);
			const z = p.z + r * Math.cos(ang);
			const spot = spotAt(x, z, p.y, w, t);
			if (!spot) continue;
			if (Math.hypot(x - q.x, z - q.z) < t.clearOfQuarry) continue;
			if (first < 0) first = r;
			nearest ??= spot;
			if (!inLine(w.roam, spot.at, w.quarry)) return spot;
		}
	}
	return nearest;
}

/** A spot at (x, z) its body fits, or null. `y` is a flier's height to keep. */
export function spotAt(
	x: number,
	z: number,
	y: number,
	w: UnstickWorld,
	t: UnstickTuning
): SafeSpot | null {
	if (!onStreet(w.roam, x, z, 0)) return null;
	const flier = w.stand === 0;
	const floor = flier ? 0 : floorUnder(w.world, x, z, 0);
	if (!flier && Math.abs(floor) > t.streetLevel) return null;
	const at = { x, y: flier ? y : floor + w.stand, z };
	const base = flier ? at.y : floor;
	return clearAt(w.world, w.kind, at, base, w.table) ? { at, floor } : null;
}
