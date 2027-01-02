/**
 * The sleepers in the walls of the Invid hive (#4502, Experimental `?alphahives=on`): a
 * Shock Trooper asleep in each pod round the foot of the chamber, behind a clear cover.
 * Here is where they are and what has happened to them; what a run does with them is
 * ./hivePodStep's, and how they look render/city/hivePods's.
 *
 * Engine-free. Every number is a guess (taste:silhouettes, taste:pacing), not yet seen by David.
 */
import { facesOf } from '../collision/cuts';
import { box, type Box } from '../collision/proxy';
import type { Vec3 } from '../math';
import type { Spot } from './openGround';

/** One pod, flat on a plate of the chamber's wall. */
export interface Pod {
	/** The middle of its cover's foot-print on the wall. */
	readonly at: Vec3;
	/** Which way it looks: into the chamber (radians, 0 = +z). */
	readonly yaw: number;
	/** How far the wall it is on leans in over it (radians). */
	readonly lean: number;
}

/** One pod's record; none until something has happened to it. */
export interface PodState {
	/** Rounds taken. */
	readonly hits: number;
	/** What is in it began to wake, at this clock (ms). */
	readonly stirs?: number;
	/** Its cover went, at this clock (ms). */
	readonly broke?: number;
	/** ...and what was in it came out alive. Broken without: it died in there. */
	readonly freed?: true;
}
export type PodStates = Readonly<Record<number, PodState>>;

/** What the pods did this step, and where. */
export interface PodsTold {
	readonly cracked?: readonly Vec3[];
	readonly stirs?: readonly Vec3[];
	readonly shattered?: readonly Vec3[];
}

/** One on its way out of its pod. */
export interface Hatch {
	readonly pod: number;
	readonly ms: number;
	/** Where it steps down to. */
	readonly to: Spot;
}

export const PODS = {
	/** Its rim, from the middle: half across and half up (m); and the mouth in it, and how much squarer than an oval both are. */
	rim: [3.38, 3.76],
	mouth: [2.86, 3.26],
	square: 2.6,
	/** How high up the wall its middle is (m): its foot is on the floor. */
	up: 3.74,
	/** No nearer the next one than this, middle to middle, nor an edge of its plate than this (m). */
	every: 7.2,
	edge: 3.5,
	/** Clear of each way in and its eyes, middle to middle along the wall, by the way's place in `HIVE.doors` (m). */
	ways: [21.5, 10.5],
	/** From the wall to the lip of its rim, and to the crown of its cover (m); and how far back in the wall it goes. */
	lip: 0.45,
	proud: 1.6,
	deep: 1.35,
	/** What sleeps in it has its middle this far into the wall, and its feet this far over the foot of the mouth (m). */
	sunk: 0.55,
	feet: 1,
	/** What was in it steps down no nearer the wall than this, nor further out of it than that (m). */
	out: [4.6, 12],
	/** Hits to break one, a round this near it (m) on it; or one blast this near its cover's middle (m), which breaks only the nearest. */
	hits: 3,
	pad: 0.1,
	blast: 4,
	/** It stirs this long before it breaks out (ms), then stands there this long, and walks out of it this fast (m/s). */
	stirMs: 1500,
	wakeMs: 500,
	speed: 3.6,
	/** The first wakes this long after a guard goes down (ms), and each next this long after the last, give or take a share. */
	firstMs: 3000,
	everyMs: 8000,
	spread: 0.25,
	/** Two never break out nearer one another than this (ms). */
	apartMs: 6000,
	/** In one raid, no more of them wake than this. */
	most: 6,
	/** None wakes nearer anybody than this (m), and best of all this far off. */
	clear: 10,
	best: 20,
	/** Nobody it could be: it looks again after this long (ms). */
	againMs: 1000
} as const;

const near = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);

/** How far across a pod `half` [across, up] is from its middle, `v` up from it, as a share of the widest. */
export const podWide = (v: number): number =>
	Math.max(0, 1 - Math.abs(v) ** PODS.square) ** (1 / PODS.square);

/**
 * The pods of a hive at `at`: side by side along the foot of its chamber's wall, each flat on
 * one of its plates, none by a way in (`gaps`).
 */
export function podsOf(at: Spot, chamber: Box, gaps: readonly number[]): Pod[] {
	const { center: c, cuts = [] } = chamber;
	const out: Pod[] = [];
	const top = PODS.up + PODS.rim[1] + 0.2;
	for (const { normal: n, ring } of facesOf(cuts)) {
		const flat = Math.hypot(n.x, n.z);
		// Only its foot's plates, which stand nearly straight up.
		if (flat < 0.97 || n.y < -0.2) continue;
		const [nx, nz] = [n.x / flat, n.z / flat];
		// Along the wall, and up.
		const on = ring.map((p) => ({ u: p.x * nz - p.z * nx, y: p.y + c.y, p }));
		const reach = (y: number): [number, number] => {
			const hits = on.flatMap((a, k) => {
				const b = on[(k + 1) % on.length]!;
				return (a.y - y) * (b.y - y) < 0 ? [a.u + ((b.u - a.u) * (y - a.y)) / (b.y - a.y)] : [];
			});
			return hits.length < 2 ? [0, 0] : [Math.min(...hits), Math.max(...hits)];
		};
		const [low, high] = [reach(0.05), reach(top)];
		const from = Math.max(low[0], high[0]) + PODS.edge;
		const to = Math.min(low[1], high[1]) - PODS.edge;
		if (to < from) continue;
		const many = Math.floor((to - from) / PODS.every) + 1;
		// How far out the wall is at the pod's own height.
		const { p } = on[0]!;
		const d = (p.x * n.x + p.y * n.y + p.z * n.z - (PODS.up - c.y) * n.y) / flat;
		for (let k = 0; k < many; k++) {
			const u = many > 1 ? from + ((to - from) * k) / (many - 1) : (from + to) / 2;
			const [x, z] = [c.x + nx * d + nz * u, c.z + nz * d - nx * u];
			const round = Math.atan2(x - at.x, z - at.z);
			const by = (a: number) => Math.abs(Math.atan2(Math.sin(round - a), Math.cos(round - a)));
			if (PODS.ways.some((off, w) => by(gaps[w]!) * near(at, { x, z }) < off)) continue;
			out.push({
				at: { x, y: PODS.up, z },
				yaw: Math.atan2(-nx, -nz),
				lean: Math.atan2(n.y, flat)
			});
		}
	}
	// Round the chamber, and where two plates meet too close, only the first.
	return out
		.sort(
			(a, b) => Math.atan2(a.at.x - at.x, a.at.z - at.z) - Math.atan2(b.at.x - at.x, b.at.z - at.z)
		)
		.reduce<Pod[]>((kept, p) => {
			if (kept.every((o) => near(o.at, p.at) >= PODS.every - 0.4)) kept.push(p);
			return kept;
		}, []);
}

const solids = new WeakMap<Pod, { readonly whole: Box; readonly open: Box }>();
/** What of a pod stands proud of the wall: with its cover on, and with only its rim left. */
export function podSolid(pod: Pod, whole: boolean): Box {
	let both = solids.get(pod);
	if (!both) {
		const { at, yaw } = pod;
		const made = ([wide, tall]: readonly [number, number], proud: number): Box => {
			// From as deep in the wall as the niche goes: what is in it at all is put out by the front.
			const [back, half] = [-PODS.deep, (proud + PODS.deep) / 2];
			const off = back + half;
			return box(
				{ x: at.x + Math.sin(yaw) * off, y: at.y, z: at.z + Math.cos(yaw) * off },
				{ x: wide, y: tall, z: half },
				{ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }
			);
		};
		both = { whole: made(PODS.mouth, PODS.proud), open: made(PODS.rim, PODS.lip) };
		solids.set(pod, both);
	}
	return whole ? both.whole : both.open;
}

/** Whether a pod is whole: nothing has broken it, from without or within. */
export const podWhole = (states: PodStates | undefined, k: number): boolean =>
	states?.[k]?.broke === undefined;
