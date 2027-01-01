/**
 * From what happened to what one Invid makes of it (#4052). It is handed a `Cue` and
 * never the `Occurrence` round it, so there is no id, source or cause here to pass on.
 *
 * What it senses with, and what the place lets through, are ./senses' (#4058). The player
 * is no argument here, and neither is anybody else.
 */
import type { Vec3 } from '../../math';
import { CHANNELS, type Channel, type Cue, type Payload, type Sensed } from './evidence';
import { leftAlone, type Acuity, type Place } from './senses';

/** The grid (m) a place is rounded to, by the way it was sensed: finer by eye. */
const GRID = { sight: 4, flash: 4, pulse: 8 } as const;
const SECTORS = 16;

/** `v` on a grid of `step`, never -0, which JSON would not bring back. */
const onGrid = (v: number, step: number) => Math.round(v / step) * step + 0;

/** Why a way it could have come did not reach one. */
export type Refusal =
	/** It has none of that sense, or none now. */
	| 'no such sense'
	/** Right under it, where it minds nothing. */
	| 'too near'
	/** Further than it can sense anything that way. */
	| 'out of range'
	/** Past where the thing itself carries, or as good as nothing by then. */
	| 'too faint'
	| 'not in front'
	/** A wall, the dust or a house. */
	| 'hidden'
	/** Of a nature it makes nothing of, or that it has been told to leave alone. */
	| 'not for it'
	| 'left alone'
	/** Not on the ground. */
	| 'in the air'
	/** Gone the tick it happened: a flash, a sound, a pulse, a shake. */
	| 'over';
/** Told each way that did not reach it, and why: a tool's trace, and nothing the Invid go by. */
export type Refused = (way: Channel, why: Refusal) => void;

/** The ground shakes only with what is on it: no higher over it than this and its own spread (m). */
const OFF = 1;

/** A distance squared against a reach: this much over, no rounding of either makes it within. */
const SLACK = 1 + 1e-9;
const within = (sq: number, reach: number): boolean => sq <= reach * reach * SLACK;

/**
 * Whether any of `cue` could carry as far as one at `from` that has a sense for it. Only if not
 * is there surely nothing. It makes no garbage: in a flood most of what happens is nothing to
 * most of them, and what weighing it all threw away was the most of its cost (#4066).
 */
function carries({ at, channels }: Cue, from: Vec3, senses: Acuity, age: number): boolean {
	const { eyes, pulse, sound, shake } = senses;
	const x = at.x - from.x;
	const z = at.z - from.z;
	const y = at.y - from.y;
	const flat = x * x + z * z;
	const off = flat + (y - senses.up) * (y - senses.up);
	const { sight, flash, pulse: felt, sound: heard, shake: shaken } = channels;
	const sees = !!eyes && within(off, eyes.range);
	if (sees && sight && within(off, sight.reach)) return true;
	if (age > 0) return false;
	if (sees && flash && within(off, flash.reach)) return true;
	if (pulse && felt && within(off, felt.reach * pulse.gain)) return true;
	if (sound && heard && within(off, sound.shots ?? heard.reach)) return true;
	return !!shake && !!shaken && within(flat + y * y, Math.min(shake.range, shaken.reach));
}

/**
 * What one at `from`, facing `heading`, makes of `cue`, `age` ticks after it happened with
 * `left` (0..1) of it still to see; null for nothing. The `place` is asked last, once each
 * way, and only of what is in range and, for its eyes, in front of it. `refused` hears of the
 * ways that came to nothing, and changes nothing.
 */
export function project(
	cue: Cue,
	from: Vec3,
	heading: number,
	acuity: Acuity,
	place: Place,
	age = 0,
	left = 1,
	refused?: Refused
): Sensed | null {
	// A trace asks why, and goes the long way.
	if (!refused && !carries(cue, from, acuity, age)) return null;
	return weighed(cue, from, heading, acuity, place, age, left, refused);
}

function weighed(
	cue: Cue,
	from: Vec3,
	heading: number,
	acuity: Acuity,
	place: Place,
	age: number,
	left: number,
	refused: Refused | undefined
): Sensed | null {
	const { up, eyes, pulse, sound, shake, blind } = acuity;
	const { at, radius, channels } = cue;
	const x = at.x - from.x;
	const z = at.z - from.z;
	const flat = Math.hypot(x, z);
	if (flat < blind) {
		if (refused) for (const c of CHANNELS) if (channels[c]) refused(c, 'too near');
		return null;
	}
	const eye = { x: from.x, y: from.y + up, z: from.z };
	const d = Math.hypot(flat, at.y - eye.y);
	/** Why it cannot see it; null when it can. */
	const unseen = (): Refusal | null => {
		if (!eyes) return 'no such sense';
		if (d > eyes.range) return 'out of range';
		// Its eyes sweep level: how far round, not how far down.
		const turn = flat > 1e-6 ? Math.atan2(x, z) - heading : 0;
		const off = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
		if (d > eyes.near && (off * 180) / Math.PI > eyes.cone) return 'not in front';
		return place.clear(eye, at) ? null : 'hidden';
	};
	let dark: Refusal | null | undefined;
	/** How strong it is that way, or why it is nothing. */
	const strengthOf = (c: Channel, p: Payload): number | Refusal => {
		// Once it is over there is only what is left to look at, and that fades.
		if (age > 0 && c !== 'sight') return 'over';
		const { of } = p;
		const over = (reach: number, gap = d) => p.strength * Math.max(0, 1 - gap / reach) * left;
		switch (c) {
			case 'sight':
			case 'flash': {
				const strength = over(p.reach);
				if (strength <= 0) return 'too faint';
				if (dark === undefined) dark = unseen();
				return dark ?? strength;
			}
			case 'pulse': {
				if (!pulse) return 'no such sense';
				if (of && pulse.not.includes(of)) return 'not for it';
				const raw = of === 'cell' || of === 'plant';
				return raw && leftAlone(at, pulse.leave) ? 'left alone' : over(p.reach * pulse.gain);
			}
			case 'sound':
				if (!sound) return 'no such sense';
				if (sound.shots === null) return over(p.reach);
				return of === 'shot' ? over(sound.shots) : 'not for it';
			case 'shake': {
				if (!shake) return 'no such sense';
				const gap = Math.hypot(flat, at.y - from.y);
				if (gap > shake.range) return 'out of range';
				const strength = over(p.reach, gap);
				if (strength <= 0 || strength < shake.least) return 'too faint';
				return at.y - place.ground(at.x, at.z) > OFF + radius ? 'in the air' : strength;
			}
		}
	};
	const by: Channel[] = [];
	let salience = 0;
	for (const c of CHANNELS) {
		const p = channels[c];
		if (!p) continue;
		const strength = strengthOf(c, p);
		if (typeof strength === 'string' || strength <= 0) {
			refused?.(c, typeof strength === 'string' ? strength : 'too faint');
			continue;
		}
		by.push(c);
		salience = Math.max(salience, strength);
	}
	const [best] = by;
	// To the hundredth: any finer, and it would say just how far off it was.
	salience = Math.round(salience * 100) / 100;
	if (best === undefined) return null;
	if (!salience) {
		if (refused) for (const c of by) refused(c, 'too faint');
		return null;
	}
	const where: Sensed['where'] =
		best === 'sound' || best === 'shake'
			? {
					kind: 'way',
					sector: (Math.round((Math.atan2(x, z) / (2 * Math.PI)) * SECTORS) + SECTORS) % SECTORS
				}
			: {
					kind: 'patch',
					x: onGrid(at.x, GRID[best]),
					z: onGrid(at.z, GRID[best]),
					radius: Math.max(radius, GRID[best])
				};
	return {
		...{ by, where, salience, age },
		...(by.some((c) => cue.echo.includes(c)) ? { echo: true as const } : {})
	};
}
