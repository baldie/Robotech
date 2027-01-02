/**
 * How an Invid Enforcer (#3426, ./enforcer) is built, as what it walks into and what hits
 * it have it: its legs, its forearms and the great shell over them, where the model has
 * them (render/city/enforcerModel). Its shell shrugs a shot off. Two places do not: its
 * eye, and the back between its engines (Canon.md), where a hand weapon gets through.
 *
 * On its own, since ./scout asks it and it asks nothing. Taste call (taste:pacing): what
 * a hit is worth is a guess, not yet seen by David.
 */
import { box, type Box } from '../collision/proxy';
import type { Vec3 } from '../math';
import type { Scout } from './scout';

/** Canon's 9.7 m, 8.83 wide with its guns, and 6.41 deep. */
export const ENFORCER_SIZE = { x: 8.83, y: 9.7, z: 6.41 } as const;

/**
 * How it goes down (#4167): over onto its face, as render/city/enforcerMoves `down` has it.
 * Its body meets the ground `hitMs` after it dies, its middle `ahead` of where its feet are
 * (m). Shot out of the air it goes over this many times as fast, to come down on its face.
 */
export const ENFORCER_FALL = { hitMs: 2288, ahead: 5, air: 2.5 } as const;

/** What is under it as it lands (#4461, ./enforcerCrush). Taste call (taste:pacing): every number is a guess, not yet seen by David. */
export const CRUSH = {
	/** How it lies, from its feet on: this long, and this far to each side, its legs first and then its shell (m). */
	long: 10,
	legs: { to: 5.8, half: 3 },
	shell: 4.4,
	/** Somebody's soles this far under the ground it lies on, or over it, are under it (m): a jump is no way out, a roof is. */
	under: 1.5,
	over: 3,
	/** How far from their middle a player, and an Invid, is touched (m). */
	wide: { pilot: 0.3, invid: 1.2 },
	/** What it takes off a player's health, and off an Invid too big to die of it, as a share of all it has. */
	pilot: 0.6,
	big: 0.6,
	/** A player is thrown out from under it, this far clear (m). */
	clear: 0.6,
	/** Nothing else hurts a player for this long after one lands on them (ms): two together never kill one who was whole (#4514). */
	safeMs: 1500
} as const;

/** Where its body came down, as it stood: its feet, and the way it fell. Plain data. */
export type Fell = Pick<Scout, 'position' | 'heading'>;

/** Whether somebody `wide` from their middle, their soles at `p`, is where `body` came down. */
export function under(body: Fell, p: Vec3, wide: number): boolean {
	const { x, y, z } = into(body, p);
	const half = z < CRUSH.legs.to ? CRUSH.legs.half : CRUSH.shell;
	return (
		z > -wide &&
		z < CRUSH.long + wide &&
		Math.abs(x) < half + wide &&
		y > -CRUSH.under &&
		y < CRUSH.over
	);
}

type Local = readonly [x0: number, x1: number, y0: number, y1: number, z0: number, z1: number];
/** From its middle on the ground: to its left, up, and ahead (m). Its shell first. */
const PARTS: readonly Local[] = [
	[-4.4, 4.4, 5.8, 9.7, -3.4, 2.3],
	[-2.95, -0.55, 0, 5.8, -2.2, 2.8],
	[0.55, 2.95, 0, 5.8, -2.2, 2.8],
	[-4, -2.1, 3.9, 6.1, -0.5, 2.9],
	[2.1, 4, 3.9, 6.1, -0.5, 2.9]
];

export const HURT = {
	/** What gets through its shell, as a share. */
	shell: 0.5,
	/** What a hit on its eye or its back is worth: this many times over, and never less than this. */
	weak: { times: 2, least: 1.6 },
	/** Its eye, and its back: this far to each side, from and to this high, and this near the face of its shell (m). */
	eye: { wide: 0.7, low: 6.8, high: 8.2 },
	back: { wide: 1.4, low: 5.8, high: 8.8 },
	face: 0.15,
	/** A blast is at its back when whoever sent it stands within this of right behind it (radians). */
	behind: Math.PI / 3
} as const;

const turn = (yaw: number) => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });

/** `at`, from its middle on the ground, in the world. */
export function outOf(
	{ position: p, heading }: Pick<Scout, 'position' | 'heading'>,
	at: Vec3
): Vec3 {
	const [s, c] = [Math.sin(heading), Math.cos(heading)];
	return { x: p.x + s * at.z + c * at.x, y: p.y + at.y, z: p.z + c * at.z - s * at.x };
}
/** ...and the other way about. */
export function into(
	{ position: p, heading }: Pick<Scout, 'position' | 'heading'>,
	at: Vec3
): Vec3 {
	const [s, c] = [Math.sin(heading), Math.cos(heading)];
	const [x, z] = [at.x - p.x, at.z - p.z];
	return { x: c * x - s * z, y: at.y - p.y, z: s * x + c * z };
}

/** All a weapon can hit of it, or a body walk into: its shell, then its legs and its arms. */
export function enforcerShapes(s: Pick<Scout, 'position' | 'heading'>): Box[] {
	return PARTS.map(([x0, x1, y0, y1, z0, z1]) =>
		box(
			outOf(s, { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 }),
			{ x: (x1 - x0) / 2, y: (y1 - y0) / 2, z: (z1 - z0) / 2 },
			turn(s.heading)
		)
	);
}

/** One of the player's hits on it, from where they stand; `at`: where a shot met it. A blast has none. */
export interface Blow {
	readonly damage: number;
	readonly at?: Vec3 | undefined;
	readonly shooter?: Vec3 | undefined;
}

/** Whether a blow is on its eye or its back. */
export function finds(s: Pick<Scout, 'position' | 'heading'>, { at, shooter }: Blow): boolean {
	if (at) {
		const { x, y, z } = into(s, at);
		const [, , , , rear, front] = PARTS[0]!;
		const { eye, back, face } = HURT;
		const on = (p: typeof eye | typeof back) => Math.abs(x) < p.wide && y > p.low && y < p.high;
		return (z > front - face && on(eye)) || (z < rear + face && on(back));
	}
	if (!shooter) return false;
	const { x, z } = into(s, shooter);
	return Math.abs(Math.atan2(x, -z)) < HURT.behind;
}

/** What `blow` takes off it. A mine under its feet, a beam and a falling house are not shots, and take all they have. */
export function enforcerTakes(s: Pick<Scout, 'position' | 'heading'>, blow: Blow): number {
	// What hurts no Invid, the Cyclone's saddle gun (#3270), hurts this one no more wherever it lands.
	if (!(blow.damage > 0)) return 0;
	if (!blow.shooter && !blow.at) return blow.damage;
	const { shell, weak } = HURT;
	return finds(s, blow) ? Math.max(weak.least, blow.damage * weak.times) : blow.damage * shell;
}
