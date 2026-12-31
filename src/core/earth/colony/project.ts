/**
 * From what happened to what one Invid makes of it (#4052). It is handed a `Cue` and
 * never the `Occurrence` round it, so there is no id, source or cause here to pass on.
 *
 * What it senses with, and what the place lets through, are ./senses' (#4058). The player
 * is no argument here, and neither is anybody else.
 */
import type { Vec3 } from '../../math';
import { CHANNELS, type Channel, type Cue, type Sensed } from './evidence';
import { leftAlone, type Acuity, type Place } from './senses';

/** The grid (m) a place is rounded to, by the way it was sensed: finer by eye. */
const GRID = { sight: 4, flash: 4, pulse: 8 } as const;
const SECTORS = 16;

/** `v` on a grid of `step`, never -0, which JSON would not bring back. */
const onGrid = (v: number, step: number) => Math.round(v / step) * step + 0;

/** The ground shakes only with what is on it: no higher over it than this and its own spread (m). */
const OFF = 1;

/**
 * What one at `from`, facing `heading`, makes of `cue`, `age` ticks after it happened with
 * `left` (0..1) of it still to see; null for nothing. The `place` is asked last, once each
 * way, and only of what is in range and, for its eyes, in front of it.
 */
export function project(
	cue: Cue,
	from: Vec3,
	heading: number,
	{ up, eyes, pulse, sound, shake, blind }: Acuity,
	place: Place,
	age = 0,
	left = 1
): Sensed | null {
	const { at, radius, channels } = cue;
	const x = at.x - from.x;
	const z = at.z - from.z;
	const flat = Math.hypot(x, z);
	if (flat < blind) return null;
	const eye = { x: from.x, y: from.y + up, z: from.z };
	const d = Math.hypot(flat, at.y - eye.y);
	let lit: boolean | undefined;
	const sees = (): boolean => {
		if (!eyes || d > eyes.range) return false;
		// Its eyes sweep level: how far round, not how far down.
		const turn = flat > 1e-6 ? Math.atan2(x, z) - heading : 0;
		const off = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
		if (d > eyes.near && (off * 180) / Math.PI > eyes.cone) return false;
		return place.clear(eye, at);
	};
	const strengthOf = (c: Channel): number => {
		const p = channels[c];
		// Once it is over there is only what is left to look at, and that fades.
		if (!p || (age > 0 && c !== 'sight')) return 0;
		const { of } = p;
		const over = (reach: number, gap = d) => p.strength * Math.max(0, 1 - gap / reach) * left;
		switch (c) {
			case 'sight':
			case 'flash': {
				const strength = over(p.reach);
				return strength > 0 && (lit ??= sees()) ? strength : 0;
			}
			case 'pulse': {
				if (!pulse || (of && pulse.not.includes(of))) return 0;
				const raw = of === 'cell' || of === 'plant';
				return raw && leftAlone(at, pulse.leave) ? 0 : over(p.reach * pulse.gain);
			}
			case 'sound':
				if (!sound) return 0;
				if (sound.shots === null) return over(p.reach);
				return of === 'shot' ? over(sound.shots) : 0;
			case 'shake': {
				const gap = Math.hypot(flat, at.y - from.y);
				if (!shake || gap > shake.range) return 0;
				const strength = over(p.reach, gap);
				if (strength <= 0 || strength < shake.least) return 0;
				return at.y - place.ground(at.x, at.z) > OFF + radius ? 0 : strength;
			}
		}
	};
	const by: Channel[] = [];
	let salience = 0;
	for (const c of CHANNELS) {
		const strength = strengthOf(c);
		if (strength <= 0) continue;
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
