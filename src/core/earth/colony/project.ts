/**
 * From what happened to what one Invid makes of it (#4052). It is handed a `Cue` and
 * never the `Occurrence` round it, so there is no id, source or cause here to pass on.
 *
 * `acuityOf` is a stand-in: an ordinary Scout's eyes and its sense of Protoculture, and
 * nobody else senses anything. The senses of each caste are #4058's.
 */
import type { Vec3 } from '../../math';
import { INVID_SCOUT } from '../../guide/skill';
import { eyesNow } from '../neighbors';
import { SCOUT, scoutUp, type Scout } from '../scout';
import { CHANNELS, type Channel, type Cue, type Sensed } from './evidence';

/** What an Invid can sense with now. */
export interface Acuity {
	/** Eyes: how high, how far (m), how far either side (degrees), and all round inside `near` (m). Null: none. */
	readonly eyes: {
		readonly up: number;
		readonly range: number;
		readonly cone: number;
		readonly near: number;
	} | null;
	readonly pulse: boolean;
	readonly sound: boolean;
	readonly shake: boolean;
}

/** The grid (m) a place is rounded to, by the way it was sensed: finer by eye. */
const GRID = { sight: 4, flash: 4, pulse: 8 } as const;
const SECTORS = 16;

/** What `s` senses with; null for one that senses nothing here. */
export function acuityOf(s: Scout): Acuity | null {
	if (s.kind || !scoutUp(s) || s.flight?.sky) return null;
	const { cone, near } = eyesNow(s);
	return {
		eyes: { up: SCOUT.eye, range: INVID_SCOUT.sight.foot, cone, near },
		pulse: true,
		sound: false,
		shake: false
	};
}

/** `v` on a grid of `step`, never -0, which JSON would not bring back. */
const onGrid = (v: number, step: number) => Math.round(v / step) * step + 0;

/**
 * What one at `from`, facing `heading`, makes of `cue`, `age` ticks after it happened with
 * `left` (0..1) of it still to see; null for nothing. `clear` says whether its eyes have a line to a spot: it is asked
 * last, once, and only of what is in range and in front of it.
 */
export function project(
	cue: Cue,
	from: Vec3,
	heading: number,
	{ eyes, ...feels }: Acuity,
	clear: (eye: Vec3, to: Vec3) => boolean,
	age = 0,
	left = 1
): Sensed | null {
	const { at, radius, channels } = cue;
	const x = at.x - from.x;
	const z = at.z - from.z;
	const d = Math.hypot(x, at.y - from.y, z);
	const strengthOf = (c: Channel): number => {
		const p = channels[c];
		// Once it is over there is only what is left to look at, and that fades.
		if (!p || (age > 0 && c !== 'sight')) return 0;
		return p.strength * Math.max(0, 1 - d / p.reach) * left;
	};
	let lit: boolean | undefined;
	const sees = (): boolean => {
		if (!eyes || d > eyes.range) return false;
		const turn = Math.atan2(x, z) - heading;
		const off = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
		if (d > eyes.near && (off * 180) / Math.PI > eyes.cone) return false;
		return clear({ x: from.x, y: from.y + eyes.up, z: from.z }, at);
	};
	const by: Channel[] = [];
	let salience = 0;
	for (const c of CHANNELS) {
		const strength = strengthOf(c);
		if (strength <= 0) continue;
		if (c === 'sight' || c === 'flash' ? !(lit ??= sees()) : !feels[c]) continue;
		by.push(c);
		salience = Math.max(salience, strength);
	}
	const [best] = by;
	// To the hundredth: any finer, and it would say just how far off it was.
	salience = Math.round(salience * 100) / 100;
	if (best === undefined || !salience) return null;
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
