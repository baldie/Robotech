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
 * - When the player is off the scent (facing away from it, or far behind) for
 *   `LEAD.callMs`, it calls: `calls` goes up by one, and main.ts plays a ping
 *   from its side and pulses its marker. A player who follows never hears it.
 *
 * Its route (guide/route) needs the city's layout, which only the city's lazy
 * chunk carries; this module does not, so the space boot can step it.
 *
 * Taste call (taste:pacing): every number in LEAD is a guess, cheap to change.
 * Engine-free, stepped on fixed steps by core/run.ts.
 */
import type { Arrival } from '../arrival/arrival';
import { createHealth, DAMAGE, hitTarget, isDown, type Health, type HitEvent } from '../combat/damage';
import type { FlightState } from '../flight/model';
import { clamp, decay, dot, length, rotateVector, slerp, sub, type Quat, type Vec3 } from '../math';
import { pointAt, tangentAt, type Path } from '../mission/path';
import { lookRotation } from '../mission/sequencer';

export const LEAD = {
	/** Metres in front of the player on the way down, along the same route. */
	ahead: 130,
	/** Inside this gap it runs at `top`; the pace falls to nothing at `wait`. */
	near: 180,
	wait: 650,
	/** Metres/second at full pace: a little over the fighter's cruise ceiling (200). */
	top: 210,
	/** Off the scent: the intruder more than this far off the nose (cosine; 0.5 is 60 degrees)... */
	coneCos: 0.5,
	/** ...or the gap wider than this. */
	lostGap: 520,
	/** Off the scent this long, it calls. Then again after as long, while it lasts. */
	callMs: 4000
} as const;

export interface Lead {
	/** Arc length along the route. */
	readonly travelled: number;
	readonly position: Vec3;
	/** Where it was a step back, to draw it between steps. */
	readonly before: Vec3;
	/** Rotates craft space (+Z forward) into the world, like FlightState. */
	readonly orientation: Quat;
	/** Whether it moved this step: its thrusters burn full, else low. */
	readonly moving: boolean;
	/** Time the player has been off the scent, toward the next call. */
	readonly quietMs: number;
	/** How many times it has called. */
	readonly calls: number;
	/**
	 * Its hidden hits-to-kill (#227): the gun pod (#220) wears it down. The
	 * Queadluun-Rau is an ace's power armor, the leader tier. Down, it is gone:
	 * it stops, stops calling, and main.ts no longer draws it.
	 */
	readonly health: Health;
}

/** Its tier in the damage model: an ace's mount (core/combat/damage TIERS). */
export const LEAD_TIER = 'leader';

function at(path: Path, s: number): { position: Vec3; orientation: Quat } {
	return { position: pointAt(path, s), orientation: lookRotation(tangentAt(path, s)) };
}

/** The lead at the start of the arrival: `ahead` metres down the route from the player. */
export function createLead(path: Path, arrival: Arrival): Lead {
	const travelled = Math.min(path.total, arrival.travelled + LEAD.ahead);
	const { position, orientation } = at(path, travelled);
	return {
		travelled,
		position,
		before: position,
		orientation,
		moving: true,
		quietMs: 0,
		calls: 0,
		health: createHealth(LEAD_TIER)
	};
}

/** Whether it is still in the city to follow, and to shoot: not shot down. */
export const leadAlive = (lead: Lead | null): lead is Lead => !!lead && !isDown(lead.health);

/**
 * `hits` rounds of the gun pod land on it (#220): each takes DAMAGE.round off.
 * The events are the damage model's, in order (hit, smoking, killed), for
 * main.ts to draw and sound.
 */
export function shootLead(lead: Lead, hits: number): { lead: Lead; events: HitEvent[] } {
	let health = lead.health;
	const events: HitEvent[] = [];
	for (let i = 0; i < hits; i++) {
		const hit = hitTarget(health, DAMAGE.round);
		health = hit.health;
		if (hit.event) events.push(hit.event);
	}
	return { lead: health === lead.health ? lead : { ...lead, health }, events };
}

/** 0-1: how fast it runs for a player `gap` metres off. */
export function leadPace(gap: number): number {
	return clamp((LEAD.wait - gap) / (LEAD.wait - LEAD.near), 0, 1);
}

/** Whether the player is on the scent: it is in front of them and not too far. */
export function onScent(player: FlightState, intruder: Vec3): boolean {
	const to = sub(intruder, player.position);
	const gap = length(to);
	if (gap > LEAD.lostGap) return false;
	if (gap < 1e-6) return true;
	const nose = rotateVector(player.orientation, { x: 0, y: 0, z: 1 });
	return dot(nose, to) / gap >= LEAD.coneCos;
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
	player: FlightState,
	arrival: Arrival | null,
	dtMs: number
): Lead {
	// Shot down: it stays where it fell, and says nothing more.
	if (isDown(lead.health)) return { ...lead, before: lead.position, moving: false, quietMs: 0 };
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
	// Only the player's own flying counts: no call on the rails or the handover.
	const listening = arrival?.phase === 'flight' || arrival === null;
	let quietMs = listening && !onScent(player, position) ? lead.quietMs + dtMs : 0;
	let calls = lead.calls;
	if (quietMs >= LEAD.callMs) {
		calls++;
		quietMs = 0;
	}
	return {
		...lead,
		travelled,
		position,
		before: lead.position,
		orientation,
		moving,
		quietMs,
		calls
	};
}

/**
 * The scent into the city (#226): its Experimental switch, or `?scent=on`.
 * It adds the guide to the arrival, which every run has now (#302).
 */
export function pickScent(search: string): boolean {
	return new URLSearchParams(search).get('scent')?.trim().toLowerCase() === 'on';
}

/** Whether it called between two consecutive steps. */
export function leadCalled(before: Lead | null, after: Lead | null): boolean {
	return !!before && !!after && after.calls > before.calls;
}
