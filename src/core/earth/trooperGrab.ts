/**
 * A Shock Trooper's grab (#4073): up close it reaches for somebody on foot, lifts
 * them in its left claw, and throws them unless they break free first.
 *
 * By Decision 0021 this is something it can do, and what it knows of when it can:
 * how far its arm reaches, and that a reach takes it a moment. It is told who is
 * there to be taken (`Grasp`), never looks for "the player"; and one who has run
 * out of its reach by the time its claw comes round is missed.
 *
 * The grab is on its own record (`TrooperMind.grab`), the pilot's part of it on
 * theirs (onfoot/tossed). The way out is the Use, pressed again and again: each
 * press is an edge off the input record, whatever device it came from, so one held
 * down is one press. While somebody is held or down no other press does anything,
 * and nothing hurts them but the throw.
 *
 * Taste call (taste:pacing): every number is a guess, not yet seen by David.
 */
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import type { Pilot } from '../onfoot/pilot';
import { TOSSED, type Tossed } from '../onfoot/tossed';
import type { PlayerId } from '../players/id';
import { applyHit, pilotInvincible, type Run, type RunInput, type RunRules } from '../run';
import { scoutUp, type Scout } from './scout';
import type { TrooperMind } from './trooper';

export const GRAB = {
	/** It takes hold of somebody whose middle is this near its own (m), and no more than this above or below its feet. */
	reach: 4.6,
	high: 1.6,
	/** ...no further round from the way it faces than this (radians). */
	arc: 0.6,
	/** Nearer than this (m) it walks in for it, to `stand` from them, for no longer than `closeMs`. */
	lunge: 10,
	stand: 3.4,
	closeMs: 3500,
	/** Its claw comes up this long before it closes (ms): the time there is to run. */
	raiseMs: 550,
	/** Where it holds them, their soles from its feet (m): to its left, ahead, up. */
	hold: { side: 1.1, ahead: 1.75, up: 2.6 },
	/** They have this long to break free (ms): this many presses, and it squeezes back this share of them a second. */
	windowMs: 3000,
	presses: 7,
	drain: 0.18,
	/** The throw: along the ground and up (m/s), and its arm's way through (ms). */
	throw: { along: 11, up: 5, ms: 450 },
	/** Till it tries again (ms): after it had somebody, and after it missed or gave up closing in. */
	restMs: 9000,
	missMs: 3500,
	/** ...and till it fires (ms). */
	gunsMs: 2400,
	/** What the throw takes: 1 of the pilot's 3, as a Scout's claw does (./scout `SCOUT.claw.damage`). */
	damage: 1 / 3,
	/** Nothing hurts them, and nothing takes hold of them, for this long after they are free or up (ms). */
	graceMs: 1500
} as const;

export interface Grab {
	/** `close`: walking in. `raise`: its claw coming up. `hold`: it has them. `throw`: its arm going through. */
	readonly phase: 'close' | 'raise' | 'hold' | 'throw';
	readonly ms: number;
	/** Whom it has. Absent: a player alone. */
	readonly who?: PlayerId;
	/** How near they are to breaking free, 0 to 1. */
	readonly fill: number;
}

/** Somebody there to be taken hold of, as it is told. */
export interface Grasp {
	readonly who?: PlayerId;
	/** Their soles. */
	readonly at: Vec3;
	/** On their feet, and nothing keeps it from taking them. */
	readonly free: boolean;
	/** In something's hands. */
	readonly held: boolean;
}

/** Where `s` holds somebody: their soles. */
export function holdAt(s: Pick<Scout, 'position' | 'heading'>): Vec3 {
	const { side, ahead, up } = GRAB.hold;
	const [sin, cos] = [Math.sin(s.heading), Math.cos(s.heading)];
	const { x, y, z } = s.position;
	return { x: x + sin * ahead - cos * side, y: y + up, z: z + cos * ahead + sin * side };
}

type Holds = Pick<Run, 'scouts' | 'you'>;

/** The one that has hold of `run`'s pilot, or is throwing them; undefined: none. */
export const holderOf = ({ scouts, you }: Holds): Scout | undefined =>
	scouts?.find((s) => {
		const grab = s.trooper?.grab;
		return (grab?.phase === 'hold' || grab?.phase === 'throw') && grab.who === you && scoutUp(s);
	});

/** How near `run`'s pilot is to breaking free, 0 to 1; null: nothing has them. */
export const struggleOf = (run: Holds & Pick<Run, 'foot'>): number | null =>
	run.foot?.tossed?.how === 'held' ? (holderOf(run)?.trooper?.grab?.fill ?? 0) : null;

/** What the Use is to a pilot something has, or threw: the way out, or nothing. Undefined: neither, and it is as ever. */
export function caughtOffer({ foot }: Pick<Run, 'foot'>): 'struggle' | null | undefined {
	if (!foot?.tossed) return undefined;
	return foot.tossed.how === 'held' ? 'struggle' : null;
}

/** `run`'s pilot as an Invid finds them to take hold of; null: not out on their feet at all. */
export function graspOf(run: Run): Grasp | null {
	const { foot, you, death } = run;
	if (!foot || run.drive || run.tramRide || run.lift || death.mia) return null;
	return {
		...(you === undefined ? {} : { who: you }),
		at: foot.position,
		free: !foot.tossed && !pilotInvincible(run),
		held: foot.tossed?.how === 'held'
	};
}

/** `own` with no grab, and none till `restMs` from now. */
export function letGo(own: TrooperMind, restMs: number = GRAB.restMs): TrooperMind {
	if (!own.grab) return own;
	const { grab: _, ...rest } = own;
	void _;
	// Its guns rest a moment too, so nobody is out of its claw and into its burst.
	const fireRestMs = Math.max(own.fireRestMs, own.grab.phase === 'close' ? 0 : GRAB.gunsMs);
	return { ...rest, grabRestMs: restMs, fireRestMs };
}

/** What it goes by to take hold of somebody. */
interface Reaching {
	/** Whether it sees them, on ground of its own, with nothing else to do. */
	readonly ready: boolean;
	/** Whether nothing stands between two points. */
	readonly clear: (from: Vec3, to: Vec3) => boolean;
}

/** Whether they are neither over its reach nor under it. */
const level = (s: Scout, { at }: Grasp) => Math.abs(at.y - s.position.y) <= GRAB.high;

/** Whether they are where its claw comes down, `slack` m further than it would start for. */
function within(s: Scout, grasp: Grasp, slack = 0): boolean {
	const { at } = grasp;
	const [dx, dz] = [at.x - s.position.x, at.z - s.position.z];
	return Math.hypot(dx, dz) <= GRAB.reach + slack && level(s, grasp);
}

const roundTo = (s: Scout, { x, z }: Vec3): number => {
	const a = Math.atan2(x - s.position.x, z - s.position.z) - s.heading;
	return Math.atan2(Math.sin(a), Math.cos(a));
};

/**
 * Its grab a step on, `grasp` being whoever it is after: from walking in (`close`) to the
 * throw. Undefined: none, and `restMs` till the next where one just ended.
 */
export function stepGrab(
	s: Scout,
	grasp: Grasp | null | undefined,
	{ ready, clear }: Reaching,
	dtMs: number
): { readonly grab?: Grab; readonly restMs?: number } {
	const was = s.trooper!.grab;
	const ms = (was?.ms ?? 0) + dtMs;
	const chest = grasp && { ...grasp.at, y: grasp.at.y + 1.1 };
	/** From its own eye to them, and from there up to its claw. */
	const open = () =>
		clear({ ...s.position, y: s.position.y + 3.5 }, chest!) && clear(chest!, holdAt(s));
	switch (was?.phase) {
		case 'throw':
			return ms < GRAB.throw.ms ? { grab: { ...was, ms } } : { restMs: GRAB.restMs };
		case 'hold': {
			// Somebody else's step, or they are gone: it has nobody.
			if (!grasp?.held || grasp.who !== was.who) return { restMs: GRAB.restMs };
			const fill = Math.max(0, was.fill - (GRAB.drain * dtMs) / 1000);
			return {
				grab: { ...was, ms, fill, ...(ms >= GRAB.windowMs ? { phase: 'throw', ms: 0 } : {}) }
			};
		}
		case 'raise':
			if (!ready) return { restMs: GRAB.missMs };
			if (ms < GRAB.raiseMs) return { grab: { ...was, ms } };
			return grasp?.free && within(s, grasp, 0.3) && open()
				? {
						grab: {
							phase: 'hold',
							ms: 0,
							fill: 0,
							...(grasp.who === undefined ? {} : { who: grasp.who })
						}
					}
				: { restMs: GRAB.missMs };
		default: {
			const off = grasp ? Math.hypot(grasp.at.x - s.position.x, grasp.at.z - s.position.z) : 0;
			if (!ready || !grasp?.free || off > GRAB.lunge || !level(s, grasp)) return {};
			if (ms >= GRAB.closeMs) return { restMs: GRAB.missMs };
			if (within(s, grasp) && Math.abs(roundTo(s, grasp.at)) < GRAB.arc && open())
				return { grab: { phase: 'raise', ms: 0, fill: 0 } };
			return { grab: { phase: 'close', ms, fill: 0 } };
		}
	}
}

/** The way out: `s`, holding somebody, with one press of theirs told it. */
function strained(s: Scout): Scout {
	const own = s.trooper!;
	const grab = own.grab!;
	const fill = grab.fill + 1 / GRAB.presses;
	return { ...s, trooper: fill >= 1 - 1e-9 ? letGo(own) : { ...own, grab: { ...grab, fill } } };
}

/** `run` where nothing hurts its pilot for `ms` from now. */
function spared(run: Run, ms: number): Run {
	const { damage = 0, safeUntil = 0 } = run.pilotHurt ?? {};
	return {
		...run,
		pilotHurt: { ...run.pilotHurt, damage, safeUntil: Math.max(safeUntil, run.clock + ms) }
	};
}

/**
 * The pilot's part of the grab this step, before they move: their press told to whatever has
 * them, where it holds them, and which way it throws them. Every press is read and goes no
 * further, so none of the struggle gets on a bike or picks anything up, nor banks up for after.
 * Null: nobody has them, nor had.
 */
export function gripped(
	run: Run,
	input: RunInput
): { readonly run: Run; readonly input: RunInput } | null {
	const { foot } = run;
	const holder = holderOf(run);
	if (!foot || run.drive || run.death.mia || (!holder && !foot.tossed)) return null;
	const pressed = input.exit?.() ?? false;
	const tap = input.exitTap?.() ?? false;
	const held = input.exitHeld?.() ?? false;
	// The last press's release is still to come, and is nothing's (#1564): owed till it does.
	const tapOwed = (pressed || !!run.tapOwed) && !tap && !held;
	let { scouts } = run;
	let tossed: Tossed | undefined = foot.tossed;
	let thrown: Partial<Pilot> = {};
	let safeMs = 0;
	const grab = holder?.trooper?.grab;
	if (holder && grab?.phase === 'hold') {
		const after = pressed ? strained(holder) : holder;
		if (after !== holder) scouts = scouts!.map((s) => (s === holder ? after : s));
		const has = !!after.trooper!.grab;
		const ms = tossed?.how === 'held' ? tossed.ms : 0;
		tossed = has ? { how: 'held', ms, at: holdAt(holder) } : { how: 'dropped', ms: 0 };
		safeMs = has ? 2 * STEP_MS : GRAB.graceMs;
	} else if (tossed?.how === 'held') {
		if (grab) {
			// Away ahead of it, end on: whichever way they faced says which side they land on.
			const { heading } = holder!;
			const back = Math.cos(foot.facing - heading) < 0;
			const { along, up } = GRAB.throw;
			tossed = { how: 'thrown', ms: 0, side: back ? 'back' : 'front' };
			thrown = {
				facing: back ? heading + Math.PI : heading,
				...{ vx: Math.sin(heading) * along, vz: Math.cos(heading) * along, vy: up }
			};
		} else {
			tossed = { how: 'dropped', ms: 0 };
			safeMs = GRAB.graceMs;
		}
	} else safeMs = 2 * STEP_MS;
	const next: { -readonly [K in keyof Run]: Run[K] } = {
		...spared(run, Math.max(safeMs, 2 * STEP_MS)),
		...(scouts ? { scouts } : {}),
		foot: { ...foot, ...thrown, ...(tossed ? { tossed } : {}) },
		tapOwed
	};
	if (!tapOwed) delete next.tapOwed;
	const nothing = (read?: () => boolean) => () => {
		read?.();
		return false;
	};
	return {
		run: next,
		input: {
			...input,
			exit: () => false,
			exitTap: () => false,
			exitHeld: () => false,
			fire: () => false,
			transform: nothing(input.transform),
			hold: nothing(input.hold),
			battloid: nothing(input.battloid),
			missile: nothing(input.missile),
			shoot: nothing(input.shoot),
			drop: nothing(input.drop),
			buy: (item) => {
				input.buy?.(item);
				return false;
			}
		}
	};
}

/**
 * `run` with a throw's harm done, if its pilot came down from one this step: `GRAB.damage`,
 * once, whatever had just hit them, and then nothing till they have been up a moment.
 */
export function landedHarm(run: Run, rules: RunRules): Run {
	const { foot, pilotHurt } = run;
	if (!foot?.tossed?.hurts || run.death.mia) return run;
	const { hurts: _, ...tossed } = foot.tossed;
	void _;
	const open = pilotHurt ? { pilotHurt: { ...pilotHurt, safeUntil: 0 } } : {};
	const { run: hit } = applyHit(
		{ ...run, ...open },
		{
			victim: { kind: 'pilot' },
			damage: GRAB.damage,
			source: holderOf(run)?.position ?? null,
			invid: 'shockTrooper'
		},
		rules
	);
	// The blow is the ground's: it knocks them no further.
	const down = { ...hit, foot: { ...foot, tossed } };
	return hit.death.mia ? down : spared(down, TOSSED.lieMs + TOSSED.riseMs + GRAB.graceMs);
}
