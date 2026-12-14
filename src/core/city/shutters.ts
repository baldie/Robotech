/**
 * Sci-fi shutter doors (#420). David, 2026-12-09: "we're gonna want doors. Sci
 * fi shutter style on buildings that open when near and on foot".
 *
 * Every street door near a pilot on foot is drawn with a shutter in it, shut.
 * As the pilot comes within `open` metres of one, at its level, its two leaves
 * part at the centre seam and slide into the wall (#529: David, "futuristic
 * spaceship doors", not garage roll-ups); once the pilot is `close` metres
 * away again, through it or back the way they came, they close behind them. The gap between the two
 * is the hysteresis: standing on the line never chatters it.
 *
 * Which doors take one: those cut open in the facade first (a cut doorway
 * must never stand bare), then the nearest, out to the lobbies' reach (#410),
 * so a lobby glimpsed across the street is behind a shut shutter, not an
 * empty doorway. Those that are not cut fade in over the last metres.
 *
 * Engine-free and door-agnostic: anything with two sides on a plane, an
 * outward normal and a sill and a head can take one (#465's lift doors).
 */
import { LOBBIES } from './stream';

type XZ = readonly [number, number];

/** A doorway on a wall plane: its two sides, its outward normal, its sill and head heights. */
export interface ShutterDoor {
	readonly a: XZ;
	readonly b: XZ;
	readonly out: XZ;
	readonly y0: number;
	readonly y1: number;
}

/**
 * The shutters' reach and pace. 5 m opens one clear of the pilot's head
 * before they reach it even at a sprint (8.5 m/s, pilot.ts), well inside the 14 m at which
 * the building's inside is drawn (footStage DOOR_REACH), so what it opens
 * onto is there. Drawn out to the lobbies' own reach. Pacing guess, not yet
 * seen by David.
 */
export const SHUTTERS = {
	/** Metres on plan from the doorway: nearer, a shut shutter goes up. */
	open: 5,
	/** Metres on plan: farther, an open one comes down. */
	close: 6.5,
	/** Metres between the pilot's feet and the sill: more, and it stays shut (a floor up, a roof). */
	height: 3,
	/** Metres on plan: shutters are drawn this near the pilot... */
	reach: LOBBIES.close,
	/** ...and fade in over the last of these. */
	fade: 6,
	/** Doors within this of the pilot's feet are drawn at all, as the lobbies' (#410). */
	level: LOBBIES.height,
	/** Seconds from shut to open, and back. */
	seconds: 0.45,
	/** At most this many drawn at once. */
	max: 6,
	maxLowPower: 4,
	/** Two leaves, a quad each (#529). */
	triangles: 4
} as const;

/** A door within the shutters' reach this frame. */
export interface ShutterNear {
	/** Stable while the door is held: shutterKey(door). */
	readonly key: string;
	readonly door: ShutterDoor;
	/** Metres on plan from the pilot to the doorway. */
	readonly d: number;
	/** Metres from the pilot's feet to its sill, either way. */
	readonly dy: number;
	/** Cut open in the facade this frame: drawn whatever the count, never faded. */
	readonly cut: boolean;
	/** Held shut whoever is near: a lift's doors as it leaves (#465). */
	readonly shut?: boolean;
}

/** A shutter to draw: how far up it is (0 shut, 1 open, eased) and how opaque. */
export interface DrawnShutter {
	readonly key: string;
	readonly door: ShutterDoor;
	readonly open: number;
	readonly alpha: number;
}

/** A shutter starting up or coming down, `d` metres on plan from the pilot. */
export interface ShutterSound {
	readonly kind: 'open' | 'close';
	readonly door: ShutterDoor;
	readonly d: number;
}

export interface ShutterFrame {
	readonly drawn: readonly DrawnShutter[];
	readonly sounds: readonly ShutterSound[];
}

/** A door's key: where its doorway is. The same door, built again after it was let go, has the same one. */
export function shutterKey(d: ShutterDoor): string {
	const r = (v: number) => Math.round(v * 100);
	return `${r(d.a[0])},${r(d.a[1])},${r(d.b[0])},${r(d.b[1])},${r(d.y0)}`;
}

/**
 * What shows of one leaf (#529): `from` and `to` along the doorway as shares
 * of a→b, and the leaf's own u at each (0 its outer edge, 1 its seam edge).
 */
export interface LeafSpan {
	readonly from: number;
	readonly to: number;
	readonly uFrom: number;
	readonly uTo: number;
}

/**
 * The two leaves of a door `open` of the way open (0 shut, 1 open): the a
 * side's and the b side's. Each is half the doorway and slides whole into the
 * wall beside it, so the jamb clips it: what shows is its seam side, and its
 * face moves with it. Open, neither shows. The b leaf is the a leaf mirrored.
 */
export function doorLeaves(open: number): readonly [LeafSpan, LeafSpan] {
	const o = Math.min(1, Math.max(0, open));
	const show = 0.5 * (1 - o);
	return [
		{ from: 0, to: show, uFrom: o, uTo: 1 },
		{ from: 1 - show, to: 1, uFrom: 1, uTo: o }
	];
}

/** Metres a door's leaves stand proud of its facade, outward: clear of the wall's own face. */
export const SHUTTER_PROUD = 0.04;

/** One quad of a leaf: four corners (x, y, z) foot, foot, head, head, and their (u, v). */
export interface LeafQuad {
	readonly positions: readonly number[];
	readonly uvs: readonly number[];
}

/**
 * A door's two leaves `open` of the way open, as drawn: each a quad standing
 * `proud` metres off the facade, the a side's then the b side's. The near
 * shutters (#420) and the doors seen from the Veritech (#923) both draw these,
 * so a door is in the same place, with the same face, at any distance.
 */
export function leafQuads(
	door: ShutterDoor,
	open: number,
	proud = SHUTTER_PROUD
): readonly [LeafQuad, LeafQuad] {
	const ox = door.out[0] * proud,
		oz = door.out[1] * proud;
	const dx = door.b[0] - door.a[0],
		dz = door.b[1] - door.a[1];
	const [p, q] = doorLeaves(open).map(({ from, to, uFrom, uTo }) => {
		const x0 = door.a[0] + dx * from + ox,
			z0 = door.a[1] + dz * from + oz,
			x1 = door.a[0] + dx * to + ox,
			z1 = door.a[1] + dz * to + oz;
		return {
			positions: [x0, door.y0, z0, x1, door.y0, z1, x1, door.y1, z1, x0, door.y1, z0],
			uvs: [uFrom, 0, uTo, 0, uTo, 1, uFrom, 1]
		};
	});
	return [p!, q!];
}

const ease = (t: number) => t * t * (3 - 2 * t);

export interface Shutters {
	/**
	 * One frame of `dtMs`: `near` the doors within reach (any order). Returns
	 * those to draw, cut ones first then nearest, at most `max`, and the
	 * shutters that started moving this frame.
	 */
	step(near: readonly ShutterNear[], dtMs: number, max: number): ShutterFrame;
	/** Every shutter shut again, at once (the pilot back in the machine). */
	reset(): void;
}

/** Where shutters open and close (m on plan): the street doors' by default; a lift's nearer (#465). */
export interface ShutterReach {
	readonly open: number;
	readonly close: number;
}

export function createShutters(reach: ShutterReach = SHUTTERS): Shutters {
	/** Per door: how far up (0..1, linear in time) and whether it is going up. */
	const state = new Map<string, { open: number; up: boolean }>();
	return {
		step(near, dtMs, max) {
			const sounds: ShutterSound[] = [];
			const seen = new Set<string>();
			const rate = dtMs / 1000 / SHUTTERS.seconds;
			for (const n of near) {
				seen.add(n.key);
				let s = state.get(n.key);
				if (!s) state.set(n.key, (s = { open: 0, up: false }));
				const level = n.dy <= SHUTTERS.height;
				const up = level && !n.shut && (n.d <= reach.open || (s.up && n.d <= reach.close));
				if (up !== s.up) sounds.push({ kind: up ? 'open' : 'close', door: n.door, d: n.d });
				s.up = up;
				s.open = Math.min(1, Math.max(0, s.open + (up ? rate : -rate)));
			}
			// Out of reach: forgotten, shut, as it would be by the time anyone is back.
			for (const key of state.keys()) if (!seen.has(key)) state.delete(key);
			const order = [...near].sort((p, q) => Number(q.cut) - Number(p.cut) || p.d - q.d);
			const drawn: DrawnShutter[] = [];
			for (const n of order) {
				if (n.dy > SHUTTERS.level || n.d > SHUTTERS.reach) continue;
				// Cut doors sort first, and there are never more than `max` (DOOR_CUTS).
				if (drawn.length >= max) break;
				const alpha = n.cut ? 1 : Math.min(1, Math.max(0, (SHUTTERS.reach - n.d) / SHUTTERS.fade));
				if (alpha <= 0) continue;
				drawn.push({ key: n.key, door: n.door, open: ease(state.get(n.key)!.open), alpha });
			}
			return { drawn, sounds };
		},
		reset() {
			state.clear();
		}
	};
}
