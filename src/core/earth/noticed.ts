/**
 * How far an Invid is noticing the pilot on foot (#3468, #2904): 0 when none
 * is, rising while one is making up its mind about you, searching, or peeking
 * into a house, up to 1 when spotted. Read on the fixed sim tick in core/run
 * (`RunStep.noticed`) so sound reacts to core's step without inspecting `run`.
 *
 * Covers every live Invid kind on Earth (Scout, Soldier, Shock Trooper,
 * Enforcer, Royal Command Battloid) once it is on its feet: one still coming down
 * out of the sky neither looks nor listens (./skyfall), whatever it knows of a torn
 * Flower of Life (#4218). Changes no rules. Engine-free.
 */
import { isDown } from '../combat/damage';
import {
	INVID_ENFORCER,
	INVID_ROYAL_GREEN,
	INVID_ROYAL_PINK,
	INVID_SCOUT,
	INVID_SOLDIER,
	INVID_TROOPER
} from '../guide/skill';
import { clamp } from '../math';
import { skyOn } from './arrivals';
import { PEEK } from './peek';
import type { Scout } from './scout';

/** How long `s` takes to be sure of what it sees (ms), matching its own eyes. */
function spotMsOf(s: Scout): number {
	if (s.mind?.peek !== undefined) return PEEK.spotMs;
	switch (s.kind) {
		case 'soldier':
			return INVID_SOLDIER.spotMs;
		case 'shockTrooper':
			return INVID_TROOPER.spotMs;
		case 'enforcer':
			return INVID_ENFORCER.spotMs;
		case 'royalCommand':
			return s.royal?.hue === 'green' ? INVID_ROYAL_GREEN.spotMs : INVID_ROYAL_PINK.spotMs;
		default:
			return INVID_SCOUT.spotMs;
	}
}

/**
 * How far you are being noticed, 0..1: the most any live Invid makes of you.
 * - Unaware and catching a glimpse: 0.3 at first sight, climbing toward 0.85 as
 *   `seeMs` nears its spot time, so you feel it noticing you before it has.
 * - Searching (`heard`): 0.6, or 0.75 while a Scout's searching eye peeks into
 *   a house, climbing toward 0.95 if its eyes land on you.
 * - Spotted: 1.
 */
export function noticing(scouts: readonly Scout[] | undefined): number {
	let most = 0;
	for (const s of scouts ?? []) {
		if (isDown(s.health) || skyOn(s)) continue;
		const { state, sees, seeMs = 0 } = s.alert;
		if (state === 'spotted') return 1;
		const progress = sees ? clamp(seeMs / spotMsOf(s), 0, 1) : 0;
		let level = 0;
		if (state === 'heard') {
			const base = s.mind?.peek !== undefined ? 0.75 : 0.6;
			level = sees ? base + (0.95 - base) * progress : base;
		} else if (sees) {
			level = 0.3 + 0.55 * progress;
		}
		if (level > most) most = level;
	}
	return most;
}
