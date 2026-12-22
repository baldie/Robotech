// What the fast test and the sweep share (#1013): from the viewpoints a player
// has in a city, how much of the battle's centre line is in sight through the
// window wall, its placement before #1013 (on the horizon) against today's.
import { CITY, WINDOW_DEPTH, type CityLayout, type Part } from './layout';
import { battleTilt, skylineOf } from './skyBattle';

export interface Eye {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly what: string;
}

/** The bow front's half-width the check sweeps, degrees either side of +x (plan.ts: spread 36, hero 12 off). */
export const FRONT_HALF_WIDTH = 30;
const STEP = 5;

const GLASS_X = CITY.x1 - WINDOW_DEPTH;
/** The window's open band: the sill to the girders' underside. */
const SILL = 14;
const TOP = CITY.ceiling - CITY.girderDepth;

/** Whether the line from `eye` along `d` leaves through the glass, missing every part on the way. */
export function seesOut(
	eye: Eye,
	d: readonly [number, number, number],
	parts: readonly Part[]
): boolean {
	const [dx, dy, dz] = d;
	if (dx <= 1e-6) return false;
	const t1 = (GLASS_X - eye.x) / dx;
	if (t1 <= 0) return false;
	const y = eye.y + dy * t1;
	const z = eye.z + dz * t1;
	if (y <= SILL || y >= TOP || z <= CITY.z0 || z >= CITY.z1) return false;
	return !parts.some((p) => crosses(eye, d, t1, p));
}

/** Slab test: the segment from the eye, length t1 along d, meets the part's box. */
function crosses(eye: Eye, d: readonly [number, number, number], t1: number, p: Part): boolean {
	let lo = 0,
		hi = t1;
	const slabs: [number, number, number, number][] = [
		[eye.x, d[0], p.x0, p.x1],
		[eye.y, d[1], p.y0, p.y1],
		[eye.z, d[2], p.z0, p.z1]
	];
	for (const [o, v, a, b] of slabs) {
		if (Math.abs(v) < 1e-9) {
			if (o <= a || o >= b) return false;
			continue;
		}
		let ta = (a - o) / v,
			tb = (b - o) / v;
		if (ta > tb) [ta, tb] = [tb, ta];
		lo = Math.max(lo, ta);
		hi = Math.min(hi, tb);
		if (lo >= hi) return false;
	}
	return true;
}

/**
 * The share of the front's centre line in sight from `eye` with the battle
 * tilted `tilt` radians up about +z: rays across its width, yaw about +y.
 */
export function inSight(eye: Eye, tilt: number, parts: readonly Part[]): number {
	let seen = 0,
		all = 0;
	for (let yaw = -FRONT_HALF_WIDTH; yaw <= FRONT_HALF_WIDTH; yaw += STEP) {
		const a = (yaw * Math.PI) / 180;
		const d: [number, number, number] = [
			Math.cos(a) * Math.cos(tilt),
			Math.cos(a) * Math.sin(tilt),
			Math.sin(a)
		];
		all++;
		if (seesOut(eye, d, parts)) seen++;
	}
	return seen / all;
}

export function partsOf(layout: CityLayout): Part[] {
	return layout.buildings.flatMap((b) => b.parts);
}

export interface SightReport {
	/** Mean share in sight before #1013 (on the horizon) and now (tilted), per viewpoint kind. */
	readonly low: Record<string, number>;
	readonly high: Record<string, number>;
	/**
	 * Every eye where the old battle showed a fair share (over a third) and the
	 * raised one is mostly hidden (under half in sight), less than before by
	 * more than a ray. Close to the
	 * glass, flying, the raised one can show a little less and still most of it.
	 */
	readonly worse: string[];
	/**
	 * Every eye whose view of the old battle was already open (nine tenths
	 * in sight) where it is tipped past OPEN_TILT anyway: toward the top of a
	 * level view for nothing (the first cut of #1013 did that to `city-window`).
	 */
	readonly needless: string[];
}

/**
 * Tilt allowed where the view was already open: two thirds of the way up a
 * level chase view (CAMERA_FOV 0.83 rad, 24 degrees to its top edge).
 */
export const OPEN_TILT = (15 * Math.PI) / 180;

/** The battle in sight from every pose `eyes` gives, low against high. */
export function sightReport(layout: CityLayout, eyes: readonly Eye[]): SightReport {
	const parts = partsOf(layout);
	const sum = (into: Record<string, number[]>, k: string, v: number) => (into[k] ??= []).push(v);
	const low: Record<string, number[]> = {},
		high: Record<string, number[]> = {};
	const worse: string[] = [];
	const needless: string[] = [];
	const sky = skylineOf(layout);
	const at = (eye: Eye) =>
		`${eye.what} (${eye.x.toFixed(0)}, ${eye.y.toFixed(0)}, ${eye.z.toFixed(0)})`;
	for (const eye of eyes) {
		const tilt = battleTilt(sky, eye);
		const l = inSight(eye, 0, parts);
		const h = inSight(eye, tilt, parts);
		if (l >= 0.9 && tilt > OPEN_TILT)
			needless.push(`${at(eye)}: ${((tilt * 180) / Math.PI).toFixed(1)} deg`);
		sum(low, eye.what, l);
		sum(high, eye.what, h);
		if (l >= 0.35 && h < 0.5 && h < l - 1.5 / (1 + (2 * FRONT_HALF_WIDTH) / STEP))
			worse.push(`${at(eye)}: ${l.toFixed(2)} -> ${h.toFixed(2)}`);
	}
	const mean = (r: Record<string, number[]>) =>
		Object.fromEntries(
			Object.entries(r).map(([k, v]) => [k, v.reduce((a, b) => a + b, 0) / v.length])
		);
	return { low: mean(low), high: mean(high), worse, needless };
}

/**
 * Where a player looks from: down every street that runs toward the window, on
 * foot, from each machine's chase seat and flying; off the tallest roofs; and
 * from every footbridge.
 */
export function eyesOf(layout: CityLayout): Eye[] {
	const eyes: Eye[] = [];
	const heights: [string, number][] = [
		['on foot', 1.7],
		['battloid', 6],
		['guardian', 10],
		['fighter', 16],
		['flying', 70],
		['flying high', 150]
	];
	for (const s of layout.streets) {
		if (s.axis !== 'x') continue;
		const lanes =
			s.median > 0
				? [s.at - s.width / 4 - s.median / 4, s.at + s.width / 4 + s.median / 4]
				: [s.at];
		for (let x = Math.max(s.from, CITY.x0 + 60); x < Math.min(s.to, CITY.x1 - 40); x += 150)
			for (const z of lanes) for (const [what, y] of heights) eyes.push({ x, y, z, what });
	}
	const tops = layout.buildings
		.map((b) => b.parts.reduce((a, p) => (p.y1 > a.y1 ? p : a)))
		.sort((a, b) => b.y1 - a.y1)
		.slice(0, 12);
	for (const p of tops)
		eyes.push({ x: p.x1 - 2, y: p.y1 + 1.7, z: (p.z0 + p.z1) / 2, what: 'rooftop' });
	// The esplanade and the air over it, the `city-window` shot's kind of view: open to the glass.
	for (let z = CITY.z0 + 100; z < CITY.z1 - 100; z += 150)
		for (const [what, x, y] of [
			['esplanade', CITY.x1 - 70, 1.7],
			['esplanade', CITY.x1 - 70, 16],
			['near the glass', CITY.x1 - 150, 120],
			['near the glass', CITY.x1 - 300, 230]
		] as const)
			eyes.push({ x, y, z, what });
	for (const b of layout.bridges)
		eyes.push({ x: (b.x0 + b.x1) / 2, y: b.y + 1.7, z: (b.z0 + b.z1) / 2, what: 'footbridge' });
	return eyes;
}
