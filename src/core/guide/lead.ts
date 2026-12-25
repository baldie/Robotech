/**
 * The scent into the city (#226): the intruder goes through the torn ceiling
 * a moment ahead of the player and leads them down the boulevard, so the
 * chase from space carries on through the breach without a word on screen.
 *
 * - On the way down it rides the arrival's own route, `LEAD.ahead` metres in
 *   front: the player sees it break through the hole first, then follows it.
 * - Once the stick is the player's it keeps ahead the way the space chase's
 *   intruder does: full pace close in, slower as the gap opens, holding
 *   (waiting) beyond `LEAD.wait`. It never strands the player.
 * - It never calls a player who falls behind or turns away (#316, David: no
 *   call): the marker, the wake and its own sound do all the work.
 *
 * Its route (guide/route) needs the city's layout, which only the city's lazy
 * chunk carries; this module does not, so the space boot can step it.
 *
 * Taste call (taste:pacing): every number in LEAD is a guess, cheap to change.
 * Engine-free, stepped on fixed steps by core/run.ts.
 */
import type { Arrival } from '../arrival/arrival';
import type { ShieldState } from '../collision/shield';
import {
	createHealth,
	DAMAGE,
	hitMany,
	isDown,
	type Health,
	type HitEvent,
	type Tier
} from '../combat/damage';
import type { FlightState } from '../flight/model';
import { add, clamp, decay, length, slerp, sub, type Quat, type Vec3 } from '../math';
import type { Awareness } from './alert';
import type { PlayerId } from '../players/id';
import { pointAt, tangentAt, type Path } from '../mission/path';
import { lookRotation } from '../mission/sequencer';
import type { Roam } from './roam';
import type { Role } from '../waves/waves';
import type { Transfix } from '../cassette/cassette';
import type { Boosters } from '../mind/boosters';
import type { Gaze } from '../foes/lookAround';
import type { Stuck } from '../foes/unstick';
import type { BossMoves } from '../foes/bossMoves';
import type { Curiosity } from '../foes/curiosity';
import type { Hunt } from '../foes/targets';
import type { FootStomp } from '../foes/footStompPose';
import type { Mien } from '../foes/mien';
import type { ExtraLook } from '../foes/pods';
import type { RauPose } from '../foes/rauRig';
import type { Grappled } from '../guardian/grapple';

export const LEAD = {
	/** Metres in front of the player on the way down, along the same route. */
	ahead: 130,
	/** Inside this gap it runs at `top`; the pace falls to nothing at `wait`. */
	near: 180,
	wait: 650,
	/** Metres/second at full pace: a little over the fighter's cruise ceiling (200). */
	top: 210
} as const;

export interface Lead {
	/**
	 * Its stable id in the run (#1540, body/foes `stampFoes`): given once as it
	 * joins the run's foes and never reused, so every saved reference to it (a
	 * round, a missile, a lock, a mark, a talk, a sound) follows it whatever
	 * slot it moves to. Absent: made outside a run, not stamped yet.
	 */
	readonly id?: number;
	/** Arc length along the route. */
	readonly travelled: number;
	readonly position: Vec3;
	/** Where it was a step back, to draw it between steps. */
	readonly before: Vec3;
	/** Rotates craft space (+Z forward) into the world, like FlightState. */
	readonly orientation: Quat;
	/** Whether it moved this step: its thrusters burn full, else low. */
	readonly moving: boolean;
	/**
	 * Its hidden hits-to-kill (#227): the gun pod (#220) wears it down. The
	 * Queadluun-Rau is an ace's power armor, the leader tier. Down, it is gone:
	 * it stops where it fell, and main.ts no longer draws it.
	 */
	readonly health: Health;
	/**
	 * Its shield (#796, core/combat/foeShield): set, carved out of `health`,
	 * the first time it is hit with the foes' shields on. Absent or null: bare.
	 */
	readonly shield?: ShieldState | null;
	/**
	 * Its whole hits-to-kill, set as its shield is carved out of `health`
	 * (#2709, core/combat/foeShield `armFoe`): what it adds to the run's worth.
	 * Absent: never armed, `health.max`.
	 */
	readonly toKill?: number;
	/**
	 * Loose in the city (#411, guide/roam): set once its lead-in is over, and
	 * from then on it roams instead of following its route. Absent or null: on
	 * its route.
	 */
	readonly roam?: Roam | null;
	/**
	 * Breaking in through the ceiling with a wave (#447, core/waves): set from
	 * its arrival until it levels out under the hole, when it starts to roam.
	 * Absent or null: not dropping.
	 */
	readonly drop?: Drop | null;
	/** The last player to hurt it (#2428), whose kill it is if it falls. Absent: nobody yet. */
	readonly hitBy?: PlayerId;
	/** Whom it is after, and what it knows of the others (#3031, core/foes/targets). Absent: a player alone. */
	readonly hunt?: Hunt;
	/** Down and counted toward the run's kills (#1590, core/waves); absent: not yet. */
	readonly tallied?: true;
	/** Its slot's role in a wave (#447, core/waves); absent for the intruder of a run without waves. */
	readonly role?: Role;
	/** The endless boss, a Quadrono ace in blue rather than Miriya (#1831, spec §8.3); render reads it. */
	readonly ace?: true;
	/**
	 * The look it wears over its role's (#2047, core/foes/pods `foeModel`):
	 * the Male Power Armor on a tactical pod's slot. Absent: its role's.
	 */
	readonly look?: ExtraLook;
	/**
	 * Its edge (#1824, core/waves `edgeOf`, guide/skill `sharpen`): how far
	 * past the endless waves' cap its wave came, each level a step sharper
	 * and better armed. Absent or 0: its role's skill as it is.
	 */
	readonly edge?: number;
	/**
	 * The endless boss's swarm bay (#1953, core/waves `bossBarrage`): salvos it
	 * ripples out after one lock (core/foes/bossMoves). Absent: 1.
	 */
	readonly bay?: number;
	/**
	 * Minmei's song has it (#450, core/cassette): held, reeling (the boss),
	 * or woken. Absent or null: it never heard it.
	 */
	readonly transfix?: Transfix | null;
	/**
	 * The boomboxes whose song has caught it (#1969, their indexes in the
	 * cassette's `stereos`): each one's song never holds it again this run.
	 * Absent: none has.
	 */
	readonly caughtBy?: readonly number[];
	/**
	 * A battle pod on its legs in the city (#448, core/foes/pods asWalker):
	 * guide/roam keeps it on the street and makes it jump. Absent or null: it flies.
	 */
	readonly walker?: Walker | null;
	/**
	 * A walker's look around (#805, core/foes/lookAround): its body's turn on
	 * its hips, drawn only. Absent or null: in line with its facing.
	 */
	readonly gaze?: Gaze | null;
	/**
	 * Its stuck watchdog (#1104, core/foes/unstick): how far it gets of what
	 * it asks to move, and the recoveries it took. Absent or null: none yet.
	 */
	readonly stuck?: Stuck | null;
	/**
	 * The boss's own moves (#1395, core/foes/bossMoves): its feet (landing,
	 * walking, taking off) and its one-salvo swarm bay. Absent or null: not a
	 * boss, or it has not roamed yet.
	 */
	readonly boss?: BossMoves | null;
	/**
	 * How it carries itself (#1394, core/foes/mien): its beat before acting,
	 * a talk with another foe, a peek or a prod, its limp, and the pose they
	 * leave. Absent or null: none (body language off).
	 */
	readonly mien?: Mien | null;
	/**
	 * Its stomp on a pilot at its feet (#3017, core/foes/footStomp): the foot
	 * going up, coming down, and where. Absent: none under way.
	 */
	readonly stomp?: FootStomp;
	/** Regult listening tilt (#2116), visual only. */
	readonly curiosity?: Curiosity | null;
	/**
	 * The green Queadluun-Rau's push and pose (#2045, core/foes/rauRig): its
	 * body's attitude and its limbs, following its thrust, drawn only. Absent
	 * or null: another model, or not stepped yet.
	 */
	readonly rau?: RauPose | null;
	/**
	 * A Battloid has hold of it (#2313, core/guardian/grapple): held in its
	 * hands, thrown and flying, or stunned where it landed. Its own mind and
	 * guns rest the while. Absent or null: free.
	 */
	readonly grappled?: Grappled | null;
	/**
	 * What a client is told of its mind (#2431, core/net/view), in place of
	 * `roam`. Only ever on a view's foe, never on one the sim steps: read it
	 * with `tellOf`, which answers for both.
	 */
	readonly tell?: FoeTell | null;
}

/** What shows of a foe's mind: its ? or !, how fast its legs go, and what it is doing. */
export interface FoeTell {
	readonly alert: { readonly state: Awareness; readonly ms: number } | null;
	readonly velocity: Vec3;
	readonly action: string | null;
	/** The player it is after (#3031). Absent: a player alone, or nobody. */
	readonly after?: PlayerId;
}

/** What shows of `foe`'s mind, off the sim's own record or a view's; null while it has none. */
export function tellOf(foe: Lead): FoeTell | null {
	const { roam } = foe;
	if (!roam) return foe.tell ?? null;
	const { alert, velocity, brain } = roam;
	return {
		alert: alert ? { state: alert.state, ms: alert.ms } : null,
		velocity,
		action: brain.action,
		...(foe.hunt?.after ? { after: foe.hunt.after } : {})
	};
}

/** A walker's legs (#448): where it stands, whether it is on them, how far it has walked. */
export interface Walker {
	/** Its body's centre over its soles, metres: `position.y` on the street. */
	readonly stand: number;
	/**
	 * The floor under its soles (#971 S3), metres: what the contact step
	 * (core/world/contact) found under it last step, a terrace, a ramp, the
	 * sidewalk. Absent: the street, at 0.
	 */
	readonly ground?: number;
	/** On its feet; false in a jump or a drop. */
	readonly grounded: boolean;
	/** Metres walked, for its stride: the footfalls and the bob. Walking backwards (#1150) runs it down. */
	readonly stride: number;
	/** It walked backwards this step (#1150, guide/footwork): its legs run in reverse. */
	readonly reverse?: boolean;
	/** Ms to its next jump, counted while it walks. */
	readonly hopMs: number;
	/**
	 * It never jumps (#1836, the Torrak: David, "it walks, not flies"): it
	 * keeps its feet on the street. Absent: it hops as a Regult does.
	 */
	readonly earthbound?: true;
	/** Its ground speed as a share of a walker's (#1836, the Torrak's plod). Absent: 1. */
	readonly pace?: number;
	/**
	 * Its own boosters (#770, core/mind/boosters): the Glaug's longer hop and
	 * its boost-hover. Absent or null: it hops as a Regult does.
	 */
	readonly boosters?: Boosters | null;
	/** Its hover time left, 0-1 (#770). */
	readonly hover?: number;
	/** Hovering on its boosters over something low (#770): legs tucked. */
	readonly hovering?: boolean;
	/**
	 * Off its legs, flying up and over to join the grid from off its line
	 * (guide/roam `climbFirst`, #1475): its wake lays. Set by each roam step.
	 */
	readonly aloft?: boolean;
}

/** A wave's arrival through the way in (#447, core/waves stepDrop): the wall's doors (#594) or the torn ceiling. */
export interface Drop {
	/** Ms it still waits above the ceiling, or behind the wall's doors, before it comes through. */
	readonly delayMs: number;
	/**
	 * Through the wall (#594): where it flies level to first, through the
	 * doors and into the hold, before it heads down for `to`. Absent or null: straight for `to`.
	 */
	readonly via?: Vec3 | null;
	/** Where it levels out under the hole and joins the city's streets. */
	readonly to: Vec3;
	/** Its fall, m/s down (eases off near `to`). */
	readonly speed: number;
	/**
	 * A raid (#834, core/waves/raid): the blasted hole it comes through, an
	 * index into the run's holes. Absent: the doors, or the ceiling's hole.
	 */
	readonly hole?: number;
	/** Its flight in, m/s, in place of the waves' `fall` (#834). Absent: `fall`. */
	readonly pace?: number;
	/**
	 * Its touchdown (#1033, core/waves LANDING): the height its body's centre
	 * stands at on the street under `to`. Set, it does not level out at `to`:
	 * it comes on down onto the street, stands there while the cutscene holds
	 * it, and lifts off when control returns. Absent or null: it levels out
	 * at `to` and roams from there (the doors' waves, `?landing=off`).
	 */
	readonly land?: number | null;
	/** Its landing (#1033): coming down onto the street, standing on it, or lifting off. Absent: still flying in. */
	readonly stage?: 'down' | 'landed' | 'lift';
	/** Ms it has stood on the street (#1033). */
	readonly landedMs?: number;
	/**
	 * A raid's smooth flight in (#1471, core/waves/flight): its way through the
	 * hole and its curve to `to`. Absent or null: the straight legs
	 * (`?raidflight=rigid`, or the doors' waves).
	 */
	readonly flight?: DropFlight | null;
}

/** A foe's smooth flight in (#1471, core/waves/flight stepFlight). */
export interface DropFlight {
	/** Where it set off from, behind the hole; null until it does. */
	readonly from: Vec3 | null;
	/** How far along: 0 to 1 the straight through the hole to `via`, 1 to 2 the curve to `to`. */
	readonly u: number;
	/** Metres flown, and its whole way's length (0 until it sets off). */
	readonly s: number;
	readonly length: number;
	/** Its own: a bow sideways, metres, and its curve's reach out of the hole, a share of the way. */
	readonly bow: number;
	readonly reach: number;
	/** The boss's moment (#1471): ms into it; null until she clears the hole. Absent: no moment. */
	readonly moment?: number | null;
}

/** Its tier in the damage model: an ace's mount (core/combat/damage TIERS). */
export const LEAD_TIER: Tier = 'leader';

function at(path: Path, s: number): { position: Vec3; orientation: Quat } {
	return { position: pointAt(path, s), orientation: lookRotation(tangentAt(path, s)) };
}

/**
 * A foe where the contact step (core/world/contact resolve) put it: moved by
 * its push, and a walker given the floor it found under it, standing on it
 * when on its feet (in the air, it lands on it). The same objects back when
 * nothing changed.
 */
export function settleFoe(
	position: Vec3,
	walker: Walker | null | undefined,
	push: Vec3,
	floor: number | null
): { position: Vec3; walker: Walker | null | undefined } {
	const moved = push.x !== 0 || push.y !== 0 || push.z !== 0;
	let at = moved ? add(position, push) : position;
	let legs = walker;
	if (legs && floor !== null && legs.ground !== floor) {
		legs = { ...legs, ground: floor };
		if (legs.grounded) at = { ...at, y: floor + legs.stand };
	}
	return { position: at, walker: legs };
}

/**
 * The lead at the start of the arrival: `ahead` metres down the route from the
 * player. `tier` is the leader's, unless the waves (#447) make it the first
 * wave's battle pod.
 */
export function createLead(path: Path, arrival: Arrival, tier: Tier = LEAD_TIER): Lead {
	const travelled = Math.min(path.total, arrival.travelled + LEAD.ahead);
	const { position, orientation } = at(path, travelled);
	return {
		travelled,
		position,
		before: position,
		orientation,
		moving: true,
		health: createHealth(tier)
	};
}

/** Whether it is still in the city to follow, and to shoot: not shot down. */
export const leadAlive = (lead: Lead | null): lead is Lead => !!lead && !isDown(lead.health);

/**
 * `hits` rounds of the gun pod (#220), or missiles (#221, with
 * DAMAGE.missile), land on it: each takes `damage` off. The events are the
 * damage model's, in order (hit, smoking, killed), for main.ts to draw and sound.
 */
export function shootLead(
	lead: Lead,
	hits: number,
	damage: number = DAMAGE.round
): { lead: Lead; events: HitEvent[] } {
	const { health, events } = hitMany(lead.health, hits, damage);
	return { lead: health === lead.health ? lead : { ...lead, health }, events };
}

/** 0-1: how fast it runs for a player `gap` metres off. */
export function leadPace(gap: number): number {
	return clamp((LEAD.wait - gap) / (LEAD.wait - LEAD.near), 0, 1);
}

/** Slower than this (m/s) it is holding, not flying. */
const MOVING = 3;

/** How quickly it turns to face where it is going, seconds. */
const TURN_TAU = 0.3;

/**
 * One fixed step. `arrival` is the run's: on the way down the lead rides the
 * route ahead of the player; once the stick is the player's, it paces itself
 * on the gap.
 */
export function stepLead(
	lead: Lead,
	path: Path,
	player: Pick<FlightState, 'position'>,
	arrival: Arrival | null,
	dtMs: number
): Lead {
	// Shot down: it stays where it fell.
	if (isDown(lead.health)) return { ...lead, before: lead.position, moving: false };
	const descending = arrival?.phase === 'descent';
	const gap = length(sub(lead.position, player.position));
	const travelled = descending
		? Math.min(path.total, Math.max(lead.travelled, arrival.travelled + LEAD.ahead))
		: Math.min(path.total, lead.travelled + ((LEAD.top * dtMs) / 1000) * leadPace(gap));
	// Creeping out to the wait distance reads as holding: its thrusters idle.
	const moving = travelled - lead.travelled > (MOVING * dtMs) / 1000;
	const position = pointAt(path, travelled);
	const facing = lookRotation(tangentAt(path, travelled));
	const orientation = slerp(lead.orientation, facing, 1 - decay(dtMs, TURN_TAU));
	return { ...lead, travelled, position, before: lead.position, orientation, moving };
}
