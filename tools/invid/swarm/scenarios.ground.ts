/**
 * What the swarm's scenarios (./scenarios, #3504) read of a town before anybody
 * moves in it: who could see whom, what the ways round are and how long, and
 * where a crowd can stand. All of it by the game's own ground and eyes, and none
 * of it ever given to an Invid.
 */
import { ALERT, glimpse, type AlertTuning } from '../../../src/core/guide/alert';
import { INVID_SCOUT } from '../../../src/core/guide/skill';
import { reachOf } from '../../../src/core/collision/reach';
import {
	EDGE_WIDE,
	enters,
	grown,
	inside,
	OPEN_GROUND,
	openFloor,
	openGroundOf,
	rectShape,
	STANDS,
	type OpenGround,
	type Spot,
	type Standing
} from '../../../src/core/earth/openGround';
import type { Rect } from '../../../src/core/city/layout';
import { SCOUT, type ScoutWorld } from '../../../src/core/earth/scout';
import { soldierGround } from '../../../src/core/earth/soldier';
import { stormHides } from '../../../src/core/earth/storm';
import { localeOf } from '../../../src/core/world/locale';
import { isGone } from '../../../src/core/world/world';

export const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
export const toward = (a: Spot, b: Spot) => Math.atan2(b.x - a.x, b.z - a.z);
export const cm = (v: number) => Math.round(v * 100) / 100;
/** `p`, `by` m along `yaw` and `side` m to the right of that. */
export const from = (p: Spot, yaw: number, by: number, side = 0): Spot => ({
	x: cm(p.x + Math.sin(yaw) * by + Math.cos(yaw) * side),
	z: cm(p.z + Math.cos(yaw) * by - Math.sin(yaw) * side)
});
const upright = (yaw: number) => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });

/** A Scout's open eyes, as ./scout.ts has them. */
export const EYES: AlertTuning = { ...ALERT, ...INVID_SCOUT, lookMs: 0 };

/** A way on the ground, and whether it gets there. */
export interface Way {
	readonly long: number;
	readonly there: boolean;
}

export interface Town {
	readonly world: ScoutWorld;
	readonly ground: OpenGround;
	/** Whether an Invid of either kind can stand at `p`. */
	stands(p: Spot): boolean;
	/** Whether a Scout at `o` turned to `heading` (absent: right at them) would see somebody on foot at `q`. */
	spies(o: Spot, q: Spot, heading?: number): boolean;
	way(a: Spot, b: Spot, ground?: OpenGround): Way;
	/** The ground with `plug` standing on it as well. */
	plugged(plug: Rect): OpenGround;
	/** Whether the pilot could go straight from `a` to `b`, `wide` m clear to each side. */
	lane(a: Spot, b: Spot, wide?: number): boolean;
}

/** `cars` are those a pilot can drive: solid to one on foot, and in no box of the world's. */
export function townOf(
	world: ScoutWorld,
	cars: readonly (Spot & { readonly hw: number; readonly hd: number })[] = []
): Town {
	const { layout } = world;
	const ground = openGroundOf(layout, world.world);
	const soldiers = soldierGround(layout, world.world);
	const solid: Rect[] = [];
	for (const e of world.world.boxes) {
		if (!(e.layers & STANDS) || isGone(world.world, e)) continue;
		const { x, y, z } = e.box.center;
		const r = reachOf(e.box);
		if (r.x > EDGE_WIDE || r.z > EDGE_WIDE || y + r.y < 0.2 || y - r.y > 2.5) continue;
		solid.push({ x0: x - r.x, x1: x + r.x, z0: z - r.z, z1: z + r.z });
	}
	for (const { x, z, hw, hd } of cars) {
		const r = Math.hypot(hw, hd);
		solid.push({ x0: x - r, x1: x + r, z0: z - r, z1: z + r });
	}
	const at = (p: Spot, up: number) => ({ x: p.x, y: ground.height(p.x, p.z) + up, z: p.z });
	return {
		world,
		ground,
		stands: (p) => apart(ground.free(p), p) < 1e-6 && apart(soldiers.free(p), p) < 1e-6,
		spies: (o, q, heading = toward(o, q)) =>
			!stormHides(o, q) &&
			glimpse(
				world.sight,
				at(o, SCOUT.eye),
				upright(heading),
				{ position: at(q, 0), afoot: true },
				EYES
			) !== null,
		way(a, b, over = ground) {
			const spots = over.way(a, b);
			return {
				long: spots.reduce((d, p, k) => d + apart(p, k ? spots[k - 1]! : a), 0),
				there: apart(spots.at(-1) ?? a, b) < SCOUT.claw.reach
			};
		},
		plugged: (plug) =>
			openFloor({
				bounds: grown(localeOf(layout).ground, -OPEN_GROUND.edge),
				body: OPEN_GROUND.body,
				standing: [...ground.standing, { ...plug, top: 9 }],
				height: ground.height
			}),
		lane: (a, b, wide = 0.8) =>
			solid.every((r) => {
				// A town is thousands of boxes, nearly all of them nowhere near: those need no shape made (#3405).
				if (
					Math.max(a.x, b.x) < r.x0 - wide ||
					Math.min(a.x, b.x) > r.x1 + wide ||
					Math.max(a.z, b.z) < r.z0 - wide ||
					Math.min(a.z, b.z) > r.z1 + wide
				)
					return true;
				const s = rectShape(grown(r, wide));
				return !inside(s, a) && enters(s, a, b) === null;
			})
	};
}

/** Between two starts (m): more than what keeps two of them apart, so none is shoved on the first tick. */
const ROOM = 4;

/** Up to `most` places round `q`, the nearest first, `near` to `far` m off, that an Invid can stand at and `ok` takes. */
export function crowd(
	t: Town,
	q: Spot,
	{ near, far, most = 50 }: { readonly near: number; readonly far: number; readonly most?: number },
	ok: (o: Spot) => boolean
): Spot[] {
	const n = Math.ceil(far / ROOM);
	const all: { readonly o: Spot; readonly d: number }[] = [];
	for (let i = -n; i <= n; i++)
		for (let j = -n; j <= n; j++) {
			const d = Math.hypot(i, j) * ROOM;
			if (d >= near && d <= far)
				all.push({ o: { x: cm(q.x + i * ROOM), z: cm(q.z + j * ROOM) }, d });
		}
	all.sort((a, b) => a.d - b.d || a.o.x - b.o.x || a.o.z - b.o.z);
	const out: Spot[] = [];
	for (const { o } of all) {
		if (out.length === most) break;
		if (t.stands(o) && ok(o)) out.push(o);
	}
	return out;
}

/** A gap between two things that stand: its middle, how wide, how deep, and the way through it. */
export interface Gap extends Spot {
	readonly wide: number;
	readonly deep: number;
	/** The heading straight through. */
	readonly yaw: number;
	/** The ground between the two. */
	readonly rect: Rect;
}

/** Every gap `least` to `most` m wide between two of the town's things, square to them. */
export function gapsOf(t: Town, least: number, most: number): Gap[] {
	const big = (r: Standing) => Math.max(r.x1 - r.x0, r.z1 - r.z0) >= 0.3;
	const all = t.ground.standing.filter(big);
	const out: Gap[] = [];
	const add = (rect: Rect, yaw: number) => {
		const [w, d] = [rect.x1 - rect.x0, rect.z1 - rect.z0];
		const [wide, deep] = yaw ? [d, w] : [w, d];
		if (wide < least || wide >= most || deep <= 0) return;
		const mid = { x: cm((rect.x0 + rect.x1) / 2), z: cm((rect.z0 + rect.z1) / 2) };
		out.push({ ...mid, wide, deep, yaw, rect });
	};
	all.forEach((a, i) => {
		for (const b of all.slice(i + 1)) {
			const [w, e] = a.x0 < b.x0 ? [a, b] : [b, a];
			add({ x0: w.x1, x1: e.x0, z0: Math.max(a.z0, b.z0), z1: Math.min(a.z1, b.z1) }, 0);
			const [s, n] = a.z0 < b.z0 ? [a, b] : [b, a];
			add({ x0: Math.max(a.x0, b.x0), x1: Math.min(a.x1, b.x1), z0: s.z1, z1: n.z0 }, Math.PI / 2);
		}
	});
	return out;
}
