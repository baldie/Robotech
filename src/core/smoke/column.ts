/**
 * The evacuation's smoke columns and fires (#336) on the soft smoke system
 * (#402). Each column keeps the path core/city/evacuation lays out for it (its
 * lean, its sway, its swelling puffs, the sheet under the ceiling): the puffs
 * are now born at the fire and climb that path, so the column churns and
 * climbs instead of standing still. Each fire is a few flickering flames.
 *
 * Taste call (colour-lighting): rates, sizes and speeds are a guess, not yet
 * seen by David.
 */
import type { Smoke } from '../city/evacuation';
import {
	addEmitter,
	createSmokeSystem,
	pathTime,
	prewarm,
	steadyRate,
	type Emitter,
	type Knot,
	type SmokePath,
	type SmokeSpec,
	type SmokeSystem
} from './system';

/** Live puffs per column, and per fire; fewer on a phone. */
export const COLUMN_CAP = { desktop: 72, lowPower: 32 } as const;
export const FIRE_CAP = { desktop: 16, lowPower: 8 } as const;

/**
 * How fast a puff climbs: this many of its own radii a second, so a narrow
 * puff at the foot creeps and a wide one at the head sweeps, and the puffs
 * keep the spacing the column was laid out with.
 */
export const CLIMB = 0.6;
/** Seconds a puff takes to spread from the column's head into the sheet. */
export const SPREAD_TIME = 24;
/** A puff's radius at birth, on the fire: small. */
export const BIRTH_RADIUS = 1.6;

export const COLUMN_SMOKE: SmokeSpec = {
	life: [60, 60],
	size: [BIRTH_RADIUS, BIRTH_RADIUS],
	// A puff is a little narrower than the column there, so they overlap softly.
	sizeJitter: [0.95, 1.25],
	rise: 0,
	scatter: 0,
	drag: 1,
	spread: 0.6,
	wind: [0.25, 0.1],
	spin: 0.12,
	alpha: 0.7,
	fadeIn: 0.015,
	fadeOut: 0.82,
	tone: [1, 0],
	flame: false
};

export const FIRE: SmokeSpec = {
	life: [0.45, 0.85],
	size: [1.4, 0.45],
	sizeJitter: [0.75, 1.15],
	rise: 4.2,
	scatter: 0.9,
	drag: 0.35,
	spread: 0.9,
	wind: [0.25, 0.1],
	spin: 1.2,
	alpha: 0.42,
	fadeIn: 0.12,
	fadeOut: 0.45,
	tone: [0, 1],
	flame: true
};

/** A column's path from its fire up through the puffs evacuation.ts laid out. */
export function columnPath(smoke: Smoke): SmokePath {
	const stem = smoke.puffs.filter((p) => p.tier < 2);
	const sheet = smoke.puffs.filter((p) => p.tier === 2);
	const knots: Knot[] = [];
	let t = 0;
	let prev = { x: smoke.fire.x, y: smoke.fire.y, z: smoke.fire.z, r: BIRTH_RADIUS };
	knots.push({ ...prev, tone: 1, t: 0 });
	stem.forEach((p, i) => {
		const r = Math.max(p.rx, BIRTH_RADIUS);
		const d = Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z);
		t += d / (CLIMB * ((r + prev.r) / 2));
		// Darkest at the foot, lightest by the head.
		const tone = 1 - (i + 1) / stem.length;
		knots.push({ x: p.x, y: p.y, z: p.z, r, tone, t });
		prev = { x: p.x, y: p.y, z: p.z, r };
	});
	return {
		knots,
		sheet: sheet.map((p) => ({
			x: p.x,
			y: p.y,
			z: p.z,
			rx: p.rx,
			ry: p.ry,
			tone: p.grey === 0 ? 0 : 0.25
		})),
		spreadTime: SPREAD_TIME,
		stray: 0.3
	};
}

export interface EvacuationSmoke {
	readonly system: SmokeSystem;
	readonly columns: readonly Emitter[];
	readonly fires: readonly Emitter[];
}

/** The pool for every column and fire of an evacuation, already burning at `now`. */
export function evacuationSmoke(
	smokes: readonly Smoke[],
	{ lowPower, now = 0, rnd }: { lowPower: boolean; now?: number; rnd: () => number }
): EvacuationSmoke {
	const columnCap = lowPower ? COLUMN_CAP.lowPower : COLUMN_CAP.desktop;
	const fireCap = lowPower ? FIRE_CAP.lowPower : FIRE_CAP.desktop;
	const system = createSmokeSystem(smokes.length * (columnCap + fireCap), rnd);
	const columns = smokes.map((s) => {
		const path = columnPath(s);
		return addEmitter(system, COLUMN_SMOKE, {
			at: s.fire,
			path,
			cap: columnCap,
			rate: steadyRate(columnCap, pathTime(path))
		});
	});
	const fireLife = (FIRE.life[0] + FIRE.life[1]) / 2;
	const fires = smokes.map((s) =>
		addEmitter(system, FIRE, {
			at: s.fire,
			cap: fireCap,
			rate: steadyRate(fireCap, fireLife, 0.85)
		})
	);
	for (const e of [...columns, ...fires]) prewarm(system, e, now);
	return { system, columns, fires };
}
