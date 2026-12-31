/**
 * What each kind of Invid senses with (#4058; the design is tools/invid/swarm/colony-v2.md,
 * section 3, and the matrix is written out in tools/invid/swarm/colony.md).
 *
 * It is the game's own senses over again: the same eyes (guide/skill), sight lines, dust,
 * houses' insides and reaches each one's step goes by. Nothing here is new to any of them
 * but a Scout's feet, which are a trial of the tools' (`Trials.scoutShake`).
 */
import { groundTop } from '../../city/ground';
import { sightLine } from '../../guide/alert';
import {
	INVID_ENFORCER,
	INVID_ROYAL_GREEN,
	INVID_ROYAL_PINK,
	INVID_SOLDIER,
	INVID_TROOPER,
	type Senses
} from '../../guide/skill';
import { sub, type Vec3 } from '../../math';
import type { RunRules } from '../../run';
import { overFloor } from '../../world/occlusion';
import { ENFORCER } from '../enforcer';
import { seesFrom } from '../indoors';
import { eyesNow } from '../neighbors';
import { peekLit } from '../peek';
import { HUES, ROYAL } from '../royal';
import { LEFT_ALONE, peekLight, SCOUT, scoutEdgeEyes, scoutUp, type Scout } from '../scout';
import { SOLDIER } from '../soldier';
import { TROOPER } from '../trooper';
import type { Nature } from './evidence';

/** What a tool can try them with, each on its own. None of it: as the game has them. */
export interface Trials {
	/** A Scout on its feet feels the ground shake hard close by. */
	readonly scoutShake?: boolean;
}

/** What an Invid can sense with now. Null: it has none of that sense. */
export interface Acuity {
	/** Its eye over its feet (m): it sees, hears and feels Protoculture from there, and the ground from its feet. */
	readonly up: number;
	/** How far (m), how far either side (degrees), and all round inside `near` (m). */
	readonly eyes: { readonly range: number; readonly cone: number; readonly near: number } | null;
	readonly pulse: {
		/** As far off as this many times what it reaches. */
		readonly gain: number;
		/** What it makes nothing of. */
		readonly not: readonly Nature[];
		/** What is raw within `LEFT_ALONE` of these it was told to leave alone. */
		readonly leave: readonly Vec3[];
	} | null;
	/** `shots`: it hears a gun go off this far away (m) whatever the gun, and nothing else at all. Null: all there is, as far as it carries. */
	readonly sound: { readonly shots: number | null } | null;
	/** Within `range` (m), and no fainter than `least` where it stands. */
	readonly shake: { readonly range: number; readonly least: number } | null;
	/** It makes nothing of what is nearer than this on plan (m). */
	readonly blind: number;
}

/** A Scout's feet, in the trial: only what is hard and close. Guesses, for development scenes to tune. */
export const SCOUT_SHAKE = { range: 25, least: 0.5 } as const;

const DEAF = { pulse: null, sound: null, shake: null, blind: 0 } as const;
const eyesOf = ({ sight, cone, near }: Senses): Acuity['eyes'] => ({
	...{ range: sight.foot, cone, near }
});
const feels = (not: readonly Nature[], leave: readonly Vec3[] = [], gain = 1): Acuity['pulse'] => ({
	...{ gain, not, leave }
});

/** By kind. Each is handed one that is up, and not on its way down out of the sky. */
const CASTES = {
	scout(s: Scout, { scoutShake }: Trials): Acuity {
		const { sight, cone, near } = scoutEdgeEyes(s.edge);
		// Bent over a plant, or with its searching eye out, it has only what is in front of it.
		const bent = s.mind.tends || s.mind.peek !== undefined ? eyesNow(s) : { cone, near };
		const stands = !s.flight && s.roof === undefined;
		return {
			...DEAF,
			up: SCOUT.eye,
			eyes: { range: sight.foot, cone: bent.cone, near: bent.near },
			pulse: feels([], s.told?.leave),
			shake: scoutShake && stands ? SCOUT_SHAKE : null
		};
	},
	soldier: (s: Scout): Acuity => ({
		...DEAF,
		up: SOLDIER.eye - 0.3 * (s.soldier?.duck ?? 0),
		eyes: eyesOf(INVID_SOLDIER),
		sound: { shots: null }
	}),
	shockTrooper(s: Scout): Acuity | null {
		const { phase, sunk } = s.trooper ?? { phase: 'up', sunk: 0 };
		// Under the ground it has the ground, and nothing else.
		if (phase === 'under' || phase === 'swell')
			return { ...DEAF, up: 0, eyes: null, shake: { range: Infinity, least: 0 } };
		// Digging in, it is past caring; climbing out, it sees once its eye is clear of the ground.
		if (phase === 'dig' || (phase === 'climb' && sunk >= TROOPER.eye)) return null;
		return {
			...DEAF,
			up: TROOPER.eye - (phase === 'climb' ? sunk : 0),
			eyes: eyesOf(INVID_TROOPER),
			pulse: phase === 'up' ? feels(['plant'], s.told?.leave) : null
		};
	},
	enforcer: (s: Scout): Acuity => ({
		...DEAF,
		up: ENFORCER.eye,
		eyes: eyesOf(INVID_ENFORCER),
		pulse: feels(['plant'], s.told?.leave),
		// What is right under it is none of its business.
		blind: ENFORCER.chin.near
	}),
	royalCommand(s: Scout): Acuity {
		const { hue, wise } = s.royal ?? { hue: 'pink' as const, wise: false };
		return {
			...DEAF,
			up: ROYAL.eye,
			eyes: eyesOf(hue === 'green' ? INVID_ROYAL_GREEN : INVID_ROYAL_PINK),
			// An engine, and what is raw till it has been fooled by it. A gun it hears instead.
			pulse: feels(wise ? ['shot', 'cell', 'plant'] : ['shot'], [], HUES[hue].feels),
			sound: { shots: HUES[hue].hears }
		};
	}
} as const satisfies Record<string, (s: Scout, trials: Trials) => Acuity | null>;

/** What `s` senses with; null for one that senses nothing now. */
export function acuityOf(s: Scout, trials: Trials = {}): Acuity | null {
	// Down; on its way down out of the sky (#3431).
	if (!scoutUp(s) || s.flight?.sky) return null;
	const buried = s.trooper && (s.trooper.phase === 'under' || s.trooper.phase === 'swell');
	// Off its feet (#3585), it takes in nothing till it is up again.
	if (s.knocked && !buried) return null;
	return CASTES[s.kind ?? 'scout'](s, trials);
}

/** What the place itself lets through, for one Invid. */
export interface Place {
	/** Whether its eye has a line to a spot. */
	readonly clear: (eye: Vec3, to: Vec3) => boolean;
	/** The ground's height (m). */
	readonly ground: (x: number, z: number) => number;
}

/** How far out from what it is on a spot is looked at (m): a mark on a wall is on the wall, not in it. */
const PROUD = 0.1;

/**
 * The place as `s` has it. Its eyes go in at a window and out of one as they do after the
 * player (guide/alert `sightLine`), and it sees as it does in a house (./indoors) or peeking
 * into one (./peek).
 */
export function mediumOf(s: Scout, rules: RunRules): Place {
	const { world } = rules.scouts!;
	const { sight, layout, indoors } = world;
	const hides = rules.storm?.stormHides;
	const search = s.soldier?.search;
	const inside =
		search && search.phase !== 'to' && indoors?.at(s.position) === search.house
			? indoors.house(search.house, search.wrecked)
			: null;
	const light = s.kind ? null : peekLight(s, world);
	// Hunting where it could peek, it looks in at no window without its light.
	const openOnly = !s.kind && !!world.peek && s.alert.state === 'heard';
	const clear = (eye: Vec3, at: Vec3): boolean => {
		if (hides?.(eye, at)) return false;
		if (light && peekLit(light, at)) return true;
		const to = proud(eye, overFloor(sight.occluders, at));
		if (inside) return seesFrom(inside, sight, eye, to);
		const line = sightLine(sight, eye, to);
		return line === 'clear' || (line !== 'blocked' && !light && !openOnly);
	};
	return { clear, ground: (x, z) => groundTop(layout, x, z) };
}

/** `to`, `PROUD` nearer `eye`. */
function proud(eye: Vec3, to: Vec3): Vec3 {
	const back = sub(eye, to);
	const far = Math.hypot(back.x, back.y, back.z);
	if (far <= PROUD) return to;
	const k = PROUD / far;
	return { x: to.x + back.x * k, y: to.y + back.y * k, z: to.z + back.z * k };
}

/** Whether what is raw at `at` is one it was told to leave alone. */
export const leftAlone = (at: Vec3, leave: readonly Vec3[]): boolean =>
	leave.some((l) => Math.hypot(l.x - at.x, l.z - at.z) < LEFT_ALONE);
