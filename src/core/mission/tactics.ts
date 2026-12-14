/**
 * The intruder as a tactical enemy (#192, phase 0). Off by default: with it on,
 * the chase stops being a pace along a fixed route and becomes a duel. The
 * intruder still runs for the breach — the mission needs it to arrive — but
 * along the way it presses, baits, slips out of the player's sights, breaks
 * off and hugs the hull, chosen by a behaviour tree with a utility scorer
 * inside (core/ai).
 *
 * How it moves: the route stays the spine. The brain picks an action at 10 Hz;
 * every step the action sets where the intruder wants to be, and it slides off
 * its route towards that point at a limited lateral speed, while its pace
 * along the route changes with the action. The offset it may take shrinks to
 * nothing over the last stretch, so it always lines up on the breach and goes
 * in exactly as it does today.
 *
 * Engine-free and deterministic. The sequencer (sequencer.ts) calls it in the
 * chase phase only.
 */
import { add, clamp, dot, length, rotateVector, scale, sub, type Vec3 } from '../math';
import {
	createBrain,
	defaultBrainTuning,
	stepBrain,
	type Brain,
	type BrainTuning
} from '../ai/brain';
import { INTRUDER_BEHAVIOUR } from '../ai/behaviour';
import { act, condition, selector, sequence, utility, type Context, type Node } from '../ai/tree';
import {
	curve,
	scoreActions,
	type Action,
	type Behaviour,
	type Capabilities,
	type Situation
} from '../ai/utility';
import { shipLength } from '../sdf1';
import { NEW_SDF1_LAYOUT, type Sdf1Layout } from './breach';
import type { PlayerPose } from './sequencer';

/**
 * Whether the tactical intruder is on when nothing asks for it: it is how the
 * game plays (#302, David's verdict on #192). `?enemy=off` brings back the old
 * route-running intruder, which the sequencer's tests still fly.
 */
export const ENEMY_AI_DEFAULT = true;

export interface IntruderAi {
	readonly brain: BrainTuning;
	readonly behaviour: Behaviour;
	readonly can: Capabilities;
	/** Pace along the route, as a share of cruise speed, for each action. */
	readonly pace: Readonly<Record<Action, number>>;
	/** How far off its route it may go, metres. */
	readonly maxOffset: number;
	/** Route left to the breach at which it runs for home; its offset is gone by half of it. */
	readonly homeRun: number;
	/** How fast, m/s, and how hard, m/s², it moves off and back onto its route. */
	readonly lateralSpeed: number;
	readonly lateralAccel: number;
	/** 1/s: how eagerly it closes on the point its action wants. */
	readonly gain: number;
	/** Approach: holds this far from the player. */
	readonly standoff: number;
	/** Attack: crosses this far ahead of the player's nose. */
	readonly attackLead: number;
	/** Flank: slips this far out to the player's side. */
	readonly flankWidth: number;
	/** Cover: how close to the hull's box it skims. */
	readonly coverPad: number;
	/** Cover counts as at hand inside this distance of the hull's box. */
	readonly coverRange: number;
	/**
	 * The first hit that does damage ends the duel (#390): it breaks off at once
	 * and runs for the breach. `?wounded=off` turns it off (debug kill switch).
	 */
	readonly woundedBreak: boolean;
	/** A wounded intruder slides back onto its route this many times faster, so it rejoins on its way. */
	readonly woundedLateral: number;
	/** Wounded, it makes for the breach in about this many seconds from wherever it is... */
	readonly dashSeconds: number;
	/** ...but never faster than this share of cruise speed. */
	readonly dashMaxPace: number;
}

/** Taste call (pacing): every number here is a guess, not yet seen by David. */
export const defaultIntruderAi: IntruderAi = {
	brain: defaultBrainTuning,
	behaviour: INTRUDER_BEHAVIOUR,
	// The Queadluun-Rau flies on thrusters (Canon.md); it is not a boss.
	can: { thrusters: true, flying: true, boss: false },
	pace: { attack: 0.35, approach: 0.15, flank: 0.8, retreat: 1.4, cover: 0.6 },
	maxOffset: 900,
	// 700 m (canon) short of the way in's mouth, plus the way in itself (#391):
	// its offset is gone by half of it, before the route enters the bay between
	// the carriers, where an offset could take it into the hull. Plus 118 m: the
	// retired old ship's way in was that much longer (#589, #717), and this kept
	// the longer of the two, so the pacing stays as it was.
	homeRun: shipLength(700 + 118) + NEW_SDF1_LAYOUT.wayInLength,
	lateralSpeed: 170,
	lateralAccel: 160,
	gain: 1.2,
	standoff: 350,
	attackLead: 140,
	flankWidth: 380,
	coverPad: shipLength(25),
	coverRange: 1500,
	// Taste call (pacing, #390): a guess, not yet seen by David. It runs at the
	// retreat pace (1.4x cruise) and rejoins its route 1.6x as fast as it flanks.
	woundedBreak: true,
	woundedLateral: 1.6,
	dashSeconds: 15,
	dashMaxPace: 3
};

/**
 * `?enemy=off` turns it off and `?enemy=utility` on, for debug and capture;
 * otherwise `fallback`. `?wounded=off` (#390) keeps the duel going after a
 * hit, as it was before David asked for the break-off.
 */
export function pickIntruderAi(search: string, fallback = ENEMY_AI_DEFAULT): IntruderAi | null {
	const params = new URLSearchParams(search);
	const value = params.get('enemy')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	const on = value === 'utility' ? true : value === 'off' ? false : fallback;
	if (!on) return null;
	return params.get('wounded')?.trim().toLowerCase() === 'off'
		? { ...defaultIntruderAi, woundedBreak: false }
		: defaultIntruderAi;
}

export interface Tactics {
	readonly brain: Brain;
	/** Where it is relative to its route point. */
	readonly offset: Vec3;
	/** How fast that offset is changing, m/s. */
	readonly velocity: Vec3;
	/** Which side of the player it flanks to and crosses on, fixed when the action starts. */
	readonly side: 1 | -1;
	/**
	 * Set once it is wounded and has been put on its dash for the breach (#390,
	 * sequencer): the pace along that route, as a share of cruise speed.
	 */
	readonly dashPace?: number;
}

/** One intruder, so no stagger; a squad would hand each its own. */
export function createTactics(stagger = 0): Tactics {
	const zero = { x: 0, y: 0, z: 0 };
	return { brain: createBrain(stagger), offset: zero, velocity: zero, side: 1 };
}

const AIM = {
	kind: 'ramp',
	from: Math.cos((30 * Math.PI) / 180),
	to: Math.cos((6 * Math.PI) / 180)
} as const;
const RANGE = { kind: 'ramp', from: 1000, to: 250 } as const;

type Hull = Sdf1Layout['hull'];

/** The nearest point of the hull's box, grown by `pad`, to `p`. */
function nearestOnHull(hull: Hull, p: Vec3, pad: number): Vec3 {
	const { min, max } = hull;
	return {
		x: clamp(p.x, min.x - pad, max.x + pad),
		y: clamp(p.y, min.y - pad, max.y + pad),
		z: clamp(p.z, min.z - pad, max.z + pad)
	};
}

/**
 * What the intruder senses, once per decision. It has no gun and takes no hits
 * yet. `foe` is the player's shield, 0-1 (#227); full when there is none.
 */
export function senseIntruder(
	intruder: Vec3,
	player: PlayerPose,
	ai: IntruderAi,
	foe = 1,
	hull: Hull = NEW_SDF1_LAYOUT.hull
): Situation {
	const toward = sub(intruder, player.position);
	const distance = length(toward);
	const forward = rotateVector(player.orientation, { x: 0, y: 0, z: 1 });
	const aim = distance > 1e-6 ? dot(forward, toward) / distance : 1;
	const toHull = length(sub(nearestOnHull(hull, intruder, 0), intruder));
	return {
		distance,
		threat: curve(AIM, aim) * curve(RANGE, distance),
		health: 1,
		ammo: 1,
		allies: 0,
		cover: curve({ kind: 'ramp', from: ai.coverRange, to: ai.coverPad }, toHull),
		foe,
		can: ai.can
	};
}

/**
 * Outer priorities, in order: wait for a player who has lost it (patrol, with
 * a band so it does not flip at the edge), run for home near the breach
 * (flee), otherwise engage and let the scorer choose. Facts: `wait`, the
 * mission's wait distance; `remaining`, route left to the breach; `homeRun`;
 * `wounded`, 1 once the first damaging hit has landed (#390): it runs for home
 * before anything else, wherever the player is.
 */
export function intruderTree(behaviour: Behaviour = INTRUDER_BEHAVIOUR): Node {
	const fact = (ctx: Context, key: string) => ctx.facts?.[key] ?? Infinity;
	return selector(
		sequence(
			condition((ctx) => ctx.facts?.['wounded'] === 1),
			act('flee', 'retreat')
		),
		sequence(
			condition(
				(ctx) => ctx.situation.distance > fact(ctx, 'wait') * (ctx.mode === 'patrol' ? 0.9 : 1)
			),
			act('patrol', null)
		),
		sequence(
			condition((ctx) => fact(ctx, 'remaining') < fact(ctx, 'homeRun')),
			act('flee', 'retreat')
		),
		utility('engage', (s) => scoreActions(behaviour, s))
	);
}

const TREES = new WeakMap<Behaviour, Node>();
function treeFor(behaviour: Behaviour): Node {
	let tree = TREES.get(behaviour);
	if (!tree) TREES.set(behaviour, (tree = intruderTree(behaviour)));
	return tree;
}

function capped(v: Vec3, max: number): Vec3 {
	const l = length(v);
	return l > max ? scale(v, max / l) : v;
}

export interface TacticsInput {
	/** The intruder's route point where it has got to. */
	readonly route: Vec3;
	/** Where it is now. */
	readonly intruder: Vec3;
	readonly player: PlayerPose;
	/** Route left to the breach, metres. */
	readonly remaining: number;
	/** The mission's wait distance (MissionTuning). */
	readonly wait: number;
	/** The player's shield, 0-1 (#227); full if absent. */
	readonly foe?: number;
	/** The first damaging hit has landed (#390): break off and run for the breach. */
	readonly wounded?: boolean;
	/** The SDF-1's box (#589, mission/breach.ts Sdf1Layout); the standard ship's if absent. */
	readonly hull?: Hull;
}

export interface TacticsStep {
	readonly tactics: Tactics;
	/** Pace along the route this step, as a share of cruise speed. */
	readonly pace: number;
}

/** Where the held action wants the intruder, relative to its route point; null to hold still. */
function wanted(t: Tactics, input: TacticsInput, ai: IntruderAi): Vec3 | null {
	const { player, route, intruder } = input;
	const p = player.position;
	const forward = rotateVector(player.orientation, { x: 0, y: 0, z: 1 });
	const right = rotateVector(player.orientation, { x: 1, y: 0, z: 0 });
	if (t.brain.mode === 'flee') return { x: 0, y: 0, z: 0 };
	if (t.brain.mode !== 'engage') return null;
	switch (t.brain.action) {
		case 'attack':
			return sub(add(add(p, scale(forward, ai.attackLead)), scale(right, t.side * 60)), route);
		case 'approach': {
			const away = sub(intruder, p);
			const l = length(away);
			const dir = l > 1e-6 ? scale(away, 1 / l) : scale(forward, 1);
			return sub(add(p, scale(dir, ai.standoff)), route);
		}
		case 'flank':
			return sub(add(add(p, scale(right, t.side * ai.flankWidth)), scale(forward, 100)), route);
		case 'cover':
			return sub(nearestOnHull(input.hull ?? NEW_SDF1_LAYOUT.hull, intruder, ai.coverPad), route);
		case 'retreat':
			return { x: 0, y: 0, z: 0 };
		default:
			return null;
	}
}

export function stepTactics(
	t: Tactics,
	input: TacticsInput,
	dtMs: number,
	ai: IntruderAi
): TacticsStep {
	const { player, intruder, remaining, wait } = input;
	const wounded = !!input.wounded && ai.woundedBreak;
	const facts = { wait, remaining, homeRun: ai.homeRun, wounded: wounded ? 1 : 0 };
	// A hit is not a matter for the 10 Hz thinking: it decides on this very step.
	const held = wounded && t.brain.mode !== 'flee' ? { ...t.brain, untilTickMs: 0 } : t.brain;
	const brain = stepBrain(
		held,
		dtMs,
		() => senseIntruder(intruder, player, ai, input.foe, input.hull),
		treeFor(ai.behaviour),
		ai.brain,
		facts
	);
	let side = t.side;
	if (brain.action !== t.brain.action) {
		const right = rotateVector(player.orientation, { x: 1, y: 0, z: 0 });
		side = dot(sub(intruder, player.position), right) < 0 ? -1 : 1;
	}
	const next = { ...t, brain, side };
	const dt = dtMs / 1000;
	const lateral = ai.lateralSpeed * (wounded ? ai.woundedLateral : 1);
	const accel = ai.lateralAccel * (wounded ? ai.woundedLateral : 1);
	const half = ai.homeRun / 2;
	const cap = ai.maxOffset * clamp((remaining - half) / half, 0, 1);
	const target = wanted(next, input, ai);
	const desired = target
		? capped(scale(sub(capped(target, cap), t.offset), ai.gain), lateral)
		: { x: 0, y: 0, z: 0 };
	const velocity = capped(add(t.velocity, capped(sub(desired, t.velocity), accel * dt)), lateral);
	const offset = capped(add(t.offset, scale(velocity, dt)), cap);
	// Today's pacing while it waits or runs for home: full speed inside half the
	// wait distance, holding beyond it.
	const gap = length(sub(player.position, intruder));
	const today = clamp((wait - gap) / (wait / 2), 0, 1);
	const pace =
		brain.mode === 'engage' && brain.action
			? ai.pace[brain.action]
			: wounded
				? Math.max(today, ai.pace.retreat, t.dashPace ?? 0)
				: today;
	return { tactics: { ...next, offset, velocity }, pace };
}

/**
 * Keeps a point off the hull: inside the hull's box grown by `pad`, it moves
 * out through the nearest face. Not used once the route itself has gone in.
 */
export function outsideHull(hull: Hull, p: Vec3, pad: number): Vec3 {
	const { min, max } = hull;
	const axes = ['x', 'y', 'z'] as const;
	let best: Vec3 = p;
	let move = Infinity;
	for (const a of axes) {
		if (p[a] <= min[a] - pad || p[a] >= max[a] + pad) return p;
	}
	for (const a of axes) {
		const low = p[a] - (min[a] - pad);
		const high = max[a] + pad - p[a];
		if (low < move) {
			move = low;
			best = { ...p, [a]: min[a] - pad };
		}
		if (high < move) {
			move = high;
			best = { ...p, [a]: max[a] + pad };
		}
	}
	return best;
}
