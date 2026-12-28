/**
 * The sandstorm at the edge of the world (#2899; the design is #2734): the
 * Earth town's world ends in weather, not in a wall. From town there is only
 * the horizon (#3445); ride out to where the town is barely visible, all round
 * it, and the dust rises. Go on, and it closes until nothing can be seen, and
 * the sand goes soft (./softSand); keep going, and you come out facing the town.
 *
 * The turn is one step at the storm's heart (`STORM.turn`), and nothing can be
 * seen for a good way either side of it (`STORM.blind`, which render/sky/storm
 * draws by): the whole of the player, their speed and their look with them, is
 * turned to face the town, so they ride on out the way they came at the pace
 * they had there. Someone who faces the town already, backing out or in reverse,
 * is set a few metres nearer it instead, again and again for as long as they
 * keep at it. So nobody is ever further out than that, whatever they do, and
 * nothing stops them.
 *
 * An Invid's eyes are no better in it than the player's (`stormHides`), so one
 * that follows loses them. It is never turned: it knows its way.
 *
 * Engine-free, nothing random, no state of its own. Every number is a guess
 * (taste:pacing), not yet seen by David.
 */
import type { Drive } from '../drive';
import type { Pilot } from '../onfoot/pilot';
import { atYard, tunnelAt } from './passage';
import { bogAt, mired, sinkAt } from './softSand';
import { STORM, stormOut } from './stormRing';

export { STORM, stormOut };

/** Someone at the storm's heart, turned round: where they are now, and how far round they went (radians). */
export interface StormTurn {
	readonly x: number;
	readonly z: number;
	readonly yaw: number;
}

interface Spot {
	readonly x: number;
	readonly z: number;
}

const share = (v: number, a: number, b: number) => Math.min(Math.max((v - a) / (b - a), 0), 1);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * How far into the weather (x, z) is, by how far out: the yard (#2905) stands in
 * a clear of its own, and no dust gets into the mesa's tunnel. Both are as the
 * open sand short of the storm, so nothing changes in the tunnel's bend.
 */
const CLEAR = 560;
export const weather = (x: number, z: number): number =>
	atYard(x, z) || tunnelAt(x, z) ? CLEAR : stormOut(x, z);

/** 0-1: how thick the dust is at (x, z), 1 from where nothing is seen. */
export const stormDepth = (x: number, z: number): number =>
	share(weather(x, z), STORM.from, STORM.blind);

/** How far one sees from (x, z), m: `Infinity` in clear air. */
export function stormSight(x: number, z: number): number {
	const depth = stormDepth(x, z);
	const [clear, thick] = STORM.sight;
	return depth > 0 ? clear * (thick / clear) ** depth : Infinity;
}

/** Whether the dust hides `a` and `b` from each other: by the thicker of where the two are. */
export function stormHides(a: Spot, b: Spot): boolean {
	const see = Math.min(stormSight(a.x, a.z), stormSight(b.x, b.z));
	return Math.hypot(a.x - b.x, a.z - b.z) > Math.max(see, STORM.touch);
}

/** 0-1: how hard the wind blows at (x, z), none in town. */
export function stormWind(x: number, z: number): number {
	return share(weather(x, z), ...STORM.wind) ** 1.5;
}

/** What the storm does with someone at `at` facing `facing`: null short of its heart. */
export function stormTurn(at: Spot, facing: number): StormTurn | null {
	const out = stormOut(at.x, at.z);
	if (out <= STORM.turn || atYard(at.x, at.z)) return null;
	// Straight in from where they are, to `r` out, and how far round the town is from there.
	const set = (r: number) => {
		const x = (at.x * r) / out;
		const z = (at.z * r) / out;
		return { x, z, yaw: wrap(Math.atan2(-x, -z) - facing) };
	};
	const nearer = set(STORM.turn - STORM.back);
	return Math.abs(nearer.yaw) > STORM.facing ? set(STORM.turn) : { ...nearer, yaw: 0 };
}

/** A speed over the ground, turned `yaw` round. */
const veered = (vx: number, vz: number, yaw: number) => ({
	vx: vx * Math.cos(yaw) + vz * Math.sin(yaw),
	vz: vz * Math.cos(yaw) - vx * Math.sin(yaw)
});

/** The pilot, turned with all they are doing. */
export const turnedPilot = (p: Pilot, { x, z, yaw }: StormTurn): Pilot => ({
	...p,
	position: { x, y: p.position.y, z },
	facing: wrap(p.facing + yaw),
	yaw: wrap(p.yaw + yaw),
	...veered(p.vx, p.vz, yaw)
});

/** What they ride, with them. */
export const turnedDrive = (d: Drive, { x, z, yaw }: StormTurn): Drive => ({
	...d,
	x,
	z,
	heading: wrap(d.heading + yaw),
	...veered(d.vx, d.vz, yaw)
});

/**
 * Whether the storm stands round the town: `?sandstorm=off` for none, and an
 * unseen fence where the ground ends. A `sim` switch: it changes where you can go.
 */
export function pickStorm(search: string): boolean {
	return new URLSearchParams(search).get('sandstorm')?.trim().toLowerCase() !== 'off';
}

/** What a run needs of it, handed over with the Earth town's rules (`RunRules.storm`). */
export const STORM_CODE = {
	stormTurn,
	stormHides,
	turnedPilot,
	turnedDrive,
	mired,
	bogAt,
	sinkAt
} as const;
export type StormCode = typeof STORM_CODE;
